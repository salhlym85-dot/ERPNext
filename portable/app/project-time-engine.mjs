// Operational tasks and time evidence. Integer minute intervals and
// cross-project employee overlap protection. Billable estimates are not
// invoices, revenue or duplicated payroll cost.
import {employeeAt} from './hr-engine.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const txt=(v,max=120)=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const money=v=>Number.isSafeInteger(v)&&v>=0&&v<=1e12;
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const canonical=v=>JSON.stringify(Array.isArray(v)?v.map(x=>JSON.parse(canonical(x))):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,JSON.parse(canonical(v[k]))])):v);
const schema=[
 "CREATE TABLE IF NOT EXISTS x_task(tenant TEXT NOT NULL,id TEXT NOT NULL,project TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),FOREIGN KEY(tenant,project) REFERENCES x_project(tenant,id)) STRICT",
 "CREATE TABLE IF NOT EXISTS x_task_status(tenant TEXT NOT NULL,id TEXT NOT NULL,task TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),FOREIGN KEY(tenant,task) REFERENCES x_task(tenant,id)) STRICT",
 "CREATE TABLE IF NOT EXISTS x_task_revision(tenant TEXT NOT NULL,id TEXT NOT NULL,task TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>=2),request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,task,revision),UNIQUE(tenant,request),FOREIGN KEY(tenant,task) REFERENCES x_task(tenant,id)) STRICT",
 "CREATE TABLE IF NOT EXISTS x_project_milestone(tenant TEXT NOT NULL,id TEXT NOT NULL,project TEXT NOT NULL,milestone TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>=1),request TEXT NOT NULL,input TEXT NOT NULL CHECK(json_valid(input)),result TEXT NOT NULL CHECK(json_valid(result)),actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,milestone,revision),UNIQUE(tenant,request),FOREIGN KEY(tenant,project) REFERENCES x_project(tenant,id)) STRICT",
 "CREATE INDEX IF NOT EXISTS x_project_milestone_by_project ON x_project_milestone(tenant,project,milestone,revision)",
 "CREATE TRIGGER IF NOT EXISTS x_project_milestone_sequence BEFORE INSERT ON x_project_milestone WHEN NEW.revision<>COALESCE((SELECT MAX(revision) FROM x_project_milestone WHERE tenant=NEW.tenant AND milestone=NEW.milestone),0)+1 OR (NEW.revision=1 AND NEW.milestone<>NEW.id) OR (NEW.revision>1 AND NOT EXISTS(SELECT 1 FROM x_project_milestone WHERE tenant=NEW.tenant AND milestone=NEW.milestone AND revision=1 AND project=NEW.project)) BEGIN SELECT RAISE(ABORT,'Milestone revision conflict'); END",
 "CREATE TABLE IF NOT EXISTS x_task_dependency(tenant TEXT NOT NULL,id TEXT NOT NULL,task TEXT NOT NULL,predecessor TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL CHECK(json_valid(input)),actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),CHECK(task<>predecessor),FOREIGN KEY(tenant,task) REFERENCES x_task(tenant,id),FOREIGN KEY(tenant,predecessor) REFERENCES x_task(tenant,id)) STRICT",
 "CREATE INDEX IF NOT EXISTS x_task_dependency_pair ON x_task_dependency(tenant,task,predecessor,id)",
 "CREATE INDEX IF NOT EXISTS x_task_dependency_reverse ON x_task_dependency(tenant,predecessor,task,id)",
 "CREATE INDEX IF NOT EXISTS x_task_status_task ON x_task_status(tenant,task,id)",
 "CREATE INDEX IF NOT EXISTS x_task_by_project ON x_task(tenant,project,id)",
 "CREATE TRIGGER IF NOT EXISTS x_task_dependency_project BEFORE INSERT ON x_task_dependency WHEN (SELECT project FROM x_task WHERE tenant=NEW.tenant AND id=NEW.task)<>(SELECT project FROM x_task WHERE tenant=NEW.tenant AND id=NEW.predecessor) BEGIN SELECT RAISE(ABORT,'Dependency belongs to another project'); END",
 "CREATE TRIGGER IF NOT EXISTS x_task_revision_seq BEFORE INSERT ON x_task_revision WHEN NEW.revision<>COALESCE((SELECT MAX(revision) FROM x_task_revision WHERE tenant=NEW.tenant AND task=NEW.task),1)+1 BEGIN SELECT RAISE(ABORT,'Task revision conflict'); END",
 "CREATE TABLE IF NOT EXISTS x_time(tenant TEXT NOT NULL,id TEXT NOT NULL,project TEXT NOT NULL,task TEXT NOT NULL,employee TEXT NOT NULL,date TEXT NOT NULL,start_min INTEGER NOT NULL CHECK(start_min BETWEEN 0 AND 1439),end_min INTEGER NOT NULL CHECK(end_min BETWEEN 1 AND 1440 AND end_min>start_min),request TEXT NOT NULL,input TEXT NOT NULL,result TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),FOREIGN KEY(tenant,project) REFERENCES x_project(tenant,id),FOREIGN KEY(tenant,task) REFERENCES x_task(tenant,id),FOREIGN KEY(tenant,employee) REFERENCES h_employee(tenant,id)) STRICT",
 "CREATE INDEX IF NOT EXISTS x_time_overlap ON x_time(tenant,employee,date,start_min,end_min)",
 "CREATE TABLE IF NOT EXISTS x_time_void(tenant TEXT NOT NULL,id TEXT NOT NULL,original TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,original),UNIQUE(tenant,request),FOREIGN KEY(tenant,original) REFERENCES x_time(tenant,id)) STRICT",
 ...['x_task','x_task_status','x_time','x_time_void','x_task_revision','x_task_dependency','x_project_milestone'].flatMap(t=>["CREATE TRIGGER IF NOT EXISTS "+t+"_update BEFORE UPDATE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable project time evidence'); END","CREATE TRIGGER IF NOT EXISTS "+t+"_delete BEFORE DELETE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable project time evidence'); END"]),
 "CREATE TRIGGER IF NOT EXISTS x_time_no_overlap BEFORE INSERT ON x_time WHEN EXISTS(SELECT 1 FROM x_time t WHERE t.tenant=NEW.tenant AND t.employee=NEW.employee AND t.date=NEW.date AND t.start_min<NEW.end_min AND t.end_min>NEW.start_min AND NOT EXISTS(SELECT 1 FROM x_time_void v WHERE v.tenant=t.tenant AND v.original=t.id)) BEGIN SELECT RAISE(ABORT,'Employee time overlaps'); END"
];
export function initializeProjectTime(db){db.transaction(()=>{for(const q of schema)db.run(q);});}
function auth(a,cap){ok(a&&key(a.tenant)&&key(a.login)&&a.capabilities?.includes(cap),'Permission denied');}
const read=(db,a,t,k,id)=>db.rows('SELECT * FROM '+t+' WHERE tenant=? AND '+k+'=?',a.tenant,id)[0];
function replay(db,a,t,v){const old=read(db,a,t,'request',v.requestId);if(old){ok(old.actor===a.login&&old.input===canonical(v),'Project time request conflict');return {...old,replayed:true};}return null;}
function next(db,a,t,prefix,max){const n=db.rows('SELECT COUNT(*) n FROM '+t+' WHERE tenant=?',a.tenant)[0].n+1;ok(n<=99999999,'Project time sequence capacity reached');return prefix+String(n).padStart(8,'0');}
function pState(db,a,id){const p=read(db,a,'x_project','id',id);if(!p)return null;const s=db.rows('SELECT input FROM x_project_status WHERE tenant=? AND project=? ORDER BY id DESC LIMIT 1',a.tenant,id)[0];return {...p,details:JSON.parse(p.input),status:s?JSON.parse(s.input).status:'Open'};}
function tState(db,a,id){const t=read(db,a,'x_task','id',id);if(!t)return null;const s=db.rows('SELECT input FROM x_task_status WHERE tenant=? AND task=? ORDER BY id DESC LIMIT 1',a.tenant,id)[0];const rev=db.rows('SELECT revision,input FROM x_task_revision WHERE tenant=? AND task=? ORDER BY revision DESC LIMIT 1',a.tenant,id)[0],base=JSON.parse(t.input),v=rev?JSON.parse(rev.input):null;return {...t,details:v?{...base,name:v.name,dueDate:v.dueDate,estimateMinutes:v.estimateMinutes}:base,revision:rev?.revision??1,status:s?JSON.parse(s.input).status:'Open'};}
export function createProjectTask(db,a,v,created=new Date().toISOString()){
 auth(a,'project:post');ok(exact(v,['requestId','project','name','dueDate','estimateMinutes'])&&key(v.requestId)&&key(v.project)&&txt(v.name)&&date(v.dueDate)&&Number.isSafeInteger(v.estimateMinutes)&&v.estimateMinutes>=0&&v.estimateMinutes<=1e7,'Invalid project task');
 return db.transaction(()=>{const old=replay(db,a,'x_task',v);if(old)return old;const p=pState(db,a,v.project);ok(p?.status==='Open'&&v.dueDate>=p.details.start,'Invalid task project or date');const id=next(db,a,'x_task','PT-',5000);db.run('INSERT INTO x_task VALUES(?,?,?,?,?,?,?)',a.tenant,id,v.project,v.requestId,canonical(v),a.login,created);return {...read(db,a,'x_task','id',id),replayed:false};});
}
export function reviseProjectTask(db,a,v,created=new Date().toISOString()){
 auth(a,'project:post');ok(exact(v,['requestId','task','expectedRevision','name','dueDate','estimateMinutes','reason'])&&key(v.requestId)&&key(v.task)&&Number.isSafeInteger(v.expectedRevision)&&v.expectedRevision>=1&&txt(v.name)&&date(v.dueDate)&&Number.isSafeInteger(v.estimateMinutes)&&v.estimateMinutes>=0&&v.estimateMinutes<=1e7&&txt(v.reason,256),'Invalid task revision');
 return db.transaction(()=>{const old=replay(db,a,'x_task_revision',v);if(old)return old;const t=tState(db,a,v.task),p=t&&pState(db,a,t.project);ok(t&&p?.status==='Open'&&t.status!=='Complete'&&t.revision===v.expectedRevision,'Task revision conflict or completed');ok(v.dueDate>=p.details.start,'Invalid task project or date');const id=next(db,a,'x_task_revision','PTR-',99999999);db.run('INSERT INTO x_task_revision VALUES(?,?,?,?,?,?,?,?)',a.tenant,id,v.task,t.revision+1,v.requestId,canonical(v),a.login,created);return {...read(db,a,'x_task_revision','id',id),replayed:false};});
}
// Each dependency change is immutable; current edges are the last explicit
// add/remove event per pair. The graph is confined to one project and all
// state and time transitions are checked inside the same transaction.
function dependencyEdges(db,a,where,args,states=false){
 const status=k=>"COALESCE((SELECT json_extract(s.input,'$.status') FROM x_task_status s WHERE s.tenant=d.tenant AND s.task=d."+k+" ORDER BY s.id DESC LIMIT 1),'Open')";
 return db.rows("SELECT d.task,d.predecessor,d.id"+(states?','+status('task')+' taskStatus,'+status('predecessor')+' predecessorStatus':'')+" FROM x_task_dependency d WHERE d.tenant=? AND "+where+" AND json_extract(d.input,'$.action')='Add' AND NOT EXISTS(SELECT 1 FROM x_task_dependency x WHERE x.tenant=d.tenant AND x.task=d.task AND x.predecessor=d.predecessor AND x.id>d.id) ORDER BY d.id",a.tenant,...args);
}
const predecessorEdges=(db,a,id)=>dependencyEdges(db,a,'d.task=?',[id],true);
const successorEdges=(db,a,id)=>dependencyEdges(db,a,'d.predecessor=?',[id],true);
function requireReady(db,a,task){ok(predecessorEdges(db,a,task).every(r=>r.predecessorStatus==='Complete'),'Complete predecessor tasks first');}
export function changeTaskDependency(db,a,v,created=new Date().toISOString()){
 auth(a,'project:post');ok(exact(v,['requestId','task','predecessor','action','reason'])&&key(v.requestId)&&key(v.task)&&key(v.predecessor)&&v.task!==v.predecessor&&['Add','Remove'].includes(v.action)&&txt(v.reason,256),'Invalid task dependency');
 return db.transaction(()=>{const old=replay(db,a,'x_task_dependency',v);if(old)return old;const t=tState(db,a,v.task),p=tState(db,a,v.predecessor);ok(t&&p&&t.project===p.project&&pState(db,a,t.project)?.status==='Open','Invalid task dependency project');
  const edges=predecessorEdges(db,a,t.id),exists=edges.some(r=>r.predecessor===p.id);ok(exists===(v.action==='Remove'),'Task dependency already in requested state');
  if(v.action==='Add'){
   ok(edges.length<20,'Task predecessor limit');ok(t.status==='Open'||p.status==='Complete','Complete predecessor tasks first');
   const graph=new Map();for(const e of dependencyEdges(db,a,'d.task IN(SELECT id FROM x_task WHERE tenant=d.tenant AND project=?)',[t.project])){if(!graph.has(e.task))graph.set(e.task,[]);graph.get(e.task).push(e.predecessor);}const stack=[p.id],seen=new Set();while(stack.length){const x=stack.pop();ok(x!==t.id,'Circular task dependency');if(seen.has(x))continue;seen.add(x);for(const pred of graph.get(x)??[])stack.push(pred);}
  }
  const id=next(db,a,'x_task_dependency','PD-',99999999);db.run('INSERT INTO x_task_dependency VALUES(?,?,?,?,?,?,?,?)',a.tenant,id,t.id,p.id,v.requestId,canonical(v),a.login,created);return {...read(db,a,'x_task_dependency','id',id),replayed:false};
 });
}
export function projectDependencies(db,a,project){auth(a,'project:read');ok(key(project)&&pState(db,a,project),'Unknown project');return dependencyEdges(db,a,'d.task IN(SELECT id FROM x_task WHERE tenant=d.tenant AND project=?)',[project]);}
// Milestones track operational delivery only. They never issue invoices,
// recognize revenue, change tasks or post journals automatically.
function milestoneCurrent(db,a,project){return db.rows("SELECT m.* FROM x_project_milestone m WHERE m.tenant=? AND m.project=? AND NOT EXISTS(SELECT 1 FROM x_project_milestone n WHERE n.tenant=m.tenant AND n.milestone=m.milestone AND n.revision>m.revision) ORDER BY m.milestone",a.tenant,project);}
export function projectMilestones(db,a,project,taskRows=null){auth(a,'project:read');ok(key(project)&&pState(db,a,project),'Unknown project');const tasks=new Map((taskRows??projectTasks(db,a,project)).map(t=>[t.id,t]));return milestoneCurrent(db,a,project).map(r=>{const v=JSON.parse(r.result),linked=v.tasks.map(id=>{const t=tasks.get(id);ok(t,'Invalid milestone task evidence');return {id,name:t.details.name,status:t.status};});return {id:r.milestone,revision:r.revision,name:v.name,dueDate:v.dueDate,status:v.status,reachedAt:v.reachedAt,tasks:linked,completedTasks:linked.filter(t=>t.status==='Complete').length,actor:r.actor,created:r.created};});}
export function changeProjectMilestone(db,a,v,created=new Date().toISOString()){
 auth(a,'project:post');ok(exact(v,['requestId','project','milestone','expectedRevision','action','name','dueDate','tasks','reason'])&&key(v.requestId)&&key(v.project)&&Number.isSafeInteger(v.expectedRevision)&&v.expectedRevision>=0&&['Create','Revise','Reach','Reopen','Cancel'].includes(v.action)&&txt(v.reason,256),'Invalid project milestone');
 const plan=['Create','Revise'].includes(v.action);ok(v.action==='Create'?v.milestone===null&&v.expectedRevision===0:key(v.milestone)&&v.expectedRevision>=1,'Invalid project milestone');
 ok(plan?txt(v.name)&&date(v.dueDate)&&Array.isArray(v.tasks)&&v.tasks.length<=200&&new Set(v.tasks).size===v.tasks.length&&v.tasks.every(key):v.name===null&&v.dueDate===null&&v.tasks===null,'Invalid milestone plan');
 return db.transaction(()=>{const old=replay(db,a,'x_project_milestone',v);if(old)return old;const p=pState(db,a,v.project);ok(p?.status==='Open','Invalid milestone project');const last=v.milestone?db.rows('SELECT * FROM x_project_milestone WHERE tenant=? AND milestone=? ORDER BY revision DESC LIMIT 1',a.tenant,v.milestone)[0]:null;
  ok(v.action==='Create'?!last:last?.project===v.project&&last.revision===v.expectedRevision,'Milestone revision conflict or unknown');let result=last?JSON.parse(last.result):null;
  if(plan){ok(!last||result.status==='Planned','Reopen milestone before revising');ok(v.dueDate>=p.details.start,'Invalid milestone date');const tasks=new Set(projectTasks(db,{...a,capabilities:[...a.capabilities,'project:read']},v.project).map(t=>t.id));ok(v.tasks.every(id=>tasks.has(id)),'Milestone tasks must belong to project');result={name:v.name,dueDate:v.dueDate,tasks:v.tasks,status:'Planned',reachedAt:null};}
  else if(v.action==='Reach'){ok(result.status==='Planned','Invalid milestone state');ok(result.tasks.every(id=>tState(db,a,id)?.status==='Complete'),'Finish linked milestone tasks first');result={...result,status:'Reached',reachedAt:created};}
  else if(v.action==='Cancel'){ok(result.status==='Planned','Invalid milestone state');result={...result,status:'Cancelled',reachedAt:null};}
  else{ok(result.status!=='Planned','Invalid milestone state');result={...result,status:'Planned',reachedAt:null};}
  const n=Number(db.rows('SELECT MAX(id) id FROM x_project_milestone WHERE tenant=?',a.tenant)[0].id?.slice(3)??0)+1;ok(n<=99999999,'Milestone sequence capacity reached');const id='PM-'+String(n).padStart(8,'0');
  db.run('INSERT INTO x_project_milestone VALUES(?,?,?,?,?,?,?,?,?,?)',a.tenant,id,v.project,v.milestone??id,v.expectedRevision+1,v.requestId,canonical(v),canonical(result),a.login,created);return {...read(db,a,'x_project_milestone','id',id),replayed:false};
 });
}
export function setTaskStatus(db,a,v,created=new Date().toISOString()){
 auth(a,'project:post');ok(exact(v,['requestId','task','status','reason'])&&key(v.requestId)&&key(v.task)&&['Open','In Progress','Complete'].includes(v.status)&&txt(v.reason,256),'Invalid task status');
 return db.transaction(()=>{const old=replay(db,a,'x_task_status',v);if(old)return old;const t=tState(db,a,v.task);ok(t&&pState(db,a,t.project)?.status==='Open'&&t.status!==v.status,'Invalid task state');if(v.status!=='Open')requireReady(db,a,t.id);if(t.status==='Complete'&&v.status!=='Complete'){ok(successorEdges(db,a,t.id).every(r=>r.taskStatus==='Open'),'Return dependent tasks to Open before reopening predecessor');ok(!db.rows("SELECT 1 FROM x_project_milestone m WHERE m.tenant=? AND m.project=? AND json_extract(m.result,'$.status')='Reached' AND EXISTS(SELECT 1 FROM json_each(m.result,'$.tasks') t WHERE t.value=?) AND NOT EXISTS(SELECT 1 FROM x_project_milestone n WHERE n.tenant=m.tenant AND n.milestone=m.milestone AND n.revision>m.revision) LIMIT 1",a.tenant,t.project,t.id).length,'Reopen reached milestone before reopening task');}const id=next(db,a,'x_task_status','TS-',5000);db.run('INSERT INTO x_task_status VALUES(?,?,?,?,?,?,?)',a.tenant,id,v.task,v.requestId,canonical(v),a.login,created);return {...read(db,a,'x_task_status','id',id),replayed:false};});
}
const minute=v=>Number.isSafeInteger(v)&&v>=0&&v<=1440;
export function recordProjectTime(db,a,v,created=new Date().toISOString(),historicalActive=null){
 auth(a,'project:time');ok(exact(v,['requestId','project','task','employee','date','startMinute','endMinute','billableMinutes','billingHourlyMinor','memo'])&&key(v.requestId)&&key(v.project)&&key(v.task)&&key(v.employee)&&date(v.date)&&minute(v.startMinute)&&minute(v.endMinute)&&v.endMinute>v.startMinute&&minute(v.billableMinutes)&&v.billableMinutes<=v.endMinute-v.startMinute&&money(v.billingHourlyMinor)&&(v.billableMinutes===0||v.billingHourlyMinor>0)&&txt(v.memo,256),'Invalid timesheet');
 return db.transaction(()=>{
  const old=replay(db,a,'x_time',v);if(old)return old;
  const p=pState(db,a,v.project),t=tState(db,a,v.task),hr={...a,capabilities:[...a.capabilities,'hr:read']};
  ok(p?.status==='Open'&&v.date>=p.details.start&&t?.project===v.project&&t.status!=='Complete','Project/task unavailable for time');requireReady(db,a,t.id);
  ok(historicalActive===true||historicalActive===null&&employeeAt(db,hr,v.employee,v.date)?.status==='Active','Employee not active on time date');
  // Mirror the database trigger for a clear business error while retaining
  // the trigger as a second line of concurrency protection.
  ok(!db.rows("SELECT 1 FROM x_time t WHERE t.tenant=? AND t.employee=? AND t.date=? AND t.start_min<? AND t.end_min>? AND NOT EXISTS(SELECT 1 FROM x_time_void x WHERE x.tenant=t.tenant AND x.original=t.id) LIMIT 1",a.tenant,v.employee,v.date,v.endMinute,v.startMinute).length,'Employee time overlaps');
  const id=next(db,a,'x_time','TM-',10000),amount=Number((BigInt(v.billableMinutes)*BigInt(v.billingHourlyMinor)+30n)/60n);
  ok(money(amount),'Time amount limit');
  const result=canonical({minutes:v.endMinute-v.startMinute,billableMinutes:v.billableMinutes,estimatedBillableMinor:amount});
  db.run('INSERT INTO x_time VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',a.tenant,id,v.project,v.task,v.employee,v.date,v.startMinute,v.endMinute,v.requestId,canonical(v),result,a.login,created);
  return {...read(db,a,'x_time','id',id),replayed:false};
 });
}
export function voidProjectTime(db,a,v,created=new Date().toISOString()){
 auth(a,'project:time');ok(exact(v,['requestId','original','reason'])&&key(v.requestId)&&key(v.original)&&txt(v.reason,256),'Invalid time void');
 return db.transaction(()=>{const old=replay(db,a,'x_time_void',v);if(old)return old;const t=read(db,a,'x_time','id',v.original);ok(t&&!read(db,a,'x_time_void','original',t.id)&&pState(db,a,t.project)?.status==='Open','Unknown or locked time log');const id=next(db,a,'x_time_void','TV-',10000);db.run('INSERT INTO x_time_void VALUES(?,?,?,?,?,?,?)',a.tenant,id,t.id,v.requestId,canonical(v),a.login,created);return {...read(db,a,'x_time_void','id',id),replayed:false};});
}
export function projectTasks(db,a,id){auth(a,'project:read');ok(key(id)&&pState(db,a,id),'Unknown project');return db.rows("SELECT t.*,(SELECT json_extract(s.input,'$.status') FROM x_task_status s WHERE s.tenant=t.tenant AND s.task=t.id ORDER BY s.id DESC LIMIT 1) current_status,(SELECT r.input FROM x_task_revision r WHERE r.tenant=t.tenant AND r.task=t.id ORDER BY r.revision DESC LIMIT 1) revision_input,(SELECT MAX(r.revision) FROM x_task_revision r WHERE r.tenant=t.tenant AND r.task=t.id) current_revision FROM x_task t WHERE t.tenant=? AND t.project=? ORDER BY t.id",a.tenant,id).map(({current_status,revision_input,current_revision,...r})=>{const base=JSON.parse(r.input),v=revision_input?JSON.parse(revision_input):null;return {...r,details:v?{...base,name:v.name,dueDate:v.dueDate,estimateMinutes:v.estimateMinutes}:base,revision:current_revision??1,status:current_status??'Open'};});}
export function projectTimes(db,a,v){
 auth(a,'project:time');ok(exact(v,['project','from','to'])&&key(v.project)&&date(v.from)&&date(v.to)&&v.from<=v.to&&pState(db,a,v.project),'Invalid project timesheet query');
 const rows=db.rows('SELECT t.*,z.id void_id FROM x_time t LEFT JOIN x_time_void z ON z.tenant=t.tenant AND z.original=t.id WHERE t.tenant=? AND t.project=? AND t.date BETWEEN ? AND ? ORDER BY t.date,t.start_min,t.id',a.tenant,v.project,v.from,v.to).map(r=>({...r,details:JSON.parse(r.input),calculation:JSON.parse(r.result)}));
 const totals=rows.filter(r=>!r.void_id).reduce((n,r)=>({minutes:n.minutes+r.calculation.minutes,billableMinutes:n.billableMinutes+r.calculation.billableMinutes,estimatedBillableMinor:n.estimatedBillableMinor+r.calculation.estimatedBillableMinor}),{minutes:0,billableMinutes:0,estimatedBillableMinor:0});
 ok(Object.values(totals).every(Number.isSafeInteger),'Project time total limit');return {rows,totals};
}
