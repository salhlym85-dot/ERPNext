import {ARCHIVE_TABLE_ROWS,StagedRows,groupedRows} from './archive-replay-rows.mjs';
import {archiveBudget} from './archive-capacity.mjs';

// Customer purchase orders are opaque original evidence, not executable or
// trusted source documents. File extension and claimed MIME are not inspected.
const ok=(v,m)=>{if(!v)throw Error(m);};
export const COMMERCIAL_EVIDENCE_MAX=5*1024*1024,COMMERCIAL_EVIDENCE_REQUEST_MAX=Math.ceil(COMMERCIAL_EVIDENCE_MAX/3)*4+8192;
const CHUNK=384*1024,CHUNK64=CHUNK/3*4;
const code=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const purpose=v=>['CustomerPO','CustomerTimesheet'].includes(v);
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const filename=v=>typeof v==='string'&&v.length>0&&v.length<=180&&v.trim()===v&&v!=='.'&&v!=='..'&&!/[\u0000-\u001f\u007f\/\\\u202a-\u202e\u2066-\u2069]/.test(v)&&!/\p{Surrogate}/u.test(v);
const utc=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
function decode(s,limit=COMMERCIAL_EVIDENCE_MAX){
 ok(typeof s==='string'&&s.length>0&&s.length<=Math.ceil(limit/3)*4,'Invalid commercial evidence size');
 let raw;try{raw=atob(s);}catch{throw Error('Invalid commercial evidence encoding');}
 ok(raw.length>0&&raw.length<=limit&&btoa(raw)===s,'Invalid commercial evidence encoding or size');
 return Uint8Array.from(raw,c=>c.charCodeAt(0));
}
export function initializeCommercialEvidence(db){
 db.transaction(()=>{
  db.run("CREATE TABLE IF NOT EXISTS w_commercial_evidence(tenant TEXT NOT NULL,id TEXT NOT NULL,order_id TEXT NOT NULL,purpose TEXT NOT NULL CHECK(purpose IN('CustomerPO','CustomerTimesheet')),request TEXT NOT NULL,name TEXT NOT NULL,bytes INTEGER NOT NULL CHECK(bytes>0 AND bytes<=5242880),sha256 TEXT NOT NULL CHECK(length(sha256)=64),chunks INTEGER NOT NULL CHECK(chunks BETWEEN 1 AND 14),actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),UNIQUE(tenant,order_id,purpose,sha256)) STRICT");
  db.run("CREATE TABLE IF NOT EXISTS w_commercial_evidence_chunk(tenant TEXT NOT NULL,id TEXT NOT NULL,part INTEGER NOT NULL CHECK(part BETWEEN 0 AND 13),data TEXT NOT NULL CHECK(length(data)>0 AND length(data)<=524288),PRIMARY KEY(tenant,id,part)) STRICT");
  db.run("CREATE TABLE IF NOT EXISTS w_commercial_evidence_request(tenant TEXT NOT NULL,request TEXT NOT NULL,id TEXT NOT NULL,name TEXT NOT NULL,PRIMARY KEY(tenant,request)) STRICT");
  db.run("CREATE TRIGGER IF NOT EXISTS w_commercial_evidence_request_source BEFORE INSERT ON w_commercial_evidence_request WHEN NOT EXISTS(SELECT 1 FROM w_commercial_evidence WHERE tenant=NEW.tenant AND id=NEW.id) BEGIN SELECT RAISE(ABORT,'Invalid commercial evidence request'); END");
  db.run("CREATE INDEX IF NOT EXISTS w_commercial_evidence_order ON w_commercial_evidence(tenant,order_id,created,id)");
  db.run("CREATE TRIGGER IF NOT EXISTS w_commercial_evidence_source BEFORE INSERT ON w_commercial_evidence WHEN NOT EXISTS(SELECT 1 FROM w_trade WHERE tenant=NEW.tenant AND id=NEW.order_id AND kind='Sales Order') BEGIN SELECT RAISE(ABORT,'Invalid commercial evidence order'); END");
  db.run("CREATE TRIGGER IF NOT EXISTS w_commercial_evidence_chunk_source BEFORE INSERT ON w_commercial_evidence_chunk WHEN NOT EXISTS(SELECT 1 FROM w_commercial_evidence WHERE tenant=NEW.tenant AND id=NEW.id AND NEW.part<chunks) BEGIN SELECT RAISE(ABORT,'Invalid commercial evidence chunk'); END");
  for(const table of ['w_commercial_evidence','w_commercial_evidence_chunk','w_commercial_evidence_request'])for(const e of ['update','delete'])db.run('CREATE TRIGGER IF NOT EXISTS '+table+'_'+e+' BEFORE '+e.toUpperCase()+" ON "+table+" BEGIN SELECT RAISE(ABORT,'Immutable commercial evidence'); END");
 });
}
export async function prepareCommercialEvidence(v){
 ok(exact(v,['requestId','order','name','data',...(Object.hasOwn(v??{},'flow')?['flow']:[]),...(Object.hasOwn(v??{},'purpose')?['purpose']:[])])&&(!Object.hasOwn(v,'flow')||['trade','trade-invoice','service-progress','fulfillment'].includes(v.flow))&&(!Object.hasOwn(v,'purpose')||purpose(v.purpose))&&code(v.requestId)&&code(v.order)&&filename(v.name),'Invalid commercial evidence filename or request');
 const bytes=decode(v.data),sha256=await digest(bytes),chunks=[];
 for(let i=0;i<v.data.length;i+=CHUNK64)chunks.push(v.data.slice(i,i+CHUNK64));
 return {requestId:v.requestId,order:v.order,purpose:v.purpose??'CustomerPO',name:v.name,bytes:bytes.length,sha256,chunks};
}
export function commercialEvidenceList(db,a,order,p='CustomerPO'){ok(purpose(p),'Invalid commercial evidence purpose');return db.rows('SELECT id,order_id,purpose,name,bytes,sha256,actor,created FROM w_commercial_evidence WHERE tenant=? AND order_id=? AND purpose=? ORDER BY created,id',a.tenant,order,p);}
export function commercialEvidenceMeta(db,a,id){ok(code(id),'Invalid commercial evidence ID');const row=db.rows('SELECT * FROM w_commercial_evidence WHERE tenant=? AND id=?',a.tenant,id)[0];ok(row,'Unknown commercial evidence');return row;}
const storedChunks=(db,a,id)=>db.rows('SELECT part,data FROM w_commercial_evidence_chunk WHERE tenant=? AND id=? ORDER BY part',a.tenant,id);
function equalData(db,a,row,v){const chunks=storedChunks(db,a,row.id);return row.bytes===v.bytes&&row.sha256===v.sha256&&row.chunks===v.chunks.length&&chunks.length===v.chunks.length&&chunks.every((r,i)=>r.part===i&&r.data===v.chunks[i]);}
export function storeCommercialEvidence(db,a,v){
 const prior=db.rows('SELECT e.*,r.name requested_name FROM w_commercial_evidence_request r JOIN w_commercial_evidence e ON e.tenant=r.tenant AND e.id=r.id WHERE r.tenant=? AND r.request=?',a.tenant,v.requestId)[0];
 if(prior){ok(prior.order_id===v.order&&prior.purpose===v.purpose&&prior.requested_name===v.name&&equalData(db,a,prior,v),'Commercial evidence request conflict');return {id:prior.id,replayed:true};}
 const content=db.rows('SELECT * FROM w_commercial_evidence WHERE tenant=? AND order_id=? AND purpose=? AND sha256=?',a.tenant,v.order,v.purpose,v.sha256)[0];
 if(content){ok(equalData(db,a,content,v),'Commercial evidence digest collision');db.run('INSERT INTO w_commercial_evidence_request VALUES(?,?,?,?)',a.tenant,v.requestId,content.id,v.name);return {id:content.id,replayed:true};}
 ok(!db.rows('SELECT 1 FROM w_trade_link WHERE tenant=? AND order_id=?',a.tenant,v.order).length,'Order already invoiced; evidence locked');
 const used=db.rows('SELECT stream_used used FROM w_archive_capacity WHERE tenant=?',a.tenant)[0]?.used??0;
 ok(used+Math.ceil(v.bytes/3)*4+4096+v.chunks.length*512<=archiveBudget(db)-2*1024*1024,'Workspace archive capacity reserved for financial records');
 const id='CE-'+crypto.randomUUID(),created=new Date().toISOString();
 db.run('INSERT INTO w_commercial_evidence VALUES(?,?,?,?,?,?,?,?,?,?,?)',a.tenant,id,v.order,v.purpose,v.requestId,v.name,v.bytes,v.sha256,v.chunks.length,a.login,created);
 for(const [i,data] of v.chunks.entries())db.run('INSERT INTO w_commercial_evidence_chunk VALUES(?,?,?,?)',a.tenant,id,i,data);
 db.run('INSERT INTO w_commercial_evidence_request VALUES(?,?,?,?)',a.tenant,v.requestId,id,v.name);
 return {id,replayed:false};
}
async function checkedBytes(row,chunks){
 ok(code(row.id)&&/^CE-[a-f0-9-]{36}$/.test(row.id)&&code(row.order_id)&&purpose(row.purpose)&&code(row.request)&&filename(row.name)&&hash(row.sha256)&&code(row.actor)&&utc(row.created)&&Number.isSafeInteger(row.bytes)&&row.bytes>0&&row.bytes<=COMMERCIAL_EVIDENCE_MAX&&row.chunks===Math.ceil(row.bytes/CHUNK)&&chunks.length===row.chunks,'Invalid commercial evidence metadata');
 const b=new Uint8Array(row.bytes);let n=0;
 for(let i=0;i<chunks.length;i++){const r=chunks[i],part=decode(r.data,CHUNK);ok(r.part===i&&part.length===Math.min(CHUNK,row.bytes-n),'Invalid commercial evidence chunks');b.set(part,n);n+=part.length;}
 ok(n===row.bytes&&await digest(b)===row.sha256,'Invalid commercial evidence integrity');return b;
}
export async function commercialEvidenceBytes(db,a,row){return checkedBytes(row,storedChunks(db,a,row.id));}
const proofs=new WeakMap();
export async function verifyCommercialEvidenceArchive(archive){
 const rows=archive?.data?.w_commercial_evidence,c=archive?.data?.w_commercial_evidence_chunk,rq=archive?.data?.w_commercial_evidence_request;
 if(rows===undefined&&c===undefined&&rq===undefined)return;
 ok([rows,c,rq].every(v=>(Array.isArray(v)||v instanceof StagedRows)&&v.length<=ARCHIVE_TABLE_ROWS),'Invalid commercial evidence archive');
 const ids=new Set();for(const r of rows){ok(r&&r.tenant===archive.tenant&&!ids.has(r.id),'Invalid commercial evidence archive metadata');ids.add(r.id);}
 for(const r of c){ok(r&&r.tenant===archive.tenant&&ids.has(r.id)&&exact(r,['tenant','id','part','data']),'Invalid commercial evidence archive chunk');}
 // Only one file's chunks are held in memory at a time.
 const by=groupedRows(c,r=>r.id);
 for(const r of rows){ok(exact(r,['tenant','id','order_id','purpose','request','name','bytes','sha256','chunks','actor','created']),'Invalid commercial evidence archive metadata');await checkedBytes(r,by.get(r.id).sort((a,b)=>a.part-b.part));}
 const requests=new Map();for(const r of rq){ok(exact(r,['tenant','request','id','name'])&&r.tenant===archive.tenant&&code(r.request)&&ids.has(r.id)&&filename(r.name)&&!requests.has(r.request),'Invalid commercial evidence archived request');requests.set(r.request,r);}
 for(const r of rows){const request=requests.get(r.request);ok(request&&request.id===r.id&&request.name===r.name,'Invalid commercial evidence original request');}
 // Staged rows cannot change after this check, so the same view is its own proof.
 proofs.set(archive,[rows,c,rq].map(v=>v instanceof StagedRows?v:v.map(r=>({...r}))));
}
export function requireCommercialEvidenceProof(archive){
 const rows=archive?.data?.w_commercial_evidence,c=archive?.data?.w_commercial_evidence_chunk,rq=archive?.data?.w_commercial_evidence_request;if(!rows?.length&&!c?.length&&!rq?.length)return;
 const proof=proofs.get(archive);ok(proof&&[rows,c,rq].every((v,i)=>v instanceof StagedRows?proof[i]===v:Array.isArray(v)&&Array.isArray(proof[i])&&v.length===proof[i].length&&v.every((r,j)=>exact(r,Object.keys(proof[i][j]))&&Object.keys(r).every(k=>r[k]===proof[i][j][k]))),'Invalid or unverified commercial evidence archive');
}
