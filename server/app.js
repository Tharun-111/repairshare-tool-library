import express from 'express';import path from 'node:path';import {fileURLToPath} from 'node:url';
import {tools,borrowers,slots,dates,initial,view,reserve,transition,addMaintenance,removeMaintenance,DomainError} from './domain.js';
const dist=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../dist');
export function createApp(store){const app=express();app.disable('x-powered-by');app.use((req,res,next)=>{res.set({'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'"});next();});
 app.use('/api',(req,res,next)=>{res.set('Cache-Control','no-store');next();});app.use('/api',express.json({limit:'8kb'}));const token=req=>req.get('x-workshop-token');const limit=new Map();
 app.get('/health',(req,res)=>res.json({ok:true,mode:'synthetic-demo',storage:store.mode}));
 app.get('/api/config',(req,res)=>res.json({tools,borrowers,slots,dates:dates(),mode:store.mode}));
 app.post('/api/workshop',async(req,res)=>{const now=Date.now();for(const [k,v] of limit)if(now-v.start>60000)limit.delete(k);let v=limit.get(req.ip)||{start:now,count:0};if(++v.count>20)throw new DomainError('Too many sessions. Try later.',429);limit.set(req.ip,v);res.status(201).json({token:await store.create(),expiresIn:3600,mode:store.mode});});
 app.get('/api/dashboard',async(req,res)=>res.json(view(await store.read(token(req)),req.query.day||dates()[0])));
 app.post('/api/bookings',async(req,res)=>{const d=await store.mutate(token(req),s=>reserve(s,req.body));res.status(d.replayed?200:201).json(d);});
 app.patch('/api/bookings/:id',async(req,res)=>res.json(await store.mutate(token(req),s=>transition(s,req.params.id,req.body))));
 app.post('/api/maintenance',async(req,res)=>res.status(201).json(await store.mutate(token(req),s=>addMaintenance(s,req.body))));
 app.delete('/api/maintenance/:id',async(req,res)=>res.json(await store.mutate(token(req),s=>removeMaintenance(s,req.params.id))));
 app.post('/api/reset',async(req,res)=>{await store.mutate(token(req),s=>Object.assign(s,initial()));res.json({ok:true});});
 app.use('/api',(req,res)=>res.status(404).json({error:'Unknown API endpoint.'}));app.use(express.static(dist));app.get('/',(req,res)=>res.sendFile(path.join(dist,'index.html')));
 app.use((err,req,res,next)=>{if(err instanceof DomainError)return res.status(err.status).json({error:err.message});if(err.type==='entity.too.large')return res.status(413).json({error:'Request too large.'});if(err.type==='entity.parse.failed')return res.status(400).json({error:'Invalid JSON.'});console.error('Request failed',err.name);res.status(500).json({error:'Unexpected server error.'});});return app;}
