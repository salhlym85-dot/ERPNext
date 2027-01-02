// Candidate streaming archive transport. Intentionally NOT wired to issuance,
// backup, restore or capacity until database-level replay/recovery is verified.
// Every chunk and terminal record is independently authenticated by AES-GCM.
// A consumer MUST stage chunks in isolation; only the verified EOF commits.
import {publicBackupKey,readRecoveryKeyFile,slotOK} from './monthly-backup-crypto.mjs?v=73';
// v3 compresses each chunk before encryption; v2 files remain readable.
export const STREAM_FORMAT='NEXT-chunked-workspace-v3',STREAM_MONTHLY_FORMAT='NEXT-chunked-monthly-v3';
const MANUAL_FORMATS=['NEXT-chunked-workspace-v2',STREAM_FORMAT],MONTHLY_FORMATS=['NEXT-chunked-monthly-v2',STREAM_MONTHLY_FORMAT];
export const isManualStream=f=>MANUAL_FORMATS.includes(f),isMonthlyStream=f=>MONTHLY_FORMATS.includes(f);
const compressed=meta=>meta.format===STREAM_FORMAT||meta.format===STREAM_MONTHLY_FORMAT;
const FORMAT=STREAM_FORMAT,ITERATIONS=600000;
export const STREAM_CHUNK_BYTES=192*1024,STREAM_TEST_BOUND=256*1024*1024;
// Data that does not compress grows slightly inside gzip.
export const STREAM_PACKED_BYTES=STREAM_CHUNK_BYTES+1024;
const utf8=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
const ok=(v,m)=>{if(!v)throw Error(m);};
const exact=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const bytes=v=>v instanceof Uint8Array;
function b64(v){let s='';for(let i=0;i<v.length;i+=8192)s+=String.fromCharCode(...v.subarray(i,i+8192));return btoa(s);}
function from64(v,max){ok(typeof v==='string'&&v.length<=Math.ceil(max/3)*4&&/^[A-Za-z0-9+/]*={0,2}$/.test(v),'Invalid archive frame');let s;try{s=atob(v);}catch{throw Error('Invalid archive frame');}const out=Uint8Array.from(s,c=>c.charCodeAt(0));ok(out.length<=max&&b64(out)===v,'Invalid archive frame');return out;}
// The output bound is enforced while reading, so a hostile chunk cannot expand
// past one normal chunk.
async function transform(part,stream,max,message){
 const writer=stream.writable.getWriter(),sent=writer.write(part).then(()=>writer.close());sent.catch(()=>{});const reader=stream.readable.getReader(),parts=[];let n=0;
 try{for(;;){const r=await reader.read();if(r.done)break;n+=r.value.length;ok(n<=max,message);parts.push(r.value);}await sent;}catch(e){reader.cancel().catch(()=>{});throw Error(message);}
 const out=new Uint8Array(n);let at=0;for(const p of parts){out.set(p,at);at+=p.length;}return out;
}
const pack=part=>transform(part,new CompressionStream('gzip'),STREAM_PACKED_BYTES,'Invalid compressed chunk'),unpack=part=>transform(part,new DecompressionStream('gzip'),STREAM_CHUNK_BYTES,'Invalid archive plaintext');
function header(v){ok(exact(v,['format','archiveId','kdf','iterations','salt','noncePrefix','chunkBytes'])&&isManualStream(v.format)&&/^[a-f0-9-]{36}$/.test(v.archiveId)&&v.kdf==='PBKDF2-SHA256'&&v.iterations===ITERATIONS&&v.chunkBytes===STREAM_CHUNK_BYTES,'Invalid archive header');const salt=from64(v.salt,16),prefix=from64(v.noncePrefix,8);ok(salt.length===16&&prefix.length===8,'Invalid archive header');return {salt,prefix,canonical:JSON.stringify([v.format,v.archiveId,v.kdf,v.iterations,v.salt,v.noncePrefix,v.chunkBytes])};}
async function key(pass,salt){ok(typeof pass==='string'&&pass.length>=16&&pass.length<=256,'Invalid recovery passphrase');const m=await crypto.subtle.importKey('raw',utf8.encode(pass),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:ITERATIONS,hash:'SHA-256'},m,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
function params(h,index,kind){ok(Number.isSafeInteger(index)&&index>=0&&index<2**32,'Invalid archive sequence');const iv=new Uint8Array(12);iv.set(h.prefix);new DataView(iv.buffer).setUint32(8,index);return {name:'AES-GCM',iv,additionalData:utf8.encode(JSON.stringify([h.canonical,kind,index])),tagLength:128};}
function bound(maxBytes){ok(Number.isSafeInteger(maxBytes)&&maxBytes>0&&maxBytes<=STREAM_TEST_BOUND,'Invalid archive bound');return maxBytes;}
async function* encryptFrames(source,meta,h,k,maxBytes){
 bound(maxBytes);let count=0,total=0;yield {kind:'header',meta};
 for await(const part of source){ok(bytes(part)&&part.length>0&&part.length<=STREAM_CHUNK_BYTES,'Invalid plaintext chunk');total+=part.length;ok(total<=maxBytes,'Archive exceeds configured bound');const cipher=await crypto.subtle.encrypt(params(h,count,'data'),k,compressed(meta)?await pack(part):part);yield {kind:'data',index:count,data:b64(new Uint8Array(cipher))};count++;}
 ok(count>0,'Empty archive');const final=utf8.encode(JSON.stringify({chunks:count,bytes:total}));yield {kind:'final',index:count,data:b64(new Uint8Array(await crypto.subtle.encrypt(params(h,count,'final'),k,final)))};
}
export async function* encryptArchiveChunks(source,pass,{maxBytes=STREAM_TEST_BOUND}={}){
 const meta={format:FORMAT,archiveId:crypto.randomUUID(),kdf:'PBKDF2-SHA256',iterations:ITERATIONS,salt:b64(crypto.getRandomValues(new Uint8Array(16))),noncePrefix:b64(crypto.getRandomValues(new Uint8Array(8))),chunkBytes:STREAM_CHUNK_BYTES},h=header(meta),k=await key(pass,h.salt);
 yield* encryptFrames(source,meta,h,k,maxBytes);
}
const monthlyMetadata=m=>exact(m,['tenant','slot','capturedAt','keyId'])&&/^WS-[a-f0-9-]{36}$/.test(m.tenant)&&slotOK(m.slot)&&typeof m.capturedAt==='string'&&Number.isFinite(Date.parse(m.capturedAt))&&new Date(m.capturedAt).toISOString()===m.capturedAt&&/^[a-f0-9]{64}$/.test(m.keyId);
export function monthlyStreamHeader(v){
 ok(exact(v,['format','archiveId','meta','wrapped','noncePrefix','chunkBytes'])&&isMonthlyStream(v.format)&&/^[a-f0-9-]{36}$/.test(v.archiveId)&&monthlyMetadata(v.meta)&&v.chunkBytes===STREAM_CHUNK_BYTES,'Invalid monthly archive header');
 const wrapped=from64(v.wrapped,384),prefix=from64(v.noncePrefix,8);ok(wrapped.length===384&&prefix.length===8,'Invalid monthly archive header');return {wrapped,prefix,canonical:JSON.stringify([v.format,v.archiveId,v.meta.tenant,v.meta.slot,v.meta.capturedAt,v.meta.keyId,v.wrapped,v.noncePrefix,v.chunkBytes])};
}
export async function* encryptMonthlyArchiveChunks(source,spki,metadata,{maxBytes=STREAM_TEST_BOUND}={}){
 const pub=await publicBackupKey(spki);ok(monthlyMetadata(metadata)&&pub.keyId===metadata.keyId,'Invalid backup metadata');const secret=crypto.getRandomValues(new Uint8Array(32));
 let k,meta;try{k=await crypto.subtle.importKey('raw',secret,{name:'AES-GCM'},false,['encrypt']);meta={format:STREAM_MONTHLY_FORMAT,archiveId:crypto.randomUUID(),meta:metadata,wrapped:b64(new Uint8Array(await crypto.subtle.encrypt({name:'RSA-OAEP'},pub.key,secret))),noncePrefix:b64(crypto.getRandomValues(new Uint8Array(8))),chunkBytes:STREAM_CHUNK_BYTES};}finally{secret.fill(0);}
 yield* encryptFrames(source,meta,monthlyStreamHeader(meta),k,maxBytes);
}
async function restoreFrames(source,open,{stage,complete,abort,maxBytes=STREAM_TEST_BOUND}){
 bound(maxBytes);ok([stage,complete,abort].every(x=>typeof x==='function'),'Isolated restore callbacks required');let h,k,meta,count=0,total=0,final=false;
 try{
  for await(const frame of source){
   if(!h){ok(exact(frame,['kind','meta'])&&frame.kind==='header','Missing archive header');meta=frame.meta;({h,k}=await open(meta));continue;}
   ok(!final&&exact(frame,['kind','index','data'])&&frame.index===count&&['data','final'].includes(frame.kind),'Invalid archive sequence');
   const cipher=from64(frame.data,frame.kind==='data'?(compressed(meta)?STREAM_PACKED_BYTES:STREAM_CHUNK_BYTES)+16:128);ok(cipher.length>=17,'Invalid archive ciphertext');
   let clear;try{clear=new Uint8Array(await crypto.subtle.decrypt(params(h,count,frame.kind),k,cipher));}catch{throw Error('Archive authentication failed');}
   if(frame.kind==='data'){if(compressed(meta))clear=await unpack(clear);ok(clear.length>0&&clear.length<=STREAM_CHUNK_BYTES,'Invalid archive plaintext');total+=clear.length;ok(total<=maxBytes,'Archive exceeds configured bound');await stage({archiveId:meta.archiveId,index:count,bytes:clear});count++;}
   else{let f;try{f=JSON.parse(decoder.decode(clear));}catch{throw Error('Invalid archive terminator');}ok(exact(f,['chunks','bytes'])&&count>0&&f.chunks===count&&f.bytes===total,'Invalid archive terminator');final=true;}
  }
  ok(final,'Missing authenticated archive terminator');
  return await complete({archiveId:meta.archiveId,chunks:count,bytes:total});
 }catch(e){try{await abort({archiveId:meta?.archiveId??null});}catch{throw Error('Archive restore failed; isolated staging cleanup requires recovery');}throw e;}
}

export function restoreArchiveChunks(source,pass,options){return restoreFrames(source,async meta=>{const h=header(meta);return {h,k:await key(pass,h.salt)};},options);}
export function restoreMonthlyArchiveChunks(source,recoveryFile,pass,options){return restoreFrames(source,async meta=>{const h=monthlyStreamHeader(meta),r=await readRecoveryKeyFile(recoveryFile,pass);ok(r.keyId===meta.meta.keyId,'Recovery key does not match this backup');const secret=new Uint8Array(await crypto.subtle.decrypt({name:'RSA-OAEP'},r.key,h.wrapped));try{ok(secret.length===32,'Invalid wrapped key');return {h,k:await crypto.subtle.importKey('raw',secret,{name:'AES-GCM'},false,['decrypt'])};}finally{secret.fill(0);}},options);}
