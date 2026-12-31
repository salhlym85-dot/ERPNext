// Bounded, internal snapshot-import proof. Authenticated tenant comes from
// the future server authorization layer, not request JSON. No live ERP writes.
const KEY=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/;
const HEX=/^[a-f0-9]{64}$/;
const MAX_CHUNK=100,MAX_PAGE=100,MAX_ROWS=1000000;
const invariant=(ok,msg)=>{if(!ok)throw new Error(msg);};
function key(v){invariant(typeof v==="string"&&KEY.test(v),"Invalid key");return v;}
function str(v){invariant(typeof v==="string"&&v.length>0&&v.length<=256,"Invalid catalog text");return v;}
function item(v){
 invariant(v&&typeof v==="object"&&typeof v.disabled==="boolean","Invalid item");
 return {code:str(v.code),label:str(v.label),group:str(v.group),disabled:v.disabled};
}
async function digest(value){
 const bytes=new TextEncoder().encode(JSON.stringify(value));
 return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
}
export async function manifestFor(items,chunkSize=MAX_CHUNK){
 invariant(Array.isArray(items)&&items.length>0&&items.length<=MAX_ROWS&&Number.isInteger(chunkSize)&&chunkSize>=1&&chunkSize<=MAX_CHUNK,"Invalid input size");
 const chunks=[];
 for(let n=0;n<items.length;n+=chunkSize){const data=items.slice(n,n+chunkSize).map(item);chunks.push({index:chunks.length,count:data.length,sha256:await digest(data),items:data});}
 return {count:items.length,chunks};
}
const schema=[
 "CREATE TABLE IF NOT EXISTS catalog_snapshot(tenant TEXT NOT NULL,version TEXT NOT NULL,manifest TEXT NOT NULL,total INTEGER NOT NULL CHECK(total>0),sealed INTEGER NOT NULL DEFAULT 0 CHECK(sealed IN(0,1)),PRIMARY KEY(tenant,version)) STRICT",
 "CREATE TABLE IF NOT EXISTS catalog_item(tenant TEXT NOT NULL,version TEXT NOT NULL,code TEXT NOT NULL,label TEXT NOT NULL,group_name TEXT NOT NULL,disabled INTEGER NOT NULL CHECK(disabled IN(0,1)),PRIMARY KEY(tenant,version,code),FOREIGN KEY(tenant,version) REFERENCES catalog_snapshot(tenant,version)) STRICT",
 "CREATE TABLE IF NOT EXISTS catalog_chunk(tenant TEXT NOT NULL,version TEXT NOT NULL,idx INTEGER NOT NULL,sha TEXT NOT NULL,count INTEGER NOT NULL CHECK(count>0),PRIMARY KEY(tenant,version,idx),FOREIGN KEY(tenant,version) REFERENCES catalog_snapshot(tenant,version)) STRICT",
 "CREATE TABLE IF NOT EXISTS catalog_active(tenant TEXT PRIMARY KEY,version TEXT NOT NULL,FOREIGN KEY(tenant,version) REFERENCES catalog_snapshot(tenant,version)) STRICT",
 "CREATE TRIGGER IF NOT EXISTS catalog_item_gate BEFORE INSERT ON catalog_item WHEN COALESCE((SELECT sealed FROM catalog_snapshot WHERE tenant=NEW.tenant AND version=NEW.version),-1)<>0 OR EXISTS(SELECT 1 FROM catalog_item WHERE tenant=NEW.tenant AND version=NEW.version AND code=NEW.code) BEGIN SELECT RAISE(ABORT,'snapshot frozen'); END",
 "CREATE TRIGGER IF NOT EXISTS catalog_chunk_gate BEFORE INSERT ON catalog_chunk WHEN COALESCE((SELECT sealed FROM catalog_snapshot WHERE tenant=NEW.tenant AND version=NEW.version),-1)<>0 OR EXISTS(SELECT 1 FROM catalog_chunk WHERE tenant=NEW.tenant AND version=NEW.version AND idx=NEW.idx) BEGIN SELECT RAISE(ABORT,'snapshot frozen'); END",
 "CREATE TRIGGER IF NOT EXISTS catalog_item_update BEFORE UPDATE ON catalog_item BEGIN SELECT RAISE(ABORT,'immutable item'); END",
 "CREATE TRIGGER IF NOT EXISTS catalog_item_delete BEFORE DELETE ON catalog_item BEGIN SELECT RAISE(ABORT,'immutable item'); END",
 "CREATE TRIGGER IF NOT EXISTS catalog_chunk_update BEFORE UPDATE ON catalog_chunk BEGIN SELECT RAISE(ABORT,'immutable chunk'); END",
 "CREATE TRIGGER IF NOT EXISTS catalog_chunk_delete BEFORE DELETE ON catalog_chunk BEGIN SELECT RAISE(ABORT,'immutable chunk'); END",
 "CREATE TRIGGER IF NOT EXISTS catalog_snapshot_insert BEFORE INSERT ON catalog_snapshot WHEN NEW.sealed<>0 OR EXISTS(SELECT 1 FROM catalog_snapshot WHERE tenant=NEW.tenant AND version=NEW.version) BEGIN SELECT RAISE(ABORT,'snapshot exists or sealed'); END",
 "CREATE TRIGGER IF NOT EXISTS catalog_snapshot_update BEFORE UPDATE ON catalog_snapshot WHEN OLD.sealed<>0 OR NEW.sealed<>1 OR NEW.tenant<>OLD.tenant OR NEW.version<>OLD.version OR NEW.manifest<>OLD.manifest OR NEW.total<>OLD.total OR (SELECT COUNT(*) FROM catalog_item WHERE tenant=OLD.tenant AND version=OLD.version)<>OLD.total BEGIN SELECT RAISE(ABORT,'invalid seal'); END",
 "CREATE TRIGGER IF NOT EXISTS catalog_snapshot_delete BEFORE DELETE ON catalog_snapshot BEGIN SELECT RAISE(ABORT,'immutable snapshot'); END",
 "CREATE TRIGGER IF NOT EXISTS catalog_active_insert BEFORE INSERT ON catalog_active WHEN COALESCE((SELECT sealed FROM catalog_snapshot WHERE tenant=NEW.tenant AND version=NEW.version),0)<>1 BEGIN SELECT RAISE(ABORT,'unsealed active'); END",
 "CREATE TRIGGER IF NOT EXISTS catalog_active_update BEFORE UPDATE ON catalog_active WHEN NEW.tenant<>OLD.tenant OR COALESCE((SELECT sealed FROM catalog_snapshot WHERE tenant=NEW.tenant AND version=NEW.version),0)<>1 BEGIN SELECT RAISE(ABORT,'unsealed active'); END"
];
export function initializeCatalog(db){for(const sql of schema)db.run(sql);}
function manifestOnly(manifest){
 invariant(manifest&&Number.isInteger(manifest.count)&&manifest.count>0&&manifest.count<=MAX_ROWS&&Array.isArray(manifest.chunks)&&manifest.chunks.length>0&&manifest.chunks.length<=10000,"Invalid manifest");
 let count=0;
 const chunks=manifest.chunks.map((c,i)=>{
  invariant(c.index===i&&Number.isInteger(c.count)&&c.count>0&&c.count<=MAX_CHUNK&&HEX.test(c.sha256),"Invalid chunk descriptor");
  count+=c.count;return {index:i,count:c.count,sha256:c.sha256};
 });
 invariant(count===manifest.count,"Manifest count mismatch");
 return {count,chunks};
}
export function beginCatalog(db,tenant,version,manifest){
 key(tenant);key(version);const trusted=manifestOnly(manifest);const encoded=JSON.stringify(trusted);
 return db.transaction(()=>{
  const old=db.rows("SELECT manifest,sealed FROM catalog_snapshot WHERE tenant=? AND version=?",tenant,version)[0];
  if(old){invariant(old.manifest===encoded,"Manifest conflict");return {replayed:true};}
  db.run("INSERT INTO catalog_snapshot(tenant,version,manifest,total,sealed) VALUES(?,?,?,?,0)",tenant,version,encoded,trusted.count);return {replayed:false};
 });
}
export async function appendCatalogChunk(db,tenant,version,index,raw){
 key(tenant);key(version);invariant(Number.isInteger(index)&&index>=0&&Array.isArray(raw)&&raw.length>0&&raw.length<=MAX_CHUNK,"Invalid chunk");
 const data=raw.map(item),sha=await digest(data);
 return db.transaction(()=>{
  const s=db.rows("SELECT manifest,sealed FROM catalog_snapshot WHERE tenant=? AND version=?",tenant,version)[0];invariant(s,"Missing snapshot");
  const c=JSON.parse(s.manifest).chunks[index];invariant(c&&c.count===data.length&&c.sha256===sha,"Chunk integrity mismatch");
  const receipt=db.rows("SELECT sha,count FROM catalog_chunk WHERE tenant=? AND version=? AND idx=?",tenant,version,index)[0];
  if(receipt){invariant(receipt.sha===sha&&receipt.count===data.length,"Receipt conflict");return {replayed:true};}
  invariant(s.sealed===0,"Snapshot sealed");
  for(const row of data)db.run("INSERT INTO catalog_item VALUES(?,?,?,?,?,?)",tenant,version,row.code,row.label,row.group,row.disabled?1:0);
  db.run("INSERT INTO catalog_chunk VALUES(?,?,?,?,?)",tenant,version,index,sha,data.length);return {replayed:false};
 });
}
export function activateCatalog(db,tenant,version){
 key(tenant);key(version);
 return db.transaction(()=>{
  const s=db.rows("SELECT manifest,total,sealed FROM catalog_snapshot WHERE tenant=? AND version=?",tenant,version)[0];invariant(s,"Missing snapshot");
  const m=JSON.parse(s.manifest),receipts=db.rows("SELECT idx,sha,count FROM catalog_chunk WHERE tenant=? AND version=? ORDER BY idx",tenant,version);
  invariant(receipts.length===m.chunks.length&&receipts.every((r,i)=>r.idx===i&&r.sha===m.chunks[i].sha256&&r.count===m.chunks[i].count),"Snapshot incomplete");
  invariant(db.rows("SELECT COUNT(*) AS n FROM catalog_item WHERE tenant=? AND version=?",tenant,version)[0].n===s.total,"Snapshot count mismatch");
  if(s.sealed===0)db.run("UPDATE catalog_snapshot SET sealed=1 WHERE tenant=? AND version=?",tenant,version);
  db.run("INSERT INTO catalog_active VALUES(?,?) ON CONFLICT(tenant) DO UPDATE SET version=excluded.version",tenant,version);
  return {version,count:s.total};
 });
}
export function catalogPage(db,tenant,{limit=50,cursor=null}={}){
 key(tenant);invariant(Number.isInteger(limit)&&limit>=1&&limit<=MAX_PAGE,"Invalid page limit");
 const a=db.rows("SELECT a.version,s.total FROM catalog_active a JOIN catalog_snapshot s ON s.tenant=a.tenant AND s.version=a.version WHERE a.tenant=? AND s.sealed=1",tenant)[0];
 invariant(a,"No active snapshot");
 if(cursor)invariant(cursor.version===a.version&&typeof cursor.after==="string","Stale snapshot cursor");
 const rows=cursor?db.rows("SELECT code,label,group_name AS groupName,disabled FROM catalog_item WHERE tenant=? AND version=? AND code>? ORDER BY code LIMIT ?",tenant,a.version,cursor.after,limit+1):db.rows("SELECT code,label,group_name AS groupName,disabled FROM catalog_item WHERE tenant=? AND version=? ORDER BY code LIMIT ?",tenant,a.version,limit+1);
 const more=rows.length>limit;
 const data=rows.slice(0,limit).map(row=>({code:row.code,label:row.label,group:row.groupName,disabled:!!row.disabled}));
 return {version:a.version,total:a.total,items:data,cursor:more?{version:a.version,after:data.at(-1).code}:null};
}
