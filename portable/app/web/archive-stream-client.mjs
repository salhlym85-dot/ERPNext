import {isManualStream,isMonthlyStream,STREAM_CHUNK_BYTES} from './archive-stream-crypto.mjs?v=73';
import {workspaceArchiveFrames,encodeArchiveFrames,decodeArchiveFrames,readFileBytes,restoreArchiveFile,STREAM_REPLAY_LIMIT} from './archive-stream-file.mjs?v=73';
export const STREAM_FILE_MAX=Math.ceil((STREAM_REPLAY_LIMIT+65536)*4/3)+1024*1024;
const ok=(v,m)=>{if(!v)throw Error(m);};
const base64=b=>{let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s);};
export async function streamFileFormat(file){try{const head=await file.slice(0,8192).text(),end=head.indexOf('\n');if(end<0)return null;const f=JSON.parse(head.slice(0,end));return f.kind==='header'&&(isManualStream(f.meta?.format)||isMonthlyStream(f.meta?.format))?f.meta.format:null;}catch{return null;}}
export async function downloadStreamArchive(api,pass,progress=()=>{}){
 const s=await api('stream-export-begin',{});let count=0;const parts=[];async function* source(){let offset=0;while(offset!==null){const r=await fetch('/api/stream-export-range',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:s.id,offset})});ok(r.ok,'تعذر تنزيل جزء النسخة');const data=new Uint8Array(await r.arrayBuffer()),next=r.headers.get('X-NEXT-Snapshot-Next');ok(data.length>0&&data.length<=STREAM_CHUNK_BYTES,'تعذر التحقق من الجزء');count+=data.length;progress(count,s.manifest.bytes);offset=next==='end'?null:Number(next);ok(offset===null||offset===count,'تسلسل النسخة غير صالح');yield data;}}
 try{for await(const frame of encodeArchiveFrames(workspaceArchiveFrames(s.manifest,source(),pass)))parts.push(frame);return new Blob(parts,{type:'application/x-ndjson'});}finally{try{await api('stream-export-abort',{id:s.id});}catch{/* a new snapshot can replace only this temporary copy */}}
}
// A transport timeout is not proof that the atomic replay failed. Retry only
// the exact same idempotent staging or commit request, never a fresh job.
export async function retryArchiveCall(api,path,input,{sleep=ms=>new Promise(r=>setTimeout(r,ms)),attempts=3}={}){
 let last;for(let i=0;i<attempts;i++){try{return await api(path,input);}catch(e){last=e;if(e?.definitive||e?.message==='انتهت الجلسة'||i===attempts-1)throw e;await sleep(350*(2**i));}}throw last;
}
// The server rebuilds the books in several short requests. Repeating a request
// continues the same replay, or starts it again if the server lost its place.
export async function replayStreamArchive(api,job,progress=()=>{},{sleep}={}){
 for(let previous=0,restarts=0;;){const r=await retryArchiveCall(api,'stream-restore-replay',{job},{...(sleep?{sleep}:{}),attempts:5});if(r.done)return r;
  if(r.work<=previous&&++restarts>3)throw Error('تعذر إكمال إعادة بناء السجلات بعد عدة محاولات');previous=r.work;progress(r.work,r.total);}
}
export async function uploadStreamArchive(file,format,recoveryFile,pass,api,progress=()=>{}){
 ok(file.size<=STREAM_FILE_MAX,'حجم ملف الاستعادة يتجاوز الحد الحالي');let phase,done=0,total=0;
 return restoreArchiveFile(decodeArchiveFrames(readFileBytes(file)),{pass,recoveryFile},{
 begin:async({job,manifest})=>{const r=await retryArchiveCall(api,'stream-restore-begin',{job,manifest});phase=r.phase;total=manifest.bytes;},
 stage:async({job,part,bytes})=>{if(phase==='receiving'||phase==='verifying'){ // retry a prior receiving request with exactly the same bytes
   if(phase==='verifying')throw Error('جارٍ التحقق من محاولة سابقة؛ أعد المحاولة لاحقًا');
   const r=await retryArchiveCall(api,'stream-restore-chunk',{job,part,data:base64(bytes)});ok(r.nextPart>=part+1,'تعذر التحقق من جزء الاستعادة');}done+=bytes.length;progress(done,total);},
 complete:async({job})=>{if(phase!=='restored'){progress(total,total,'validate');await retryArchiveCall(api,'stream-restore-validate',{job});}return replayStreamArchive(api,job,(n,all)=>progress(n,all,'replay'));},
 // All bytes are isolated. Preserve a resumable upload on connection errors;
 // the owner can explicitly cancel without deleting business data.
 abort:async()=>{}});
}
