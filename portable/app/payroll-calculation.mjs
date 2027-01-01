// Explicit calendar-day payroll policy. All amounts are exact SAR minor
// units. No statutory overtime multiplier, GOSI rate, or leave entitlement
// is assumed; authorized inputs supply rates and deductions for the period.
const ok=(v,m)=>{if(!v)throw Error(m);};
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const money=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e12;
const minutes=n=>Number.isSafeInteger(n)&&n>=0&&n<=1440;
const strict=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const monthValid=v=>typeof v==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(v)&&Number(v.slice(0,4))>=1900&&Number(v.slice(0,4))<=9998;
const round=(n,d)=>Number((n+BigInt(d)/2n)/BigInt(d));
const add=(a,b)=>{ok(money(a+b),'Payroll amount limit');return a+b;};
export function payrollMonth(month){
 ok(monthValid(month),'Invalid calendar payroll month');
 const [y,m]=month.split('-').map(Number),n=new Date(Date.UTC(y,m,0)).getUTCDate();
 return {from:month+'-01',to:month+'-'+String(n).padStart(2,'0'),days:n};
}
// employeeAt returns historical employee/compensation; attendanceAt
// returns the immutable latest attendance revision for a date.
export function calculatePayroll(month,employee,input,employeeAt,attendanceAt){
 const period=payrollMonth(month);
 ok(key(employee)&&strict(input,['overtimeHourlyMinor','bonusMinor','deductions','employerContributions'])&&money(input.overtimeHourlyMinor)&&money(input.bonusMinor)&&Array.isArray(input.deductions)&&input.deductions.length<=50&&Array.isArray(input.employerContributions)&&input.employerContributions.length<=50,'Invalid payroll policy inputs');
 const seen=new Set(),deductions=input.deductions.map(d=>{
  ok(strict(d,['account','amountMinor','reason'])&&key(d.account)&&money(d.amountMinor)&&d.amountMinor>0&&typeof d.reason==='string'&&d.reason.trim()===d.reason&&d.reason.length>0&&d.reason.length<=120&&!/[\u0000-\u001f\u007f]/.test(d.reason)&&!seen.has(d.account),'Invalid payroll deduction');seen.add(d.account);return {...d};
 }).sort((x,y)=>x.account<y.account?-1:x.account>y.account?1:0);
 const employerSeen=new Set(),employerContributions=input.employerContributions.map(d=>{ok(strict(d,['account','amountMinor','reason'])&&key(d.account)&&money(d.amountMinor)&&d.amountMinor>0&&typeof d.reason==='string'&&d.reason.trim()===d.reason&&d.reason.length>0&&d.reason.length<=120&&!/[\u0000-\u001f\u007f]/.test(d.reason)&&!employerSeen.has(d.account),'Invalid employer contribution');employerSeen.add(d.account);return {...d};}).sort((x,y)=>x.account<y.account?-1:x.account>y.account?1:0);
 const records=[];let paidDays=0,activeDays=0,workMinutes=0,overtimeMinutes=0,baseNumerator=0n,allowNumerator=0n;
 let lastEmployee=null;
 for(let i=1;i<=period.days;i++){
  const date=month+'-'+String(i).padStart(2,'0'),emp=employeeAt(employee,date);if(!emp||emp.status!=='Active')continue;
  ok(emp.id===employee&&emp.compensation&&money(emp.compensation.baseMinor)&&emp.compensation.baseMinor>0&&money(emp.compensation.allowancesMinor),'Missing effective compensation');
  const row=attendanceAt(employee,date);ok(row&&row.employee===employee&&row.date===date&&Number.isSafeInteger(row.revision)&&row.revision>0,'Missing approved attendance '+date);
  const a=typeof row.input==='string'?JSON.parse(row.input):row.details;
  ok(a?.status!=='Unrecorded','Missing approved attendance '+date);
  ok(a?.employee===employee&&a.date===date&&['Present','Absent','Paid Leave','Unpaid Leave','Rest'].includes(a.status)&&minutes(a.workMinutes)&&minutes(a.overtimeMinutes)&&a.overtimeMinutes<=a.workMinutes&&(a.status==='Present'?a.workMinutes>0:a.workMinutes===0&&a.overtimeMinutes===0),'Invalid attendance evidence '+date);
  const paid=['Present','Paid Leave','Rest'].includes(a.status);
  activeDays++;if(paid){paidDays++;baseNumerator+=BigInt(emp.compensation.baseMinor);allowNumerator+=BigInt(emp.compensation.allowancesMinor);}
  workMinutes+=a.workMinutes;overtimeMinutes+=a.overtimeMinutes;lastEmployee=emp;
  records.push({date,revision:row.revision,status:a.status,paid,workMinutes:a.workMinutes,overtimeMinutes:a.overtimeMinutes,baseMinor:emp.compensation.baseMinor,allowancesMinor:emp.compensation.allowancesMinor,compensationEffective:emp.compensation.effective,employeeName:emp.name,department:emp.department,designation:emp.designation});
 }
 ok(activeDays>0,'No active employment in payroll period');
 ok(overtimeMinutes===0||input.overtimeHourlyMinor>0,'Approved overtime rate required');
 const baseMinor=round(baseNumerator,period.days),allowancesMinor=round(allowNumerator,period.days),overtimeMinor=round(BigInt(overtimeMinutes)*BigInt(input.overtimeHourlyMinor),60);
 ok(money(baseMinor)&&money(allowancesMinor)&&money(overtimeMinor),'Payroll amount limit');
 const grossMinor=add(add(baseMinor,allowancesMinor),add(overtimeMinor,input.bonusMinor)),deductionMinor=deductions.reduce((n,l)=>add(n,l.amountMinor),0);
 ok(deductionMinor<=grossMinor,'Deductions exceed gross pay');
 const employerMinor=employerContributions.reduce((n,l)=>add(n,l.amountMinor),0);
 return {employee,employeeName:lastEmployee.name,department:lastEmployee.department,designation:lastEmployee.designation,month,policy:'calendar-day-v1',periodDays:period.days,activeDays,paidDays,workMinutes,overtimeMinutes,baseMinor,allowancesMinor,overtimeMinor,bonusMinor:input.bonusMinor,grossMinor,deductionMinor,netMinor:grossMinor-deductionMinor,employerMinor,employerContributions,deductions,records};
}
