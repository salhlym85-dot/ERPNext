import test from 'node:test';import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {createRecoveryKeyFile,readRecoveryKeyFile,encryptMonthlyArchive,decryptMonthlyArchive,answerBackupChallenge,digest} from '../app/web/monthly-backup-crypto.mjs';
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

test('vault capacity retains at least twelve maximum-size encrypted v2 monthly slots with safe staging headroom',()=>{const maxEncrypted=Math.ceil((32*1024*1024+65536)*4/3)+1024*1024;assert.ok(12*maxEncrypted<=VAULT_BUDGET);assert.ok(VAULT_BUDGET+2*maxEncrypted<1024*1024*1024);});
