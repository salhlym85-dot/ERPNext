// Isolated v2 restore staging. Only a successfully authenticated complete
// client stream may call verification; the server independently validates
// all row schemas, counts, uniqueness, and authoritative financial replay.
// No public routes until the replay + capacity + monthly recovery gates pass.
import {createArchiveRowParser} from './archive-stream-parser.mjs';
import {verifyExpenseArchiveAttachments} from './expense-attachments.mjs';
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
function manifestJSON(manifest,schema,maxBytes){ok(exact(manifest,['format','schemaVersion','tenant','captured','counts','bytes'])&&manifest.format==='NEXT-workspace-ndjson-v2'&&Number.isSafeInteger(manifest.schemaVersion)&&manifest.schemaVersion>=3&&manifest.schemaVersion<=69&&tenant(manifest.tenant)&&typeof manifest.captured==='string'&&Number.isFinite(Date.parse(manifest.captured))&&new Date(manifest.captured).toISOString()===manifest.captured&&Number.isSafeInteger(manifest.bytes)&&manifest.bytes>0&&manifest.bytes<=maxBytes,'Invalid archive manifest');ok(Array.isArray(schema)&&schema.length>0&&exact(manifest.counts,schema.map(x=>x.table))&&schema.every(x=>Number.isSafeInteger(manifest.counts[x.table])&&manifest.counts[x.table]>=0&&manifest.counts[x.table]<=100000),'Invalid archive table counts');return JSON.stringify({format:manifest.format,schemaVersion:manifest.schemaVersion,tenant:manifest.tenant,captured:manifest.captured,counts:Object.fromEntries(schema.map(s=>[s.table,manifest.counts[s.table]])),bytes:manifest.bytes});}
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
 const parser=createArchiveRowParser(manifest,schema,{stage:async v=>{batch.push(v);},finish:async()=>db.transaction(()=>{checkLease();db.run("UPDATE w_stream_restore SET phase='validated',lease=NULL,lease_until=NULL WHERE job=?",job);return view(row(db,a,job));}),abort:async()=>reset()});
 for(let i=0;i<r.parts;i++){checkLease();const p=db.rows('SELECT data FROM w_stream_restore_chunk WHERE job=? AND part=?',job,i)[0];ok(p,'Missing restore chunk');await parser.push(bytes(p.data));db.transaction(()=>{checkLease();for(const v of batch)db.run('INSERT INTO w_stream_restore_row VALUES(?,?,?,?,?)',job,v.table,v.ordinal,v.primaryKey,JSON.stringify(v.row));});batch=[];}
 return await parser.complete();
 }catch(e){reset();throw e;}
}
// Candidate bounded semantic replay from the validated stage. The legacy
// validator is the only authority, not a raw financial row copy. The result
// and stage completion are committed in exactly the same SQLite transaction.
// A future scalable replay must prove its own semantic equivalence first.
export async function commitStreamRestore(db,a,job,schema,restore,{maxReplayBytes=32*1024*1024}={}){
 const r=row(db,a,job);if(r.phase==='restored')return {result:JSON.parse(r.result),replayed:true};ok(r.phase==='validated'&&r.bytes<=maxReplayBytes,'Restore replay exceeds validated capacity or stage incomplete');
 const manifest=JSON.parse(r.manifest);manifestJSON(manifest,schema,maxReplayBytes);const data={};for(const s of schema){const rows=[];let after=-1;for(;;){const page=db.rows('WITH page AS (SELECT ordinal,payload,length(CAST(payload AS BLOB)) n FROM w_stream_restore_row WHERE job=? AND table_name=? AND ordinal>? ORDER BY ordinal LIMIT 256), bounded AS (SELECT ordinal,payload,SUM(n) OVER(ORDER BY ordinal ROWS UNBOUNDED PRECEDING) bytes FROM page) SELECT ordinal,payload FROM bounded WHERE bytes<=? OR ordinal=? ORDER BY ordinal',job,s.table,after,2*1024*1024,after+1);if(!page.length)break;for(const v of page){ok(v.ordinal===after+1,'Invalid validated row order');rows.push(JSON.parse(v.payload));after=v.ordinal;}}ok(rows.length===manifest.counts[s.table],'Missing validated restore rows');data[s.table]=rows;}
 const archive={format:'NEXT-workspace-export-v1',schemaVersion:manifest.schemaVersion,tenant:manifest.tenant,exportedAt:manifest.captured,data};await verifyExpenseArchiveAttachments(archive);
 return db.transaction(()=>{const q=row(db,a,job);if(q.phase==='restored')return {result:JSON.parse(q.result),replayed:true};ok(q.phase==='validated'&&q.manifest===r.manifest,'Invalid restore stage changed');const result=restore(nested(db),a,archive);db.run("UPDATE w_stream_restore SET phase='restored',result=?,expires=? WHERE job=?",JSON.stringify(result),Date.now()+TTL,job);db.run('DELETE FROM w_stream_restore_row WHERE job=?',job);db.run('DELETE FROM w_stream_restore_chunk WHERE job=?',job);return {result,replayed:false};});
}
