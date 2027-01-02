// Isolated v2 restore staging. Only a successfully authenticated complete
// client stream may call verification; the server independently validates
// all row schemas, counts, uniqueness, and authoritative financial replay.
// No public routes until the replay + capacity + monthly recovery gates pass.
import {createArchiveRowParser} from './archive-stream-parser.mjs';
import {verifyExpenseArchiveAttachments} from './expense-attachments.mjs';
import {ARCHIVE_TABLE_ROWS,StagedRows,stagedArchiveRows} from './archive-replay-rows.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const tenant=v=>typeof v==='string'&&/^WS-[a-f0-9-]{36}$/.test(v);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const CHUNK=192*1024,MAX=256*1024*1024,TTL=4*60*60*1000,LEASE=5*60*1000;
const nested=db=>({...db,transaction:f=>f()});
function auth(a){ok(a?.role==='owner'&&tenant(a.tenant)&&typeof a.login==='string'&&a.login.length>0,'Permission denied');}
function init(db){for(const sql of [
 "CREATE TABLE IF NOT EXISTS w_stream_restore(tenant TEXT PRIMARY KEY,job TEXT NOT NULL UNIQUE,actor TEXT NOT NULL,manifest TEXT NOT NULL,bytes INTEGER NOT NULL,parts INTEGER NOT NULL,next_part INTEGER NOT NULL,phase TEXT NOT NULL CHECK(phase IN('receiving','verifying','validated','restored')),expires INTEGER NOT NULL,lease TEXT,lease_until INTEGER,result TEXT) STRICT",
 "CREATE TABLE IF NOT EXISTS w_stream_restore_chunk(job TEXT NOT NULL,part INTEGER NOT NULL,data BLOB NOT NULL,PRIMARY KEY(job,part),FOREIGN KEY(job) REFERENCES w_stream_restore(job)) STRICT",
 "CREATE TABLE IF NOT EXISTS w_stream_restore_row(job TEXT NOT NULL,table_name TEXT NOT NULL,ordinal INTEGER NOT NULL,primary_key TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(job,table_name,ordinal),UNIQUE(job,table_name,primary_key),FOREIGN KEY(job) REFERENCES w_stream_restore(job)) STRICT",
 "CREATE TRIGGER IF NOT EXISTS w_stream_restore_chunk_immutable BEFORE UPDATE ON w_stream_restore_chunk BEGIN SELECT RAISE(ABORT,'Staged chunk immutable'); END",
 "CREATE TRIGGER IF NOT EXISTS w_stream_restore_row_immutable BEFORE UPDATE ON w_stream_restore_row BEGIN SELECT RAISE(ABORT,'Staged row immutable'); END"
 ])db.run(sql);}
function row(db,a,job){auth(a);ok(uuid(job),'Invalid restore job');const r=db.rows('SELECT * FROM w_stream_restore WHERE tenant=? AND actor=? AND job=?',a.tenant,a.login,job)[0];ok(r,'Unknown restore job');return r;}
function view(r){return {job:r.job,parts:r.parts,nextPart:r.next_part,phase:r.phase,result:r.result===null?null:JSON.parse(r.result)};}
function bytes(v){return v instanceof ArrayBuffer?new Uint8Array(v):v;}
function base64(v){let s='';for(let i=0;i<v.length;i+=8192)s+=String.fromCharCode(...v.subarray(i,i+8192));return btoa(s);}
function decode(s){ok(typeof s==='string'&&s.length<=Math.ceil(CHUNK/3)*4&&/^[A-Za-z0-9+/]*={0,2}$/.test(s),'Invalid restore chunk');let raw;try{raw=atob(s);}catch{throw Error('Invalid restore chunk');}const b=Uint8Array.from(raw,c=>c.charCodeAt(0));ok(b.length<=CHUNK&&base64(b)===s,'Invalid restore chunk');return b;}
function same(a,b){a=bytes(a);return a instanceof Uint8Array&&a.length===b.length&&a.every((x,i)=>x===b[i]);}
function cleanup(db,r){db.run('DELETE FROM w_stream_restore_row WHERE job=?',r.job);db.run('DELETE FROM w_stream_restore_chunk WHERE job=?',r.job);db.run('DELETE FROM w_stream_restore WHERE job=?',r.job);}
function manifestJSON(manifest,schema,maxBytes){ok(exact(manifest,['format','schemaVersion','tenant','captured','counts','bytes'])&&manifest.format==='NEXT-workspace-ndjson-v2'&&Number.isSafeInteger(manifest.schemaVersion)&&manifest.schemaVersion>=3&&manifest.schemaVersion<=91&&tenant(manifest.tenant)&&typeof manifest.captured==='string'&&Number.isFinite(Date.parse(manifest.captured))&&new Date(manifest.captured).toISOString()===manifest.captured&&Number.isSafeInteger(manifest.bytes)&&manifest.bytes>0&&manifest.bytes<=maxBytes,'Invalid archive manifest');ok(Array.isArray(schema)&&schema.length>0&&exact(manifest.counts,schema.map(x=>x.table))&&schema.every(x=>Number.isSafeInteger(manifest.counts[x.table])&&manifest.counts[x.table]>=0&&manifest.counts[x.table]<=ARCHIVE_TABLE_ROWS),'Invalid archive table counts');return JSON.stringify({format:manifest.format,schemaVersion:manifest.schemaVersion,tenant:manifest.tenant,captured:manifest.captured,counts:Object.fromEntries(schema.map(s=>[s.table,manifest.counts[s.table]])),bytes:manifest.bytes});}
export function beginStreamRestore(db,a,input,schema,{maxBytes=MAX,now=Date.now(),recoverVerification=false}={}){
 auth(a);ok(exact(input,['job','manifest'])&&uuid(input.job)&&Number.isSafeInteger(maxBytes)&&maxBytes>0&&maxBytes<=MAX,'Invalid restore manifest');const m=manifestJSON(input.manifest,schema,maxBytes);
 return db.transaction(()=>{init(db);const existing=db.rows('SELECT * FROM w_stream_restore WHERE tenant=?',a.tenant)[0];if(existing){if(existing.actor===a.login&&existing.job===input.job&&existing.manifest===m){if(existing.phase==='verifying'&&(existing.lease_until<=now||recoverVerification)){db.run('DELETE FROM w_stream_restore_row WHERE job=?',existing.job);db.run("UPDATE w_stream_restore SET phase='receiving',expires=?,lease=NULL,lease_until=NULL WHERE job=?",now+TTL,existing.job);}else if(['receiving','validated'].includes(existing.phase))db.run('UPDATE w_stream_restore SET expires=? WHERE job=?',now+TTL,existing.job);return view(row(db,a,existing.job));}ok(existing.phase!=='restored'&&existing.expires<=now&&!(existing.phase==='verifying'&&existing.lease_until>now),'Existing restore job must be completed or canceled');cleanup(db,existing);}ok(!db.rows('SELECT 1 FROM w_company WHERE tenant=?',a.tenant).length,'Workspace must be empty for recovery');
 const size=input.manifest.bytes;db.run("INSERT INTO w_stream_restore VALUES(?,?,?,?,?,?,0,'receiving',?,NULL,NULL,NULL)",a.tenant,input.job,a.login,m,size,Math.ceil(size/CHUNK),now+TTL);return view(row(db,a,input.job));});
}
export function putStreamRestoreChunk(db,a,input,now=Date.now()){auth(a);ok(exact(input,['job','part','data'])&&uuid(input.job)&&Number.isSafeInteger(input.part)&&input.part>=0,'Invalid restore chunk');const b=decode(input.data);return db.transaction(()=>{const r=row(db,a,input.job);ok(r.phase==='receiving'&&r.expires>now&&input.part<r.parts,'Invalid restore state');const expected=input.part===r.parts-1?r.bytes-input.part*CHUNK:CHUNK;ok(b.length===expected,'Invalid restore chunk length');if(input.part<r.next_part){const prev=db.rows('SELECT data FROM w_stream_restore_chunk WHERE job=? AND part=?',r.job,input.part)[0];ok(prev&&same(prev.data,b),'Restore chunk conflict');return view(r);}ok(input.part===r.next_part,'Invalid restore chunk order');db.run('INSERT INTO w_stream_restore_chunk VALUES(?,?,?)',r.job,input.part,b);db.run('UPDATE w_stream_restore SET next_part=next_part+1,expires=? WHERE job=?',now+TTL,r.job);return view(row(db,a,r.job));});}
export function inspectStreamRestore(db,a,job){const r=row(db,a,job);return {...view(r),schemaVersion:JSON.parse(r.manifest).schemaVersion};}
export function activeStreamRestore(db,a){auth(a);init(db);const r=db.rows('SELECT * FROM w_stream_restore WHERE tenant=? AND actor=?',a.tenant,a.login)[0];return r?{...view(r),schemaVersion:JSON.parse(r.manifest).schemaVersion}:null;}

export function cancelStreamRestore(db,a,job,now=Date.now()){return db.transaction(()=>{const r=row(db,a,job);ok(r.phase!=='restored'&&!(r.phase==='verifying'&&r.lease_until>now),'Invalid restore state');cleanup(db,r);return {canceled:true};});}
export async function validateStreamRestore(db,a,job,schema,{now=Date.now(),recoverVerification=false}={}){
 const lease=crypto.randomUUID();const r=db.transaction(()=>{const q=row(db,a,job);if(q.phase==='validated'||q.phase==='restored')return q;ok(q.expires>now&&q.next_part===q.parts&&(q.phase==='receiving'||q.phase==='verifying'&&(q.lease_until<=now||recoverVerification)),'Missing restore chunks or verification already underway');db.run('DELETE FROM w_stream_restore_row WHERE job=?',q.job);db.run("UPDATE w_stream_restore SET phase='verifying',lease=?,lease_until=? WHERE job=?",lease,now+LEASE,q.job);return row(db,a,job);});
 if(r.phase==='validated'||r.phase==='restored')return view(r);
 const checkLease=()=>{const q=row(db,a,job);ok(q.phase==='verifying'&&q.lease===lease,'Restore verification lease lost');return q;};
 const reset=()=>db.transaction(()=>{const q=row(db,a,job);if(q.phase==='verifying'&&q.lease===lease){db.run('DELETE FROM w_stream_restore_row WHERE job=?',job);db.run("UPDATE w_stream_restore SET phase='receiving',lease=NULL,lease_until=NULL WHERE job=?",job);}});
 const manifest=JSON.parse(r.manifest);
 try{
 manifestJSON(manifest,schema,MAX);let batch=[];
 const parser=createArchiveRowParser(manifest,schema,{stage:async v=>{batch.push(v);},finish:async()=>db.transaction(()=>{checkLease();db.run("UPDATE w_stream_restore SET phase='validated',lease=NULL,lease_until=NULL WHERE job=?",job);/* Validated immutable rows now contain the entire verified source. Raw upload chunks are no longer used in any replay or recovery path. Free these pages for rebuilding the books. */db.run('DELETE FROM w_stream_restore_chunk WHERE job=?',job);return view(row(db,a,job));}),abort:async()=>reset()});
 for(let i=0;i<r.parts;i++){checkLease();const p=db.rows('SELECT data FROM w_stream_restore_chunk WHERE job=? AND part=?',job,i)[0];ok(p,'Missing restore chunk');await parser.push(bytes(p.data));db.transaction(()=>{checkLease();for(const v of batch)db.run('INSERT INTO w_stream_restore_row VALUES(?,?,?,?,?)',job,v.table,v.ordinal,v.primaryKey,JSON.stringify(v.row));});batch=[];}
 return await parser.complete();
 }catch(e){reset();throw e;}
}
// Semantic replay from the validated stage. The workspace validator is the only
// authority, not a raw financial row copy. Small tables are read into memory;
// larger ones stay in the stage and are read a page or a key at a time.
const TABLE_MEMORY_BYTES=256*1024;
async function replayArchive(db,r,schema,maxReplayBytes,tableMemoryBytes){
 const manifest=JSON.parse(r.manifest);manifestJSON(manifest,schema,maxReplayBytes);
 const sizes=new Map(db.rows('SELECT table_name,COUNT(*) n,SUM(length(CAST(payload AS BLOB))) bytes FROM w_stream_restore_row WHERE job=? GROUP BY table_name',r.job).map(x=>[x.table_name,x])),data={};
 for(const s of schema){const size=sizes.get(s.table)??{n:0,bytes:0};ok(size.n===manifest.counts[s.table],'Missing validated restore rows');data[s.table]=size.bytes>tableMemoryBytes?new StagedRows(db,r.job,s.table,size.n):[...stagedArchiveRows(db,r.job,s.table)];}
 const archive={format:'NEXT-workspace-export-v1',schemaVersion:manifest.schemaVersion,tenant:manifest.tenant,exportedAt:manifest.captured,data};await verifyExpenseArchiveAttachments(archive);return archive;
}
function finishReplay(db,job,result){db.run("UPDATE w_stream_restore SET phase='restored',result=?,expires=? WHERE job=?",JSON.stringify(result),Date.now()+TTL,job);db.run('DELETE FROM w_stream_restore_row WHERE job=?',job);db.run('DELETE FROM w_stream_restore_chunk WHERE job=?',job);}
const replayable=(r,maxReplayBytes)=>ok(r.phase==='validated'&&r.bytes<=maxReplayBytes,'Invalid restore replay: capacity exceeded or stage incomplete');
// One request, one transaction: the result and the stage completion commit together.
export async function commitStreamRestore(db,a,job,schema,restore,{maxReplayBytes=32*1024*1024,tableMemoryBytes=TABLE_MEMORY_BYTES}={}){
 const r=row(db,a,job);if(r.phase==='restored')return {result:JSON.parse(r.result),replayed:true};replayable(r,maxReplayBytes);
 const archive=await replayArchive(db,r,schema,maxReplayBytes,tableMemoryBytes);
 return db.transaction(()=>{const q=row(db,a,job);if(q.phase==='restored')return {result:JSON.parse(q.result),replayed:true};ok(q.phase==='validated'&&q.manifest===r.manifest&&!pendingReplay(db),'Invalid restore stage changed');const result=restore(nested(db),a,archive);finishReplay(db,job,result);return {result,replayed:false};});
}
// The same replay split over several requests, for archives that need more CPU
// time than one request may use. Every step commits, so until the last step the
// workspace holds unproven rows. A durable marker records that: nobody may use
// the workspace while it exists, and the partial rows are always discarded
// unless this same live session reaches the end.
export function pendingReplay(db){db.run('CREATE TABLE IF NOT EXISTS w_stream_replay(id INTEGER PRIMARY KEY CHECK(id=1),tenant TEXT NOT NULL,job TEXT NOT NULL) STRICT');return db.rows('SELECT tenant,job FROM w_stream_replay WHERE id=1')[0]??null;}
// Immutability triggers rightly refuse deleting financial rows, so discard the
// whole unproven schema and build an empty one. Tables of the hosting runtime,
// the authenticated upload and the backup settings are kept, and the replay can start again from the same stage.
export function discardReplay(db,initialize){
 if(!pendingReplay(db))return false;
 db.transaction(()=>{db.run('PRAGMA defer_foreign_keys=ON');
  for(const v of db.rows("SELECT name FROM sqlite_master WHERE type='view'")){ok(/^[A-Za-z_][A-Za-z0-9_]*$/.test(v.name),'Invalid replay view');db.run('DROP VIEW "'+v.name+'"');}
  for(const t of db.rows("SELECT name FROM sqlite_master WHERE type='table'")){if(/^(sqlite_|_cf_|_next_runtime_|w_stream_|w_monthly_backup_)/.test(t.name))continue;ok(/^[A-Za-z_][A-Za-z0-9_]*$/.test(t.name),'Invalid replay table');db.run('DROP TABLE "'+t.name+'"');}
  db.run('DELETE FROM w_stream_replay');});
 initialize(db);return true;
}
// Small steps leave room for documents that cost far more than a simple sale.
export const REPLAY_STEP_WORK=300;
// Estimate for the progress display only.
const replayWork=m=>Math.max(1,Math.round((m.counts.p_doc??0)*1.6+(m.counts.ps_sale??0)+Object.values(m.counts).reduce((n,x)=>n+x,0)*.06));
export async function stepStreamRestore(db,a,job,schema,steps,initialize,session,{maxReplayBytes=MAX,tableMemoryBytes=TABLE_MEMORY_BYTES,work=REPLAY_STEP_WORK,now=Date.now()}={}){
 const r=row(db,a,job);if(r.phase==='restored')return {done:true,result:JSON.parse(r.result),replayed:true};replayable(r,maxReplayBytes);
 if(session.active&&session.active.job!==job)throw Error('Invalid restore replay: another one is active');
 if(!session.active){
  discardReplay(db,initialize);const archive=await replayArchive(db,r,schema,maxReplayBytes,tableMemoryBytes);
  // A repeated request may have arrived while attachments were verified; it then
  // continues the replay that the other request has started.
  const latest=row(db,a,job);if(latest.phase==='restored')return {done:true,result:JSON.parse(latest.result),replayed:true};ok(latest.phase==='validated'&&(!session.active||session.active.job===job),'Invalid restore stage changed');
  session.active??={job,done:0,total:replayWork(JSON.parse(r.manifest)),iterator:steps(nested(db),a,archive),touched:now};
 }
 const live=session.active;live.touched=now;
 try{return db.transaction(()=>{
  const q=row(db,a,job);ok(q.phase==='validated'&&q.manifest===r.manifest,'Invalid restore stage changed');
  const marker=pendingReplay(db);ok(live.done===0?!marker:marker?.job===job,'Invalid restore replay marker');if(!marker){db.run('INSERT INTO w_stream_replay VALUES(1,?,?)',a.tenant,job);db.run('DELETE FROM w_stream_restore_chunk WHERE job=?',job);}// validated rows replace the upload
  let used=0;while(used<work){const next=live.iterator.next();if(next.done){finishReplay(db,job,next.value);db.run('DELETE FROM w_stream_replay');session.active=null;return {done:true,result:next.value,replayed:false};}used+=next.value;}
  live.done+=used;db.run('UPDATE w_stream_restore SET expires=? WHERE job=?',now+TTL,job);return {done:false,work:Math.round(live.done),total:live.total};
 });}catch(e){session.active=null;discardReplay(db,initialize);throw e;}
}
// Called before any other use of the workspace. An abandoned or interrupted
// replay heals itself to an empty workspace; an active one keeps others out.
export function guardReplay(db,initialize,session,{now=Date.now(),idle=2*60*1000}={}){
 if(!session.active&&!pendingReplay(db))return false;
 if(session.active&&now-session.active.touched<idle)return true;
 session.active=null;discardReplay(db,initialize);return false;
}
