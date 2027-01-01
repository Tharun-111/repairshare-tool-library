import {test} from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {randomUUID} from 'node:crypto';
import {SqliteStore,createStore} from '../server/store.js';import {reserve,dates} from '../server/domain.js';
test('SQLite survives reopen, isolates sessions, transactions and token hashes',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'repairshare-'));const path=join(dir,'workshops.sqlite');let a,b;
 try {
  a=await createStore('',path);assert.equal(a.mode,'sqlite');
  const t=await a.create(),other=await a.create(),key={tool:'T05',day:dates()[0],slot:0};
  b=await SqliteStore.open(path);
  await Promise.all([a.mutate(t,s=>reserve(s,{...key,borrower:'Workshop A',requestId:randomUUID()})),b.mutate(t,s=>reserve(s,{...key,borrower:'Workshop B',requestId:randomUUID()}))]);
  const before=await a.read(t);assert.deepEqual(before.bookings.filter(x=>x.tool==='T05').map(x=>x.status).sort(),['confirmed','waitlisted']);
  assert.notEqual(a.db.prepare('SELECT id FROM workshops LIMIT 1').get().id,t);
  await assert.rejects(a.mutate(t,s=>{s.bookings=[];throw Error('rollback')}),/rollback/);
  assert.deepEqual(await b.read(t),before);
  await a.close();a=null;await b.close();b=null;
  a=await SqliteStore.open(path);assert.deepEqual(await a.read(t),before);assert.equal((await a.read(other)).bookings.length,3);
  a.db.prepare('UPDATE workshops SET expires_at=0').run();
  await assert.rejects(a.read(t),{status:401});await assert.rejects(a.mutate(t,()=>{}),{status:401});
  await a.create();assert.equal(a.db.prepare('SELECT count(*) AS n FROM workshops').get().n,1);
  await assert.rejects(createStore('mongodb://unused',path),/Choose only one/);
 }finally{await a?.close();await b?.close();await rm(dir,{recursive:true,force:true});}
});
test('HTTP production entry point retains booking after server restart',async()=>{
 const {createApp}=await import('../server/app.js');const dir=await mkdtemp(join(tmpdir(),'repairshare-api-'));let store,server,base;
 async function start(){store=await SqliteStore.open(join(dir,'web.sqlite'));server=createApp(store).listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base='http://127.0.0.1:'+server.address().port;}
 async function stop(){if(server){await new Promise(r=>server.close(r));server=null;}if(store){await store.close();store=null;}}
 async function call(route,method='GET',token,body){const r=await fetch(base+route,{method,headers:{...(token?{'X-Workshop-Token':token}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json()};}
 try{await start();const html=await (await fetch(base)).text();assert.match(html,/\/assets\/index/);
 assert.equal((await call('/health')).data.storage,'sqlite');assert.equal((await call('/api/config')).data.mode,'sqlite');
 const t=(await call('/api/workshop','POST')).data.token;
 const req={tool:'T05',day:dates()[0],slot:0,borrower:'Workshop A',requestId:randomUUID()};
 const placed=await call('/api/bookings','POST',t,req);assert.equal(placed.status,201);
 await stop();await start();
 const d=await call('/api/dashboard','GET',t);assert.ok(d.data.bookings.some(x=>x.id===placed.data.booking.id));
 assert.equal((await call('/api/bookings','POST',t,req)).status,200);
 const other=(await call('/api/workshop','POST')).data.token;assert.equal((await call('/api/dashboard','GET',other)).data.bookings.length,3);
 }finally{await stop();await rm(dir,{recursive:true,force:true});}
});
