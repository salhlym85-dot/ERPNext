import {verifyExpenseArchiveAttachments} from './expense-attachments.mjs';
import {verifyArchivePayload,ARCHIVE_MAX_BYTES,ARCHIVE_CHUNK_BYTES} from './web/archive-crypto.mjs';
// The codec and the staged receiver share a single plaintext bound. Each
// upload is independently bounded and replayable; only commit mutates ERP rows.
export const RESTORE_BYTES=ARCHIVE_MAX_BYTES, CHUNK_BYTES=ARCHIVE_CHUNK_BYTES, CHUNK_REQUEST_MAX=300*1024;
const ok=(p,m)=>{if(!p)throw Error(m);};
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v),uuid=v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v);
const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
const owner=a=>ok(a?.role==='owner'&&typeof a.tenant==='string'&&typeof a.login==='string','Permission denied');
const tx=db=>({...db,transaction:f=>f()});
function init(db){db.transaction(()=>{db.run("CREATE TABLE IF NOT EXISTS w_restore_stage(tenant TEXT PRIMARY KEY,stage TEXT NOT NULL,actor TEXT NOT NULL,size INTEGER NOT NULL,digest TEXT NOT NULL,parts INTEGER NOT NULL,expires INTEGER NOT NULL,completed TEXT) STRICT");db.run("CREATE TABLE IF NOT EXISTS w_restore_chunk(tenant TEXT NOT NULL,stage TEXT NOT NULL,part INTEGER NOT NULL,data TEXT NOT NULL,PRIMARY KEY(tenant,stage,part)) STRICT");});}
function current(db,a){return db.rows('SELECT * FROM w_restore_stage WHERE tenant=?',a.tenant)[0];}
function remove(db,a){db.run('DELETE FROM w_restore_chunk WHERE tenant=?',a.tenant);db.run('DELETE FROM w_restore_stage WHERE tenant=?',a.tenant);}
function same(r,a,id,now){ok(r&&r.stage===id&&r.actor===a.login&&(r.completed!==null||r.expires>=now),'Invalid or expired restore stage');return r;}
function progress(db,a,r){return {stage:r.stage,parts:r.parts,received:db.rows('SELECT part FROM w_restore_chunk WHERE tenant=? AND stage=? ORDER BY part',a.tenant,r.stage).map(x=>x.part),completed:r.completed===null?null:JSON.parse(r.completed)};}
export function beginRestoreStage(db,a,v,now=Date.now()){
 owner(a);ok(exact(v,['stage','size','digest'])&&uuid(v.stage)&&Number.isSafeInteger(v.size)&&v.size>0&&v.size<=RESTORE_BYTES&&hex(v.digest),'Invalid restore stage manifest');init(db);
 return db.transaction(()=>{let r=current(db,a);if(r&&r.completed===null&&r.expires<now){remove(db,a);r=null;}
  if(r){ok(r.actor===a.login&&r.size===v.size&&r.digest===v.digest,'Existing restore stage must be completed or canceled');return progress(db,a,r);}
  ok(!db.rows('SELECT 1 FROM w_company WHERE tenant=?',a.tenant).length,'Workspace must be empty for recovery');
  db.run('INSERT INTO w_restore_stage VALUES(?,?,?,?,?,?,?,NULL)',a.tenant,v.stage,a.login,v.size,v.digest,Math.ceil(v.size/CHUNK_BYTES),now+2*60*60*1000);return progress(db,a,current(db,a));});
}
export function putRestoreChunk(db,a,v,now=Date.now()){
 owner(a);ok(exact(v,['stage','part','data'])&&uuid(v.stage)&&Number.isSafeInteger(v.part)&&v.part>=0&&typeof v.data==='string'&&v.data.length<=Math.ceil(CHUNK_BYTES/3)*4,'Invalid restore chunk');init(db);
 return db.transaction(()=>{const r=same(current(db,a),a,v.stage,now);ok(r.completed===null&&v.part<r.parts,'Invalid restore chunk state');let raw;try{raw=atob(v.data);}catch{throw Error('Invalid restore chunk encoding');}const expected=v.part===r.parts-1?r.size-CHUNK_BYTES*(r.parts-1):CHUNK_BYTES;ok(raw.length===expected&&btoa(raw)===v.data,'Invalid restore chunk length or encoding');const prior=db.rows('SELECT data FROM w_restore_chunk WHERE tenant=? AND stage=? AND part=?',a.tenant,r.stage,v.part)[0];if(prior){ok(prior.data===v.data,'Duplicate restore chunk content mismatch');return {part:v.part,replayed:true};}db.run('INSERT INTO w_restore_chunk VALUES(?,?,?,?)',a.tenant,r.stage,v.part,v.data);return {part:v.part,replayed:false};});
}
export async function commitRestoreStage(db,a,v,restore,now=Date.now()){
 owner(a);ok(exact(v,['stage'])&&uuid(v.stage),'Invalid restore stage identifier');init(db);const r=same(current(db,a),a,v.stage,now);if(r.completed!==null)return {result:JSON.parse(r.completed),replayed:true};
 const parts=db.rows('SELECT part,data FROM w_restore_chunk WHERE tenant=? AND stage=? ORDER BY part',a.tenant,r.stage);ok(parts.length===r.parts&&parts.every((x,i)=>x.part===i),'Missing restore chunks');const bytes=new Uint8Array(r.size);let offset=0;for(const part of parts){const raw=atob(part.data);for(let i=0;i<raw.length;i++)bytes[offset+i]=raw.charCodeAt(i);offset+=raw.length;}ok(offset===r.size&&await hash(bytes)===r.digest,'Invalid restore stage integrity');
 const archive=await verifyArchivePayload(new TextDecoder('utf-8',{fatal:true}).decode(bytes));await verifyExpenseArchiveAttachments(archive.payload);
 // Recheck the manifest under the same transaction as the full deterministic
 // replay and receipt. No financial write is committed if replay fails.
 return db.transaction(()=>{const latest=same(current(db,a),a,v.stage,now);ok(latest.digest===r.digest&&latest.size===r.size,'Invalid restore stage changed');if(latest.completed!==null)return {result:JSON.parse(latest.completed),replayed:true};const result=restore(tx(db),a,archive.payload);db.run('UPDATE w_restore_stage SET completed=? WHERE tenant=? AND stage=?',JSON.stringify(result),a.tenant,r.stage);db.run('DELETE FROM w_restore_chunk WHERE tenant=? AND stage=?',a.tenant,r.stage);return {result,replayed:false};});
}
export function abortRestoreStage(db,a,v){owner(a);ok(exact(v,[]),'Invalid restore cancellation');init(db);return db.transaction(()=>{const r=current(db,a);if(!r)return {canceled:false};ok(r.actor===a.login&&r.completed===null,'Permission denied');remove(db,a);return {canceled:true};});}
