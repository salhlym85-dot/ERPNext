import {nextFiscalPreparationTime} from './fiscal-preparation.mjs';
import {publicBackupKey,encryptMonthlyArchive,parseMonthlyEnvelope,digest,slotOK,MONTHLY_MAX} from './web/monthly-backup-crypto.mjs';
import {monthlyStreamHeader,STREAM_PACKED_BYTES} from './web/archive-stream-crypto.mjs';
import {decodeArchiveFrames,STREAM_REPLAY_LIMIT} from './web/archive-stream-file.mjs';
// Backup keys and schedule metadata are operational, not part of fiscal
// snapshots. Archived business tables are exported by the existing engine.
// Each tenant's encrypted vault has a separate Durable Object identity.
const ok=(v,m)=>{if(!v)throw Error(m);};
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const tenantOK=t=>typeof t==='string'&&/^WS-[a-f0-9-]{36}$/.test(t);
const requestOK=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const monthAt=ms=>new Date(ms+10800000).toISOString().slice(0,7);
const dayAt=ms=>new Date(ms+10800000).toISOString().slice(0,10);
const nextMonth=m=>{const [y,n]=m.split('-').map(Number);return new Date(Date.UTC(y,n,1)).toISOString().slice(0,7);};
const previousMonth=m=>{const [y,n]=m.split('-').map(Number);return new Date(Date.UTC(y,n-2,1)).toISOString().slice(0,7);};
const due=m=>Date.parse(nextMonth(m)+'-01T00:00:00+03:00');
// Streamed archives are compressed before encryption. A year of full-size
// bookkeeping archives fits; attachments that are already compressed need more
// room, and the vault then reports that it is full instead of deleting copies.
// Account-wide free quotas still apply; never delete fiscal backups.
const RETRY_MS=30*60000,CHUNK=192*1024;
export const VAULT_BUDGET=576*1024*1024;
function owner(a){ok(a?.role==='owner'&&tenantOK(a.tenant),'Permission denied');}
function initialize(db){
 db.run("CREATE TABLE IF NOT EXISTS w_monthly_backup_config(tenant TEXT NOT NULL,revision INTEGER NOT NULL,request TEXT NOT NULL,actor TEXT NOT NULL,enabled INTEGER NOT NULL CHECK(enabled IN(0,1)),spki TEXT NOT NULL,key_id TEXT NOT NULL,start_month TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,revision),UNIQUE(tenant,request)) STRICT");
 db.run("CREATE TABLE IF NOT EXISTS w_monthly_backup_challenge(tenant TEXT NOT NULL,id TEXT NOT NULL,actor TEXT NOT NULL,revision INTEGER NOT NULL,key_id TEXT NOT NULL,digest TEXT NOT NULL,expires INTEGER NOT NULL,PRIMARY KEY(tenant,id)) STRICT");
 db.run("CREATE TABLE IF NOT EXISTS w_monthly_backup_status(tenant TEXT NOT NULL,slot TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN('Stored','Failed')),attempted TEXT NOT NULL,sha TEXT,message TEXT,PRIMARY KEY(tenant,slot)) STRICT");
 db.run("CREATE TRIGGER IF NOT EXISTS w_monthly_backup_config_update BEFORE UPDATE ON w_monthly_backup_config BEGIN SELECT RAISE(ABORT,'Immutable backup configuration'); END");
 db.run("CREATE TRIGGER IF NOT EXISTS w_monthly_backup_config_delete BEFORE DELETE ON w_monthly_backup_config BEGIN SELECT RAISE(ABORT,'Immutable backup configuration'); END");
}
function config(db,t){initialize(db);return db.rows('SELECT * FROM w_monthly_backup_config WHERE tenant=? ORDER BY revision DESC LIMIT 1',t)[0]??null;}
export async function createBackupChallenge(db,a,v,now=Date.now()){
 owner(a);ok(exact(v,['expectedRevision','spki','keyId'])&&Number.isSafeInteger(v.expectedRevision)&&v.expectedRevision>=0,'Invalid backup challenge');
 const pub=await publicBackupKey(v.spki);ok(pub.keyId===v.keyId,'Invalid backup public key');const current=config(db,a.tenant);ok((current?.revision??0)===v.expectedRevision,'Backup configuration revision conflict');
 const proof=crypto.getRandomValues(new Uint8Array(32)),id=crypto.randomUUID(),proofHex=Array.from(proof,x=>x.toString(16).padStart(2,'0')).join(''),hash=await digest(proofHex),encrypted=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.encrypt({name:'RSA-OAEP'},pub.key,proof))));
 db.transaction(()=>{db.run('DELETE FROM w_monthly_backup_challenge WHERE tenant=? AND expires<=?',a.tenant,now);ok(db.rows('SELECT COUNT(*) n FROM w_monthly_backup_challenge WHERE tenant=?',a.tenant)[0].n<20,'Backup challenge limit reached');db.run('INSERT INTO w_monthly_backup_challenge VALUES(?,?,?,?,?,?,?)',a.tenant,id,a.login,v.expectedRevision,v.keyId,hash,now+10*60000);});
 return {challengeId:id,encrypted};
}
export async function configureMonthlyBackup(db,a,v,now=Date.now()){
 owner(a);ok((v?.enabled?exact(v,['requestId','expectedRevision','enabled','spki','keyId','challengeId','proof']):exact(v,['requestId','expectedRevision','enabled','spki','keyId']))&&requestOK(v.requestId)&&Number.isSafeInteger(v.expectedRevision)&&v.expectedRevision>=0&&typeof v.enabled==='boolean','Invalid backup configuration');
 const pub=await publicBackupKey(v.spki);ok(pub.keyId===v.keyId,'Invalid backup public key');const proofHash=v.enabled&&typeof v.proof==='string'&&/^[a-f0-9]{64}$/.test(v.proof)?await digest(v.proof):null;
 return db.transaction(()=>{const old=config(db,a.tenant),replay=db.rows('SELECT * FROM w_monthly_backup_config WHERE tenant=? AND request=?',a.tenant,v.requestId)[0];if(replay){ok(replay.actor===a.login&&replay.revision===v.expectedRevision+1&&replay.enabled===Number(v.enabled)&&replay.spki===v.spki&&replay.key_id===v.keyId,'Backup request conflict');return {revision:replay.revision,replayed:true};}
 ok((old?.revision??0)===v.expectedRevision,'Backup configuration revision conflict');ok(v.enabled||old?.key_id===v.keyId,'Invalid disabled backup configuration');
 if(v.enabled){const proof=db.rows('SELECT * FROM w_monthly_backup_challenge WHERE tenant=? AND id=?',a.tenant,v.challengeId??'')[0];ok(proof&&proof.actor===a.login&&proof.key_id===v.keyId&&proof.revision===v.expectedRevision&&proof.expires>now&&proofHash===proof.digest,'Invalid backup key proof');db.run('DELETE FROM w_monthly_backup_challenge WHERE tenant=? AND id=?',a.tenant,v.challengeId);}
 const start=old?.enabled?old.start_month:monthAt(now);db.run('INSERT INTO w_monthly_backup_config VALUES(?,?,?,?,?,?,?,?,?)',a.tenant,v.expectedRevision+1,v.requestId,a.login,Number(v.enabled),v.spki,v.keyId,start,new Date(now).toISOString());return {revision:v.expectedRevision+1,replayed:false};
 });
}
export function backupPlan(db,a,now=Date.now()){
 owner(a);const c=config(db,a.tenant),status=db.rows('SELECT slot,state,attempted,sha,message FROM w_monthly_backup_status WHERE tenant=? ORDER BY slot DESC LIMIT 100',a.tenant);
 return {revision:c?.revision??0,enabled:!!c?.enabled,spki:c?.spki??null,keyId:c?.key_id??null,startMonth:c?.start_month??null,nextMonthlyDue:c?.enabled?new Date(due(monthAt(now))).toISOString():null,status};
}
export function nextMonthlyTime(db,tenant,now=Date.now()){
 const c=config(db,tenant);if(!c?.enabled)return null;const last=previousMonth(monthAt(now)),next=due(monthAt(now));
 if(last<c.start_month)return next;
 const row=db.rows("SELECT * FROM w_monthly_backup_status WHERE tenant=? AND slot=?",tenant,last)[0];
 if(row?.state==='Stored')return next;
 return Math.min(next,Math.max(now+1000,row?.state==='Failed'?Date.parse(row.attempted)+RETRY_MS:now+1000));
}
export async function scheduleWorkspaceAlarm(db,storage,tenant,now=Date.now()){
 const fiscal=nextFiscalPreparationTime(db,tenant,now),backup=nextMonthlyTime(db,tenant,now),next=fiscal===null?backup:backup===null?fiscal:Math.min(fiscal,backup);
 const existing=await storage.getAlarm();if(next===null){if(existing!==null)await storage.deleteAlarm();return null;}if(existing===null||Math.abs(existing-next)>2000)await storage.setAlarm(next);return next;
}
export function backupVaultName(tenant){ok(tenantOK(tenant),'Invalid backup tenant');return 'monthly-backup-v1:'+tenant;}
function initializeVault(db,tenant){ok(tenantOK(tenant),'Invalid backup tenant');db.run('CREATE TABLE IF NOT EXISTS backup_vault_identity(tenant TEXT PRIMARY KEY) STRICT');
 db.run('CREATE TABLE IF NOT EXISTS backup_vault_artifact(slot TEXT PRIMARY KEY,key_id TEXT NOT NULL,captured TEXT NOT NULL,bytes INTEGER NOT NULL,sha TEXT NOT NULL,parts INTEGER NOT NULL) STRICT');
 db.run('CREATE TABLE IF NOT EXISTS backup_vault_chunk(slot TEXT NOT NULL,part INTEGER NOT NULL,data TEXT NOT NULL,PRIMARY KEY(slot,part),FOREIGN KEY(slot) REFERENCES backup_vault_artifact(slot)) STRICT');
 for(const table of ['backup_vault_identity','backup_vault_artifact','backup_vault_chunk'])for(const verb of ['UPDATE','DELETE'])db.run('CREATE TRIGGER IF NOT EXISTS '+table+'_'+verb.toLowerCase()+' BEFORE '+verb+' ON '+table+" BEGIN SELECT RAISE(ABORT,'Immutable backup vault'); END");
 db.run('CREATE TABLE IF NOT EXISTS backup_vault_stream_artifact(slot TEXT PRIMARY KEY,archive_id TEXT NOT NULL,FOREIGN KEY(slot) REFERENCES backup_vault_artifact(slot)) STRICT');
 db.run('CREATE TABLE IF NOT EXISTS backup_vault_stream_stage(slot TEXT PRIMARY KEY,archive_id TEXT NOT NULL,lease TEXT NOT NULL,expires INTEGER NOT NULL) STRICT');
 db.run('CREATE TABLE IF NOT EXISTS backup_vault_stream_part(slot TEXT NOT NULL,part INTEGER NOT NULL,data TEXT NOT NULL,PRIMARY KEY(slot,part),FOREIGN KEY(slot) REFERENCES backup_vault_stream_stage(slot)) STRICT');
 for(const verb of ['UPDATE','DELETE'])db.run('CREATE TRIGGER IF NOT EXISTS backup_vault_stream_artifact_'+verb.toLowerCase()+' BEFORE '+verb+" ON backup_vault_stream_artifact BEGIN SELECT RAISE(ABORT,'Immutable backup vault'); END");
 const prior=db.rows('SELECT tenant FROM backup_vault_identity');ok(prior.length===0||prior.length===1&&prior[0].tenant===tenant,'Permission denied');if(!prior.length)db.run('INSERT INTO backup_vault_identity VALUES(?)',tenant);
}
function vaultLimit(budget){ok(Number.isSafeInteger(budget)&&budget>0&&budget<=VAULT_BUDGET,'Invalid backup vault capacity');return budget;}
export function vaultHistory(db,tenant,budget=VAULT_BUDGET){vaultLimit(budget);initializeVault(db,tenant);const artifacts=db.rows("SELECT a.*,CASE WHEN s.slot IS NULL THEN 'v1' ELSE 'v2' END format FROM backup_vault_artifact a LEFT JOIN backup_vault_stream_artifact s ON s.slot=a.slot ORDER BY a.captured DESC,a.slot DESC"),usedBytes=artifacts.reduce((n,r)=>n+r.bytes,0);return {artifacts,usedBytes,budgetBytes:budget,warning:usedBytes>=budget*.8};}
export async function storeVaultArtifact(db,tenant,raw,budget=VAULT_BUDGET){
 vaultLimit(budget);initializeVault(db,tenant);const v=parseMonthlyEnvelope(raw);ok(v.meta.tenant===tenant,'Permission denied');const sha=await digest(raw);
 return db.transaction(()=>{const prior=db.rows('SELECT * FROM backup_vault_artifact WHERE slot=?',v.meta.slot)[0];if(prior)return {...prior,replayed:true};
 const n=raw.length,used=db.rows('SELECT COALESCE(SUM(bytes),0) n FROM backup_vault_artifact')[0].n;ok(n<=MONTHLY_MAX&&used+n<=budget,'Backup vault capacity reached');const parts=Math.ceil(n/CHUNK);
 db.run('INSERT INTO backup_vault_artifact VALUES(?,?,?,?,?,?)',v.meta.slot,v.meta.keyId,v.meta.capturedAt,n,sha,parts);
 for(let i=0;i<parts;i++)db.run('INSERT INTO backup_vault_chunk VALUES(?,?,?)',v.meta.slot,i,raw.slice(i*CHUNK,(i+1)*CHUNK));
 return {...db.rows('SELECT * FROM backup_vault_artifact WHERE slot=?',v.meta.slot)[0],replayed:false};
 });
}
export async function readVaultArtifact(db,tenant,slot){
 initializeVault(db,tenant);ok(slotOK(slot),'Invalid backup slot');const row=db.rows('SELECT * FROM backup_vault_artifact WHERE slot=?',slot)[0];if(!row)return null;
 const chunks=db.rows('SELECT part,data FROM backup_vault_chunk WHERE slot=? ORDER BY part',slot);ok(chunks.length===row.parts&&chunks.every((r,i)=>r.part===i),'Backup vault integrity failed');const raw=chunks.map(r=>r.data).join('');
 ok(raw.length===row.bytes&&await digest(raw)===row.sha,'Backup vault integrity failed');return raw;
}
export async function runMonthlyBackup(db,tenant,vault,exportRaw,now=Date.now(),baseline=false,exportStream=null){
 const c=config(db,tenant);if(!c?.enabled)return {state:'Disabled'};
 const slot=baseline?'baseline-'+dayAt(now):previousMonth(monthAt(now));if(!baseline&&slot<c.start_month)return {state:'NotDue'};
 const prior=db.rows('SELECT * FROM w_monthly_backup_status WHERE tenant=? AND slot=?',tenant,slot)[0];
 if(prior?.state==='Stored'&&!baseline)return {state:'Stored',slot,replayed:true};
 if(!baseline&&prior?.state==='Failed'&&now<Date.parse(prior.attempted)+RETRY_MS)return {state:'RetryPending',slot};
 const attempted=new Date(now).toISOString(),update=(state,sha,message)=>db.run('INSERT INTO w_monthly_backup_status VALUES(?,?,?,?,?,?) ON CONFLICT(tenant,slot) DO UPDATE SET state=excluded.state,attempted=excluded.attempted,sha=excluded.sha,message=excluded.message WHERE w_monthly_backup_status.state!=\'Stored\' OR excluded.state=\'Stored\'',tenant,slot,state,attempted,sha,message);
 try{
  const history=await vault.history();let artifact=history.artifacts.find(r=>r.slot===slot);
  if(!artifact){const metadata={tenant,slot,capturedAt:attempted,keyId:c.key_id};if(exportStream){artifact=await exportStream(c.spki,metadata,vault);}else{const raw=await exportRaw(),encrypted=await encryptMonthlyArchive(raw,c.spki,metadata);artifact=await vault.store(encrypted);}}
  ok(artifact.slot===slot&&/^[a-f0-9]{64}$/.test(artifact.sha),'Backup vault integrity failed');update('Stored',artifact.sha,null);return {state:'Stored',slot,artifact};
 }catch(e){update('Failed',null,e.message==='Backup vault capacity reached'?'Backup vault capacity reached':'Backup capture could not be verified');return {state:'Failed',slot};}
}

// Streamed encrypted monthly artifacts are staged in a separate temporary
// vault table. Only an intact ordered ciphertext sequence ending at the expected
// terminator is atomically published. Actual AEAD verification occurs with
// the recovery key; the vault server never has a private key.
export const STREAM_VAULT_MAX=Math.ceil((STREAM_REPLAY_LIMIT+65536)*4/3)+1024*1024;
async function* bodyBytes(body){const r=body.getReader();try{for(;;){const p=await r.read();if(p.done)break;yield p.value;}}finally{try{await r.cancel();}catch{}r.releaseLock();}}
export const checkEncryptedFrame=(f,part)=>{ok(exact(f,['kind','index','data'])&&f.index===part-1&&['data','final'].includes(f.kind)&&typeof f.data==='string'&&f.data.length>0&&f.data.length<=Math.ceil((STREAM_PACKED_BYTES+16)/3)*4&&/^[A-Za-z0-9+/]*={0,2}$/.test(f.data),'Invalid backup stream frame');if(f.kind==='final')ok(f.data.length<=172,'Invalid backup terminator');};
const chainDigest=(prior,line)=>digest(prior+'\n'+line);
function clearStreamStage(db,slot){db.run('DELETE FROM backup_vault_stream_part WHERE slot=?',slot);db.run('DELETE FROM backup_vault_stream_stage WHERE slot=?',slot);}
export async function storeVaultStream(db,tenant,body,now=Date.now(),budget=VAULT_BUDGET){
 vaultLimit(budget);initializeVault(db,tenant);ok(body&&typeof body.getReader==='function','Invalid backup stream body');const iter=decodeArchiveFrames(bodyBytes(body))[Symbol.asyncIterator]();let slot,lease,started=false;let count=0,total=0,sha='0'.repeat(64),last=false,meta;
 try{const first=await iter.next();ok(!first.done&&exact(first.value,['kind','meta'])&&first.value.kind==='header','Missing backup stream header');monthlyStreamHeader(first.value.meta);ok(first.value.meta.meta.tenant===tenant,'Permission denied');meta=first.value.meta;slot=meta.meta.slot;lease=crypto.randomUUID();
 const prior=db.transaction(()=>{const existing=db.rows('SELECT * FROM backup_vault_artifact WHERE slot=?',slot)[0];if(existing)return existing;for(const old of db.rows('SELECT slot,expires FROM backup_vault_stream_stage')){ok(old.expires<=now,'Backup capture already in progress');clearStreamStage(db,old.slot);}db.run('INSERT INTO backup_vault_stream_stage VALUES(?,?,?,?)',slot,meta.archiveId,lease,now+5*60000);return null;});if(prior)return {...prior,replayed:true};started=true;
 const push=async f=>{const line=JSON.stringify(f)+'\n';sha=await chainDigest(sha,line);total+=line.length;ok(total<=STREAM_VAULT_MAX,'Invalid backup stream size');db.transaction(()=>{const q=db.rows('SELECT lease FROM backup_vault_stream_stage WHERE slot=?',slot)[0];ok(q?.lease===lease,'Backup capture lease lost');const used=db.rows('SELECT COALESCE(SUM(bytes),0) n FROM backup_vault_artifact')[0].n;ok(used+total<=budget,'Backup vault capacity reached');db.run('INSERT INTO backup_vault_stream_part VALUES(?,?,?)',slot,count,line);});count++;};
 await push(first.value);for(;;){const next=await iter.next();if(next.done)break;ok(!last,'Unexpected backup data after terminator');checkEncryptedFrame(next.value,count);last=next.value.kind==='final';await push(next.value);}
 ok(last&&count>=3,'Incomplete backup stream');return db.transaction(()=>{const q=db.rows('SELECT lease FROM backup_vault_stream_stage WHERE slot=?',slot)[0];ok(q?.lease===lease,'Backup capture lease lost');const used=db.rows('SELECT COALESCE(SUM(bytes),0) n FROM backup_vault_artifact')[0].n;ok(used+total<=budget,'Backup vault capacity reached');db.run('INSERT INTO backup_vault_artifact VALUES(?,?,?,?,?,?)',slot,meta.meta.keyId,meta.meta.capturedAt,total,sha,count);db.run('INSERT INTO backup_vault_stream_artifact VALUES(?,?)',slot,meta.archiveId);db.run('INSERT INTO backup_vault_chunk SELECT slot,part,data FROM backup_vault_stream_part WHERE slot=? ORDER BY part',slot);clearStreamStage(db,slot);return {...db.rows('SELECT * FROM backup_vault_artifact WHERE slot=?',slot)[0],format:'v2',replayed:false};});
 }catch(e){if(started)db.transaction(()=>{if(db.rows('SELECT lease FROM backup_vault_stream_stage WHERE slot=?',slot)[0]?.lease===lease)clearStreamStage(db,slot);});throw e;}finally{await iter.return?.();}
}
export async function readVaultArtifactBody(db,tenant,slot){
 initializeVault(db,tenant);ok(slotOK(slot),'Invalid backup slot');const row=db.rows('SELECT * FROM backup_vault_artifact WHERE slot=?',slot)[0];if(!row)return null;
 if(!db.rows('SELECT 1 FROM backup_vault_stream_artifact WHERE slot=?',slot).length)return {body:await readVaultArtifact(db,tenant,slot),format:'v1'};
 let sha='0'.repeat(64),size=0;const get=i=>{const p=db.rows('SELECT data FROM backup_vault_chunk WHERE slot=? AND part=?',slot,i)[0];ok(p,'Backup vault integrity failed');return p.data;};
 // Verify the immutable chunks without buffering the complete file.
 for(let i=0;i<row.parts;i++){const text=get(i);size+=text.length;sha=await chainDigest(sha,text);}ok(size===row.bytes&&sha===row.sha,'Backup vault integrity failed');
 let i=0;const enc=new TextEncoder(),body=new ReadableStream({pull(controller){if(i===row.parts){controller.close();return;}try{controller.enqueue(enc.encode(get(i++)));}catch(e){controller.error(e);}}});return {body,format:'v2'};
}
