import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import pg from 'pg';
import {nativeVaultFactory,NATIVE_VAULT_BUDGET} from './postgres-vault.mjs';
import {startDemoServer} from './server.mjs';
import {createPostgresRuntime} from './postgres-runtime.mjs';
import {worker} from './load-worker.mjs';
import {registerWorkspace,initializeDirectoryProtection} from '../app/directory.mjs';
import {durableStore} from '../src/do-store.mjs';
import {createBackupChallenge,configureMonthlyBackup,scheduleWorkspaceAlarm,backupVaultName} from '../app/monthly-backup-engine.mjs';
import {createRecoveryKeyFile,readRecoveryKeyFile,answerBackupChallenge,encryptMonthlyArchive,decryptMonthlyArchive} from '../app/web/monthly-backup-crypto.mjs';
import {verifyMonthlyStreamCipher,monthlyArchiveFrames,encodeArchiveFrames} from '../app/web/archive-stream-file.mjs';
import {uploadStreamArchive} from '../app/web/archive-stream-client.mjs';
const url=process.env.NEXT_TEST_DATABASE_URL;assert.ok(url&&['localhost','127.0.0.1'].includes(new URL(url).hostname),'Disposable loopback PG only');
const key=randomBytes(32).toString('hex'),space='bizmind_monthly_'+randomBytes(6).toString('hex');
const cfg={NEXT_RENDER_DEMO_ONLY:'1',NEXT_DEVELOPER_KEY:key,PORT:'18081',NEXT_PUBLIC_ORIGIN:'http://127.0.0.1:18081',DATABASE_URL:url,NEXT_DB_NAMESPACE:space};
const pool=new pg.Pool({connectionString:url,max:4});
const hash=b=>createHash('sha256').update(b).digest('hex');
class FixtureDirectory extends worker.WorkspaceDirectory{async fetch(r){if(r.url!=='https://fixture/seed')return super.fetch(r);const db=durableStore(this.ctx.storage);initializeDirectoryProtection(db);return Response.json(await registerWorkspace(db,await r.json()));}}
class FixtureWorkspace extends worker.OperationalWorkspace{async fetch(r){if(!['https://fixture/challenge','https://fixture/configure'].includes(r.url))return super.fetch(r);const {actor,input,at}=await r.json(),db=durableStore(this.ctx.storage);if(r.url.endsWith('/challenge'))return Response.json(await createBackupChallenge(db,actor,input,at));await configureMonthlyBackup(db,actor,input,at);return Response.json({alarm:await scheduleWorkspaceAlarm(db,this.ctx.storage,actor.tenant)});}}
let fixture,app,old,second,oldDirect;const env={NEXT_RUNTIME_ARCHIVE_BUDGET:20*1024*1024,NEXT_RUNTIME_VAULT_BUDGET:28*1024*1024};const freshFixture=async()=>{const f=await createPostgresRuntime({connectionString:url,space,classes:{directory:FixtureDirectory,workspace:FixtureWorkspace},env});env.DIRECTORY=f.namespace('directory');env.WORKSPACE=f.namespace('workspace');return f;};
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
 const smallRaw=await (await req('export',undefined,c)).text();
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
 // The legacy image holds the first monthly artifact unchanged. Start a
 // second replica in controlled native mode; the older replica is retained
 // only in this disposable fixture to prove the database write fence.
 old=app;
 const oldEnv={};oldDirect=await createPostgresRuntime({connectionString:url,space,classes:{workspace:worker.OperationalWorkspace},env:oldEnv});oldEnv.WORKSPACE=oldDirect.namespace('workspace');
 const oldSlot='1999-12',oldSmall=await encryptMonthlyArchive(smallRaw,k.spki,{tenant:owner.tenant,slot:oldSlot,capturedAt:new Date().toISOString(),keyId:k.keyId});
 const oldResponse=await oldEnv.WORKSPACE.getByName(backupVaultName(owner.tenant)).fetch('https://internal/backup-vault-store',{method:'POST',headers:{'X-NEXT-Backup-Tenant':owner.tenant,'Content-Type':'application/json'},body:oldSmall});assert.equal(oldResponse.status,200);const oldV1=await oldResponse.json();
 app=await startDemoServer({...cfg,PORT:'18082',NEXT_PUBLIC_ORIGIN:'http://127.0.0.1:18082',NEXT_RENDER_NATIVE_VAULT:'1'});
 const pre=await data('backup-history',undefined,c);assert.equal(pre.artifacts.length,2);assert.equal(pre.artifacts.find(r=>r.slot===monthly.slot).sha,monthly.sha);assert.equal(pre.artifacts.find(r=>r.slot===oldSlot).sha,oldV1.sha);assert.equal(await (await req('backup-download?slot='+oldSlot,undefined,c)).text(),oldSmall);assert.equal(pre.budgetBytes,NATIVE_VAULT_BUDGET);
 const baseline=await data('backup-run',{},c);assert.equal(baseline.state,'Stored');assert.equal(baseline.artifact.format,'v2');assert.notEqual(baseline.artifact.slot,monthly.slot);
 const dual=await data('backup-history',undefined,c);assert.equal(dual.artifacts.length,3);assert.ok(dual.usedBytes>28*1024*1024);console.log('native baseline plus legacy retained',dual.usedBytes);
 const oldPage=(await pool.query("SELECT generation,image_hash,byte_length FROM next_runtime_object WHERE space=$1 AND kind='workspace' AND object_id=$2",[space,hash('workspace\0'+backupVaultName(owner.tenant))])).rows[0];
 // Build internal legacy call from a fixture runtime that is already active
 // in the current code; a real SQL transaction tests the old writer fence.
 const v1meta={tenant:owner.tenant,slot:'2000-01',capturedAt:new Date().toISOString(),keyId:k.keyId};
 const small=await encryptMonthlyArchive(smallRaw,k.spki,v1meta);
 await assert.rejects(oldEnv.WORKSPACE.getByName(backupVaultName(owner.tenant)).fetch('https://internal/backup-vault-store',{method:'POST',headers:{'X-NEXT-Backup-Tenant':owner.tenant,'Content-Type':'application/json'},body:small}),/Legacy backup vault is read-only/);
 await oldDirect.close();oldDirect=null;
 await assert.rejects(pool.query("UPDATE next_runtime_page SET data=data WHERE space=$1 AND kind='workspace' AND object_id=$2 AND page_no=0",[space,hash('workspace\0'+backupVaultName(owner.tenant))]),/Legacy backup vault is read-only/);
 const oldReq=await fetch(old.origin+'/api/backup-run',{method:'POST',headers:{Cookie:c,Origin:old.origin,'Content-Type':'application/json'},body:'{}'});assert.equal(oldReq.status,200);assert.equal((await oldReq.json()).state,'Failed');
 assert.deepEqual((await pool.query("SELECT generation,image_hash,byte_length FROM next_runtime_object WHERE space=$1 AND kind='workspace' AND object_id=$2",[space,hash('workspace\0'+backupVaultName(owner.tenant))])).rows[0],oldPage);
 console.log('legacy writer refused; exact old vault image unchanged');
 // Native-only code also refuses to reopen a fenced namespace with mode off.
 await assert.rejects(startDemoServer({...cfg,PORT:'18083',NEXT_PUBLIC_ORIGIN:'http://127.0.0.1:18083'}),/Native backup vault is active/);
 await old.close();old=null;
 // Direct private binding for additional historical slots. No public API is
 // added to accept arbitrary slots/metadata.
 const legacyEnv={},native=await createPostgresRuntime({connectionString:url,space,classes:{workspace:worker.OperationalWorkspace},env:legacyEnv,nativeVault:true,poolOptions:{application_name:'bizmind-native-crash-test'}});
 second=native;legacyEnv.WORKSPACE=native.namespace('workspace');
 const stub2=legacyEnv.WORKSPACE.getByName(backupVaultName(owner.tenant)),legacyCall=async(p,b)=>{const r=await stub2.fetch('https://internal/backup-vault-'+p,{method:'POST',headers:{'X-NEXT-Backup-Tenant':owner.tenant,'Content-Type':'application/json'},...(b===undefined?{}:{body:b})});assert.ok(r.ok||p==='download'&&r.status===404);return r;};
 const legacy={history:async()=>await (await legacyCall('history')).json(),download:slot=>legacyCall('download',JSON.stringify({slot}))};
 const vault=legacyEnv.NEXT_NATIVE_VAULT(owner.tenant,legacy);
 const v1=await vault.store(small);assert.equal(v1.format,'v1');assert.equal(await decryptMonthlyArchive(await (await vault.download(v1.slot)).text(),file,pass),smallRaw);
 // Actual business snapshot as the source of a third large encrypted
 // monthly capture. Both writers have independent encryptors, exactly one
 // wins the historical slot and the other returns the committed receipt.
 const thirdSnap=await data('stream-export-begin',{},c);
 async function* source(){let offset=0;while(offset!==null){const r=await req('stream-export-range',{id:thirdSnap.id,offset},c);assert.equal(r.status,200);yield new Uint8Array(await r.arrayBuffer());const next=r.headers.get('X-NEXT-Snapshot-Next');offset=next==='end'?null:Number(next);}}
 const meta=slot=>({tenant:owner.tenant,slot,capturedAt:new Date().toISOString(),keyId:k.keyId});
 function frames(slot,truncate=false){const it=encodeArchiveFrames(monthlyArchiveFrames(thirdSnap.manifest,source(),k.spki,meta(slot)))[Symbol.asyncIterator]();let n=0;return new ReadableStream({async pull(ctrl){try{if(truncate&&n++===2){ctrl.close();await it.return();return;}const q=await it.next();if(q.done)ctrl.close();else ctrl.enqueue(q.value);}catch(e){ctrl.error(e);}},async cancel(){await it.return?.();}});}
 await assert.rejects(vault.storeStream(frames('2000-02',true)),/Incomplete backup stream/);
 assert.equal((await pool.query('SELECT count(*)::int n FROM next_native_vault_chunk WHERE space=$1 AND tenant=$2 AND slot=$3',[space,owner.tenant,'2000-02'])).rows[0].n,0);
 // Interrupt a real in-flight native PostgreSQL transaction after a
 // chunk has been written, while the producer is paused. It must not crash
 // the Node process, leave any partial chunks or consume the slot.
 let resume,paused;const waiting=new Promise(r=>{paused=r;}),hold=new Promise(r=>{resume=r;});
 const interruptedReader=frames('2000-04').getReader();let seen=0;
 const interrupted=new ReadableStream({async pull(controller){if(seen++===2){paused();await hold;}const n=await interruptedReader.read();if(n.done)controller.close();else controller.enqueue(n.value);},async cancel(){await interruptedReader.cancel();}});
 const crash=vault.storeStream(interrupted);const crashOutcome=crash.then(()=>null,e=>e);
 await waiting;let backend=null;const end=Date.now()+5000;
 do{backend=(await pool.query("SELECT pid FROM pg_stat_activity WHERE application_name='bizmind-native-crash-test' AND state='idle in transaction' AND query LIKE 'INSERT INTO next_native_vault_chunk%' LIMIT 1")).rows[0];if(!backend)await new Promise(r=>setTimeout(r,25));}while(!backend&&Date.now()<end);
 try{assert.ok(backend,'Native transaction did not reach persisted chunk write');assert.equal((await pool.query('SELECT pg_terminate_backend($1) ok',[backend.pid])).rows[0].ok,true);}finally{resume();}
 assert.ok(await crashOutcome,'Interrupted capture must reject');
 assert.equal((await pool.query('SELECT count(*)::int n FROM next_native_vault_chunk WHERE space=$1 AND tenant=$2 AND slot=$3',[space,owner.tenant,'2000-04'])).rows[0].n,0);
 console.log('actual interrupted native connection rolled back every staged chunk');
 const vault2=nativeVaultFactory({pool,space,legacyObjectId:name=>hash('workspace\0'+name)})(owner.tenant,legacy);
 const [one,two]=await Promise.all([vault.storeStream(frames('2000-02')),vault2.storeStream(frames('2000-02'))]);assert.equal(one.sha,two.sha);assert.equal(Number(one.replayed)+Number(two.replayed),1);
 await data('stream-export-abort',{id:thirdSnap.id},c);
 const history=await data('backup-history',undefined,c);assert.equal(history.artifacts.length,5);assert.ok(history.usedBytes>50*1024*1024);assert.equal(history.artifacts.find(x=>x.slot===monthly.slot).sha,monthly.sha);
 assert.equal((await pool.query('SELECT count(*)::int n FROM next_native_vault_artifact WHERE space=$1 AND tenant=$2',[space,owner.tenant])).rows[0].n,3);
 // Immutable committed chunks cannot be modified, removed or appended.
 for(const q of ['UPDATE next_native_vault_chunk SET data=data','DELETE FROM next_native_vault_chunk'])await assert.rejects(pool.query(q+' WHERE space=$1 AND tenant=$2 AND slot=$3 AND part=0',[space,owner.tenant,one.slot]),/Immutable native backup vault/);
 await assert.rejects(pool.query('INSERT INTO next_native_vault_chunk VALUES($1,$2,$3,$4,$5)',[space,owner.tenant,one.slot,one.parts,'x']),/Cannot append/);
 const bounded=nativeVaultFactory({pool,space,legacyObjectId:name=>hash('workspace\0'+name),budget:history.usedBytes-1})(owner.tenant,legacy);
 const newSmall=await encryptMonthlyArchive(smallRaw,k.spki,meta('2000-03'));await assert.rejects(bounded.store(newSmall),/Backup vault capacity reached/);
 assert.equal((await data('backup-history',undefined,c)).artifacts.length,5);
 console.log('three large encrypted artifacts plus two v1 retained',history.usedBytes,'bytes; incomplete rollback, immutable append guard, replay and capacity verified');
 const nativePath='backup-download?slot='+one.slot;
 const download=await req(nativePath,undefined,c);assert.equal(download.status,200);const nativeBlob=await download.blob();assert.equal(await verifyMonthlyStreamCipher(nativeBlob,{...one,tenant:owner.tenant}),true);
 assert.equal((await req(nativePath,undefined,foreign.cookie)).status,404);
 // Cancel and re-read native stream. Restart with the same flag; legacy and
 // native bytes must remain exactly the same.
 const cancel=await req(nativePath,undefined,c),reader2=cancel.body.getReader();assert.equal((await reader2.read()).done,false);await reader2.cancel();
 await second.close();second=null;await app.close();app=null;
 app=await startDemoServer({...cfg,NEXT_RENDER_NATIVE_VAULT:'1'});
 const rr=await req(path,undefined,c);assert.equal(rr.status,200);assert.equal(hash(Buffer.from(await rr.arrayBuffer())),hash(Buffer.from(await blob.arrayBuffer())));
 const nn=await req(nativePath,undefined,c);assert.equal(nn.status,200);const restartBlob=await nn.blob();assert.equal(hash(Buffer.from(await restartBlob.arrayBuffer())),hash(Buffer.from(await nativeBlob.arrayBuffer())));
 assert.equal(await (await req('backup-download?slot='+oldSlot,undefined,c)).text(),oldSmall);
 // Deliberate corruption in an isolated FOREIGN fixture, never business
 // data: a forged persisted digest is rejected before file delivery.
 await data('backup-history',undefined,foreign.cookie);
 const badSlot='1999-11',badClient=await pool.connect();
 try{await badClient.query('BEGIN');await badClient.query('INSERT INTO next_native_vault_chunk VALUES($1,$2,$3,0,$4)',[space,foreign.tenant,badSlot,'x']);await badClient.query("INSERT INTO next_native_vault_artifact VALUES($1,$2,$3,$4,$5,1,$6,1,'v1',NULL)",[space,foreign.tenant,badSlot,k.keyId,new Date().toISOString(),'0'.repeat(64)]);await badClient.query('COMMIT');}catch(e){await badClient.query('ROLLBACK');throw e;}finally{badClient.release();}
 const bad=await req('backup-download?slot='+badSlot,undefined,foreign.cookie);assert.notEqual(bad.status,200);assert.equal((await req('backup-download?slot='+badSlot,undefined,c)).status,404);
 console.log('native and both legacy formats exact after restart; corrupted ciphertext refused');
 const restored=await uploadStreamArchive(restartBlob,'monthly',file,pass,(p,v)=>data(p,v,recover.cookie),(n,total,phase)=>{if(phase)console.log('restore',phase,n,total);});assert.equal(restored.result.restored,1);
 const state=await data('state',undefined,recover.cookie);assert.equal(state.documents.length,1);assert.equal(state.documents[0].calculation.totalMinor,11500);assert.equal(state.ledger.reduce((n,l)=>n+l.debit-l.credit,0),0);
 for(const doc of docs){const f=await req('commercial-evidence-download?id='+doc.id,undefined,recover.cookie);assert.equal(f.status,200);assert.equal(hash(Buffer.from(await f.arrayBuffer())),doc.sha);}
 console.log('PG NATIVE VAULT PASS: retained legacy, actual monthly archive, bounded immutable native chunks, concurrent replay, failed stream, restart and exact restored attachments and ledger');
}finally{await fixture?.close();await oldDirect?.close();await second?.close();await app?.close();await old?.close();await pool.end();}
