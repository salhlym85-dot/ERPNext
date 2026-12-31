// Explicit branch attribution for non-POS services, without changing the
// financial engine or historical warehouse ownership. Source and branch
// witness must be posted within the same workspace transaction.
import {branchScopeAllows,validBranchCodes} from './branch-scope.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const schema=[
 "CREATE TABLE IF NOT EXISTS w_service_branch(tenant TEXT NOT NULL,source_type TEXT NOT NULL CHECK(source_type IN('Trade','Document')),source_id TEXT NOT NULL,branch TEXT NOT NULL,request TEXT NOT NULL,origin TEXT NOT NULL CHECK(origin IN('Explicit','Order','Quotation')),actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,source_type,source_id),UNIQUE(tenant,source_type,request)) STRICT",
 "CREATE TRIGGER IF NOT EXISTS w_service_branch_update BEFORE UPDATE ON w_service_branch BEGIN SELECT RAISE(ABORT,'Immutable service branch attribution'); END",
 "CREATE TRIGGER IF NOT EXISTS w_service_branch_delete BEFORE DELETE ON w_service_branch BEGIN SELECT RAISE(ABORT,'Immutable service branch attribution'); END",
 "CREATE TRIGGER IF NOT EXISTS w_service_branch_source BEFORE INSERT ON w_service_branch WHEN (NEW.source_type='Trade' AND NOT EXISTS(SELECT 1 FROM w_trade t WHERE t.tenant=NEW.tenant AND t.id=NEW.source_id AND t.request_id=NEW.request)) OR (NEW.source_type='Document' AND NOT EXISTS(SELECT 1 FROM p_doc d JOIN w_request r ON r.tenant=d.tenant AND r.doc=d.id WHERE d.tenant=NEW.tenant AND d.id=NEW.source_id AND d.sealed=1 AND r.request=NEW.request AND d.kind IN('Sales Invoice','Purchase Invoice','Customer Advance','Supplier Advance'))) OR (NEW.branch<>'MAIN' AND NOT EXISTS(SELECT 1 FROM w_branch b WHERE b.tenant=NEW.tenant AND b.code=NEW.branch)) BEGIN SELECT RAISE(ABORT,'Invalid service branch source'); END"
];
export function initializeServiceBranches(db){db.transaction(()=>{for(const q of schema)db.run(q);});}
export function serviceBranch(db,a,type,id){
 return db.rows('SELECT * FROM w_service_branch WHERE tenant=? AND source_type=? AND source_id=?',a.tenant,type,id)[0]??null;
}
function hasService(db,a,lines){
 return Array.isArray(lines)&&lines.some(l=>key(l.item)&&db.rows('SELECT 1 FROM w_item WHERE tenant=? AND code=? AND stock=0',a.tenant,l.item).length);
}
export function serviceBranchIntent(db,a,path,input){
 ok(input&&typeof input==='object'&&!Array.isArray(input),'Invalid service document');
 const explicit=Object.hasOwn(input,'branch');
 let mapped=null;
 if(path==='trade'&&typeof input.original==='string')mapped=serviceBranch(db,a,'Trade',input.original);
 if(path==='trade-invoice'&&typeof input.order==='string')mapped=serviceBranch(db,a,'Trade',input.order);
 if(explicit){
  ok(['invoice','trade','advance'].includes(path)&&key(input.branch),'Invalid explicit service branch');
  ok(path==='advance'||hasService(db,a,input.lines),'Explicit branch requires a service line');
  ok(!mapped||mapped.branch===input.branch,'Original service branch differs');
  if(path==='trade'&&input.original)ok(mapped,'An implicit-branch quotation cannot be reassigned during conversion');
 }
 const branch=explicit?input.branch:mapped?.branch??null,origin=mapped?(path==='trade'?'Quotation':'Order'):explicit?'Explicit':null;
 if(branch)ok(validBranchCodes(db,a,[branch])&&branchScopeAllows(a,[branch]),'Permission denied');
 // The original strict command and financial replay hash remain unchanged.
 const {branch:discard,...command}=input;
 return {command,branch,origin,type:path==='trade'?'Trade':'Document'};
}
function priorSource(db,a,type,request){
 return type==='Trade'?db.rows('SELECT id FROM w_trade WHERE tenant=? AND request_id=?',a.tenant,request)[0]?.id:db.rows('SELECT doc FROM w_request WHERE tenant=? AND request=?',a.tenant,request)[0]?.doc;
}
export function insertServiceBranch(db,a,type,id,request,branch,origin,created){
 ok(key(id)&&key(request)&&key(branch)&&['Trade','Document'].includes(type)&&['Explicit','Order','Quotation'].includes(origin),'Invalid service branch witness');
 db.run('INSERT INTO w_service_branch VALUES(?,?,?,?,?,?,?,?)',a.tenant,type,id,branch,request,origin,a.login,created);
 return serviceBranch(db,a,type,id);
}
export function postServiceBranchDocument(db,a,path,input,post,audit,created=new Date().toISOString()){
 ok(['invoice','trade','trade-invoice','advance'].includes(path),'Invalid service branch operation');
 const intent=serviceBranchIntent(db,a,path,input);
 return db.transaction(()=>{
  const prior=priorSource(db,a,intent.type,intent.command.requestId);
  if(prior){const b=serviceBranch(db,a,intent.type,prior);ok((b?.branch??null)===intent.branch&&(b?.origin??null)===intent.origin,'Document service branch conflict');}
  const result=post({...db,transaction:fn=>fn()},a,intent.command);
  ok(result&&key(result.id)&&(!prior||prior===result.id),'Invalid service branch source');
  if(intent.branch&&!prior){
   insertServiceBranch(db,a,intent.type,result.id,intent.command.requestId,intent.branch,intent.origin,created);
   audit(intent.type,result.id,intent.branch);
  }
  return result;
 });
}
