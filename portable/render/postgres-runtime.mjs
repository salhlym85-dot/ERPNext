// PostgreSQL is the durable authority. The unchanged synchronous SQLite
// business engine executes a verified image in memory. Changed pages and
// the generation/hash are committed atomically under a per-object PG lock.
// No database image or credentials are stored on Render's ephemeral disk.
import pg from 'pg';
import {createHash} from 'node:crypto';
import {Storage} from './sqlite-runtime.mjs';
import {initializeNativeVault,nativeVaultFactory,guardedLegacyVaultFactory} from './postgres-vault.mjs';
const {Pool}=pg;
const sha=b=>createHash('sha256').update(b).digest('hex');
const idFor=(kind,name)=>sha(kind+'\0'+name);
const objectId=/^[a-f0-9]{64}$/;
const spaceId=/^[a-z][a-z0-9_-]{2,47}$/;
const kinds=new Set(['directory','workspace']);
const SCHEMA=`
CREATE TABLE IF NOT EXISTS next_runtime_object (
 space text NOT NULL, kind text NOT NULL CHECK(kind IN ('directory','workspace')),
 object_id text NOT NULL CHECK(object_id ~ '^[a-f0-9]{64}$'),
 generation bigint NOT NULL CHECK(generation>0), byte_length integer NOT NULL CHECK(byte_length>0),
 page_size integer NOT NULL CHECK(page_size BETWEEN 512 AND 65536),
 image_hash text NOT NULL CHECK(image_hash ~ '^[a-f0-9]{64}$'), alarm_due bigint,
 PRIMARY KEY(space,kind,object_id));
CREATE TABLE IF NOT EXISTS next_runtime_page (
 space text NOT NULL, kind text NOT NULL, object_id text NOT NULL,
 page_no integer NOT NULL CHECK(page_no>=0), data bytea NOT NULL,
 PRIMARY KEY(space,kind,object_id,page_no),
 FOREIGN KEY(space,kind,object_id) REFERENCES next_runtime_object(space,kind,object_id) ON DELETE RESTRICT);
CREATE INDEX IF NOT EXISTS next_runtime_alarm ON next_runtime_object(space,alarm_due) WHERE alarm_due IS NOT NULL;
`;
function shape(image){
 if(image.length<100||image.subarray(0,16).toString('binary')!=='SQLite format 3\0')throw Error('Invalid SQLite image');
 const raw=image.readUInt16BE(16),pageSize=raw===1?65536:raw;
 if(pageSize<512||pageSize>65536||(pageSize&(pageSize-1))||image.length%pageSize)throw Error('Invalid SQLite page shape');
 return pageSize;
}
function validateHead(h,max){
 const length=Number(h.byte_length),page=Number(h.page_size),generation=BigInt(h.generation);
 if(generation<1n||!Number.isSafeInteger(length)||length<512||length>max||page<512||page>65536||(page&(page-1))||length%page||!objectId.test(h.image_hash))throw Error('Invalid persisted runtime metadata');
 return {length,page,generation};
}
export async function createPostgresRuntime({connectionString,space,classes,env,maxImageBytes=64*1024*1024,poolOptions={},nativeVault=false}){
 if(!connectionString||!spaceId.test(space??''))throw Error('DATABASE_URL and a valid NEXT_DB_NAMESPACE are required');
 if(!Number.isSafeInteger(maxImageBytes)||maxImageBytes<1024*1024||maxImageBytes>256*1024*1024)throw Error('Invalid runtime image capacity');
 const pool=new Pool({connectionString,max:12,connectionTimeoutMillis:10000,idleTimeoutMillis:30000,...poolOptions});
 pool.on('error',()=>{}); // idle connection loss is retried on the next checkout, never crashes the process
 // CREATE ... IF NOT EXISTS is not safe against concurrent first starts in
 // PostgreSQL: catalog inserts can race even when the DDL is conditional.
 // Serialize schema initialization across every namespace in this database.
 try{
  const client=await pool.connect();
  try{
   await client.query('BEGIN');
   await client.query("SELECT pg_advisory_xact_lock(hashtextextended('bizmind:runtime-schema:v1',0))");
   await client.query(SCHEMA);
   await initializeNativeVault(client,space,nativeVault);
   await client.query('COMMIT');
  }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}
  finally{client.release();}
 }catch(e){await pool.end();throw e;}
 env.NEXT_NATIVE_VAULT=nativeVault?nativeVaultFactory({pool,space,legacyObjectId:name=>idFor('workspace',name)}):guardedLegacyVaultFactory({pool,space});
 const entries=new Map(),readyAlarms=new Set();let closed=false,runningAlarms=0;
 // A monthly alarm holds its workspace transaction while it calls the
 // separate encrypted-vault object. Unbounded overdue alarms can reserve
 // every pool connection and then wait for another connection indefinitely.
 // Leave eight connections available for the four interactive HTTP requests
 // (each may also call a second object). At shutdown queued alarms remain
 // durable in PostgreSQL and will be recovered by the next process.
 const alarmCapacity=Math.max(1,Math.min(2,Math.floor((pool.options.max-8)/2)));
 const key=(kind,id)=>kind+':'+id;
 function entry(kind,id){
  if(!kinds.has(kind)||!objectId.test(id)||!classes[kind])throw Error('Invalid internal object');
  const k=key(kind,id);if(!entries.has(k))entries.set(k,{kind,id,tail:Promise.resolve(),busy:0,last:0,timer:null,storage:null,instance:null,image:null,generation:null,hash:null});
  return entries.get(k);
 }
 function discard(e){e.storage?.close();e.storage=null;e.instance=null;e.image=null;e.generation=null;e.hash=null;}
 function prune(){
  let bytes=[...entries.values()].reduce((n,e)=>n+(e.image?.length??0)*2,0);
  for(const e of [...entries.values()].sort((a,b)=>a.last-b.last)){if(bytes<=128*1024*1024)break;if(e.busy||!e.storage)continue;bytes-=e.image.length*2;discard(e);}
 }
 function enqueue(e,fn){
  e.busy++;let streaming=Promise.resolve();
  const p=e.tail.then(async()=>{
   const response=await fn();
   // The only lazy DB-backed response is an immutable monthly NDJSON archive.
   // Keep this object/cache pinned until the consumer finishes or cancels it.
   if(!(response instanceof Response)||!response.body||!response.headers.get('Content-Type')?.startsWith('application/x-ndjson'))return response;
   const reader=response.body.getReader();let finish;streaming=new Promise(r=>{finish=r;});
   let ended=false;const release=()=>{if(!ended){ended=true;clearTimeout(timeout);finish();}};
   const timeout=setTimeout(()=>{reader.cancel('Archive stream timeout').catch(()=>{}).finally(release);},300000);timeout.unref();
   const body=new ReadableStream({async pull(c){try{const x=await reader.read();if(x.done){c.close();release();}else c.enqueue(x.value);}catch(e){c.error(e);release();}},async cancel(reason){try{await reader.cancel(reason);}finally{release();}}});
   return new Response(body,{status:response.status,headers:response.headers});
  });
  e.tail=p.then(()=>streaming).catch(()=>{}).finally(()=>{e.busy--;e.last=Date.now();prune();});
  return p;
 }
 function dispatchAlarms(){
  while(!closed&&runningAlarms<alarmCapacity&&readyAlarms.size){
   const e=readyAlarms.values().next().value;readyAlarms.delete(e);runningAlarms++;
   enqueue(e,()=>transact(e,async instance=>{
    const current=await e.storage.getAlarm();if(current===null||current>Date.now())return;
    await e.storage.deleteAlarm();
    try{await instance.alarm?.();}catch{await e.storage.setAlarm(Date.now()+60000);}
   })).catch(()=>{if(!closed)schedule(e,Date.now()+30000);}).finally(()=>{runningAlarms--;dispatchAlarms();});
  }
 }
 function schedule(e,due){
  clearTimeout(e.timer);e.timer=null;if(closed)return;
  // An intervening foreground request may cancel or postpone a queued alarm.
  readyAlarms.delete(e);
  if(due===null||due===undefined)return;
  const at=Number(due);if(!Number.isSafeInteger(at)||at<0)throw Error('Invalid persisted alarm');
  e.timer=setTimeout(()=>{e.timer=null;if(closed)return;readyAlarms.add(e);dispatchAlarms();},Math.max(1,Math.min(at-Date.now(),2147483647)));e.timer.unref();
 }
 async function load(client,e,h){
  if(!h){discard(e);e.storage=new Storage(':memory:',()=>{});}
  else{
   const meta=validateHead(h,maxImageBytes);
   if(e.storage&&e.generation===meta.generation&&e.hash===h.image_hash)return;
   discard(e);
   const rows=(await client.query('SELECT page_no,data FROM next_runtime_page WHERE space=$1 AND kind=$2 AND object_id=$3 ORDER BY page_no',[space,e.kind,e.id])).rows;
   if(rows.length!==meta.length/meta.page)throw Error('Incomplete persisted runtime image');
   const image=Buffer.alloc(meta.length);
   for(let i=0;i<rows.length;i++){const r=rows[i];if(r.page_no!==i||!Buffer.isBuffer(r.data)||r.data.length!==meta.page)throw Error('Invalid persisted runtime page');r.data.copy(image,i*meta.page);}
   if(shape(image)!==meta.page||sha(image)!==h.image_hash)throw Error('Persisted runtime image integrity mismatch');
   e.storage=new Storage(':memory:',()=>{},image);e.image=image;e.generation=meta.generation;e.hash=h.image_hash;
   if((await e.storage.getAlarm())!==(h.alarm_due===null?null:Number(h.alarm_due)))throw Error('Persisted alarm integrity mismatch');
  }
  e.instance=new classes[e.kind]({storage:e.storage,id:{toString:()=>e.id}},env);
 }
 async function persist(client,e,h){
  const image=Buffer.from(e.storage.db.serialize()),page=shape(image);
  if(image.length>maxImageBytes)throw Error('Workspace archive capacity reached; operation not committed');
  const hash=sha(image),due=await e.storage.getAlarm();
  if(h&&e.hash===hash)return {image:e.image,generation:e.generation,hash,due};
  const generation=h?BigInt(h.generation)+1n:1n;
  if(!h)await client.query('INSERT INTO next_runtime_object VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[space,e.kind,e.id,String(generation),image.length,page,hash,due]);
  const old=e.image,oldPage=h?Number(h.page_size):null;
  // Commit only changed pages; unchanged historical data never crosses the network.
  let indexes=[],chunks=[];
  const flush=async()=>{if(!indexes.length)return;await client.query('INSERT INTO next_runtime_page(space,kind,object_id,page_no,data) SELECT $1,$2,$3,x.n,x.data FROM unnest($4::integer[],$5::bytea[]) AS x(n,data) ON CONFLICT(space,kind,object_id,page_no) DO UPDATE SET data=EXCLUDED.data',[space,e.kind,e.id,indexes,chunks]);indexes=[];chunks=[];};
  for(let i=0;i<image.length/page;i++){const p=image.subarray(i*page,(i+1)*page);if(old&&oldPage===page&&old.length>=(i+1)*page&&p.equals(old.subarray(i*page,(i+1)*page)))continue;indexes.push(i);chunks.push(p);if(indexes.length>=128)await flush();}
  await flush();
  if(h){await client.query('DELETE FROM next_runtime_page WHERE space=$1 AND kind=$2 AND object_id=$3 AND page_no>=$4',[space,e.kind,e.id,image.length/page]);const r=await client.query('UPDATE next_runtime_object SET generation=$4,byte_length=$5,page_size=$6,image_hash=$7,alarm_due=$8 WHERE space=$1 AND kind=$2 AND object_id=$3 AND generation=$9',[space,e.kind,e.id,String(generation),image.length,page,hash,due,String(h.generation)]);if(r.rowCount!==1)throw Error('Runtime generation conflict');}
  return {image,generation,hash,due};
 }
 async function transact(e,fn){
  if(closed)throw Error('Runtime closed');
  const client=await pool.connect();let committed=false;
  try{
   await client.query('BEGIN');
   await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[space+':'+e.kind+':'+e.id]);
   const h=(await client.query('SELECT generation,byte_length,page_size,image_hash,alarm_due FROM next_runtime_object WHERE space=$1 AND kind=$2 AND object_id=$3',[space,e.kind,e.id])).rows[0];
   await load(client,e,h);const result=await fn(e.instance);const next=await persist(client,e,h);
   await client.query('COMMIT');committed=true;
   e.image=next.image;e.generation=next.generation;e.hash=next.hash;schedule(e,next.due);
   return result;
  }catch(error){if(!committed)await client.query('ROLLBACK').catch(()=>{});discard(e);throw error;}
  finally{client.release();}
 }
 // Recover scheduled jobs from authoritative relational metadata.
 try{const r=await pool.query('SELECT kind,object_id,alarm_due FROM next_runtime_object WHERE space=$1 AND alarm_due IS NOT NULL',[space]);for(const x of r.rows)schedule(entry(x.kind,x.object_id),x.alarm_due);}
 catch(e){closed=true;await pool.end();throw e;}
 return {namespace(kind){return {
  idFromName:name=>({toString:()=>idFor(kind,name)}),
  getByName:name=>({fetch:(input,init)=>{const e=entry(kind,idFor(kind,name)),request=input instanceof Request?input:new Request(input,{...init,...(init?.body instanceof ReadableStream?{duplex:'half'}:{})});return enqueue(e,()=>transact(e,o=>o.fetch(request)));}})
 };},async close(){closed=true;readyAlarms.clear();for(const e of entries.values())clearTimeout(e.timer);await Promise.allSettled([...entries.values()].map(e=>e.tail));for(const e of entries.values())discard(e);await pool.end();}};
}
