// Private payroll subledger, aggregate shared-accounting journal, and
// protected salary-payable control account. No automatic statutory rates.
// The caller supplies explicitly approved rates and deductions.
import {calculatePayroll,payrollMonth} from './payroll-calculation.mjs';
import {employeeAt,employeeDirectory} from './hr-engine.mjs';
import {LEGACY_BUSINESS_BUDGET as BUSINESS_BUDGET} from './archive-capacity.mjs';
import {postGeneralJournal,readJournal} from './accounting-engine.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const money=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e12;
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const canonical=v=>JSON.stringify(Array.isArray(v)?v.map(x=>JSON.parse(canonical(x))):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,JSON.parse(canonical(v[k]))])):v);
const add=(a,b)=>{ok(money(a+b),'Payroll amount limit');return a+b;};
export const PAYROLL_REQUEST_MAX=512*1024;
const schema=[
 "CREATE TABLE IF NOT EXISTS h_payroll_preview(tenant TEXT NOT NULL,token TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL,result TEXT NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(tenant,token)) STRICT",
 "CREATE TABLE IF NOT EXISTS h_payroll_preview_slip(tenant TEXT NOT NULL,token TEXT NOT NULL,employee TEXT NOT NULL,result TEXT NOT NULL,PRIMARY KEY(tenant,token,employee),FOREIGN KEY(tenant,token) REFERENCES h_payroll_preview(tenant,token) ON DELETE CASCADE) STRICT",
 "CREATE TABLE IF NOT EXISTS h_payroll_control(tenant TEXT PRIMARY KEY,account TEXT NOT NULL,FOREIGN KEY(tenant,account) REFERENCES g_account(tenant,code)) STRICT",
 "CREATE TABLE IF NOT EXISTS h_payroll_intent(tenant TEXT NOT NULL,request TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(tenant,request)) STRICT",
 "CREATE TABLE IF NOT EXISTS h_payroll_run(tenant TEXT NOT NULL,id TEXT NOT NULL,month TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>0),request TEXT NOT NULL,input TEXT NOT NULL,result TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,month,revision),UNIQUE(tenant,request),FOREIGN KEY(tenant,id) REFERENCES g_journal(tenant,id)) STRICT",
 "CREATE TABLE IF NOT EXISTS h_payroll_slip(tenant TEXT NOT NULL,run TEXT NOT NULL,employee TEXT NOT NULL,month TEXT NOT NULL,result TEXT NOT NULL,net INTEGER NOT NULL CHECK(net>=0),PRIMARY KEY(tenant,run,employee),FOREIGN KEY(tenant,run) REFERENCES h_payroll_run(tenant,id),FOREIGN KEY(tenant,employee) REFERENCES h_employee(tenant,id)) STRICT",
 "CREATE TABLE IF NOT EXISTS h_payroll_payment(tenant TEXT NOT NULL,id TEXT NOT NULL,run TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL,result TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),FOREIGN KEY(tenant,id) REFERENCES g_journal(tenant,id),FOREIGN KEY(tenant,run) REFERENCES h_payroll_run(tenant,id)) STRICT",
 "CREATE TABLE IF NOT EXISTS h_payroll_allocation(tenant TEXT NOT NULL,payment TEXT NOT NULL,run TEXT NOT NULL,employee TEXT NOT NULL,amount INTEGER NOT NULL CHECK(amount>0),PRIMARY KEY(tenant,payment,employee),FOREIGN KEY(tenant,payment) REFERENCES h_payroll_payment(tenant,id),FOREIGN KEY(tenant,run,employee) REFERENCES h_payroll_slip(tenant,run,employee)) STRICT",
 "CREATE INDEX IF NOT EXISTS h_payroll_allocation_slip ON h_payroll_allocation(tenant,run,employee)",
 "CREATE TABLE IF NOT EXISTS h_payroll_void(tenant TEXT NOT NULL,id TEXT NOT NULL,original TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,original),UNIQUE(tenant,request),FOREIGN KEY(tenant,id) REFERENCES g_journal(tenant,id),FOREIGN KEY(tenant,original) REFERENCES h_payroll_run(tenant,id)) STRICT",
 "CREATE TABLE IF NOT EXISTS h_payroll_payment_reversal(tenant TEXT NOT NULL,id TEXT NOT NULL,original TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,original),UNIQUE(tenant,request),FOREIGN KEY(tenant,id) REFERENCES g_journal(tenant,id),FOREIGN KEY(tenant,original) REFERENCES h_payroll_payment(tenant,id)) STRICT",
 "CREATE TRIGGER IF NOT EXISTS h_payroll_payment_reversal_source BEFORE INSERT ON h_payroll_payment_reversal WHEN NOT EXISTS(SELECT 1 FROM g_journal j JOIN h_payroll_intent i ON i.tenant=j.tenant AND i.request=j.request AND i.payload=j.payload WHERE j.tenant=NEW.tenant AND j.id=NEW.id AND j.kind='Reversal' AND j.original=NEW.original AND j.request=NEW.request) BEGIN SELECT RAISE(ABORT,'Invalid payroll payment reversal source'); END",
 ...['h_payroll_control','h_payroll_intent','h_payroll_run','h_payroll_slip','h_payroll_payment','h_payroll_allocation','h_payroll_void','h_payroll_payment_reversal'].flatMap(t=>["CREATE TRIGGER IF NOT EXISTS "+t+"_update BEFORE UPDATE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable payroll'); END","CREATE TRIGGER IF NOT EXISTS "+t+"_delete BEFORE DELETE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable payroll'); END"]),
 "CREATE TRIGGER IF NOT EXISTS h_payroll_no_generic_reversal BEFORE INSERT ON g_journal WHEN NEW.kind='Reversal' AND EXISTS(SELECT 1 FROM g_journal j JOIN h_payroll_intent i ON i.tenant=j.tenant AND i.request=j.request WHERE j.tenant=NEW.tenant AND j.id=NEW.original) AND NOT EXISTS(SELECT 1 FROM h_payroll_intent i WHERE i.tenant=NEW.tenant AND i.request=NEW.request AND i.payload=NEW.payload) BEGIN SELECT RAISE(ABORT,'Payroll reversal requires a controlled workflow'); END",
 "CREATE TRIGGER IF NOT EXISTS h_payroll_control_line BEFORE INSERT ON g_line WHEN EXISTS(SELECT 1 FROM h_payroll_control WHERE tenant=NEW.tenant AND account=NEW.account) AND NOT EXISTS(SELECT 1 FROM g_journal j JOIN h_payroll_intent i ON i.tenant=j.tenant AND i.request=j.request AND i.payload=j.payload WHERE j.tenant=NEW.tenant AND j.id=NEW.id AND j.kind IN ('Manual Journal','Reversal')) BEGIN SELECT RAISE(ABORT,'Protected payroll control account'); END",
 "CREATE TRIGGER IF NOT EXISTS h_payroll_allocation_guard BEFORE INSERT ON h_payroll_allocation WHEN NOT EXISTS(SELECT 1 FROM h_payroll_payment p WHERE p.tenant=NEW.tenant AND p.id=NEW.payment AND p.run=NEW.run AND EXISTS(SELECT 1 FROM json_each(p.result,'$.allocations') a WHERE json_extract(a.value,'$.employee')=NEW.employee AND json_extract(a.value,'$.amountMinor')=NEW.amount)) OR NEW.amount+COALESCE((SELECT SUM(amount) FROM h_payroll_allocation WHERE tenant=NEW.tenant AND run=NEW.run AND employee=NEW.employee),0)>COALESCE((SELECT net FROM h_payroll_slip WHERE tenant=NEW.tenant AND run=NEW.run AND employee=NEW.employee),-1) BEGIN SELECT RAISE(ABORT,'Invalid payroll allocation'); END"
];
export function initializePayroll(db){db.transaction(()=>{for(const q of schema)db.run(q);
 const prior=schema.find(q=>q.startsWith('CREATE TRIGGER IF NOT EXISTS h_payroll_allocation_guard ')),updated=prior.replace('FROM h_payroll_allocation WHERE tenant=NEW.tenant AND run=NEW.run AND employee=NEW.employee','FROM h_payroll_allocation x WHERE x.tenant=NEW.tenant AND x.run=NEW.run AND x.employee=NEW.employee AND NOT EXISTS(SELECT 1 FROM h_payroll_payment_reversal z WHERE z.tenant=x.tenant AND z.original=x.payment)'),normalize=q=>q.replace(' IF NOT EXISTS',''),actual=db.rows("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='h_payroll_allocation_guard'")[0]?.sql;if(actual!==normalize(updated)){ok(actual===normalize(prior),'Unknown payroll allocation guard');db.run('DROP TRIGGER h_payroll_allocation_guard');db.run(updated);}
 });}
function auth(a){ok(a&&key(a.tenant)&&key(a.login)&&a.capabilities?.includes('payroll:post'),'Permission denied');}
const nested=db=>({...db,transaction:f=>f()});
const account=(db,a,id)=>db.rows('SELECT * FROM g_account WHERE tenant=? AND code=?',a.tenant,id)[0];
const control=(db,a)=>db.rows('SELECT * FROM h_payroll_control WHERE tenant=?',a.tenant)[0];
function accountType(db,a,id,roots,controls){const r=account(db,a,id);ok(r?.active===1&&roots.includes(r.root)&&controls.includes(r.control),'Invalid payroll account '+id);return r;}
function ensureControl(db,a,id,restoring=false){
 accountType(db,a,id,['Liability'],['ordinary']);
 const old=control(db,a);if(old){ok(old.account===id,'Payroll control account cannot change');return;}
 if(db.rows("SELECT 1 FROM sqlite_master WHERE type='table' AND name='h_claim_control'").length)ok(!db.rows('SELECT 1 FROM h_claim_control WHERE tenant=? AND account=?',a.tenant,id).length,'Payroll and reimbursement controls must differ');
 if(!restoring)ok(!db.rows('SELECT 1 FROM g_line WHERE tenant=? AND account=? LIMIT 1',a.tenant,id).length,'Payroll payable account must be unused');
 db.run('INSERT INTO h_payroll_control VALUES(?,?)',a.tenant,id);
}
function runPlan(db,a,v){
 ok(exact(v,['requestId','month','date','expenseAccount','payableAccount','employees','policy'])&&key(v.requestId)&&date(v.date)&&key(v.expenseAccount)&&key(v.payableAccount)&&v.expenseAccount!==v.payableAccount&&v.policy==='calendar-day-v1'&&Array.isArray(v.employees)&&v.employees.length>0&&new TextEncoder().encode(canonical(v)).length<=PAYROLL_REQUEST_MAX,'Invalid payroll run');
 const period=payrollMonth(v.month);ok(v.date===period.to,'Payroll accrual must use period end');if(db.rows("SELECT 1 FROM sqlite_master WHERE type='table' AND name='h_leave_request'").length)ok(!db.rows("SELECT 1 FROM h_leave_request r WHERE r.tenant=? AND r.from_date<=? AND r.to_date>=? AND NOT EXISTS(SELECT 1 FROM h_leave_decision d WHERE d.tenant=r.tenant AND d.leave_id=r.id) LIMIT 1",a.tenant,period.to,period.from).length,'Pending leave requests must be resolved before payroll');
 accountType(db,a,v.expenseAccount,['Expense'],['ordinary']);ok(v.expenseAccount!=='5101','Select designated salary expense account');accountType(db,a,v.payableAccount,['Liability'],['ordinary']);
 const hr={...a,capabilities:[...a.capabilities,'hr:read']},required=employeeDirectory(db,hr,period.to).filter(e=>!e.endDate||e.endDate>period.from).map(e=>e.id).sort();
 // Resolve identical historical employee/compensation logic per effective segment.
 const changeRows=db.rows("SELECT employee,effective FROM h_profile WHERE tenant=? AND effective BETWEEN ? AND ? UNION SELECT employee,effective FROM h_compensation WHERE tenant=? AND effective BETWEEN ? AND ? ORDER BY employee,effective",a.tenant,period.from,period.to,a.tenant,period.from,period.to),changes=new Map();
 for(const r of changeRows){if(!changes.has(r.employee))changes.set(r.employee,[]);changes.get(r.employee).push(r.effective);}
 const attendance=new Map(db.rows("SELECT d.* FROM h_day d WHERE d.tenant=? AND d.date BETWEEN ? AND ? AND d.revision=(SELECT MAX(x.revision) FROM h_day x WHERE x.tenant=d.tenant AND x.employee=d.employee AND x.date=d.date)",a.tenant,period.from,period.to).map(r=>[r.employee+'|'+r.date,r])),employeeCache=new Map();
 function currentEmployee(id,day){let effective=period.from;for(const d of changes.get(id)??[]){if(d>day)break;effective=d;}const k=id+'|'+effective;if(!employeeCache.has(k))employeeCache.set(k,employeeAt(db,hr,id,effective));return employeeCache.get(k);}
 const seen=new Set(),slips=v.employees.map(e=>{
  ok(exact(e,['employee','overtimeHourlyMinor','bonusMinor','deductions','employerContributions'])&&key(e.employee)&&!seen.has(e.employee),'Invalid or duplicate payroll employee');seen.add(e.employee);
  const {employee,...policy}=e;
  const p=calculatePayroll(v.month,employee,policy,currentEmployee,(i,d)=>attendance.get(i+'|'+d));
  for(const d of p.deductions){ok(d.account!==v.payableAccount&&d.account!==v.expenseAccount,'Invalid payroll deduction account');accountType(db,a,d.account,['Asset','Liability'],['ordinary']);}
  for(const d of p.employerContributions){ok(d.account!==v.payableAccount&&d.account!==v.expenseAccount,'Invalid employer contribution account');accountType(db,a,d.account,['Liability'],['ordinary']);}
  return p;
 }).sort((a,b)=>a.employee<b.employee?-1:a.employee>b.employee?1:0);
 ok(JSON.stringify(slips.map(p=>p.employee))===JSON.stringify(required),'Payroll must include every active employee in month');
 ok(slips.reduce((n,p)=>n+new TextEncoder().encode(canonical(p)).length,0)<=BUSINESS_BUDGET,'Payroll exceeds recoverable archive capacity');
 const totals=slips.reduce((n,p)=>({grossMinor:add(n.grossMinor,p.grossMinor),deductionMinor:add(n.deductionMinor,p.deductionMinor),netMinor:add(n.netMinor,p.netMinor),employerMinor:add(n.employerMinor,p.employerMinor)}),{grossMinor:0,deductionMinor:0,netMinor:0,employerMinor:0});
 const credits=new Map();if(totals.netMinor)credits.set(v.payableAccount,totals.netMinor);
 for(const p of slips)for(const d of [...p.deductions,...p.employerContributions])credits.set(d.account,add(credits.get(d.account)??0,d.amountMinor));
 const debit=add(totals.grossMinor,totals.employerMinor);ok(debit>0,'Payroll has no payable expense');
 const lines=[{account:v.expenseAccount,debit,credit:0},...[...credits].sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0).map(([account,credit])=>({account,debit:0,credit}))];
 ok(lines.length>=2&&lines.length<=100&&credits.size>0,'Payroll journal capacity reached');
 return {slips,totals,lines,period};
}
function journalCommand(v,lines,kind){return {requestId:v.requestId,kind:'Manual Journal',date:v.date,memo:kind==='run'?'Payroll accrual '+v.month:'Payroll settlement '+v.run,lines,original:null};}
function intentAndPost(db,a,cmd,existingId=null){
 db.run('INSERT INTO h_payroll_intent VALUES(?,?,?)',a.tenant,cmd.requestId,canonical(cmd));
 if(existingId){const j=readJournal(db,a,existingId);ok(j?.payload===canonical(cmd),'Payroll journal parity mismatch');return j;}
 const j=postGeneralJournal(nested(db),a,cmd);ok(!j.replayed,'Payroll journal request conflict');return j;
}
export function previewPayroll(db,a,v){auth(a);return runPlan(db,a,v);}
export function preparePayrollPreview(db,a,v){
 auth(a);return db.transaction(()=>{
  const plan=runPlan(db,a,v),token=crypto.randomUUID(),now=Date.now();
  db.run('DELETE FROM h_payroll_preview_slip WHERE tenant=? AND token IN(SELECT token FROM h_payroll_preview WHERE tenant=? AND created<?)',a.tenant,a.tenant,now-30*60000);
  db.run('DELETE FROM h_payroll_preview_actor WHERE tenant=? AND token IN(SELECT token FROM h_payroll_preview WHERE tenant=? AND created<?)',a.tenant,a.tenant,now-30*60000);db.run('DELETE FROM h_payroll_preview WHERE tenant=? AND created<?',a.tenant,now-30*60000);
  ok(db.rows('SELECT COUNT(*) n FROM h_payroll_preview WHERE tenant=?',a.tenant)[0].n<20,'Too many open payroll previews');
  const {slips,...header}=plan;const previewSize=slips.reduce((n,r)=>n+new TextEncoder().encode(canonical(r)).length,0),savedSize=db.rows('SELECT COALESCE(SUM(length(CAST(result AS BLOB))),0) n FROM h_payroll_preview_slip WHERE tenant=?',a.tenant)[0].n;ok(savedSize+previewSize<=BUSINESS_BUDGET*2,'Payroll preview capacity reached; cancel unneeded previews');db.run('INSERT INTO h_payroll_preview VALUES(?,?,?,?,?,?)',a.tenant,token,v.requestId,canonical(v),canonical({...header,format:'split-v1'}),now);for(const slip of slips)db.run('INSERT INTO h_payroll_preview_slip VALUES(?,?,?,?)',a.tenant,token,slip.employee,canonical(slip));
  return {...plan,previewToken:token};
 });
}
export function postPreparedPayroll(db,a,v){
 auth(a);ok(v&&typeof v.previewToken==='string'&&/^[0-9a-f-]{36}$/.test(v.previewToken),'Payroll preview token required');
 const {previewToken,...input}=v;
 return db.transaction(()=>{
  if(db.rows('SELECT 1 FROM h_payroll_run WHERE tenant=? AND request=?',a.tenant,input.requestId).length)return postPayrollRun(nested(db),a,input);
  const row=db.rows('SELECT * FROM h_payroll_preview WHERE tenant=? AND token=?',a.tenant,previewToken)[0];
  ok(row&&row.request===input.requestId&&row.created>=Date.now()-30*60000&&row.input===canonical(input),'Invalid or expired payroll preview');
  const current=runPlan(db,a,input),{slips,...header}=current;if(JSON.parse(row.result).format==='split-v1'){const witness=db.rows('SELECT employee,result FROM h_payroll_preview_slip WHERE tenant=? AND token=? ORDER BY employee',a.tenant,previewToken);ok(row.result===canonical({...header,format:'split-v1'})&&witness.length===slips.length&&witness.every((x,i)=>x.employee===slips[i].employee&&x.result===canonical(slips[i])),'Payroll preview changed; prepare again');}else ok(row.result===canonical(current),'Payroll preview changed; prepare again');
  const result=postPayrollRun(nested(db),a,input);
  db.run('DELETE FROM h_payroll_preview_slip WHERE tenant=? AND token IN(SELECT token FROM h_payroll_preview WHERE tenant=? AND request=?)',a.tenant,a.tenant,input.requestId);db.run('DELETE FROM h_payroll_preview_actor WHERE tenant=? AND token IN(SELECT token FROM h_payroll_preview WHERE tenant=? AND request=?)',a.tenant,a.tenant,input.requestId);db.run('DELETE FROM h_payroll_preview WHERE tenant=? AND request=?',a.tenant,input.requestId);return result;
 });
}

export function postPayrollRun(db,a,v,restore=null){
 auth(a);
 return db.transaction(()=>{
  const input=canonical(v),old=db.rows('SELECT * FROM h_payroll_run WHERE tenant=? AND request=?',a.tenant,v.requestId)[0];
  if(old){ok(old.input===input,'Payroll request conflict');return {...old,replayed:true};}
  ok(!db.rows('SELECT 1 FROM h_payroll_run r WHERE r.tenant=? AND r.month=? AND NOT EXISTS(SELECT 1 FROM h_payroll_void z WHERE z.tenant=r.tenant AND z.original=r.id)',a.tenant,v.month).length,'Payroll month already posted');
  const revision=db.rows('SELECT COALESCE(MAX(revision),0)+1 n FROM h_payroll_run WHERE tenant=? AND month=?',a.tenant,v.month)[0].n;
  const plan=runPlan(db,a,v);ensureControl(db,a,v.payableAccount,!!restore);
  const j=intentAndPost(db,a,journalCommand(v,plan.lines,'run'),restore?.id??null);
  const companyName=restore?.companyName??db.rows('SELECT legal_name FROM w_company WHERE tenant=?',a.tenant)[0]?.legal_name;ok(typeof companyName==='string'&&companyName.trim()===companyName&&companyName.length>0&&companyName.length<=120,'Invalid payroll company snapshot');
  const result=canonical({totals:plan.totals,period:plan.period,companyName});
  db.run('INSERT INTO h_payroll_run VALUES(?,?,?,?,?,?,?,?,?)',a.tenant,j.id,v.month,revision,v.requestId,input,result,a.login,j.created);
  for(const slip of plan.slips)db.run('INSERT INTO h_payroll_slip VALUES(?,?,?,?,?,?)',a.tenant,j.id,slip.employee,v.month,canonical(slip),slip.netMinor);
  ok(db.rows('SELECT COUNT(*) n FROM h_payroll_slip WHERE tenant=? AND run=?',a.tenant,j.id)[0].n===plan.slips.length,'Missing payroll slips');
  return {...db.rows('SELECT * FROM h_payroll_run WHERE tenant=? AND id=?',a.tenant,j.id)[0],replayed:false};
 });
}
function remaining(db,a,run,employee){const s=db.rows('SELECT net FROM h_payroll_slip WHERE tenant=? AND run=? AND employee=?',a.tenant,run,employee)[0];if(!s)return null;const n=s.net-db.rows('SELECT COALESCE(SUM(amount),0) n FROM h_payroll_allocation x WHERE x.tenant=? AND x.run=? AND x.employee=? AND NOT EXISTS(SELECT 1 FROM h_payroll_payment_reversal z WHERE z.tenant=x.tenant AND z.original=x.payment)',a.tenant,run,employee)[0].n;ok(money(n),'Invalid payroll payable balance');return n;}
export function postPayrollPayment(db,a,v,restore=null){
 auth(a);ok(exact(v,['requestId','run','date','account','allocations'])&&key(v.requestId)&&key(v.run)&&date(v.date)&&key(v.account)&&Array.isArray(v.allocations)&&v.allocations.length>0&&new TextEncoder().encode(canonical(v)).length<=PAYROLL_REQUEST_MAX,'Invalid payroll payment');
 return db.transaction(()=>{
  const input=canonical(v),old=db.rows('SELECT * FROM h_payroll_payment WHERE tenant=? AND request=?',a.tenant,v.requestId)[0];
  if(old){ok(old.input===input,'Payroll payment request conflict');return {...old,replayed:true};}
  ok(v.date>=a.openFrom&&v.date<=a.openTo,'Payroll payment date outside open fiscal period');
  const run=db.rows('SELECT * FROM h_payroll_run WHERE tenant=? AND id=?',a.tenant,v.run)[0];ok(run&&v.date>=payrollMonth(run.month).to&&!db.rows('SELECT 1 FROM h_payroll_void WHERE tenant=? AND original=?',a.tenant,v.run).length,'Invalid payroll payment date or run');
  const latestReversal=db.rows('SELECT MAX(j.date) date FROM h_payroll_payment_reversal z JOIN h_payroll_payment p ON p.tenant=z.tenant AND p.id=z.original JOIN g_journal j ON j.tenant=z.tenant AND j.id=z.id WHERE z.tenant=? AND p.run=?',a.tenant,v.run)[0]?.date;ok(!latestReversal||v.date>=latestReversal,'Salary payment predates a prior correction');
  const ctl=control(db,a);ok(ctl,'Missing payroll control');accountType(db,a,v.account,['Asset'],['cash','bank']);
  const seen=new Set(),allocations=v.allocations.map(r=>{ok(exact(r,['employee','amountMinor'])&&key(r.employee)&&money(r.amountMinor)&&r.amountMinor>0&&!seen.has(r.employee),'Invalid salary allocation');seen.add(r.employee);const available=remaining(db,a,v.run,r.employee);ok(available!==null&&r.amountMinor<=available,'Salary payment exceeds outstanding');return {...r};}).sort((a,b)=>a.employee<b.employee?-1:a.employee>b.employee?1:0);
  const total=allocations.reduce((n,r)=>add(n,r.amountMinor),0),lines=[{account:ctl.account,debit:total,credit:0},{account:v.account,debit:0,credit:total}];
  const j=intentAndPost(db,a,journalCommand(v,lines,'payment'),restore?.id??null),result=canonical({total,allocations});
  db.run('INSERT INTO h_payroll_payment VALUES(?,?,?,?,?,?,?,?)',a.tenant,j.id,v.run,v.requestId,input,result,a.login,j.created);
  for(const r of allocations)db.run('INSERT INTO h_payroll_allocation VALUES(?,?,?,?,?)',a.tenant,j.id,v.run,r.employee,r.amountMinor);
  ok(db.rows('SELECT COUNT(*) n FROM h_payroll_allocation WHERE tenant=? AND payment=?',a.tenant,j.id)[0].n===allocations.length,'Missing payroll allocations');
  return {...db.rows('SELECT * FROM h_payroll_payment WHERE tenant=? AND id=?',a.tenant,j.id)[0],replayed:false};
 });
}
export function reversePayrollPayment(db,a,v,restore=null){
 auth(a);ok(exact(v,['requestId','original','date','reason'])&&key(v.requestId)&&key(v.original)&&date(v.date)&&typeof v.reason==='string'&&v.reason.trim()===v.reason&&v.reason.length>0&&v.reason.length<=120&&!/[\u0000-\u001f\u007f]/.test(v.reason),'Invalid payroll payment correction');
 return db.transaction(()=>{
  const input=canonical(v),old=db.rows('SELECT * FROM h_payroll_payment_reversal WHERE tenant=? AND request=?',a.tenant,v.requestId)[0];if(old){ok(old.input===input,'Payroll correction request conflict');return {...old,replayed:true};}
  ok(v.date>=a.openFrom&&v.date<=a.openTo,'Payroll correction date outside open fiscal period');
  const payment=db.rows('SELECT p.*,j.date FROM h_payroll_payment p JOIN g_journal j ON j.tenant=p.tenant AND j.id=p.id WHERE p.tenant=? AND p.id=?',a.tenant,v.original)[0];ok(payment&&!db.rows('SELECT 1 FROM h_payroll_void WHERE tenant=? AND original=?',a.tenant,payment.run).length,'Invalid payroll payment source');ok(!db.rows('SELECT 1 FROM h_payroll_payment_reversal WHERE tenant=? AND original=?',a.tenant,payment.id).length,'Payroll payment already reversed');
  const latest=db.rows('SELECT MAX(date) date FROM (SELECT j.date FROM h_payroll_payment p JOIN g_journal j ON j.tenant=p.tenant AND j.id=p.id WHERE p.tenant=? AND p.run=? UNION ALL SELECT j.date FROM h_payroll_payment_reversal z JOIN h_payroll_payment p ON p.tenant=z.tenant AND p.id=z.original JOIN g_journal j ON j.tenant=z.tenant AND j.id=z.id WHERE p.tenant=? AND p.run=?)',a.tenant,payment.run,a.tenant,payment.run)[0].date;
  ok(v.date>=payment.date&&v.date>=latest,'Payroll payment correction predates settlement evidence');const cmd={requestId:v.requestId,kind:'Reversal',date:v.date,memo:'Payroll payment reversal '+payment.id,lines:[],original:payment.id};const j=intentAndPost(db,a,cmd,restore?.id??null);
  db.run('INSERT INTO h_payroll_payment_reversal VALUES(?,?,?,?,?,?,?)',a.tenant,j.id,payment.id,v.requestId,input,a.login,j.created);return {...db.rows('SELECT * FROM h_payroll_payment_reversal WHERE tenant=? AND id=?',a.tenant,j.id)[0],replayed:false};
 });
}
export function voidPayrollRun(db,a,v,restore=null){
 auth(a);ok(exact(v,['requestId','original','date','reason'])&&key(v.requestId)&&key(v.original)&&date(v.date)&&typeof v.reason==='string'&&v.reason.trim()===v.reason&&v.reason.length>0&&v.reason.length<=120,'Invalid payroll reversal');
 return db.transaction(()=>{
  const input=canonical(v),old=db.rows('SELECT * FROM h_payroll_void WHERE tenant=? AND request=?',a.tenant,v.requestId)[0];if(old){ok(old.input===input,'Payroll reversal request conflict');return {...old,replayed:true};}
  ok(v.date>=a.openFrom&&v.date<=a.openTo,'Payroll reversal date outside open fiscal period');
  const run=db.rows('SELECT * FROM h_payroll_run WHERE tenant=? AND id=?',a.tenant,v.original)[0];ok(run&&v.date>=payrollMonth(run.month).to,'Invalid payroll reversal date or run');
  ok(!db.rows('SELECT 1 FROM h_payroll_void WHERE tenant=? AND original=?',a.tenant,run.id).length,'Payroll already reversed');
  ok(!db.rows('SELECT 1 FROM h_payroll_payment p WHERE p.tenant=? AND p.run=? AND NOT EXISTS(SELECT 1 FROM h_payroll_payment_reversal z WHERE z.tenant=p.tenant AND z.original=p.id)',a.tenant,run.id).length,'Paid payroll requires payment correction before reversal');
  const latestCorrection=db.rows('SELECT MAX(j.date) date FROM h_payroll_payment_reversal z JOIN h_payroll_payment p ON p.tenant=z.tenant AND p.id=z.original JOIN g_journal j ON j.tenant=z.tenant AND j.id=z.id WHERE z.tenant=? AND p.run=?',a.tenant,run.id)[0]?.date;ok(!latestCorrection||v.date>=latestCorrection,'Payroll reversal predates payment correction');
  ok(!db.rows('SELECT 1 FROM h_payroll_run r WHERE r.tenant=? AND r.month>? AND NOT EXISTS(SELECT 1 FROM h_payroll_void z WHERE z.tenant=r.tenant AND z.original=r.id)',a.tenant,run.month).length,'Later payroll period already posted');
  const cmd={requestId:v.requestId,kind:'Reversal',date:v.date,memo:'Payroll reversal '+run.month,lines:[],original:run.id};
  const j=intentAndPost(db,a,cmd,restore?.id??null);
  db.run('INSERT INTO h_payroll_void VALUES(?,?,?,?,?,?,?)',a.tenant,j.id,run.id,v.requestId,input,a.login,j.created);
  return {...db.rows('SELECT * FROM h_payroll_void WHERE tenant=? AND id=?',a.tenant,j.id)[0],replayed:false};
 });
}
export function payrollState(db,a){auth(a);return db.rows('SELECT * FROM h_payroll_run WHERE tenant=? ORDER BY month DESC,revision DESC',a.tenant).map(r=>({...r,voided:db.rows('SELECT * FROM h_payroll_void WHERE tenant=? AND original=?',a.tenant,r.id)[0]??null,slips:db.rows('SELECT * FROM h_payroll_slip WHERE tenant=? AND run=? ORDER BY employee',a.tenant,r.id).map(s=>({...s,details:JSON.parse(s.result),remainingMinor:db.rows('SELECT 1 FROM h_payroll_void WHERE tenant=? AND original=?',a.tenant,r.id).length?0:remaining(db,a,r.id,s.employee)})),payments:db.rows('SELECT * FROM h_payroll_payment WHERE tenant=? AND run=? ORDER BY id',a.tenant,r.id),paymentReversals:db.rows('SELECT z.* FROM h_payroll_payment_reversal z JOIN h_payroll_payment p ON p.tenant=z.tenant AND p.id=z.original WHERE p.tenant=? AND p.run=? ORDER BY z.id',a.tenant,r.id)}));}
export function payrollPeriodLocked(db,tenant,day){return db.rows('SELECT 1 FROM h_payroll_run r WHERE r.tenant=? AND r.month>=? AND NOT EXISTS(SELECT 1 FROM h_payroll_void z WHERE z.tenant=r.tenant AND z.original=r.id) LIMIT 1',tenant,day.slice(0,7)).length!==0;}
