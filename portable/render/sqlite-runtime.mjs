import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {mkdirSync,readdirSync,existsSync,writeFileSync,readFileSync,mkdtempSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {tmpdir} from 'node:os';
const digest=(kind,name)=>createHash('sha256').update(kind+'\0'+name).digest('hex');
const FILE=/^(directory|workspace)-[a-f0-9]{64}\.sqlite$/;
export function prepareDemoDirectory(path){
 const root=path?resolve(path):mkdtempSync(join(tmpdir(),'next-render-demo-'));
 mkdirSync(root,{recursive:true,mode:0o700});const marker=join(root,'.next-render-synthetic');
 if(!existsSync(marker)){if(readdirSync(root).length)throw Error('Refusing non-empty unmarked demo directory');writeFileSync(marker,'NEXT synthetic demo only\n',{mode:0o600,flag:'wx'});}
 if(readFileSync(marker,'utf8')!=='NEXT synthetic demo only\n')throw Error('Invalid demo directory marker');
 return root;
}
function lockDirectory(root){
 const lock=new DatabaseSync(join(root,'.runtime-lock.sqlite'));
 try{lock.exec('PRAGMA busy_timeout=0; BEGIN IMMEDIATE');}catch(e){lock.close();throw Error('Another NEXT process holds this demo directory');}
 return ()=>{try{lock.exec('ROLLBACK');}finally{lock.close();}};
}
export class Storage{
 constructor(path,onAlarm,image=null){this.db=new DatabaseSync(path);this.onAlarm=onAlarm;
  if(image)this.db.deserialize(image);
  this.db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS _next_runtime_alarm(id INTEGER PRIMARY KEY CHECK(id=1),due INTEGER NOT NULL) STRICT;');
  this.sql={exec:(sql,...params)=>({toArray:()=>this.db.prepare(sql).all(...params).map(row=>({...row}))})};
 }
 transactionSync(op){this.db.exec('BEGIN IMMEDIATE');try{const result=op();if(result&&typeof result.then==='function')throw Error('Async operation in SQL transaction');this.db.exec('COMMIT');return result;}catch(e){this.db.exec('ROLLBACK');throw e;}}
 async getAlarm(){return this.db.prepare('SELECT due FROM _next_runtime_alarm WHERE id=1').get()?.due??null;}
 async setAlarm(due){if(!Number.isSafeInteger(due)||due<0)throw Error('Invalid alarm time');this.db.prepare('INSERT INTO _next_runtime_alarm VALUES(1,?) ON CONFLICT(id) DO UPDATE SET due=excluded.due').run(due);this.onAlarm();}
 async deleteAlarm(){this.db.prepare('DELETE FROM _next_runtime_alarm WHERE id=1').run();this.onAlarm();}
 close(){this.db.close();}
}
export function createSQLiteRuntime(root,classes,env){
 const unlock=lockDirectory(root),objects=new Map();let closed=false;
 const enqueue=(entry,fn)=>{const p=entry.tail.then(fn);entry.tail=p.catch(()=>{});return p;};
 function schedule(entry){
  clearTimeout(entry.timer);if(closed)return;
  const due=entry.storage.db.prepare('SELECT due FROM _next_runtime_alarm WHERE id=1').get()?.due;
  if(due===undefined)return;
  entry.timer=setTimeout(()=>{if(closed)return;enqueue(entry,async()=>{
   const current=await entry.storage.getAlarm();if(current===null||current>Date.now())return;
   await entry.storage.deleteAlarm();
   try{await entry.instance.alarm?.();}catch{await entry.storage.setAlarm(Date.now()+60000);}
  }).finally(()=>schedule(entry)).catch(()=>{});},Math.max(1,Math.min(due-Date.now(),2147483647)));entry.timer.unref();
 }
 function object(kind,id){
  if(closed)throw Error('Runtime closed');const file=kind+'-'+id+'.sqlite';
  if(!FILE.test(file)||!classes[kind])throw Error('Invalid internal object');
  if(objects.has(file))return objects.get(file);
  const entry={tail:Promise.resolve(),timer:null};entry.storage=new Storage(join(root,file),()=>schedule(entry));
  entry.instance=new classes[kind]({storage:entry.storage,id:{toString:()=>id}},env);objects.set(file,entry);schedule(entry);return entry;
 }
 function namespace(kind){return {
  idFromName:name=>({toString:()=>digest(kind,name)}),
  getByName:name=>({fetch:(input,init)=>{const entry=object(kind,digest(kind,name));const request=input instanceof Request?input:new Request(input,{...init,...(init?.body instanceof ReadableStream?{duplex:'half'}:{})});return enqueue(entry,()=>entry.instance.fetch(request));}})
 };}
 // Recover persisted alarms even before the first new owner request.
 for(const file of readdirSync(root)){if(!FILE.test(file))continue;const [kind,id]=file.slice(0,-7).split('-');object(kind,id);}
 return {namespace,async close(){closed=true;for(const x of objects.values())clearTimeout(x.timer);await Promise.allSettled([...objects.values()].map(x=>x.tail));for(const x of objects.values())x.storage.close();unlock();}};
}
