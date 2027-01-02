import {digest} from './monthly-backup-crypto.mjs?v=73';
// Self-contained encrypted NDJSON file, manifest itself authenticated and
// encrypted as the first chunk. The restore callbacks only access isolated
// stages; no commit until authenticated terminator plus physical file EOF.
import {STREAM_CHUNK_BYTES,isManualStream,isMonthlyStream,encryptArchiveChunks,encryptMonthlyArchiveChunks,restoreArchiveChunks,restoreMonthlyArchiveChunks,monthlyStreamHeader} from './archive-stream-crypto.mjs?v=73';
const ok=(v,m)=>{if(!v)throw Error(m);};
const encoder=new TextEncoder(),MAX_LINE=300*1024,MANIFEST_MAX=32768;
// Measured limit, not a format limit: restoring this much keeps its stage, the
// rebuilt rows and their indexes below the 1 GB a Durable Object may store on
// the free plan, and every request below 30 seconds of CPU time.
export const STREAM_REPLAY_LIMIT=192*1024*1024;
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
function manifestOK(m){ok(exact(m,['format','schemaVersion','tenant','captured','counts','bytes'])&&m.format==='NEXT-workspace-ndjson-v2'&&Number.isSafeInteger(m.schemaVersion)&&m.schemaVersion>=3&&m.schemaVersion<=91&&/^WS-[a-f0-9-]{36}$/.test(m.tenant)&&typeof m.captured==='string'&&Number.isFinite(Date.parse(m.captured))&&new Date(m.captured).toISOString()===m.captured&&m.counts&&typeof m.counts==='object'&&!Array.isArray(m.counts)&&Object.keys(m.counts).length<=200&&Object.values(m.counts).every(n=>Number.isSafeInteger(n)&&n>=0&&n<=5000000)&&Number.isSafeInteger(m.bytes)&&m.bytes>0&&m.bytes<=STREAM_REPLAY_LIMIT,'Invalid archive manifest');}
async function* withManifest(manifest,source){manifestOK(manifest);const raw=encoder.encode(JSON.stringify(manifest));ok(raw.length<=MANIFEST_MAX,'Invalid archive manifest size');yield raw;let n=0;for await(const p of source){ok(p instanceof Uint8Array&&p.length===Math.min(STREAM_CHUNK_BYTES,manifest.bytes-n)&&p.length>0,'Invalid snapshot chunk length');n+=p.length;yield p;}ok(n===manifest.bytes,'Incomplete snapshot');}
export function workspaceArchiveFrames(manifest,source,pass){return encryptArchiveChunks(withManifest(manifest,source),pass,{maxBytes:STREAM_REPLAY_LIMIT+MANIFEST_MAX});}
export function monthlyArchiveFrames(manifest,source,spki,meta){ok(manifest.tenant===meta.tenant,'Invalid monthly archive tenant');return encryptMonthlyArchiveChunks(withManifest(manifest,source),spki,meta,{maxBytes:STREAM_REPLAY_LIMIT+MANIFEST_MAX});}
export async function* encodeArchiveFrames(frames){for await(const f of frames){const line=encoder.encode(JSON.stringify(f)+'\n');ok(line.length<=MAX_LINE,'Invalid encrypted frame size');yield line;}}
export async function* decodeArchiveFrames(source,{canonical=false}={}){const d=new TextDecoder('utf-8',{fatal:true});let partial='';for await(const b of source){ok(b instanceof Uint8Array,'Invalid file bytes');const text=partial+d.decode(b,{stream:true}),lines=text.split('\n');partial=lines.pop();ok(partial.length<=MAX_LINE,'Invalid encrypted frame size');for(const line of lines){ok(line.length>0&&line.length<=MAX_LINE,'Invalid encrypted frame size');const frame=JSON.parse(line);ok(!canonical||JSON.stringify(frame)===line,'Noncanonical encrypted frame');yield frame;}}partial+=d.decode();ok(partial==='','Incomplete encrypted archive file');}
export async function* readFileBytes(file){const r=file.stream().getReader();try{for(;;){const v=await r.read();if(v.done)break;yield v.value;}}finally{try{await r.cancel();}catch{}r.releaseLock();}}
export async function restoreArchiveFile(frames,{pass,recoveryFile},callbacks){
 const iter=frames[Symbol.asyncIterator](),first=await iter.next();ok(!first.done&&first.value?.kind==='header','Invalid encrypted archive header');const h=first.value.meta,monthly=isMonthlyStream(h?.format);ok(monthly||isManualStream(h?.format),'Unsupported encrypted archive format');
 async function* all(){yield first.value;for(;;){const v=await iter.next();if(v.done)break;yield v.value;}}
 let manifest=null,manifestBytes=0,received=0,parts=0,began=false;
 const options={maxBytes:STREAM_REPLAY_LIMIT+MANIFEST_MAX,
 stage:async v=>{if(v.index===0){ok(v.bytes.length<=MANIFEST_MAX,'Invalid encrypted manifest');manifest=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(v.bytes));manifestOK(manifest);ok(!monthly||manifest.tenant===h.meta.tenant,'Invalid monthly archive tenant');manifestBytes=v.bytes.length;await callbacks.begin({job:v.archiveId,manifest});began=true;return;}
 ok(manifest&&v.index===parts+1&&v.bytes.length===Math.min(STREAM_CHUNK_BYTES,manifest.bytes-received)&&v.bytes.length>0,'Invalid snapshot chunk order or length');await callbacks.stage({job:v.archiveId,part:parts,bytes:v.bytes});parts++;received+=v.bytes.length;},
 complete:async v=>{ok(began&&received===manifest.bytes&&v.bytes===manifestBytes+received&&v.chunks===parts+1,'Incomplete archive');return callbacks.complete({job:v.archiveId,manifest});},
 abort:async v=>{if(began)await callbacks.abort({job:v.archiveId});}};
 try{return monthly?await restoreMonthlyArchiveChunks(all(),recoveryFile,pass,options):await restoreArchiveChunks(all(),pass,options);}finally{await iter.return?.();}
}

export async function verifyMonthlyStreamCipher(blob,expected){
 let sha='0'.repeat(64),count=0,total=0,last=false;for await(const frame of decodeArchiveFrames(readFileBytes(blob),{canonical:true})){ok(!last,'Unexpected encrypted data');if(count===0){ok(exact(frame,['kind','meta'])&&frame.kind==='header','Missing monthly backup header');monthlyStreamHeader(frame.meta);ok(frame.meta.meta.tenant===expected.tenant&&frame.meta.meta.slot===expected.slot&&(!expected.key_id||frame.meta.meta.keyId===expected.key_id)&&(!expected.captured||frame.meta.meta.capturedAt===expected.captured),'Invalid monthly archive scope');}else{ok(exact(frame,['kind','index','data'])&&frame.index===count-1&&['data','final'].includes(frame.kind)&&typeof frame.data==='string','Invalid monthly backup sequence');last=frame.kind==='final';}const line=JSON.stringify(frame)+'\n';total+=encoder.encode(line).length;sha=await digest(sha+'\n'+line);count++;}
 ok(last&&total===expected.bytes&&sha===expected.sha&&blob.size===total,'Backup integrity failed');return true;
}
