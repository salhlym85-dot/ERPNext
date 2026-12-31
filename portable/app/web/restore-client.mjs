import {ARCHIVE_MAX_BYTES,ARCHIVE_MAX_ENCRYPTED_BYTES,ARCHIVE_CHUNK_BYTES as CHUNK_BYTES} from './archive-crypto.mjs';
export const RESTORE_MAX_PLAINTEXT=ARCHIVE_MAX_BYTES;
export const RESTORE_MAX_ENCRYPTED=ARCHIVE_MAX_ENCRYPTED_BYTES;
const hex=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
function b64(b){let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s);}
export async function uploadRecoveryArchive(raw,api,progress=()=>{}){
 const bytes=new TextEncoder().encode(raw);if(!bytes.length||bytes.length>RESTORE_MAX_PLAINTEXT)throw Error('حجم النسخة خارج الحد المتاح');const manifest={stage:crypto.randomUUID(),size:bytes.length,digest:await hex(bytes)};
 const stage=await api('restore-stage-begin',manifest);if(stage.completed!==null)return {result:stage.completed,replayed:true};const parts=Math.ceil(bytes.length/CHUNK_BYTES);if(stage.parts!==parts||typeof stage.stage!=='string'||!Array.isArray(stage.received))throw Error('تعذر التحقق من جلسة الاستعادة');const received=new Set(stage.received);let done=received.size;progress(done,parts);
 const pending=Array.from({length:parts},(_,i)=>i).filter(i=>!received.has(i));for(let start=0;start<pending.length;start+=4){await Promise.all(pending.slice(start,start+4).map(async i=>{const r=await api('restore-stage-chunk',{stage:stage.stage,part:i,data:b64(bytes.subarray(i*CHUNK_BYTES,(i+1)*CHUNK_BYTES))});if(r.part!==i)throw Error('تعذر التحقق من جزء الاستعادة');progress(++done,parts);}));}
 return api('restore-stage-commit',{stage:stage.stage});
}
