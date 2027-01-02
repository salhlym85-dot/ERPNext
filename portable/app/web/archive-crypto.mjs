// Encrypt an operational archive inside the authorized owner's browser.
// The recovery passphrase never reaches the Worker or browser storage.
export const ARCHIVE_MAX_BYTES=16*1024*1024,ARCHIVE_MAX_ENCRYPTED_BYTES=Math.ceil((ARCHIVE_MAX_BYTES+16)/3)*4+512,ARCHIVE_CHUNK_BYTES=192*1024;
const FORMAT='NEXT-encrypted-workspace-v1',ITERATIONS=600000,MAX_BYTES=ARCHIVE_MAX_BYTES;
const utf8=new TextEncoder(),decode=new TextDecoder('utf-8',{fatal:true}),aad=utf8.encode(FORMAT);
function requireIt(v,m){if(!v)throw Error(m);}
function b64(bytes){let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);}
function from64(s,limit){requireIt(typeof s==='string'&&s.length<=Math.ceil(limit/3)*4&&/^[A-Za-z0-9+/]*={0,2}$/.test(s),'Invalid encrypted archive');let raw;try{raw=atob(s);}catch{throw Error('Invalid encrypted archive');}const out=Uint8Array.from(raw,c=>c.charCodeAt(0));requireIt(out.length<=limit&&b64(out)===s,'Invalid encrypted archive');return out;}
function pass(p){requireIt(typeof p==='string'&&p.length>=16&&p.length<=256,'Recovery passphrase must contain 16–256 characters');return utf8.encode(p);}
async function key(p,salt){const material=await crypto.subtle.importKey('raw',pass(p),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:ITERATIONS,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
export async function verifyArchivePayload(raw){
 requireIt(typeof raw==='string'&&utf8.encode(raw).length<=MAX_BYTES,'Archive size limit');
 let v;try{v=JSON.parse(raw);}catch{throw Error('Invalid workspace archive');}
 requireIt(v&&Object.keys(v).sort().join(',')==='payload,sha256'&&/^[a-f0-9]{64}$/.test(v.sha256)&&v.payload?.format==='NEXT-workspace-export-v1'&&[3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71,72,73,74,75,76,77,78,79,80,81,82,83,84,85,86,87,88,89,90,91,92].includes(v.payload.schemaVersion),'Invalid workspace archive');
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',utf8.encode(JSON.stringify(v.payload)))),b=>b.toString(16).padStart(2,'0')).join('');
 requireIt(hash===v.sha256,'Workspace archive integrity mismatch');return v;
}
export async function encryptWorkspaceArchive(raw,p){
 await verifyArchivePayload(raw);
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad,tagLength:128},await key(p,salt),utf8.encode(raw)));
 return JSON.stringify({format:FORMAT,kdf:'PBKDF2-SHA256',iterations:ITERATIONS,cipher:'AES-256-GCM',salt:b64(salt),iv:b64(iv),data:b64(cipher)});
}
export async function decryptWorkspaceArchive(raw,p){
 requireIt(typeof raw==='string'&&raw.length<=ARCHIVE_MAX_ENCRYPTED_BYTES,'Archive size limit');
 let a;try{a=JSON.parse(raw);}catch{throw Error('Invalid encrypted archive');}
 requireIt(a&&Object.keys(a).sort().join(',')==='cipher,data,format,iterations,iv,kdf,salt'&&a.format===FORMAT&&a.kdf==='PBKDF2-SHA256'&&a.iterations===ITERATIONS&&a.cipher==='AES-256-GCM','Invalid encrypted archive');
 const salt=from64(a.salt,16),iv=from64(a.iv,12),cipher=from64(a.data,MAX_BYTES+16);
 requireIt(salt.length===16&&iv.length===12&&cipher.length>=16,'Invalid encrypted archive');
 let plaintext;try{plaintext=decode.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:aad,tagLength:128},await key(p,salt),cipher));}catch{throw Error('Recovery passphrase or archive integrity invalid');}
 await verifyArchivePayload(plaintext);return plaintext;
}
