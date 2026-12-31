// Bounded read-only HRMS/project reference adapter for a synthetic fixture.
// Auth context must be derived exclusively from the trusted server session;
// never accept capabilities, employee IDs or tenant scope from browser JSON.
const ensure=(ok,msg)=>{if(!ok)throw new Error(msg);};
const money=v=>{ensure(Number.isSafeInteger(v)&&v>=0,'Invalid exact money');return v;};
const add=(a,b)=>{const c=a+b;ensure(Number.isSafeInteger(c),'Money overflow');return c;};
const hours=v=>{ensure(typeof v==='number'&&Number.isSafeInteger(v*60)&&v>=0,'Invalid whole-minute duration');return v*60;};
const day=v=>{ensure(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v,'Invalid date');return v;};
function timestamp(s){ensure(typeof s==='string'&&/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s),'Invalid timesheet time');day(s.slice(0,10));const n=Date.parse(s.replace(' ','T')+'Z');ensure(Number.isFinite(n)&&new Date(n).toISOString().slice(0,19)===s.replace(' ','T'),'Invalid timestamp');return n;}
export function openReferencePeopleRead(source,auth){
 ensure(source&&auth&&source.tenant===auth.tenant&&typeof auth.tenant==='string'&&auth.tenant.length>0,'Tenant denied');
 ensure(Array.isArray(auth.capabilities)&&Array.isArray(auth.employeeIds)&&Array.isArray(auth.projectIds),'Missing authorized scope');
 const perms=new Set(auth.capabilities),allowedEmployees=new Set(auth.employeeIds),allowedProjects=new Set(auth.projectIds);
 const x=structuredClone(source),e=x.employee,s=x.salary,a=x.attendance,expense=x.expense,ts=x.timesheet,p=x.project;
 const can=(cap,employee=null,project=null)=>{
   ensure(perms.has(cap)&&(!employee||allowedEmployees.has(employee))&&(!project||allowedProjects.has(project)),'Access denied');
 };
 function salary(){
   can('payroll:read',e.id);
   ensure(s.employee===e.id&&s.currency==='SAR'&&day(s.dateFrom)<=day(s.dateTo)&&s.loanMinor===0,'Unsupported salary slip');
   ensure(Number.isFinite(s.paymentDays)&&s.paymentDays>=0&&s.paymentDays<=31,'Invalid payment days');
   const sums=rows=>rows.reduce((n,r)=>add(n,money(r.amountMinor)),0);
   ensure(s.earnings.length===2&&s.deductions.length===1&&sums(s.earnings)===money(s.grossMinor)&&sums(s.deductions)===money(s.deductionsMinor)&&s.grossMinor-s.deductionsMinor===money(s.netMinor),'Salary component mismatch');
   const exact=(rows,name)=>{const found=rows.filter(r=>r.component===name);ensure(found.length===1,'Unsupported salary component');return found[0].amountMinor;};
   return [{id:s.id,employee:e.id,paymentDays:s.paymentDays,grossMinor:s.grossMinor,deductionMinor:s.deductionsMinor,netMinor:s.netMinor,basicMinor:exact(s.earnings,'NEXT Fixture Basic'),allowanceMinor:exact(s.earnings,'NEXT Fixture Allowance'),fixtureDeductionMinor:exact(s.deductions,'NEXT Fixture Deduction')}];
 }
 function attendance(){
   can('attendance:read',e.id);
   const from=day(x.rangeFrom),to=day(x.rangeTo),days=(Date.parse(to)-Date.parse(from))/86400000+1;
   ensure(days>0&&days<=90,'Unsupported attendance period');
   const seen=new Set();let present=0,absent=0;
   for(const r of a){
     ensure(r.employee===e.id&&day(r.date)>=from&&r.date<=to&&!seen.has(r.date),'Invalid attendance reference');
     ensure(['Present','Absent'].includes(r.status),'Unsupported attendance status');
     seen.add(r.date);if(r.status==='Present')present++;else absent++;
   }
   ensure(seen.size===days,'Incomplete holiday/attendance coverage');
   return [{employee:e.id,present,absent,leaves:0,holiday:0,unmarked:0}];
 }
 function expenses(){
   can('expenses:read',e.id);
   ensure(expense.employee===e.id&&!expense.isPaid&&money(expense.reimbursedMinor)===0&&money(expense.sanctionedMinor)<=money(expense.claimedMinor),'Unsupported expense reimbursement');
   ensure(expense.ple.length===1,'Unsupported expense allocation');
   const r=expense.ple[0];
   ensure(!r.delinked&&r.type==='Expense Claim'&&r.id===expense.id&&r.againstType===r.type&&r.againstId===r.id&&money(r.minor)===expense.sanctionedMinor,'Expense ledger mismatch');
   return [{id:expense.id,employee:e.id,sanctionedMinor:expense.sanctionedMinor,reimbursedMinor:0,outstandingMinor:r.minor}];
 }
 function timesheet(){
   can('timesheet:read',e.id,p.id);
   ensure(ts.employee===e.id&&ts.status==='Submitted'&&ts.lines.length>0,'Unsupported timesheet');
   let mins=0,billable=0,cost=0;
   const rows=ts.lines.map(r=>{
     ensure(r.project===p.id&&p.tasks.some(t=>t.id===r.task),'Project link mismatch');
     ensure(timestamp(r.to)-timestamp(r.from)===hours(r.hours)*60000,'Time duration mismatch');
     mins+=hours(r.hours);billable=add(billable,money(r.billableMinor));cost=add(cost,money(r.costMinor));
     return {id:ts.id,employee:e.id,from:r.from,to:r.to,hours:r.hours,activity:r.activity,task:r.task,project:r.project,status:ts.status};
   });
   ensure(mins===hours(ts.hours)&&billable===money(ts.billableMinor)&&cost===money(ts.costMinor),'Timesheet total mismatch');
   return rows;
 }
 function project(){
   can('project:read',null,p.id);
   ensure(day(p.start)<=day(p.end)&&Number.isFinite(p.complete)&&p.complete>=0&&p.complete<=100,'Invalid project');
   ensure(new Set(p.tasks.map(t=>t.id)).size===p.tasks.length,'Duplicate task');
   return [{id:p.id,name:p.name,status:p.status,complete:p.complete,start:p.start,end:p.end,projectType:p.projectType,totalTasks:p.tasks.length,completedTasks:p.tasks.filter(t=>t.status==='Completed').length,overdueTasks:p.tasks.filter(t=>t.status==='Overdue').length}];
 }
 return Object.freeze({salary,attendance,expenses,timesheet,project});
}
