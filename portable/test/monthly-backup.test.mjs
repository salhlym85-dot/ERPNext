import test from 'node:test';import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {createRecoveryKeyFile,readRecoveryKeyFile,encryptMonthlyArchive,decryptMonthlyArchive,answerBackupChallenge,digest} from '../app/web/monthly-backup-crypto.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueInvoice,workspaceStreamExport} from '../app/workspace.mjs';import {streamSnapshotRange} from '../app/archive-stream-snapshot.mjs';import {encodeArchiveFrames,workspaceArchiveFrames,STREAM_REPLAY_LIMIT} from '../app/web/archive-stream-file.mjs';
import {configureMonthlyBackup,createBackupChallenge,backupPlan,nextMonthlyTime,runMonthlyBackup,storeVaultArtifact,vaultHistory,readVaultArtifact,VAULT_BUDGET} from '../app/monthly-backup-engine.mjs';
const tenant='WS-11111111-1111-4111-8111-111111111111',a={tenant,role:'owner',login:'owner'},pass='synthetic-recovery-password-123';
const now=Date.parse('2027-01-15T12:00:00Z'),due=Date.parse('2027-02-01T00:00:00+03:00');
test('monthly backup uses a public key only, exact ciphertext, retry, date and safe recovery',async()=>{
 const source=nodeStore(),vault=nodeStore();try{
 const file=await createRecoveryKeyFile(pass),k=await readRecoveryKeyFile(file,pass),key=JSON.parse(file);assert.equal(k.keyId,key.keyId);assert.equal(JSON.stringify(k).includes('PRIVATE'),false);
 await assert.rejects(()=>readRecoveryKeyFile(file,'wrong-password-123456789'));
 const params={expectedRevision:0,spki:k.spki,keyId:k.keyId},challenge=await createBackupChallenge(source,a,params,now),cfg={requestId:'enable',...params,enabled:true,challengeId:challenge.challengeId,proof:await answerBackupChallenge(k.key,challenge.encrypted)};
 await assert.rejects(()=>configureMonthlyBackup(source,a,{...cfg,proof:'0'.repeat(64)},now),/Invalid backup key proof/);
 assert.equal((await configureMonthlyBackup(source,a,cfg,now)).revision,1);
 assert.equal((await configureMonthlyBackup(source,a,cfg,now)).replayed,true);assert.equal(nextMonthlyTime(source,tenant,now),due);
 await assert.rejects(()=>configureMonthlyBackup(source,{...a,role:'sales'},cfg,now),/Permission/);
 const payload={format:'NEXT-workspace-export-v1',schemaVersion:59,data:{test:'مرحبًا',balance:0}},text=JSON.stringify({payload,sha256:await digest(JSON.stringify(payload))});
 const meta={tenant,slot:'2027-01',capturedAt:new Date(due).toISOString(),keyId:k.keyId},enc=await encryptMonthlyArchive(text,k.spki,meta);
 assert.equal(await decryptMonthlyArchive(enc,file,pass),text);assert.ok(!enc.includes('مرحبًا'));const tamper=JSON.parse(enc);tamper.meta.slot='2027-02';await assert.rejects(()=>decryptMonthlyArchive(JSON.stringify(tamper),file,pass));
 const v={history:async()=>vaultHistory(vault,tenant),store:async raw=>storeVaultArtifact(vault,tenant,raw)};
 assert.equal((await runMonthlyBackup(source,tenant,v,async()=>text,now)).state,'NotDue');
 const failed=await runMonthlyBackup(source,tenant,{...v,store:async()=>{throw Error('network');}},async()=>text,due);assert.equal(failed.state,'Failed');assert.equal(nextMonthlyTime(source,tenant,due),due+30*60000);
 assert.equal((await runMonthlyBackup(source,tenant,v,async()=>text,due+1000)).state,'RetryPending');
 const captured=await runMonthlyBackup(source,tenant,v,async()=>text,due+30*60000);assert.equal(captured.state,'Stored');assert.equal(captured.slot,'2027-01');
 const raw=await readVaultArtifact(vault,tenant,'2027-01');assert.equal(await digest(raw),captured.artifact.sha);assert.equal(await decryptMonthlyArchive(raw,file,pass),text);
 assert.equal((await runMonthlyBackup(source,tenant,v,async()=>{throw Error('must not export again');},due+3600000)).replayed,true);
 assert.equal(vaultHistory(vault,tenant).artifacts.length,1);assert.throws(()=>vaultHistory(vault,'WS-22222222-2222-4222-8222-222222222222'),/Permission/);assert.throws(()=>vault.run("DELETE FROM backup_vault_chunk"),/Immutable/);
 const plan=backupPlan(source,a,due);assert.equal(plan.status[0].state,'Stored');assert.equal(plan.nextMonthlyDue,'2027-02-28T21:00:00.000Z');
 assert.ok(!JSON.stringify(source.rows('SELECT * FROM w_monthly_backup_config')).includes(key.data));
 await configureMonthlyBackup(source,a,{requestId:'pause',expectedRevision:1,enabled:false,spki:k.spki,keyId:k.keyId},due);assert.equal(nextMonthlyTime(source,tenant,due),null);assert.equal(vaultHistory(vault,tenant).artifacts.length,1);
 }finally{source.close();vault.close();}
});

test('vault keeps twelve full-size copies of ordinary books after compression, and the staging headroom stays safe',async()=>{
 // Varied names, amounts and random request ids, so the ratio is not that of repeated rows.
 const db=nodeStore(),date='2026-12-31',rnd=n=>crypto.getRandomValues(new Uint32Array(1))[0]%n;try{
 initializeWorkspace(db);saveCompany(db,a,{name:'Test',legalName:'شركة الاختبار',vat:'',city:'',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});
 for(let i=0;i<40;i++){saveParty(db,a,{code:'C'+i,name:'عميل '+crypto.randomUUID().slice(0,12),kind:'Customer',vat:'',city:'الرياض'});saveItem(db,a,{code:'S'+i,name:'خدمة '+crypto.randomUUID().slice(0,12),stock:false,wholeUnit:false,warehouse:''});}
 for(let i=0;i<300;i++)issueInvoice(db,a,{requestId:crypto.randomUUID(),kind:'Sales Invoice',date:'2026-'+String(1+rnd(12)).padStart(2,'0')+'-'+String(1+rnd(28)).padStart(2,'0'),party:'C'+rnd(40),discount:'0',included:false,lines:Array.from({length:1+rnd(4)},()=>({item:'S'+rnd(40),quantity:String(1+rnd(9)),unitPrice:String(1+rnd(900))+'.'+String(rnd(100)).padStart(2,'0')}))});
 const shot=workspaceStreamExport(db,a);async function* source(){for(let at=0;at!==null;){const r=streamSnapshotRange(db,a,shot.id,at);yield r.bytes;at=r.next;}}
 let stored=0;for await(const line of encodeArchiveFrames(workspaceArchiveFrames(shot.manifest,source(),pass)))stored+=line.length;
 const perByte=stored/shot.manifest.bytes,full=STREAM_REPLAY_LIMIT*perByte;assert.ok(12*full<=VAULT_BUDGET,'stored share '+perByte.toFixed(3));
 // A copy that does not compress at all must still fit beside a full vault below the 1 GB object limit.
 assert.ok(VAULT_BUDGET+Math.ceil((STREAM_REPLAY_LIMIT+65536)*4/3)+1024*1024<1e9,'staging headroom');
 }finally{db.close();}});
