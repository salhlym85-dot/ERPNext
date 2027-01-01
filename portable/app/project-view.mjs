// Compact project read models. The fiscal GL remains authoritative; only
// current analytical attributions are shown, never timesheet estimates as
// earned revenue. Business records are paginated before crossing the API.
import {projectMasterRows,projectReport} from './project-engine.mjs';
import {projectTasks,projectTimes,projectDependencies,projectMilestones} from './project-time-engine.mjs';
import {employeeDirectory} from './hr-engine.mjs';
import {permittedDocument,hasModule} from './entitlement-policy.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const iso=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const query=v=>typeof v==='string'&&v.length<=120;
const pg=v=>Number.isSafeInteger(v)&&v>=1&&v<=100000;
const normal=v=>String(v??'').normalize('NFKD').replace(/[\u064B-\u065F\u0670]/g,'').replace(/[أإآ]/g,'ا').replace(/[٠-٩]/g,n=>String(n.charCodeAt(0)-1632)).toLowerCase().trim();
const match=(v,q)=>normal(v.join(' ')).includes(normal(q));
const dateRange=v=>iso(v.from)&&iso(v.to)&&v.from<=v.to;
const size=25;const today=()=>new Date(Date.now()+10800000).toISOString().slice(0,10);
function paginated(rows,p,all=false,limit=size){const count=rows.length,pages=Math.max(1,Math.ceil(count/limit)),page=Math.min(p,pages);return {count,pages,page,rows:all?rows:rows.slice((page-1)*limit,page*limit)};}
const total=(rows,k)=>rows.reduce((n,r)=>{const v=r[k]??0;ok(Number.isSafeInteger(v)&&Number.isSafeInteger(n+v),'Project aggregate limit');return n+v;},0);
const brief=(p,financial,costs=true)=>({id:p.id,number:p.number,name:p.details.name,customer:p.details.customer,start:p.details.start,end:p.details.end,...(costs?{budgetMinor:p.details.budgetMinor}:{}),status:p.status,revision:p.revision,created:p.created,...(financial?{revenueMinor:p.revenueMinor,costMinor:p.costMinor,marginMinor:p.marginMinor,budgetRemainingMinor:p.details.budgetMinor-p.costMinor}:{})});
const auth=a=>({...a,capabilities:['project:read']});
const op=(a,p)=>!a.roleProfile||a.roleProfile.operations.includes(p);
function financialRows(db,a,v,cap){return cap.finance?projectReport(db,auth(a),{from:v.from,to:v.to}):null;}
function directory(db,a,v,cap){const report=financialRows(db,a,v,cap);return {report,projects:report?.projects??projectMasterRows(db,auth(a))};}
export function projectListInput(v){ok(exact(v,['from','to','query','status','page'])&&dateRange(v)&&query(v.query)&&['All','Open','Closed'].includes(v.status)&&pg(v.page),'Invalid project list');return v;}
export function projectDetailInput(v){ok(exact(v,['project','from','to','tab','query','page'])&&key(v.project)&&dateRange(v)&&query(v.query)&&pg(v.page)&&['overview','financial','tasks','milestones','time','history'].includes(v.tab),'Invalid project detail');return v;}
export function projectDirectoryView(db,a,v,cap,all=false){
 projectListInput(v);const {report,projects}=directory(db,a,v,cap),customers=new Map(db.rows("SELECT code,name FROM w_party WHERE tenant=? AND kind='Customer'",a.tenant).map(r=>[r.code,r.name]));
 const rows=projects.filter(p=>(v.status==='All'||p.status===v.status)&&match([p.id,p.number,p.details.name,p.details.customer,customers.get(p.details.customer)],v.query)).map(p=>({...brief(p,cap.finance,cap.costs),customerName:customers.get(p.details.customer)??p.details.customer??''}));
 const summary={open:rows.filter(r=>r.status==='Open').length,closed:rows.filter(r=>r.status==='Closed').length,overdue:rows.filter(r=>r.status==='Open'&&r.end<today()).length,...(cap.costs?{budgetMinor:total(rows,'budgetMinor')}:{}),...(cap.finance?{revenueMinor:total(rows,'revenueMinor'),costMinor:total(rows,'costMinor'),marginMinor:total(rows,'marginMinor')}:{})};
 return {...paginated(rows,v.page,all),summary,capabilities:cap,...(report?{companyTotals:report.total,unallocated:report.unallocated}:{})};
}
function sourceLink(db,a,r){
 if(!op(a,'print'))return null;
 if(r.source==='P'&&permittedDocument(db,a,r.doc))return {type:'document',id:r.doc};
 if(r.source==='G'&&hasModule(a,'accounting')&&a.roleProfile?.profits!==false&&a.roleProfile?.costs!==false&&op(a,'state'))return {type:'journal',id:r.doc};
 return null;
}
const readyLeg=r=>({leg:r.leg,account:r.account,date:r.date,root:r.root,source:r.source,doc:r.doc,signedMinor:r.signedMinor,unallocatedMinor:r.unallocatedMinor,reversalOf:r.reversalOf});
const order=(a,b)=>b.date.localeCompare(a.date)||b.doc.localeCompare(a.doc)||a.leg.localeCompare(b.leg);
export function projectCandidates(db,a,v,cap,all=false){
 ok(cap.assign&&exact(v,['project','from','to','query','page'])&&key(v.project)&&dateRange(v)&&query(v.query)&&pg(v.page),'Permission denied');
 const report=projectReport(db,auth(a),{from:v.from,to:v.to}),p=report.projects.find(x=>x.id===v.project);ok(p?.status==='Open','Invalid project or source GL leg');
 const rows=report.rows.filter(r=>!r.reversalOf&&r.unallocatedMinor!==0&&match([r.leg,r.doc,r.account,r.date],v.query)).sort(order).map(r=>({...readyLeg(r),link:sourceLink(db,a,r)}));return paginated(rows,v.page,all);
}
function history(db,a,id,cap){
 const events=[];
 for(const [table,kind,where] of [['x_project','create','id'],['x_project_status','status','project'],['x_project_revision','revision','project']]){
  for(const r of db.rows('SELECT id,actor,created,input FROM '+table+' WHERE tenant=? AND '+where+'=?',a.tenant,id))events.push({...r,kind,details:JSON.parse(r.input)});
 }
 if(cap.tasks){for(const r of db.rows('SELECT id,actor,created,input FROM x_project_milestone WHERE tenant=? AND project=?',a.tenant,id))events.push({...r,kind:'milestone',details:JSON.parse(r.input)});for(const [table,kind] of [['x_task','task-create'],['x_task_status','task-status'],['x_task_revision','task-revision'],['x_task_dependency','task-dependency']]){
  const sql=table==='x_task'?'SELECT id,actor,created,input FROM x_task WHERE tenant=? AND project=?':'SELECT s.id,s.actor,s.created,s.input FROM '+table+' s JOIN x_task t ON t.tenant=s.tenant AND t.id=s.task WHERE s.tenant=? AND t.project=?';
  for(const r of db.rows(sql,a.tenant,id))events.push({...r,kind,details:JSON.parse(r.input)});
 }}
 if(cap.finance){for(const [table,kind] of [['x_project_alloc','assign'],['x_project_release','release']]){
  const sql=table==='x_project_alloc'?'SELECT id,actor,created,input FROM x_project_alloc WHERE tenant=? AND project=?':'SELECT r.id,r.actor,r.created,r.input FROM x_project_release r JOIN x_project_alloc x ON x.tenant=r.tenant AND x.id=r.original WHERE r.tenant=? AND x.project=?';
  for(const r of db.rows(sql,a.tenant,id))events.push({...r,kind,details:JSON.parse(r.input)});
 }}
 if(cap.time){for(const [table,kind] of [['x_time','time'],['x_time_void','time-void']]){
  const sql=table==='x_time'?'SELECT id,actor,created,input FROM x_time WHERE tenant=? AND project=?':'SELECT r.id,r.actor,r.created,r.input FROM x_time_void r JOIN x_time t ON t.tenant=r.tenant AND t.id=r.original WHERE r.tenant=? AND t.project=?';
  for(const r of db.rows(sql,a.tenant,id))events.push({...r,kind,details:JSON.parse(r.input)});
 }}
 // Audit sequence, not wall-clock ties or incomparable document prefixes,
 // is the authoritative order of business events.
 const seq=new Map(db.rows("SELECT entity,seq FROM w_audit WHERE tenant=? AND action IN('project.create','project.revise','project.status','project.milestone','project.assign','project.release','task.create','task.revise','task.status','task.dependency','time.record','time.void') AND entity IN(SELECT value FROM json_each(?))",a.tenant,JSON.stringify(events.map(e=>e.id))).map(r=>[r.entity,r.seq]));
 return events.map(r=>{const sequence=seq.get(r.id);ok(Number.isSafeInteger(sequence),'Missing project audit event');return {...r,sequence};}).sort((x,y)=>y.sequence-x.sequence).map(({input,...r})=>{if(!cap.costs){const {budgetMinor,...details}=r.details;if(r.kind==='revision')delete details.reason;return {...r,details};}return r;});
}
function financialDetail(db,a,p,report,v){
 const ledger=report.rows.filter(r=>r.allocations.some(x=>x.project===p.id)).sort(order).flatMap(r=>r.allocations.filter(x=>x.project===p.id).map(x=>({...readyLeg(r),assignedMinor:x.amountMinor,allocation:x.allocation,derived:x.derived,released:null,status:x.derived?'Derived':'Active',link:sourceLink(db,a,r)})));
 // A released allocation is evidence, not current project income/cost.
 const allocatedHistory=db.rows("SELECT x.id,x.input,x.result,x.created,x.actor,r.id released,r.input releaseInput FROM x_project_alloc x LEFT JOIN x_project_release r ON r.tenant=x.tenant AND r.original=x.id WHERE x.tenant=? AND x.project=? ORDER BY x.id DESC",a.tenant,p.id).map(r=>({id:r.id,details:JSON.parse(r.input),result:JSON.parse(r.result),created:r.created,actor:r.actor,released:r.released,release:r.releaseInput?JSON.parse(r.releaseInput):null})).filter(r=>r.result.date>=v.from&&r.result.date<=v.to);
 return {ledger,allocatedHistory};
}
function dependencyModel(db,a,project,tasks){const byId=new Map(tasks.map(t=>[t.id,t])),rows=new Map();for(const e of projectDependencies(db,auth(a),project)){const prior=byId.get(e.predecessor);if(!prior)throw Error('Invalid project dependency evidence');if(!rows.has(e.task))rows.set(e.task,[]);rows.get(e.task).push({id:prior.id,name:prior.details.name,status:prior.status});}return id=>{const dependencies=rows.get(id)??[];return {dependencies,blocked:dependencies.some(d=>d.status!=='Complete')};};}
// Independent task columns; never load financial GL simply to page a task board.
export function projectTaskBoard(db,a,v,cap){const stages=['Open','In Progress','Complete'];ok(cap.tasks&&exact(v,['project','from','to','query','pages'])&&key(v.project)&&dateRange(v)&&query(v.query)&&exact(v.pages,stages)&&stages.every(k=>pg(v.pages[k])),'Invalid project task board');const tasks=projectTasks(db,auth(a),v.project),time=cap.time?projectTimes(db,{...a,capabilities:['project:time']},{project:v.project,from:v.from,to:v.to}):null,byTask=new Map(),dependency=dependencyModel(db,a,v.project,tasks);if(time)for(const r of time.rows.filter(r=>!r.void_id))byTask.set(r.task,(byTask.get(r.task)??0)+r.calculation.minutes);const rows=tasks.filter(t=>match([t.id,t.details.name,t.status,t.details.dueDate],v.query)).map(t=>({id:t.id,name:t.details.name,dueDate:t.details.dueDate,estimateMinutes:t.details.estimateMinutes,revision:t.revision,status:t.status,actualMinutes:time?byTask.get(t.id)??0:null,...dependency(t.id)}));return {project:v.project,query:v.query,columns:Object.fromEntries(stages.map(k=>[k,paginated(rows.filter(r=>r.status===k),v.pages[k],false,10)]))};}
export function projectDetailView(db,a,v,cap,all=false){
 projectDetailInput(v);const {report,projects}=directory(db,a,v,cap),p=projects.find(x=>x.id===v.project);ok(p,'Unknown project');
 const customer=p.details.customer?db.rows("SELECT name FROM w_party WHERE tenant=? AND code=? AND kind='Customer'",a.tenant,p.details.customer)[0]?.name??p.details.customer:'';
 const result={project:{...brief(p,cap.finance,cap.costs),customerName:customer},capabilities:cap,tab:v.tab,from:v.from,to:v.to};
 const tasks=cap.tasks?projectTasks(db,auth(a),p.id):[],taskTotals=cap.tasks?{total:tasks.length,open:tasks.filter(t=>t.status==='Open').length,inProgress:tasks.filter(t=>t.status==='In Progress').length,complete:tasks.filter(t=>t.status==='Complete').length,overdue:tasks.filter(t=>t.status!=='Complete'&&t.details.dueDate<today()).length,estimatedMinutes:tasks.reduce((n,t)=>n+t.details.estimateMinutes,0)}:null;
 const time=cap.time?projectTimes(db,{...a,capabilities:['project:time']},{project:p.id,from:v.from,to:v.to}):null;
 result.taskTotals=taskTotals;result.timeTotals=time?.totals??null;
 if(cap.tasks&&['overview','milestones'].includes(v.tab)){const milestones=projectMilestones(db,auth(a),p.id,tasks);result.milestoneTotals={planned:milestones.filter(m=>m.status==='Planned').length,reached:milestones.filter(m=>m.status==='Reached').length,cancelled:milestones.filter(m=>m.status==='Cancelled').length,overdue:milestones.filter(m=>m.status==='Planned'&&m.dueDate<today()).length};if(v.tab==='milestones'){result.rows=paginated(milestones.filter(m=>match([m.id,m.name,m.dueDate,m.status,...m.tasks.map(t=>t.name)],v.query)),v.page,all);return result;}}
 if(v.tab==='overview'){if(report)result.recent=financialDetail(db,a,p,report,v).ledger.slice(0,8);else result.recent=[];return result;}
 if(v.tab==='financial'){ok(cap.finance,'Permission denied');const f=financialDetail(db,a,p,report,v),released=f.allocatedHistory.filter(x=>x.released).map(x=>({...readyLeg({...x.result,unallocatedMinor:null}),assignedMinor:x.result.signedAssignedMinor,allocation:x.id,derived:false,released:x.released,status:'Released',releaseReason:x.release?.reason,link:sourceLink(db,a,x.result)})),rows=[...f.ledger,...released].filter(r=>match([r.leg,r.doc,r.account,r.date,r.allocation,r.released,r.releaseReason],v.query)).sort(order);result.rows=paginated(rows,v.page,all);return result;}
 if(v.tab==='tasks'){ok(cap.tasks,'Permission denied');const timeByTask=new Map(),dependency=dependencyModel(db,a,p.id,tasks);if(time)for(const r of time.rows.filter(r=>!r.void_id))timeByTask.set(r.task,(timeByTask.get(r.task)??0)+r.calculation.minutes);
  result.rows=paginated(tasks.filter(t=>match([t.id,t.details.name,t.status,t.details.dueDate],v.query)).map(t=>({id:t.id,name:t.details.name,dueDate:t.details.dueDate,estimateMinutes:t.details.estimateMinutes,revision:t.revision,status:t.status,actualMinutes:time?.rows?timeByTask.get(t.id)??0:null,...dependency(t.id)})),v.page,all);return result;}
 if(v.tab==='milestones')throw Error('Permission denied');
 if(v.tab==='time'){ok(cap.time,'Permission denied');const names=new Map(employeeDirectory(db,{...a,capabilities:['hr:read']},v.to).map(e=>[e.id,e.name])),taskNames=new Map(tasks.map(t=>[t.id,t.details.name]));result.rows=paginated(time.rows.filter(r=>match([r.id,r.employee,names.get(r.employee),r.task,taskNames.get(r.task),r.date,r.details.memo],v.query)).map(r=>({id:r.id,task:r.task,taskName:taskNames.get(r.task)??r.task,employee:r.employee,employeeName:names.get(r.employee)??r.employee,date:r.date,startMinute:r.start_min,endMinute:r.end_min,...r.calculation,billingHourlyMinor:r.details.billingHourlyMinor,memo:r.details.memo,voided:r.void_id,actor:r.actor})),v.page,all);return result;}
 result.rows=paginated(history(db,a,p.id,cap).filter(r=>match([r.id,r.kind,r.actor,r.details.name,r.details.reason,r.details.memo],v.query)),v.page,all);return result;
}
export function projectLookups(db,a,v,cap){
 ok((exact(v,['kind','query','page','date'])&&['customers','employees'].includes(v.kind)||exact(v,['kind','query','page','date','project'])&&['tasks','dependencies'].includes(v.kind)&&key(v.project))&&query(v.query)&&pg(v.page)&&iso(v.date),'Invalid project lookup');
 let rows;if(v.kind==='customers'){ok(cap.create,'Permission denied');rows=db.rows("SELECT code id,name FROM w_party WHERE tenant=? AND kind='Customer' ORDER BY code",a.tenant);}
 else if(['tasks','dependencies'].includes(v.kind)){ok(v.kind==='tasks'?cap.timeRecord:cap.taskRevise,'Permission denied');rows=projectTasks(db,auth(a),v.project).filter(t=>v.kind==='dependencies'||t.status!=='Complete').map(t=>({id:t.id,name:t.details.name}));}
 else{ok(cap.timeRecord,'Permission denied');rows=employeeDirectory(db,{...a,capabilities:['hr:read']},v.date).filter(r=>r.status==='Active').map(r=>({id:r.id,name:r.number+' · '+r.name}));}
 return paginated(rows.filter(r=>match([r.id,r.name],v.query)),v.page,false,50);
}
