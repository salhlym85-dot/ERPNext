import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import pg from 'pg';
import {createPostgresRuntime} from './postgres-runtime.mjs';
const url=process.env.NEXT_TEST_DATABASE_URL;
assert.ok(url&&['localhost','127.0.0.1'].includes(new URL(url).hostname),'Disposable loopback PG only');
const space='bizmind_burst_'+randomBytes(6).toString('hex'),pool=new pg.Pool({connectionString:url,max:2}),env={};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let inAlarm=0,peak=0;
class Fixture {
 constructor(ctx){this.s=ctx.storage;this.db=this.s.db;this.db.exec('CREATE TABLE IF NOT EXISTS runs(n INTEGER PRIMARY KEY); CREATE TABLE IF NOT EXISTS target(name TEXT PRIMARY KEY)');}
 async fetch(r){
  const p=new URL(r.url).pathname;
  if(p==='/plan'){const {at,target}=await r.json();this.db.prepare('INSERT INTO target VALUES(?)').run(target);await this.s.setAlarm(at);}
  if(p==='/capture')this.db.exec('INSERT INTO runs DEFAULT VALUES');
  return Response.json({runs:this.db.prepare('SELECT COUNT(*) n FROM runs').get().n});
 }
 async alarm(){
  inAlarm++;peak=Math.max(peak,inAlarm);
  try{
   // Hold the workspace transaction while a second connection persists its
   // encrypted vault, as in the actual monthly backup handoff.
   await sleep(250);
   const target=this.db.prepare('SELECT name FROM target').get().name;
   const r=await env.WORKSPACE.getByName(target).fetch('https://fixture/capture');assert.equal(r.status,200);
   this.db.exec('INSERT INTO runs DEFAULT VALUES');
  }finally{inAlarm--;}
 }
}
async function make(){const runtime=await createPostgresRuntime({connectionString:url,space,classes:{workspace:Fixture},env,poolOptions:{connectionTimeoutMillis:1500}});env.WORKSPACE=runtime.namespace('workspace');return runtime;}
const obj=name=>env.WORKSPACE.getByName(name);
let app;
try{
 app=await make();
 const at=Date.now()+2500;
 for(let i=0;i<12;i++)await obj('workspace-'+i).fetch('https://fixture/plan',{method:'POST',body:JSON.stringify({at,target:'vault-'+i})});
 await app.close();app=null;await sleep(Math.max(0,at-Date.now()+100));
 app=await make();
 // An unrelated user must remain able to transact during the overdue burst.
 await sleep(100);
 const user=await obj('interactive').fetch('https://fixture/capture');assert.equal(user.status,200);
 const deadline=Date.now()+10000;let pending;
 do{pending=Number((await pool.query('SELECT count(*) AS n FROM next_runtime_object WHERE space=$1 AND alarm_due IS NOT NULL',[space])).rows[0].n);if(pending)await sleep(100);}while(pending&&Date.now()<deadline);
 assert.equal(pending,0,'All 12 overdue backups must finish without exhausting nested database connections');
 assert.ok(peak<=2,'Nested alarms must be bounded; observed '+peak);
 for(let i=0;i<12;i++)for(const name of ['workspace-'+i,'vault-'+i]){
  const r=await obj(name).fetch('https://fixture/read');assert.equal((await r.json()).runs,1,name);
 }
 console.log('12 overdue nested captures exactly once; interactive request succeeded; alarm concurrency peak',peak);
}finally{await app?.close();await pool.end();}
