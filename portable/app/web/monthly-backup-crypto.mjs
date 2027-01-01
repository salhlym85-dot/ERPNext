// Browser-only recovery key generation; the automatic scheduler receives only
// the public key. Standard RSA-OAEP/SHA-256 + AES-256-GCM envelope encryption.
import {ARCHIVE_MAX_BYTES,verifyArchivePayload} from './archive-crypto.mjs?v=72';
export const MONTHLY_FORMAT='NEXT-monthly-backup-v1',RECOVERY_FORMAT='NEXT-backup-recovery-key-v1',MONTHLY_MAX=Math.ceil((ARCHIVE_MAX_BYTES+16)/3)*4+4096;
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true}),iterations=600000;
const ok=(v,m)=>{if(!v)throw Error(m);};
const exact=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const b64=b=>{let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s);};
function bytes(v,max){ok(typeof v==='string'&&v.length<=Math.ceil(max/3)*4&&/^[A-Za-z0-9+/]*={0,2}$/.test(v),'Invalid backup encoding');const b=Uint8Array.from(atob(v),x=>x.charCodeAt(0));ok(b.length<=max&&b64(b)===v,'Invalid backup encoding');return b;}
export const digest=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',typeof b==='string'?enc.encode(b):b)),x=>x.toString(16).padStart(2,'0')).join('');
export async function publicBackupKey(spki){
 const raw=bytes(spki,1024),key=await crypto.subtle.importKey('spki',raw,{name:'RSA-OAEP',hash:'SHA-256'},true,['encrypt']);
 ok(key.algorithm.modulusLength===3072&&Array.from(key.algorithm.publicExponent).join(',')==='1,0,1','Invalid backup public key');
 const canonical=new Uint8Array(await crypto.subtle.exportKey('spki',key));ok(b64(canonical)===spki,'Invalid backup public key');return {key,keyId:await digest(canonical)};
}
async function passwordKey(pass,salt){ok(typeof pass==='string'&&pass.length>=16&&pass.length<=256,'Invalid recovery passphrase');const material=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
const keyAAD=(keyId,spki)=>enc.encode(RECOVERY_FORMAT+'|'+keyId+'|'+spki);
export async function createRecoveryKeyFile(pass){
 const pair=await crypto.subtle.generateKey({name:'RSA-OAEP',modulusLength:3072,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['encrypt','decrypt']);
 const spki=b64(new Uint8Array(await crypto.subtle.exportKey('spki',pair.publicKey))),keyId=(await publicBackupKey(spki)).keyId;
 const raw=new Uint8Array(await crypto.subtle.exportKey('pkcs8',pair.privateKey)),salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
 try{const data=b64(new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:keyAAD(keyId,spki)},await passwordKey(pass,salt),raw)));return JSON.stringify({format:RECOVERY_FORMAT,keyId,spki,salt:b64(salt),iv:b64(iv),iterations,data});}finally{raw.fill(0);}
}
export async function readRecoveryKeyFile(text,pass){
 ok(typeof text==='string'&&text.length<=16384,'Invalid recovery key file');const v=JSON.parse(text);ok(exact(v,['format','keyId','spki','salt','iv','iterations','data'])&&v.format===RECOVERY_FORMAT&&v.iterations===iterations,'Invalid recovery key file');
 const pub=await publicBackupKey(v.spki),salt=bytes(v.salt,16),iv=bytes(v.iv,12);ok(pub.keyId===v.keyId&&salt.length===16&&iv.length===12,'Invalid recovery key file');
 const raw=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:keyAAD(v.keyId,v.spki)},await passwordKey(pass,salt),bytes(v.data,4096)));
 try{const key=await crypto.subtle.importKey('pkcs8',raw,{name:'RSA-OAEP',hash:'SHA-256'},false,['decrypt']);ok(key.algorithm.modulusLength===3072,'Invalid recovery key');
  const proof=crypto.getRandomValues(new Uint8Array(32)),result=new Uint8Array(await crypto.subtle.decrypt({name:'RSA-OAEP'},key,await crypto.subtle.encrypt({name:'RSA-OAEP'},pub.key,proof)));ok(proof.every((x,i)=>result[i]===x),'Invalid recovery key association');return {key,spki:v.spki,keyId:v.keyId};
 }finally{raw.fill(0);}
}
export const slotOK=v=>typeof v==='string'&&(/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(v)||/^baseline-[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/.test(v));
const validMeta=m=>exact(m,['tenant','slot','capturedAt','keyId'])&&/^WS-[a-f0-9-]{36}$/.test(m.tenant)&&slotOK(m.slot)&&typeof m.capturedAt==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(m.capturedAt)&&Number.isFinite(Date.parse(m.capturedAt))&&/^[a-f0-9]{64}$/.test(m.keyId);
const aad=m=>enc.encode([MONTHLY_FORMAT,m.tenant,m.slot,m.capturedAt,m.keyId].join('|'));
export function parseMonthlyEnvelope(text){
 ok(typeof text==='string'&&text.length<=MONTHLY_MAX,'Invalid monthly backup size');const v=JSON.parse(text);ok(exact(v,['format','meta','iv','wrapped','data'])&&v.format===MONTHLY_FORMAT&&validMeta(v.meta)&&typeof v.data==='string'&&v.data.length<=Math.ceil((ARCHIVE_MAX_BYTES+16)/3)*4&&/^[A-Za-z0-9+/]*={0,2}$/.test(v.data),'Invalid monthly backup');ok(bytes(v.iv,12).length===12&&bytes(v.wrapped,384).length===384,'Invalid monthly backup');return v;
}
export async function encryptMonthlyArchive(raw,spki,meta){
 await verifyArchivePayload(raw);const pub=await publicBackupKey(spki);ok(validMeta(meta)&&pub.keyId===meta.keyId,'Invalid backup metadata');
 const secret=crypto.getRandomValues(new Uint8Array(32)),iv=crypto.getRandomValues(new Uint8Array(12));try{
 const key=await crypto.subtle.importKey('raw',secret,{name:'AES-GCM'},false,['encrypt']);
 const wrapped=b64(new Uint8Array(await crypto.subtle.encrypt({name:'RSA-OAEP'},pub.key,secret))),data=b64(new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(meta)},key,enc.encode(raw))));return JSON.stringify({format:MONTHLY_FORMAT,meta,iv:b64(iv),wrapped,data});
 }finally{secret.fill(0);}
}
export async function decryptMonthlyArchive(text,recoveryFile,pass){
 const v=parseMonthlyEnvelope(text),recovered=await readRecoveryKeyFile(recoveryFile,pass);ok(recovered.keyId===v.meta.keyId,'Recovery key does not match this backup');
 const secret=new Uint8Array(await crypto.subtle.decrypt({name:'RSA-OAEP'},recovered.key,bytes(v.wrapped,384)));try{
 ok(secret.length===32,'Invalid wrapped key');const key=await crypto.subtle.importKey('raw',secret,{name:'AES-GCM'},false,['decrypt']);const raw=dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(v.iv,12),additionalData:aad(v.meta)},key,bytes(v.data,ARCHIVE_MAX_BYTES+16)));await verifyArchivePayload(raw);return raw;
 }finally{secret.fill(0);}
}

export async function answerBackupChallenge(key,encrypted){const raw=new Uint8Array(await crypto.subtle.decrypt({name:'RSA-OAEP'},key,bytes(encrypted,384)));try{ok(raw.length===32,'Invalid backup challenge');return Array.from(raw,x=>x.toString(16).padStart(2,'0')).join('');}finally{raw.fill(0);}}
