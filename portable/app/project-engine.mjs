import {orderAllocated} from './order-cost-engine.mjs';
// Project analytical attribution of sealed actual income/expense GL legs.
// No financial journal is created or modified by assignment/release.
// Generic reversal legs inherit the current allocation of their original
// exact GL leg; invoice credit notes remain explicit separate sources.
const ok=(v,m)=>{if(!v)throw Error(m);};
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const txt=(v,max=120)=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const money=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e12;
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const canonical=v=>JSON.stringify(Array.isArray(v)?v.map(x=>JSON.parse(canonical(x))):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,JSON.parse(canonical(v[k]))])):v);
const schema=[
 "CREATE TABLE IF NOT EXISTS x_project(tenant TEXT NOT NULL,id TEXT NOT NULL,number TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,number),UNIQUE(tenant,request)) STRICT",
 "CREATE TABLE IF NOT EXISTS x_project_status(tenant TEXT NOT NULL,id TEXT NOT NULL,project TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),FOREIGN KEY(tenant,project) REFERENCES x_project(tenant,id)) STRICT",
 "CREATE TABLE IF NOT EXISTS x_project_alloc(tenant TEXT NOT NULL,id TEXT NOT NULL,project TEXT NOT NULL,request TEXT NOT NULL,leg TEXT NOT NULL,amount INTEGER NOT NULL CHECK(amount>0),input TEXT NOT NULL,result TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),FOREIGN KEY(tenant,project) REFERENCES x_project(tenant,id)) STRICT",
 "CREATE TABLE IF NOT EXISTS x_project_revision(tenant TEXT NOT NULL,id TEXT NOT NULL,project TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>=2),request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,project,revision),UNIQUE(tenant,request),FOREIGN KEY(tenant,project) REFERENCES x_project(tenant,id)) STRICT",
 "CREATE TRIGGER IF NOT EXISTS x_project_revision_seq BEFORE INSERT ON x_project_revision WHEN NEW.revision<>COALESCE((SELECT MAX(revision) FROM x_project_revision WHERE tenant=NEW.tenant AND project=NEW.project),1)+1 BEGIN SELECT RAISE(ABORT,'Project revision conflict'); END",
 "CREATE INDEX IF NOT EXISTS x_project_status_project ON x_project_status(tenant,project,id)",
 "CREATE INDEX IF NOT EXISTS x_project_alloc_leg ON x_project_alloc(tenant,leg)",
 "CREATE TABLE IF NOT EXISTS x_project_release(tenant TEXT NOT NULL,id TEXT NOT NULL,original TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,original),UNIQUE(tenant,request),FOREIGN KEY(tenant,original) REFERENCES x_project_alloc(tenant,id)) STRICT",
 ...['x_project','x_project_status','x_project_alloc','x_project_release','x_project_revision'].flatMap(t=>["CREATE TRIGGER IF NOT EXISTS "+t+"_update BEFORE UPDATE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable project history'); END","CREATE TRIGGER IF NOT EXISTS "+t+"_delete BEFORE DELETE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable project history'); END"])
];
export function initializeProjects(db){db.transaction(()=>{for(const q of schema)db.run(q);});}
function auth(a,cap='project:post'){ok(a&&key(a.tenant)&&key(a.login)&&a.capabilities?.includes(cap),'Permission denied');}
function read(db,a,t,k,id){return db.rows('SELECT * FROM '+t+' WHERE tenant=? AND '+k+'=?',a.tenant,id)[0];}
function replay(db,a,t,v){const old=read(db,a,t,'request',v.requestId);if(old){ok(old.actor===a.login&&old.input===canonical(v),'Project request conflict');return {...old,replayed:true};}return null;}
function next(db,a,t,prefix,max=2000){const n=db.rows('SELECT COUNT(*) n FROM '+t+' WHERE tenant=?',a.tenant)[0].n+1;ok(n<=99999999,'Project sequence capacity reached');return prefix+String(n).padStart(8,'0');}
function project(db,a,id){
 const r=read(db,a,'x_project','id',id);if(!r)return null;const status=db.rows('SELECT input FROM x_project_status WHERE tenant=? AND project=? ORDER BY rowid DESC LIMIT 1',a.tenant,id)[0];const rev=db.rows('SELECT revision,input FROM x_project_revision WHERE tenant=? AND project=? ORDER BY revision DESC LIMIT 1',a.tenant,id)[0],base=JSON.parse(r.input),detail=rev?JSON.parse(rev.input):null;return {...r,details:detail?{...base,name:detail.name,end:detail.end,budgetMinor:detail.budgetMinor}:base,revision:rev?.revision??1,status:status?JSON.parse(status.input).status:'Open'};
}
export function createProject(db,a,v,created=new Date().toISOString()){
 auth(a);ok(exact(v,['requestId','number','name','customer','start','end','budgetMinor'])&&key(v.requestId)&&key(v.number)&&txt(v.name)&&typeof v.customer==='string'&&(v.customer===''||key(v.customer))&&date(v.start)&&date(v.end)&&v.start<=v.end&&money(v.budgetMinor),'Invalid project');
 return db.transaction(()=>{
  const old=replay(db,a,'x_project',v);if(old)return old;
  const number=v.number.toUpperCase();ok(!read(db,a,'x_project','number',number),'Duplicate project number');
  if(v.customer)ok(db.rows("SELECT 1 FROM w_party WHERE tenant=? AND code=? AND kind='Customer'",a.tenant,v.customer).length,'Unknown project customer');
  const id=next(db,a,'x_project','PJ-',1000);db.run('INSERT INTO x_project VALUES(?,?,?,?,?,?,?)',a.tenant,id,number,v.requestId,canonical(v),a.login,created);return {...read(db,a,'x_project','id',id),replayed:false};
 });
}
// Name, planned end and cost budget may change without rewriting the
// original project or its accounting/customer attribution. Changes are
// append-only and optimistic; a completed project must be reopened first.
export function reviseProject(db,a,v,created=new Date().toISOString()){
 auth(a);ok(exact(v,['requestId','project','expectedRevision','name','end','budgetMinor','reason'])&&key(v.requestId)&&key(v.project)&&Number.isSafeInteger(v.expectedRevision)&&v.expectedRevision>=1&&txt(v.name)&&date(v.end)&&money(v.budgetMinor)&&txt(v.reason,256),'Invalid project revision');
 return db.transaction(()=>{const old=replay(db,a,'x_project_revision',v);if(old)return old;const p=project(db,a,v.project);ok(p?.status==='Open'&&p.revision===v.expectedRevision,'Project revision conflict or closed');ok(v.end>=p.details.start,'Invalid project dates');const id=next(db,a,'x_project_revision','PJR-');db.run('INSERT INTO x_project_revision VALUES(?,?,?,?,?,?,?,?)',a.tenant,id,v.project,p.revision+1,v.requestId,canonical(v),a.login,created);return {...read(db,a,'x_project_revision','id',id),replayed:false};});
}
export function setProjectStatus(db,a,v,created=new Date().toISOString()){
 auth(a);ok(exact(v,['requestId','project','status','reason'])&&key(v.requestId)&&key(v.project)&&['Open','Closed'].includes(v.status)&&txt(v.reason,256),'Invalid project status');
 return db.transaction(()=>{const old=replay(db,a,'x_project_status',v);if(old)return old;const p=project(db,a,v.project);ok(p&&p.status!==v.status,'Project already in status or unknown');if(v.status==='Closed'&&db.rows("SELECT 1 FROM sqlite_master WHERE type='table' AND name='x_task'").length)ok(!db.rows("SELECT 1 FROM x_task t WHERE t.tenant=? AND t.project=? AND COALESCE((SELECT json_extract(s.input,'$.status') FROM x_task_status s WHERE s.tenant=t.tenant AND s.task=t.id ORDER BY s.id DESC LIMIT 1),'Open')<>'Complete' LIMIT 1",a.tenant,v.project).length,'Finish project tasks before closing');if(v.status==='Closed'&&db.rows("SELECT 1 FROM sqlite_master WHERE type='table' AND name='x_project_milestone'").length)ok(!db.rows("SELECT 1 FROM x_project_milestone m WHERE m.tenant=? AND m.project=? AND json_extract(m.result,'$.status')='Planned' AND NOT EXISTS(SELECT 1 FROM x_project_milestone n WHERE n.tenant=m.tenant AND n.milestone=m.milestone AND n.revision>m.revision) LIMIT 1",a.tenant,v.project).length,'Review project milestones before closing');const id=next(db,a,'x_project_status','PS-');db.run('INSERT INTO x_project_status VALUES(?,?,?,?,?,?,?)',a.tenant,id,v.project,v.requestId,canonical(v),a.login,created);return {...read(db,a,'x_project_status','id',id),replayed:false};});
}
// Resolve source ledger evidence through the actual immutable row and
// canonical chart. GL index is stable; no amount or root from client.
function glLeg(db,a,id){
 const m=typeof id==='string'&&/^([PG]):([A-Za-z0-9_-]{1,80}):(0|[1-9][0-9]{0,2})$/.exec(id);if(!m)return null;
 const [,source,doc,i]=m,idx=Number(i);
 const r=source==='P'?db.rows("SELECT l.account,l.debit,l.credit,d.date,d.kind,NULL original,a.root FROM p_gl l JOIN p_doc d ON d.tenant=l.tenant AND d.id=l.id JOIN g_account a ON a.tenant=l.tenant AND a.code||' - '||a.name=l.account WHERE l.tenant=? AND l.id=? AND l.idx=? AND d.sealed=1 AND a.root IN('Income','Expense')",a.tenant,doc,idx)[0]:db.rows("SELECT a.code||' - '||a.name account,l.debit,l.credit,j.date,j.kind,j.original,a.root FROM g_line l JOIN g_journal j ON j.tenant=l.tenant AND j.id=l.id JOIN g_account a ON a.tenant=l.tenant AND a.code=l.account WHERE l.tenant=? AND l.id=? AND l.idx=? AND j.sealed=1 AND a.root IN('Income','Expense')",a.tenant,doc,idx)[0];
 if(!r)return null;
 const signed=r.root==='Income'?r.credit-r.debit:r.debit-r.credit;ok(Number.isSafeInteger(signed)&&signed!==0,'Invalid analytical GL amount');
 return {leg:id,account:r.account,date:r.date,root:r.root,signedMinor:signed,source,doc,idx,reversalOf:source==='G'&&r.kind==='Reversal'?'G:'+r.original+':'+idx:null};
}
function active(db,a,leg){return db.rows('SELECT x.* FROM x_project_alloc x WHERE x.tenant=? AND x.leg=? AND NOT EXISTS(SELECT 1 FROM x_project_release r WHERE r.tenant=x.tenant AND r.original=x.id) ORDER BY x.id',a.tenant,leg);}
const allocated=rows=>rows.reduce((n,r)=>{ok(Number.isSafeInteger(n+r.amount),'Analytical amount overflow');return n+r.amount;},0);
export function assignProjectGL(db,a,v,created=new Date().toISOString(),historical=false){
 auth(a);ok(exact(v,['requestId','project','leg','amountMinor','reason'])&&key(v.requestId)&&key(v.project)&&typeof v.leg==='string'&&money(v.amountMinor)&&v.amountMinor>0&&txt(v.reason,256),'Invalid project allocation');
 return db.transaction(()=>{
  const old=replay(db,a,'x_project_alloc',v);if(old)return old;const p=project(db,a,v.project),leg=glLeg(db,a,v.leg);
  ok(p?.status==='Open'&&leg&&!leg.reversalOf,'Invalid project or source GL leg');if(!historical&&leg.source==='G')ok(!db.rows("SELECT 1 FROM g_journal WHERE tenant=? AND id=? AND request LIKE 'NEXT-FISCAL-CLOSE:%'",a.tenant,leg.doc).length,'Fiscal closing transfers cannot be attributed to projects');
  ok(v.amountMinor<=Math.abs(leg.signedMinor)-allocated(active(db,a,v.leg))-orderAllocated(db,a,v.leg),'Project allocation exceeds source GL');
  const id=next(db,a,'x_project_alloc','PA-',5000),result=canonical({...leg,assignedMinor:v.amountMinor,signedAssignedMinor:Math.sign(leg.signedMinor)*v.amountMinor});
  db.run('INSERT INTO x_project_alloc VALUES(?,?,?,?,?,?,?,?,?,?)',a.tenant,id,v.project,v.requestId,v.leg,v.amountMinor,canonical(v),result,a.login,created);
  return {...read(db,a,'x_project_alloc','id',id),replayed:false};
 });
}
export function releaseProjectGL(db,a,v,created=new Date().toISOString()){
 auth(a);ok(exact(v,['requestId','original','reason'])&&key(v.requestId)&&key(v.original)&&txt(v.reason,256),'Invalid project allocation release');
 return db.transaction(()=>{const old=replay(db,a,'x_project_release',v);if(old)return old;
 const original=read(db,a,'x_project_alloc','id',v.original);ok(original&&!read(db,a,'x_project_release','original',v.original),'Unknown or already released allocation');
 ok(project(db,a,original.project)?.status==='Open','Reopen project before changing analytical allocations');
 const id=next(db,a,'x_project_release','REL-',5000);db.run('INSERT INTO x_project_release VALUES(?,?,?,?,?,?,?)',a.tenant,id,v.original,v.requestId,canonical(v),a.login,created);return {...read(db,a,'x_project_release','id',id),replayed:false};});
}
export function projectMasterRows(db,a){
 auth(a,'project:read');
 return db.rows("SELECT p.*,(SELECT json_extract(s.input,'$.status') FROM x_project_status s WHERE s.tenant=p.tenant AND s.project=p.id ORDER BY s.id DESC LIMIT 1) current_status,(SELECT x.input FROM x_project_revision x WHERE x.tenant=p.tenant AND x.project=p.id ORDER BY x.revision DESC LIMIT 1) revision_input,(SELECT MAX(x.revision) FROM x_project_revision x WHERE x.tenant=p.tenant AND x.project=p.id) current_revision FROM x_project p WHERE p.tenant=? ORDER BY p.id",a.tenant).map(({current_status,revision_input,current_revision,...r})=>{const base=JSON.parse(r.input),detail=revision_input?JSON.parse(revision_input):null;return {...r,details:detail?{...base,name:detail.name,end:detail.end,budgetMinor:detail.budgetMinor}:base,revision:current_revision??1,status:current_status??'Open'};});
}
export function projectReport(db,a,v){
 auth(a,'project:read');ok(exact(v,['from','to'])&&date(v.from)&&date(v.to)&&v.from<=v.to,'Invalid project report period');
 const projects=projectMasterRows(db,a).map(p=>({...p,revenueMinor:0,costMinor:0,marginMinor:0}));
 const byId=new Map(projects.map(p=>[p.id,p])),unallocated={revenueMinor:0,costMinor:0},total={revenueMinor:0,costMinor:0};
 // Read every source row and every active attribution once. Avoid per-row
 // ledger queries on a large report and fail closed on an unknown GL head.
 ok(!db.rows("SELECT 1 FROM p_gl l JOIN p_doc d ON d.tenant=l.tenant AND d.id=l.id LEFT JOIN g_account a ON a.tenant=l.tenant AND a.code||' - '||a.name=l.account WHERE l.tenant=? AND d.sealed=1 AND d.date BETWEEN ? AND ? AND a.code IS NULL LIMIT 1",a.tenant,v.from,v.to).length,'Unclassified financial GL head');
 const sourceRows=db.rows("SELECT 'P:'||l.id||':'||l.idx leg,'P' source,l.id doc,l.idx,l.account,l.debit,l.credit,d.date,d.kind,NULL original,a.root FROM p_gl l JOIN p_doc d ON d.tenant=l.tenant AND d.id=l.id JOIN g_account a ON a.tenant=l.tenant AND a.code||' - '||a.name=l.account WHERE l.tenant=? AND d.sealed=1 AND d.date BETWEEN ? AND ? AND a.root IN('Income','Expense') UNION ALL SELECT 'G:'||l.id||':'||l.idx leg,'G' source,l.id doc,l.idx,a.code||' - '||a.name account,l.debit,l.credit,j.date,j.kind,j.original,a.root FROM g_line l JOIN g_journal j ON j.tenant=l.tenant AND j.id=l.id JOIN g_account a ON a.tenant=l.tenant AND a.code=l.account WHERE l.tenant=? AND j.sealed=1 AND j.request NOT LIKE 'NEXT-FISCAL-CLOSE:%' AND j.date BETWEEN ? AND ? AND a.root IN('Income','Expense') ORDER BY leg",a.tenant,v.from,v.to,a.tenant,v.from,v.to);
 const byLeg=new Map();for(const r of db.rows("SELECT x.* FROM x_project_alloc x WHERE x.tenant=? AND NOT EXISTS(SELECT 1 FROM x_project_release z WHERE z.tenant=x.tenant AND z.original=x.id) ORDER BY x.id",a.tenant)){
  if(!byLeg.has(r.leg))byLeg.set(r.leg,[]);byLeg.get(r.leg).push(r);
 }
 const rows=sourceRows.map(r=>{
  const signed=r.root==='Income'?r.credit-r.debit:r.debit-r.credit;ok(Number.isSafeInteger(signed)&&signed!==0,'Invalid analytical GL amount');
  const leg={leg:r.leg,account:r.account,date:r.date,root:r.root,signedMinor:signed,source:r.source,doc:r.doc,idx:r.idx,reversalOf:r.source==='G'&&r.kind==='Reversal'?'G:'+r.original+':'+r.idx:null};
  const allocations=byLeg.get(leg.reversalOf??leg.leg)??[],field=leg.root==='Income'?'revenueMinor':'costMinor',sign=Math.sign(leg.signedMinor),n=allocated(allocations);
  ok(n<=Math.abs(leg.signedMinor),'Analytical source exceeds GL');
  total[field]+=leg.signedMinor;unallocated[field]+=sign*(Math.abs(leg.signedMinor)-n);
  for(const r of allocations){const p=byId.get(r.project);ok(p,'Missing allocated project');p[field]+=sign*r.amount;}
  return {...leg,unallocatedMinor:sign*(Math.abs(leg.signedMinor)-n),allocations:allocations.map(r=>({project:r.project,amountMinor:sign*r.amount,allocation:r.id,derived:!!leg.reversalOf}))};
 });
 for(const p of projects)p.marginMinor=p.revenueMinor-p.costMinor;
 for(const field of ['revenueMinor','costMinor'])ok(Number.isSafeInteger(total[field])&&total[field]===unallocated[field]+projects.reduce((n,p)=>n+p[field],0),'Project report does not reconcile with GL');
 return {from:v.from,to:v.to,projects,unallocated,total,rows};
}
