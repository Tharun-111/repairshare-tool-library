# RepairShare · Community tool lending workshop

Shared repair tools reduce the need for every household to buy seldom-used equipment, but scarce units require a reliable reservation and maintenance workflow. RepairShare models a tool library with a four-slot daily schedule, capacity-aware booking, eligible FIFO waitlist promotion, concurrency-safe persistence and a reservation lifecycle. Conceptually aligned with [UN SDG 12](https://sdgs.un.org/goals/goal12), responsible consumption and production; no actual environmental impact is claimed.

**Fictional sample only.** No real borrowers, addresses, payments, equipment dispatch, or safety certifications. The interface is a workshop for testing scheduling logic.

**Live demo:** [tharun-repairshare.onrender.com](https://tharun-repairshare.onrender.com/) (free isolated memory workshop).

## Interface previews

![Verified desktop workshop screenshot](docs/desktop.jpg)

[Mobile preview (375px)](docs/mobile.jpg)

## Features

- Seven-day UTC capacity matrix with five original synthetic tool types and explicit unit counts.
- Select a slot and sample borrower, confirm if capacity exists or join the waiting list; idempotent report IDs prevent duplicate retries.
- Reject duplicate active requests, overlapping confirmed reservations, invalid transitions and stale expected-status updates.
- Cancel reserved requests to promote eligible waitlist requests in arrival order. Requests whose borrower has a conflicting reservation are skipped; cancellation also rechecks other tools at the same time.
- Reserve → check out → return, or cancel before checkout. Returns close the loan but retain the allocated time slot; no premature reallocation.
- Schedule maintenance blocks only when existing commitments can still fit; removing a block automatically promotes eligible requests.
- Day summary, filterable bookings, recent audit history, and reset for isolated workshops.
- 256-bit session tokens hashed server-side, bounded request bodies and one-hour logical expiration. Public demo deliberately uses ephemeral in-memory storage.

## Architecture

```mermaid
flowchart LR
  R[React + Vite dashboard] -->|Same-origin REST / session token| E[Express API]
  E --> D[Domain: capacity, validation, waitlist, transitions]
  D --> S[Session store interface]
  S --> M[MongoDB TTL + optimistic compare-and-swap]
  S --> T[Isolated in-memory sample]
  S --> Q[Optional local SQLite]
```

Stack: React, Express, Node.js and official MongoDB driver. MongoDB stores the isolated session as one document; version-checked atomic updates retry contention and re-run validation. No external database is required for sample mode.

## Run locally

Node 22–24 and npm.

```bash
npm ci
npm run build
npm test
npm start
```

Open http://localhost:3000. For frontend development run `npm run dev` separately while the API runs on port 3000.

### Optional durable local SQLite sample storage

Run on Node 22.13+ (Node 24 recommended). Stop the server before changing storage modes.

```sh
mkdir -p .local-workshop
chmod 700 .local-workshop
REPAIRSHARE_SQLITE_PATH=.local-workshop/workshops.sqlite npm start
```

No database server required. The database directory must be private and writable, never served or committed. Do not set both Mongo and SQLite options; startup fails instead of silently switching stores. SQLite uses WAL and atomic transactions for validated updates, hashed session tokens, logical expiry on every request and expired-row cleanup when a new session is created. Reusing the same browser session and database path preserves fictional bookings across restart for up to one hour. This is not account authentication, a permanent audit archive, or a shared network-filesystem/multi-host configuration. Back up or remove the local database only under the operator's control (including WAL sidecars). Public demo remains memory-only.

### Optional real Mongo storage

```bash
docker compose up -d mongo
MONGODB_URI=mongodb://localhost:27017 npm start
TEST_MONGODB_URI=mongodb://localhost:27017 npm test
```

Local Compose binds only to loopback; not a production database configuration. The optional integration test creates and drops its own disposable database. If a Mongo URI is configured, connection failure stops startup instead of silently falling back. TTL deletes expired documents asynchronously; logical expiry is enforced on every read/write. Never commit live URI or sensitive information.

## API

| Method | Route | Purpose |
|---|---|---|
| GET | /health | Service health and storage mode |
| GET | /api/config | Tools, dates, slots, borrower labels |
| POST | /api/workshop | Create a session; returns token |
| GET | /api/dashboard?day=YYYY-MM-DD | Matrix, bookings, metrics and history |
| POST | /api/bookings | Reserve or waitlist; requires tool/day/slot/borrower/requestId |
| PATCH | /api/bookings/:id | Change status using expectedStatus |
| POST | /api/maintenance | Block units for selected tool/day/slot |
| DELETE | /api/maintenance/:id | Restore capacity and promote eligible requests |
| POST | /api/reset | Reset only current workshop |

Pass `X-Workshop-Token` for dashboard and mutations. Maximum 8 KiB JSON per request, 200 reservations, 100 maintenance blocks, 500 retained events, 1000 active memory sessions. Input uses only predefined sample identifiers; no free-text data is persisted.

## Tests

Tests cover capacity invariants, duplicate/replay semantics, eligible FIFO promotion, conflict handling, maintenance, return behavior, stale transition handling, API validation, isolation, production asset serving and Mongo CAS behavior through a fake collection. Optional live Mongo test exercises concurrent reservations and persistence. A fake collection is not evidence of actual Mongo integration.

**Original live memory demo verification:** production build, 16 passing Node tests, 0 failures, 1 skipped real-Mongo test (no server), and npm audit reported 0 vulnerabilities. The desktop and 375px mobile browser smoke passed using a temporary packaged Chromium binary. Actual flow: full-slot waitlist, cancellation promotes oldest eligible request, checkout and return, maintenance block, waitlist and restoration, status filter and reset. No browser page errors or mobile horizontal overflow. Screenshots are from this actual test, not mockups. The deployed Render browser workflow was independently verified: full-slot request joined the waitlist, cancellation promoted the oldest eligible request, loan checkout/return succeeded, maintenance restoration promoted a waiting borrower, and reset restored the three seeded bookings.

SQLite upgrade (Jan 1): production build and 18 passing Node tests (1 optional real-Mongo test skipped), including actual HTTP server restart and isolation. The new SQLite browser smoke script is supplied for reproduction, but Chromium executable was unavailable during this upgrade, so visual verification of this branch is pending. The previous public demo remains unchanged.

Reproduce the original memory browser test after building:

```bash
npx playwright install chromium --only-shell
mkdir -p test-results
node scripts/ui-smoke.mjs
```

Optional CHROMIUM_PATH points to a compatible installed browser; CHROMIUM_ARGS can be a JSON argument array for that browser.

## Deployment and limitations

Single free Node web service: build `npm ci --omit=dev && npm run build`, start `npm start`, health path `/health`. Use no Mongo URI in the hosted workshop. Free-host starts may be slow and samples reset upon server restart. User-facing states are simulated, not real bookings. Production needs authentication and role-based authorization, equipment-safety inspections, per-item serials, time-zone handling, booking cutoffs, durable audits, monitoring and stakeholder approval. No environmental benefit, actual equipment availability or operational readiness is claimed.

## Source layout

- `server/domain.js` – original scheduling and capacity rules.
- `server/store.js` – isolated memory, SQLite and Mongo adapters.
- `server/app.js` / `server/index.js` – API, static hosting and shutdown.
- `src/main.jsx` / `src/style.css` – responsive React dashboard.
- `test/` – automated test suite.
