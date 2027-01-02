import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {startDemoServer} from './server.mjs';
import {createPostgresRuntime} from './postgres-runtime.mjs';
import {worker} from './load-worker.mjs';
import {registerWorkspace,initializeDirectoryProtection} from '../app/directory.mjs';
import {durableStore} from '../src/do-store.mjs';
import {createBackupChallenge,configureMonthlyBackup,scheduleWorkspaceAlarm} from '../app/monthly-backup-engine.mjs';
import {createRecoveryKeyFile,readRecoveryKeyFile,answerBackupChallenge} from '../app/web/monthly-backup-crypto.mjs';
import {verifyMonthlyStreamCipher} from '../app/web/archive-stream-file.mjs';
import {uploadStreamArchive} from '../app/web/archive-stream-client.mjs';
const url=process.env.NEXT_TEST_DATABASE_URL;assert.ok(url&&['localhost','127.0.0.1'].includes(new URL(url).hostname),'Disposable loopback PG only');
const key=randomBytes(32).toString('hex'),space='bizmind_monthly_'+randomBytes(6).toString('hex');
const cfg={NEXT_RENDER_DEMO_ONLY:'1',NEXT_DEVELOPER_KEY:key,PORT:'18081',NEXT_PUBLIC_ORIGIN:'http://127.0.0.1:18081',DATABASE_URL:url,NEXT_DB_NAMESPACE:space};
const hash=b=>createHash('sha256').update(b).digest('hex');
class FixtureDirectory extends worker.WorkspaceDirectory{async fetch(r){if(r.url!=='https://fixture/seed')return super.fetch(r);const db=durableStore(this.ctx.storage);initializeDirectoryProtection(db);return Response.json(await registerWorkspace(db,await r.json()));}}
class FixtureWorkspace extends worker.OperationalWorkspace{async fetch(r){if(!['https://fixture/challenge','https://fixture/configure'].includes(r.url))return super.fetch(r);const {actor,input,at}=await r.json(),db=durableStore(this.ctx.storage);if(r.url.endsWith('/challenge'))return Response.json(await createBackupChallenge(db,actor,input,at));await configureMonthlyBackup(db,actor,input,at);return Response.json({alarm:await scheduleWorkspaceAlarm(db,this.ctx.storage,actor.tenant)});}}
let fixture,app;const env={NEXT_RUNTIME_ARCHIVE_BUDGET:20*1024*1024,NEXT_RUNTIME_VAULT_BUDGET:28*1024*1024};const freshFixture=async()=>{const f=await createPostgresRuntime({connectionString:url,space,classes:{directory:FixtureDirectory,workspace:FixtureWorkspace},env});env.DIRECTORY=f.namespace('directory');env.WORKSPACE=f.namespace('workspace');return f;};
try{
 fixture=await freshFixture();const users=[];for(const login of ['monthlyowner','monthlyforeign','monthlyrecover']){const r=await env.DIRECTORY.getByName('workspace-accounts-v1').fetch('https://fixture/seed',{method:'POST',body:JSON.stringify({login})});users.push({...await r.json(),login});}await fixture.close();fixture=null;
 app=await startDemoServer(cfg);
 const req=(p,v,c='')=>fetch(app.origin+'/api/'+p,{method:v===undefined?'GET':'POST',headers:{...(c?{Cookie:c}:{}),...(v===undefined?{}:{Origin:app.origin,'Content-Type':'application/json'})},...(v===undefined?{}:{body:JSON.stringify(v)})});
 const data=async(p,v,c)=>{const r=await req(p,v,c);if(!r.ok){const e=Error(p+' '+r.status+' '+await r.text());e.definitive=r.status<500;throw e;}return r.json();};
 for(const u of users){const r=await req('login',{login:u.login,key:u.key});assert.equal(r.status,200,await r.clone().text());u.cookie=r.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');}
 const [owner,foreign,recover]=users,c=owner.cookie,day=new Date(Date.now()+10800000).toISOString().slice(0,10),year=day.slice(0,4);
 await data('company',{name:'Backup',legalName:'شركة اختبار النسخ',vat:'',city:'Khobar',openFrom:year+'-01-01',openTo:year+'-12-31',taxRateBps:1500},c);
 await data('party',{code:'C',kind:'Customer',name:'عميل اختبار',vat:'',city:''},c);await data('item',{code:'I',name:'خدمة اختبار',stock:false,wholeUnit:false,warehouse:''},c);
 const order=(await data('trade',{requestId:'order',kind:'Sales Order',date:day,party:'C',lines:[{item:'I',quantity:'1',unitPrice:'100'}],discount:'0',included:false,original:null},c)).result.id;
 const docs=[];for(let i=0;i<3;i++){const bytes=randomBytes(4400*1024),sha=hash(bytes),r=await data('commercial-evidence-upload',{requestId:'proof-'+i,order,name:'sample-'+i+'.bin',data:bytes.toString('base64')},c);docs.push({id:r.result.id,sha});console.log('uploaded',i+1);}
 const denied=await req('commercial-evidence-upload',{requestId:'over-budget',order,name:'too-large.bin',data:randomBytes(2*1024*1024).toString('base64')},c);assert.equal(denied.status,409,await denied.clone().text());assert.match(await denied.text(),/archive capacity/);
 const invoice=(await data('trade-invoice',{requestId:'invoice',date:day,order,evidenceId:docs[0].id},c)).result;assert.equal(invoice.calculation.totalMinor,11500);
 const cap=await data('capacity',undefined,c);assert.equal(cap.streamRequired,true);assert.equal(cap.budgetBytes,20*1024*1024);assert.equal(cap.archiveMaxBytes,20*1024*1024);assert.equal(cap.warning,true);console.log('streamed snapshot bytes',cap.streamUsedBytes,'budget',cap.budgetBytes);
 const snapshot=await data('stream-export-begin',{},c);assert.equal(snapshot.manifest.bytes,cap.streamUsedBytes);const firstPart=await req('stream-export-range',{id:snapshot.id,offset:0},c);assert.equal(firstPart.status,200);assert.ok((await firstPart.arrayBuffer()).byteLength>0);await data('stream-export-abort',{id:snapshot.id},c);
 const tooBig=await req('stream-restore-begin',{job:crypto.randomUUID(),manifest:{...snapshot.manifest,bytes:20*1024*1024+1}},recover.cookie);assert.equal(tooBig.status,409);assert.equal((await data('stream-restore-active',{},recover.cookie)).stage,null);console.log('oversized import and attachment refused before writing');
 const pass='synthetic-monthly-password-2027',file=await createRecoveryKeyFile(pass),k=await readRecoveryKeyFile(file,pass),params={expectedRevision:0,keyId:k.keyId,spki:k.spki};
 // Historical clock only inside the test fixture; real scheduler runs after restart.
 await app.close();app=null;fixture=await freshFixture();const actor={tenant:owner.tenant,role:'owner',login:owner.login},at=Date.now()-40*86400000,stub=env.WORKSPACE.getByName(owner.tenant),call=async(p,input)=>{const r=await stub.fetch('https://fixture/'+p,{method:'POST',body:JSON.stringify({actor,input,at})});assert.equal(r.status,200,await r.clone().text());return r.json();};
 const challenge=await call('challenge',params),input={...params,requestId:'enable',enabled:true,challengeId:challenge.challengeId,proof:await answerBackupChallenge(k.key,challenge.encrypted)};const alarm=await call('configure',input);assert.ok(alarm.alarm<=Date.now()+3000);await fixture.close();fixture=null;
 app=await startDemoServer(cfg);let monthly;for(let i=0;i<90&&!monthly;i++){await new Promise(r=>setTimeout(r,1000));monthly=(await data('backup-history',undefined,c)).artifacts.find(x=>!x.slot.startsWith('baseline-'));}assert.ok(monthly,'Due alarm did not produce an artifact');assert.equal(monthly.format,'v2');assert.equal((await data('backup-history',undefined,c)).budgetBytes,28*1024*1024);console.log('monthly alarm stored',monthly.bytes,monthly.parts);
 // Cancel one stream, then request another; no cache may stay pinned.
 const path='backup-download?slot='+monthly.slot;const first=await req(path,undefined,c);assert.equal(first.status,200);const reader=first.body.getReader();assert.equal((await reader.read()).done,false);await reader.cancel();assert.equal((await data('backup-history',undefined,c)).artifacts.length,1);
 const r=await req(path,undefined,c);assert.equal(r.status,200);assert.equal(r.headers.get('Content-Type'),'application/x-ndjson');const blob=await r.blob();assert.equal(await verifyMonthlyStreamCipher(blob,{...monthly,tenant:owner.tenant}),true);console.log('cipher digest and bytes verified',blob.size);
 assert.equal((await req(path,undefined,foreign.cookie)).status,404);
 const full=await data('backup-run',{},c);assert.equal(full.state,'Failed');const history=await data('backup-history',undefined,c);assert.equal(history.artifacts.length,1);assert.equal(history.artifacts[0].sha,monthly.sha);console.log('vault capacity refused second copy; first immutable copy preserved');
 await app.close();app=null;app=await startDemoServer(cfg);const rr=await req(path,undefined,c);assert.equal(rr.status,200);const restarted=await rr.blob();assert.equal(hash(Buffer.from(await restarted.arrayBuffer())),hash(Buffer.from(await blob.arrayBuffer())));console.log('restart exact ciphertext');
 const restored=await uploadStreamArchive(blob,'monthly',file,pass,(p,v)=>data(p,v,recover.cookie),(n,total,phase)=>{if(phase)console.log('restore',phase,n,total);});assert.equal(restored.result.restored,1);
 const state=await data('state',undefined,recover.cookie);assert.equal(state.documents.length,1);assert.equal(state.documents[0].calculation.totalMinor,11500);assert.equal(state.ledger.reduce((n,l)=>n+l.debit-l.credit,0),0);
 for(const doc of docs){const f=await req('commercial-evidence-download?id='+doc.id,undefined,recover.cookie);assert.equal(f.status,200);assert.equal(hash(Buffer.from(await f.arrayBuffer())),doc.sha);}
 console.log('PG MONTHLY STREAM PASS: actual overdue scheduler, large ciphertext, cancellation, tenant isolation, restart and restored attachments and ledger');
}finally{await fixture?.close();await app?.close();}
