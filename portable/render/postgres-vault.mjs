// Optional Render-only encrypted archive storage. Business objects and legacy
// vaults remain exactly as stored. Activation is a one-way per-tenant write
// fence: no legacy image is deleted, and the legacy reader remains available.
import {createHash} from 'node:crypto';
import {backupVaultName,checkEncryptedFrame,STREAM_VAULT_MAX} from '../app/monthly-backup-engine.mjs';
import {parseMonthlyEnvelope,slotOK,MONTHLY_MAX} from '../app/web/monthly-backup-crypto.mjs';
import {monthlyStreamHeader} from '../app/web/archive-stream-crypto.mjs';
import {decodeArchiveFrames} from '../app/web/archive-stream-file.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const tenantOK=v=>typeof v==='string'&&/^WS-[a-f0-9-]{36}$/.test(v);
const sha=v=>createHash('sha256').update(v).digest('hex');
const hashLine=(previous,line)=>sha(previous+'\n'+line);
const CHUNK=192*1024,READ_BATCH=8,MAX_PARTS=2048,ZERO='0'.repeat(64);
export const NATIVE_VAULT_BUDGET=128*1024*1024;
export const NATIVE_NAMESPACE_BUDGET=192*1024*1024;
const HEADERS={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','X-Frame-Options':'DENY','Permissions-Policy':'camera=(), microphone=(), geolocation=()'};
const selectFields='slot,key_id,captured,bytes,sha,parts,format';
const SCHEMA=`
CREATE TABLE IF NOT EXISTS next_native_vault_fence(
 space text NOT NULL, tenant text NOT NULL CHECK(tenant ~ '^WS-[a-f0-9-]{36}$'),
 legacy_object_id text NOT NULL CHECK(legacy_object_id ~ '^[a-f0-9]{64}$'),
 activated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(space,tenant), UNIQUE(space,legacy_object_id));
CREATE TABLE IF NOT EXISTS next_native_vault_artifact(
 space text NOT NULL, tenant text NOT NULL, slot text NOT NULL,
 key_id text NOT NULL CHECK(key_id ~ '^[a-f0-9]{64}$'), captured text NOT NULL,
 bytes integer NOT NULL CHECK(bytes>0), sha text NOT NULL CHECK(sha ~ '^[a-f0-9]{64}$'),
 parts integer NOT NULL CHECK(parts>0), format text NOT NULL CHECK(format IN ('v1','v2')),
 archive_id text, CHECK((format='v1' AND archive_id IS NULL) OR (format='v2' AND archive_id IS NOT NULL)),
 PRIMARY KEY(space,tenant,slot),
 FOREIGN KEY(space,tenant) REFERENCES next_native_vault_fence(space,tenant) ON DELETE RESTRICT);
CREATE TABLE IF NOT EXISTS next_native_vault_chunk(
 space text NOT NULL, tenant text NOT NULL, slot text NOT NULL, part integer NOT NULL CHECK(part>=0),
 data text NOT NULL CHECK(octet_length(data)>0 AND octet_length(data)<=307200),
 PRIMARY KEY(space,tenant,slot,part),
 FOREIGN KEY(space,tenant,slot) REFERENCES next_native_vault_artifact(space,tenant,slot) DEFERRABLE INITIALLY DEFERRED);
CREATE OR REPLACE FUNCTION next_native_vault_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Immutable native backup vault'; END $$;
CREATE OR REPLACE FUNCTION next_native_vault_guard_append() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM next_native_vault_artifact a WHERE a.space=NEW.space AND a.tenant=NEW.tenant AND a.slot=NEW.slot)
 THEN RAISE EXCEPTION 'Cannot append to committed native backup'; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION next_native_vault_guard_legacy() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s text; k text; id text;
BEGIN
 IF TG_OP='INSERT' THEN s:=NEW.space; k:=NEW.kind; id:=NEW.object_id;
 ELSE s:=OLD.space; k:=OLD.kind; id:=OLD.object_id; END IF;
 IF k='workspace' AND EXISTS(SELECT 1 FROM next_native_vault_fence f WHERE f.space=s AND f.legacy_object_id=id)
 THEN RAISE EXCEPTION 'Legacy backup vault is read-only after native cutover'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
DO $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='next_native_vault_fence'::regclass AND tgname='next_native_fence_immutable') THEN
  CREATE TRIGGER next_native_fence_immutable BEFORE UPDATE OR DELETE ON next_native_vault_fence FOR EACH ROW EXECUTE FUNCTION next_native_vault_immutable();
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='next_native_vault_artifact'::regclass AND tgname='next_native_artifact_immutable') THEN
  CREATE TRIGGER next_native_artifact_immutable BEFORE UPDATE OR DELETE ON next_native_vault_artifact FOR EACH ROW EXECUTE FUNCTION next_native_vault_immutable();
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='next_native_vault_chunk'::regclass AND tgname='next_native_chunk_immutable') THEN
  CREATE TRIGGER next_native_chunk_immutable BEFORE UPDATE OR DELETE ON next_native_vault_chunk FOR EACH ROW EXECUTE FUNCTION next_native_vault_immutable();
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='next_native_vault_chunk'::regclass AND tgname='next_native_chunk_append_guard') THEN
  CREATE TRIGGER next_native_chunk_append_guard BEFORE INSERT ON next_native_vault_chunk FOR EACH ROW EXECUTE FUNCTION next_native_vault_guard_append();
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='next_runtime_object'::regclass AND tgname='next_native_guard_legacy_object') THEN
  CREATE TRIGGER next_native_guard_legacy_object BEFORE INSERT OR UPDATE OR DELETE ON next_runtime_object FOR EACH ROW EXECUTE FUNCTION next_native_vault_guard_legacy();
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='next_runtime_page'::regclass AND tgname='next_native_guard_legacy_page') THEN
  CREATE TRIGGER next_native_guard_legacy_page BEFORE INSERT OR UPDATE OR DELETE ON next_runtime_page FOR EACH ROW EXECUTE FUNCTION next_native_vault_guard_legacy();
 END IF;
END $$;
`;
// Called inside the existing database-wide startup schema transaction. No
// schema or cutover writes are done for a disabled fresh namespace.
export async function initializeNativeVault(client,space,enabled){
 if(enabled){await client.query(SCHEMA);return;}
 const exists=(await client.query("SELECT to_regclass('next_native_vault_fence') AS name")).rows[0].name;
 if(exists){const active=(await client.query('SELECT 1 FROM next_native_vault_fence WHERE space=$1 LIMIT 1',[space])).rowCount;ok(!active,'Native backup vault is active; disabling it would hide backups');}
}
async function transaction(pool,fn){const c=await pool.connect();let broken=null;const connectionError=e=>{broken=e;};c.on('error',connectionError);
 try{await c.query('BEGIN');const r=await fn(c);if(broken)throw broken;await c.query('COMMIT');return r;}
 catch(e){await c.query('ROLLBACK').catch(err=>{broken??=err;});throw e;}
 finally{c.removeListener('error',connectionError);c.release(broken??undefined);}
}
async function* timedBody(body){const reader=body.getReader(),deadline=Date.now()+300000;let timer;
 try{for(;;){ok(Date.now()<deadline,'Backup stream timed out');const n=await Promise.race([reader.read(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Backup stream timed out')),Math.max(1,deadline-Date.now()));timer.unref?.();})]);clearTimeout(timer);ok(Date.now()<=deadline,'Backup stream timed out');if(n.done)break;yield n.value;}}
 finally{clearTimeout(timer);try{await reader.cancel();}catch{}reader.releaseLock();}
}
const lock=(c,key)=>c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[key]);
function rowOK(row){ok(row&&slotOK(row.slot)&&/^[a-f0-9]{64}$/.test(row.sha)&&/^[a-f0-9]{64}$/.test(row.key_id)&&typeof row.captured==='string'&&Number.isFinite(Date.parse(row.captured))&&new Date(row.captured).toISOString()===row.captured&&Number.isSafeInteger(row.bytes)&&row.bytes>0&&row.bytes<=STREAM_VAULT_MAX&&Number.isSafeInteger(row.parts)&&row.parts>0&&row.parts<=MAX_PARTS&&['v1','v2'].includes(row.format)&&(row.format!=='v1'||row.bytes<=MONTHLY_MAX&&row.parts===Math.ceil(row.bytes/CHUNK)),'Backup vault integrity failed');return row;}
function combine(legacy,native,budget){
 const artifacts=[...legacy.artifacts,...native].map(rowOK),slots=new Set();let usedBytes=0;
 for(const r of artifacts){ok(!slots.has(r.slot),'Backup vault slot collision');slots.add(r.slot);usedBytes+=r.bytes;}
 ok(Number.isSafeInteger(usedBytes),'Backup vault integrity failed');
 return {artifacts:artifacts.sort((a,b)=>b.captured.localeCompare(a.captured)||b.slot.localeCompare(a.slot)),usedBytes,budgetBytes:budget,warning:usedBytes>=budget*.8};
}
function response(slot,body,format){return body===null?new Response(null,{status:404,headers:HEADERS}):new Response(body,{headers:{...HEADERS,'Content-Type':format==='v2'?'application/x-ndjson':'application/json; charset=utf-8','Content-Disposition':'attachment; filename="NEXT-'+slot+'.nextbackup"'}});}
// A process started in legacy mode can outlive a cutover. Fail its backup
// operations closed after another process has fenced that tenant; ordinary
// fiscal requests are not affected. Older releases without this guard are
// still prevented from committing a legacy write by the database trigger.
export function guardedLegacyVaultFactory({pool,space}){
 return (tenant,legacy)=>{ok(tenantOK(tenant),'Invalid backup tenant');
  async function check(){const exists=(await pool.query("SELECT to_regclass('next_native_vault_fence') AS name")).rows[0].name;
   if(exists)ok(!(await pool.query('SELECT 1 FROM next_native_vault_fence WHERE space=$1 AND tenant=$2',[space,tenant])).rowCount,'Native backup vault is active; restart with native mode');
  }
  return Object.fromEntries(['history','store','storeStream','download'].map(name=>[name,async(...args)=>{await check();return legacy[name](...args);}]));
 };
}
export function nativeVaultFactory({pool,space,legacyObjectId,budget=NATIVE_VAULT_BUDGET,namespaceBudget=NATIVE_NAMESPACE_BUDGET}){
 ok(Number.isSafeInteger(budget)&&budget>0&&budget<=NATIVE_VAULT_BUDGET&&Number.isSafeInteger(namespaceBudget)&&namespaceBudget>=budget&&namespaceBudget<=NATIVE_NAMESPACE_BUDGET,'Invalid native vault capacity');
 return (tenant,legacy)=>{
  ok(tenantOK(tenant),'Invalid backup tenant');const id=legacyObjectId(backupVaultName(tenant)),args=[space,tenant];
  // Initializing the old object before fencing preserves even an empty
  // object's immutable identity. The same advisory key as the old writer
  // serializes activation with an in-flight legacy commit. The database
  // trigger then refuses every subsequent old image/page mutation.
  async function fence(){
   if((await pool.query('SELECT 1 FROM next_native_vault_fence WHERE space=$1 AND tenant=$2',args)).rowCount)return;
   await legacy.history();
   await transaction(pool,async c=>{await lock(c,space+':workspace:'+id);
    ok((await c.query("SELECT 1 FROM next_runtime_object WHERE space=$1 AND kind='workspace' AND object_id=$2",[space,id])).rowCount===1,'Legacy backup vault could not be verified');
    await c.query('INSERT INTO next_native_vault_fence(space,tenant,legacy_object_id) VALUES($1,$2,$3) ON CONFLICT(space,tenant) DO NOTHING',[...args,id]);
   });
  }
  const list=async(c=pool)=>(await c.query('SELECT '+selectFields+' FROM next_native_vault_artifact WHERE space=$1 AND tenant=$2 ORDER BY captured DESC,slot DESC',args)).rows;
  async function history(){await fence();return combine(await legacy.history(),await list(),budget);}
  const insertChunk=(c,slot,part,data)=>c.query('INSERT INTO next_native_vault_chunk(space,tenant,slot,part,data) VALUES($1,$2,$3,$4,$5)',[...args,slot,part,data]);
  const insertArtifact=async(c,meta,bytes,digest,parts,format,archiveId=null)=>rowOK((await c.query('INSERT INTO next_native_vault_artifact(space,tenant,slot,key_id,captured,bytes,sha,parts,format,archive_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING '+selectFields,[...args,meta.slot,meta.keyId,meta.capturedAt,bytes,digest,parts,format,archiveId])).rows[0]);
  async function storeLocked(meta,writer){await fence();const old=await legacy.history();
   return transaction(pool,async c=>{
    // Serialize writers across this namespace, not readers. This keeps the
    // aggregate preview allowance accurate even across tenants/replicas.
    await lock(c,space+':native-backup-writes:v1');
    const current=combine(old,await list(c),budget),prior=current.artifacts.find(r=>r.slot===meta.slot);
    if(prior)return {...prior,replayed:true};
    const total=Number((await c.query('SELECT COALESCE(SUM(bytes),0) AS n FROM next_native_vault_artifact WHERE space=$1',[space])).rows[0].n);
    const allowed=Math.min(budget-current.usedBytes,namespaceBudget-total);
    ok(allowed>0,'Backup vault capacity reached');
    return {...await writer(c,allowed),replayed:false};
   });
  }
  async function store(raw){const v=parseMonthlyEnvelope(raw);ok(v.meta.tenant===tenant,'Permission denied');const length=Buffer.byteLength(raw);
   ok(length===raw.length&&length<=MONTHLY_MAX,'Invalid backup size');
   return storeLocked(v.meta,async(c,allowed)=>{ok(length<=allowed,'Backup vault capacity reached');const parts=Math.ceil(length/CHUNK);
    for(let i=0;i<parts;i++)await insertChunk(c,v.meta.slot,i,raw.slice(i*CHUNK,(i+1)*CHUNK));
    return insertArtifact(c,v.meta,length,sha(raw),parts,'v1');
   });
  }
  async function storeStream(body){ok(body&&typeof body.getReader==='function','Invalid backup stream body');const it=decodeArchiveFrames(timedBody(body))[Symbol.asyncIterator]();
   try{const first=await it.next();ok(!first.done&&exact(first.value,['kind','meta'])&&first.value.kind==='header','Missing backup stream header');monthlyStreamHeader(first.value.meta);const h=first.value.meta,meta=h.meta;ok(meta.tenant===tenant,'Permission denied');
    return await storeLocked(meta,async(c,allowed)=>{let count=0,total=0,digest=ZERO,last=false;
     const push=async f=>{ok(count<MAX_PARTS,'Invalid backup stream size');const line=JSON.stringify(f)+'\n';total+=Buffer.byteLength(line);ok(total<=STREAM_VAULT_MAX,'Invalid backup stream size');ok(total<=allowed,'Backup vault capacity reached');digest=hashLine(digest,line);await insertChunk(c,meta.slot,count++,line);};
     await push(first.value);
     for(;;){const next=await it.next();if(next.done)break;ok(!last,'Unexpected backup data after terminator');checkEncryptedFrame(next.value,count);last=next.value.kind==='final';await push(next.value);}
     ok(last&&count>=3,'Incomplete backup stream');return insertArtifact(c,meta,total,digest,count,'v2',h.archiveId);
    });
   }finally{await it.return?.();}
  }
  async function* chunks(row){let part=0;
   while(part<row.parts){const rows=(await pool.query('SELECT part,data FROM next_native_vault_chunk WHERE space=$1 AND tenant=$2 AND slot=$3 AND part >= $4 ORDER BY part LIMIT $5',[...args,row.slot,part,Math.min(READ_BATCH,row.parts-part)])).rows;
    ok(rows.length>0,'Backup vault integrity failed');for(const r of rows){ok(r.part===part++&&typeof r.data==='string','Backup vault integrity failed');yield r.data;}
   }
   const extra=(await pool.query('SELECT 1 FROM next_native_vault_chunk WHERE space=$1 AND tenant=$2 AND slot=$3 AND part >= $4 LIMIT 1',[...args,row.slot,row.parts])).rowCount;ok(!extra,'Backup vault integrity failed');
  }
  async function download(slot){ok(slotOK(slot),'Invalid backup slot');const h=await history(),row=h.artifacts.find(r=>r.slot===slot);if(!row)return response(slot,null);
   const current=(await pool.query('SELECT '+selectFields+',archive_id FROM next_native_vault_artifact WHERE space=$1 AND tenant=$2 AND slot=$3',[...args,slot])).rows[0];
   if(!current)return legacy.download(slot);
   rowOK(current);let size=0,digest=ZERO,hash=createHash('sha256'),lines=[],part=0,last=false;
   const scope=m=>ok(m.tenant===tenant&&m.slot===slot&&m.keyId===current.key_id&&m.capturedAt===current.captured,'Backup vault integrity failed');
   for await(const text of chunks(current)){
    size+=Buffer.byteLength(text);ok(size<=current.bytes,'Backup vault integrity failed');
    if(current.format==='v2'){
     const f=JSON.parse(text);ok(JSON.stringify(f)+'\n'===text&&!last,'Backup vault integrity failed');
     if(!part){ok(exact(f,['kind','meta'])&&f.kind==='header','Backup vault integrity failed');monthlyStreamHeader(f.meta);scope(f.meta.meta);ok(f.meta.archiveId===current.archive_id,'Backup vault integrity failed');}
     else{checkEncryptedFrame(f,part);last=f.kind==='final';}
     part++;digest=hashLine(digest,text);
    }else{hash.update(text);lines.push(text);}
   }
   ok(size===current.bytes&&(current.format==='v2'?last&&part===current.parts&&part>=3&&digest===current.sha:hash.digest('hex')===current.sha),'Backup vault integrity failed');
   if(current.format==='v1'){const raw=lines.join('');scope(parseMonthlyEnvelope(raw).meta);return response(slot,raw,'v1');}
   // The immutable rows have already been verified. Read in bounded batches
   // for delivery; cancelling the browser stream releases the iterator.
   const it=chunks(current)[Symbol.asyncIterator](),encoder=new TextEncoder();
   return response(slot,new ReadableStream({async pull(controller){try{const n=await it.next();if(n.done)controller.close();else controller.enqueue(encoder.encode(n.value));}catch(e){controller.error(e);}},async cancel(){await it.return?.();}}),'v2');
  }
  return {history,store,storeStream,download};
 };
}
