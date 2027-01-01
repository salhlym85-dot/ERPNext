// An owner may opt into copying encrypted vault artifacts to a folder. This
// is a browser capability, not a guarantee of writes while the app is closed.
import {digest,parseMonthlyEnvelope} from './monthly-backup-crypto.mjs?v=69';
import {verifyMonthlyStreamCipher} from './archive-stream-file.mjs?v=69';
const dbName='NEXT-local-backup-directory-v1',storeName='directories';
function open(){return new Promise((resolve,reject)=>{const req=indexedDB.open(dbName,1);req.onupgradeneeded=()=>req.result.createObjectStore(storeName);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
async function transact(mode,fn){const db=await open();try{return await new Promise((resolve,reject)=>{const tx=db.transaction(storeName,mode),req=fn(tx.objectStore(storeName));tx.oncomplete=()=>resolve(req.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error??Error('Folder storage aborted'));});}finally{db.close();}}
export const folderSupported=()=>typeof window.showDirectoryPicker==='function'&&typeof indexedDB!=='undefined';
export async function getFolder(actorKey){if(!folderSupported())return null;return await transact('readonly',s=>s.get(actorKey))??null;}
export async function chooseBackupFolder(actorKey){if(!folderSupported())throw Error('Local folder selection unavailable');const handle=await window.showDirectoryPicker({mode:'readwrite',id:'next-backups'});await transact('readwrite',s=>s.delete(actorKey+':verified'));await transact('readwrite',s=>s.put(handle,actorKey));return handle;}
export async function forgetBackupFolder(actorKey){await transact('readwrite',s=>s.delete(actorKey));await transact('readwrite',s=>s.delete(actorKey+':verified'));}
const locks=new Set();
// Only files created by this system, with tenant + artifact digest in names.
// Existing same-named files are never overwritten; integrity is verified.
export async function syncBackupFolder({actorKey,tenant,api,manual=false,handle=null}){
 if(!folderSupported()||locks.has(actorKey))return {state:'Unavailable'};
 locks.add(actorKey);try{
  const folder=handle??await getFolder(actorKey);if(!folder)return {state:'Unconfigured'};
  const query=await folder.queryPermission({mode:'readwrite'});if(query!=='granted')return {state:'PermissionRequired'};
  const {artifacts}=await api('backup-history'),records=await transact('readonly',s=>s.get(actorKey+':verified'))??{};let copied=0,verified=0;for(const row of artifacts){
   if(!/^[a-f0-9]{64}$/.test(row.sha)||!/^[a-z0-9-]+$/.test(row.slot))throw Error('Invalid backup record');
   const verify=async file=>{if(file.size!==row.bytes)return false;try{if(row.format==='v2')return await verifyMonthlyStreamCipher(file,{...row,tenant});const raw=await file.text(),envelope=parseMonthlyEnvelope(raw);return envelope.meta.tenant===tenant&&envelope.meta.slot===row.slot&&await digest(raw)===row.sha;}catch{return false;}};
   const filename='NEXT-'+tenant+'-'+row.slot+'-'+row.sha.slice(0,16)+'.nextbackup';
   let fileHandle=null;try{fileHandle=await folder.getFileHandle(filename);}catch(e){if(e.name!=='NotFoundError')throw e;}
   if(fileHandle){const file=await fileHandle.getFile(),cached=records[filename];if(file.size!==row.bytes||((manual||!cached||cached.sha!==row.sha||cached.modified!==file.lastModified)&&!await verify(file)))throw Error('Existing backup file differs; no file was overwritten');records[filename]={sha:row.sha,modified:file.lastModified};verified++;continue;}
   // The currently authenticated tenant is checked before local writes.
   const response=await fetch('/api/backup-download?slot='+encodeURIComponent(row.slot));if(!response.ok)throw Error('Backup download failed');
   const blob=await response.blob();if(!await verify(blob))throw Error('Backup integrity failed');
   // Check again after download so a concurrent file is not silently replaced.
   try{fileHandle=await folder.getFileHandle(filename);const file=await fileHandle.getFile();if(file.size!==row.bytes||!await verify(file))throw Error('Existing backup file differs; no file was overwritten');records[filename]={sha:row.sha,modified:file.lastModified};verified++;continue;}catch(e){if(e.name!=='NotFoundError')throw e;}
   fileHandle=await folder.getFileHandle(filename,{create:true});const writable=await fileHandle.createWritable();try{await writable.write(blob);await writable.close();}catch(e){try{await writable.abort();}catch{}throw e;}
   const saved=await fileHandle.getFile();if(!await verify(saved))throw Error('Local backup verification failed');records[filename]={sha:row.sha,modified:saved.lastModified};copied++;
  }
  await transact('readwrite',s=>s.put(records,actorKey+':verified'));return {state:'Verified',copied,verified,folder:folder.name};
 }finally{locks.delete(actorKey);}
}
