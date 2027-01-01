import { createHash,randomBytes } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { initial,DomainError } from './domain.js';
const ttl=60*60*1000;
const digest=token=>createHash('sha256').update(token).digest('hex');
const keyOf=token=>{if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))throw new DomainError('Create a workshop session first.',401);return digest(token);};
const fresh=()=>({state:initial(),version:0,expiresAt:new Date(Date.now()+ttl)});
export class MemoryStore {
  constructor(){this.docs=new Map();this.mode='memory';}
  async create(){for(const [k,d] of this.docs)if(d.expiresAt<=new Date())this.docs.delete(k);if(this.docs.size>=1000)throw new DomainError('Demo capacity reached. Try again later.',503);const token=randomBytes(32).toString('hex');this.docs.set(digest(token),fresh());return token;}
  async read(token){const doc=this.docs.get(keyOf(token));if(!doc||doc.expiresAt<=new Date())throw new DomainError('Workshop expired. Create a new one.',401);return structuredClone(doc.state);}
  async mutate(token,fn){const k=keyOf(token);const doc=this.docs.get(k);if(!doc||doc.expiresAt<=new Date())throw new DomainError('Workshop expired. Create a new one.',401);const state=structuredClone(doc.state);const result=fn(state);this.docs.set(k,{...doc,state,version:doc.version+1});return result;}
  async close(){}
}
export class MongoStore {
  constructor(collection,client=null){this.collection=collection;this.client=client;this.mode='mongo';}
  async init(){await this.collection.createIndex({expiresAt:1},{expireAfterSeconds:0});}
  async create(){const token=randomBytes(32).toString('hex');await this.collection.insertOne({_id:digest(token),...fresh()});return token;}
  async lookup(token){const id=keyOf(token);const doc=await this.collection.findOne({_id:id,expiresAt:{$gt:new Date()}});if(!doc)throw new DomainError('Workshop expired. Create a new one.',401);return doc;}
  async read(token){return (await this.lookup(token)).state;}
  async mutate(token,fn){for(let n=0;n<5;n++){const doc=await this.lookup(token);const state=structuredClone(doc.state);const result=fn(state);const r=await this.collection.updateOne({_id:doc._id,version:doc.version,expiresAt:{$gt:new Date()}},{$set:{state},$inc:{version:1}});if(r.modifiedCount===1)return result;}throw new DomainError('Concurrent update. Retry shortly.',409);}
  async close(){await this.client?.close();}
}
// Optional local persistent sample storage. A transaction serializes each
// read/validate/write operation, including independent process connections.
export class SqliteStore {
  constructor(db){this.db=db;this.mode='sqlite';}
  static async open(filename){
    const {DatabaseSync}=await import('node:sqlite');
    const db=new DatabaseSync(filename);
    try{
      db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS workshops (id TEXT PRIMARY KEY, state TEXT NOT NULL, expires_at INTEGER NOT NULL); CREATE INDEX IF NOT EXISTS expiry ON workshops(expires_at)');
      return new SqliteStore(db);
    }catch(e){db.close();throw e;}
  }
  transaction(fn){
    this.db.exec('BEGIN IMMEDIATE');
    try{const result=fn();this.db.exec('COMMIT');return result;}
    catch(e){this.db.exec('ROLLBACK');throw e;}
  }
  async create(){return this.transaction(()=>{
    const now=Date.now();this.db.prepare('DELETE FROM workshops WHERE expires_at<=?').run(now);
    if(this.db.prepare('SELECT count(*) AS n FROM workshops').get().n>=1000)throw new DomainError('Demo capacity reached. Try again later.',503);
    const token=randomBytes(32).toString('hex');
    this.db.prepare('INSERT INTO workshops VALUES(?,?,?)').run(digest(token),JSON.stringify(initial(now)),now+ttl);
    return token;
  });}
  lookup(token){const id=keyOf(token);const row=this.db.prepare('SELECT state FROM workshops WHERE id=? AND expires_at>?').get(id,Date.now());if(!row)throw new DomainError('Workshop expired. Create a new one.',401);return {id,state:JSON.parse(row.state)};}
  async read(token){return this.lookup(token).state;}
  async mutate(token,fn){return this.transaction(()=>{
    const {id,state}=this.lookup(token);const result=fn(state);
    if(this.db.prepare('UPDATE workshops SET state=? WHERE id=? AND expires_at>?').run(JSON.stringify(state),id,Date.now()).changes!==1)throw new DomainError('Workshop expired. Create a new one.',401);
    return result;
  });}
  async close(){this.db.close();}
}
export async function createStore(uri=process.env.MONGODB_URI,sqlitePath=process.env.REPAIRSHARE_SQLITE_PATH){if(uri&&sqlitePath)throw new Error('Choose only one persistent store.');if(sqlitePath)return SqliteStore.open(sqlitePath);if(!uri)return new MemoryStore();const client=new MongoClient(uri,{serverSelectionTimeoutMS:5000});try{await client.connect();const store=new MongoStore(client.db(process.env.MONGODB_DB||'repairshare').collection('workshops'),client);await store.init();return store;}catch(e){await client.close();throw e;}}
