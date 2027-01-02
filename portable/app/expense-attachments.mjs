import {verifyCommercialEvidenceArchive} from './commercial-evidence.mjs';
import {BUSINESS_BUDGET} from './archive-capacity.mjs';
import {ARCHIVE_TABLE_ROWS,StagedRows} from './archive-replay-rows.mjs';
// Immutable supporting evidence; never interpreted as a fiscal invoice.
// Base64 storage participates in the recoverable archive byte budget.
const ok=(v,m)=>{if(!v)throw Error(m);};
export const ATTACHMENT_MAX=1024*1024,ATTACHMENT_REQUEST_MAX=1400*1024;
const id=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const types={'application/pdf':'.pdf','image/png':'.png','image/jpeg':'.jpg'};
function evidence(v){
 ok(v&&Object.hasOwn(types,v.mime)&&typeof v.name==='string'&&v.name.length>0&&v.name.length<=120&&v.name.trim()===v.name&&!/[\u0000-\u001f\u007f\/\\]/.test(v.name)&&!/[\u202a-\u202e\u2066-\u2069]/.test(v.name),'Invalid attachment filename or type');
 const ext=v.name.toLowerCase().split('.').pop();ok(v.mime==='image/jpeg'?['jpeg','jpg'].includes(ext):'.'+ext===types[v.mime],'Invalid attachment extension');
 ok(typeof v.data==='string'&&v.data.length>0&&v.data.length<=Math.ceil(ATTACHMENT_MAX/3)*4,'Invalid attachment size');
 let s;try{s=atob(v.data);}catch{throw Error('Invalid attachment encoding');}
 ok(s.length>0&&s.length<=ATTACHMENT_MAX&&btoa(s)===v.data,'Invalid attachment encoding or size');
 const bytes=Uint8Array.from(s,ch=>ch.charCodeAt(0)),starts=(...n)=>n.every((b,i)=>bytes[i]===b);
 ok(v.mime==='application/pdf'?s.startsWith('%PDF-'):v.mime==='image/png'?starts(137,80,78,71,13,10,26,10):starts(255,216,255),'Invalid attachment file signature');return bytes;
}
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
export function initializeExpenseAttachments(db){
 db.transaction(()=>{db.run("CREATE TABLE IF NOT EXISTS e_attachment(tenant TEXT NOT NULL,id TEXT NOT NULL,source_kind TEXT NOT NULL CHECK(source_kind IN('direct','claim')),source_id TEXT NOT NULL,request TEXT NOT NULL,name TEXT NOT NULL,mime TEXT NOT NULL,bytes INTEGER NOT NULL CHECK(bytes>0 AND bytes<=1048576),sha256 TEXT NOT NULL CHECK(length(sha256)=64),data TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),UNIQUE(tenant,source_kind,source_id,sha256)) STRICT");
 db.run("CREATE TRIGGER IF NOT EXISTS e_attachment_source BEFORE INSERT ON e_attachment WHEN (NEW.source_kind='direct' AND NOT EXISTS(SELECT 1 FROM e_expense WHERE tenant=NEW.tenant AND id=NEW.source_id)) OR (NEW.source_kind='claim' AND NOT EXISTS(SELECT 1 FROM h_claim WHERE tenant=NEW.tenant AND id=NEW.source_id)) BEGIN SELECT RAISE(ABORT,'Invalid attachment source'); END");
 for(const e of ['update','delete'])db.run("CREATE TRIGGER IF NOT EXISTS e_attachment_"+e+" BEFORE "+e.toUpperCase()+" ON e_attachment BEGIN SELECT RAISE(ABORT,'Immutable attachment evidence'); END");});
}
const meta=({data,...v})=>v;
export function expenseAttachmentList(db,a,kind,source){return db.rows('SELECT id,source_kind,source_id,name,mime,bytes,sha256,actor,created FROM e_attachment WHERE tenant=? AND source_kind=? AND source_id=? ORDER BY created,id',a.tenant,kind,source);}
export function expenseAttachmentRead(db,a,idValue){ok(id(idValue),'Invalid attachment ID');const r=db.rows('SELECT * FROM e_attachment WHERE tenant=? AND id=?',a.tenant,idValue)[0];ok(r,'Unknown attachment');return r;}
export async function prepareEvidence(v){const bytes=evidence(v);return {bytes:bytes.length,sha256:await digest(bytes)};}
export async function prepareExpenseAttachment(v){ok(exact(v,['requestId','kind','source','name','mime','data'])&&id(v.requestId)&&id(v.source)&&['direct','claim'].includes(v.kind),'Invalid attachment request');return {...v,...await prepareEvidence(v)};}
export function storeExpenseAttachment(db,a,v){const prior=db.rows('SELECT * FROM e_attachment WHERE tenant=? AND request=?',a.tenant,v.requestId)[0];if(prior){ok(prior.source_kind===v.kind&&prior.source_id===v.source&&prior.name===v.name&&prior.mime===v.mime&&prior.data===v.data,'Duplicate attachment request conflict');return {row:meta(prior),replayed:true};}
 const existing=db.rows('SELECT * FROM e_attachment WHERE tenant=? AND source_kind=? AND source_id=? AND sha256=?',a.tenant,v.kind,v.source,v.sha256)[0];if(existing){ok(existing.data===v.data,'Invalid attachment digest collision');return {row:meta(existing),replayed:true};}
 const used=db.rows('SELECT stream_used used FROM w_archive_capacity WHERE tenant=?',a.tenant)[0]?.used??0;ok(used+v.data.length+4096<=BUSINESS_BUDGET-2*1024*1024,'Workspace archive capacity reserved for financial records');
 const newId='AT-'+crypto.randomUUID(),created=new Date().toISOString();
 db.run('INSERT INTO e_attachment VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',a.tenant,newId,v.kind,v.source,v.requestId,v.name,v.mime,v.bytes,v.sha256,v.data,a.login,created);return {row:meta(expenseAttachmentRead(db,a,newId)),replayed:false};
}
export async function attachmentBytes(row){const b=evidence(row);ok(b.length===row.bytes&&await digest(b)===row.sha256,'Invalid attachment integrity');return b;}
const verifiedArchives=new WeakMap();
export async function verifyExpenseArchiveAttachments(archive){
 await verifyCommercialEvidenceArchive(archive);
 const groups=[archive?.data?.e_attachment,archive?.data?.h_employee_attachment];if(groups.every(rows=>rows===undefined))return;
 for(let i=0;i<groups.length;i++){const rows=groups[i];if(rows===undefined)continue;ok((Array.isArray(rows)||rows instanceof StagedRows)&&rows.length<=ARCHIVE_TABLE_ROWS,'Invalid attachment archive');
 for(const r of rows){ok(r&&id(r.id)&&id(r.request)&&id(r.actor)&&(i===0?id(r.source_id)&&['direct','claim'].includes(r.source_kind):id(r.employee)&&['Identity','Contract','Certificate','Other'].includes(r.kind))&&typeof r.sha256==='string'&&/^[a-f0-9]{64}$/.test(r.sha256),'Invalid attachment archive metadata');await attachmentBytes(r);}}
 // Keep immutable string references rather than serializing every large attachment again.
 // Staged rows cannot change after this check, so the same view is its own proof.
 verifiedArchives.set(archive,groups.map(rows=>rows===undefined||rows instanceof StagedRows?rows:rows.map(r=>({...r}))));
}
export function requireExpenseArchiveProof(archive){
 const groups=[archive?.data?.e_attachment,archive?.data?.h_employee_attachment];if(!groups.some(rows=>rows?.length))return;
 const proof=verifiedArchives.get(archive);ok(proof&&groups.every((rows,i)=>rows===undefined||rows instanceof StagedRows?proof[i]===rows:Array.isArray(proof[i])&&rows.length===proof[i].length&&rows.every((r,j)=>r&&Object.keys(r).length===Object.keys(proof[i][j]).length&&Object.keys(r).every(k=>Object.hasOwn(proof[i][j],k)&&r[k]===proof[i][j][k]))),'Invalid or unverified attachment archive');
}
