// Private, effective-dated attendance evidence. Dates use the company
// calendar, measured integer minutes, and explicit day classifications.
// Paid/unpaid leave here is an authorized recorded status, not a statutory
// leave entitlement calculator or an automatic deduction.
import {employeeAt} from './hr-engine.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const txt=(v,max=256)=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const canonical=v=>JSON.stringify(Array.isArray(v)?v.map(x=>JSON.parse(canonical(x))):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,JSON.parse(canonical(v[k]))])):v);
const minute=v=>Number.isSafeInteger(v)&&v>=0&&v<=1440;
const statuses=['Present','Absent','Paid Leave','Unpaid Leave','Rest','Unrecorded'];
const schema=[
 "CREATE TABLE IF NOT EXISTS h_day(tenant TEXT NOT NULL,employee TEXT NOT NULL,date TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>0),request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,employee,date,revision),UNIQUE(tenant,request),FOREIGN KEY(tenant,employee) REFERENCES h_employee(tenant,id)) STRICT",
 "CREATE INDEX IF NOT EXISTS h_day_period ON h_day(tenant,date,employee,revision)",
 "CREATE TRIGGER IF NOT EXISTS h_day_revision BEFORE INSERT ON h_day WHEN NEW.revision<>COALESCE((SELECT MAX(revision)+1 FROM h_day WHERE tenant=NEW.tenant AND employee=NEW.employee AND date=NEW.date),1) OR NOT EXISTS(SELECT 1 FROM h_employee WHERE tenant=NEW.tenant AND id=NEW.employee AND joined<=NEW.date) OR EXISTS(SELECT 1 FROM h_profile WHERE tenant=NEW.tenant AND employee=NEW.employee AND kind='End' AND effective<=NEW.date) BEGIN SELECT RAISE(ABORT,'Invalid attendance revision'); END",
 "CREATE TRIGGER IF NOT EXISTS h_day_update BEFORE UPDATE ON h_day BEGIN SELECT RAISE(ABORT,'Immutable attendance history'); END",
 "CREATE TRIGGER IF NOT EXISTS h_day_delete BEFORE DELETE ON h_day BEGIN SELECT RAISE(ABORT,'Immutable attendance history'); END"
];
export function initializeAttendance(db){db.transaction(()=>{for(const q of schema)db.run(q);
 const prior=schema.find(q=>q.startsWith('CREATE TRIGGER IF NOT EXISTS h_day_revision ')),updated=prior.replace("EXISTS(SELECT 1 FROM h_profile WHERE tenant=NEW.tenant AND employee=NEW.employee AND kind='End' AND effective<=NEW.date)","COALESCE((SELECT kind FROM h_profile WHERE tenant=NEW.tenant AND employee=NEW.employee AND effective<=NEW.date ORDER BY revision DESC LIMIT 1),'End')='End'"),normalize=q=>q.replace(' IF NOT EXISTS',''),actual=db.rows("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='h_day_revision'")[0]?.sql;
 if(actual!==normalize(updated)){ok(actual===normalize(prior),'Unknown attendance revision trigger');db.run('DROP TRIGGER h_day_revision');db.run(updated);}
 });}
function auth(a,cap){ok(a&&key(a.tenant)&&key(a.login)&&a.capabilities?.includes(cap),'Permission denied');}
export function validateAttendance(v){
 ok(exact(v,['requestId','employee','date','expectedRevision','status','workMinutes','overtimeMinutes','reason'])&&key(v.requestId)&&key(v.employee)&&date(v.date)&&Number.isSafeInteger(v.expectedRevision)&&v.expectedRevision>=0&&statuses.includes(v.status)&&minute(v.workMinutes)&&minute(v.overtimeMinutes)&&v.overtimeMinutes<=v.workMinutes&&(v.status==='Present'?v.workMinutes>0:v.workMinutes===0&&v.overtimeMinutes===0),'Invalid attendance input');
 ok(v.status!=='Unrecorded'||v.expectedRevision>0,'Unrecorded attendance requires a prior revision');
 ok(v.reason===''&&v.expectedRevision===0&&['Present','Rest'].includes(v.status)||txt(v.reason),'Attendance reason required');
}
export function attendanceAt(db,a,employee,day){
 auth(a,'hr:read');ok(key(employee)&&date(day),'Invalid attendance query');return db.rows('SELECT * FROM h_day WHERE tenant=? AND employee=? AND date=? ORDER BY revision DESC LIMIT 1',a.tenant,employee,day)[0]??null;
}
export function recordAttendance(db,a,v,created=new Date().toISOString()){
 auth(a,'hr:admin');validateAttendance(v);ok(typeof created==='string'&&Number.isFinite(Date.parse(created))&&new Date(created).toISOString()===created,'Invalid attendance timestamp');
 return db.transaction(()=>{
  const input=canonical(v),old=db.rows('SELECT * FROM h_day WHERE tenant=? AND request=?',a.tenant,v.requestId)[0];
  if(old){ok(old.input===input,'Attendance request conflict');return {...old,replayed:true};}
  if(db.rows("SELECT 1 FROM sqlite_master WHERE type='table' AND name='h_payroll_run'").length)ok(!db.rows('SELECT 1 FROM h_payroll_run r WHERE r.tenant=? AND r.month>=? AND NOT EXISTS(SELECT 1 FROM h_payroll_void z WHERE z.tenant=r.tenant AND z.original=r.id) LIMIT 1',a.tenant,v.date.slice(0,7)).length,'Payroll history locked');
  if(db.rows("SELECT 1 FROM sqlite_master WHERE type='table' AND name='h_leave_day'").length&&!a.capabilities.includes('leave:revocation'))ok(!db.rows("SELECT 1 FROM h_leave_day d WHERE d.tenant=? AND d.employee=? AND d.date=? AND NOT EXISTS(SELECT 1 FROM h_leave_revoke z WHERE z.tenant=d.tenant AND z.leave_id=d.leave_id) LIMIT 1",a.tenant,v.employee,v.date).length,'Attendance belongs to an approved leave; revoke it first');
  const read={...a,capabilities:[...a.capabilities,'hr:read']},emp=employeeAt(db,read,v.employee,v.date);ok(emp?.status==='Active','Employee not active on attendance date');
  const p=attendanceAt(db,read,v.employee,v.date);ok((p?.revision??0)===v.expectedRevision,'Stale attendance revision');
  const revision=v.expectedRevision+1;db.run('INSERT INTO h_day VALUES(?,?,?,?,?,?,?,?)',a.tenant,v.employee,v.date,revision,v.requestId,input,a.login,created);
  return {...attendanceAt(db,read,v.employee,v.date),replayed:false};
 });
}
export function recordAttendanceBatch(db,a,values){
 auth(a,'hr:admin');ok(Array.isArray(values)&&values.length>0&&values.length<=100,'Invalid attendance batch');
 const seen=new Set();for(const v of values){validateAttendance(v);const k=v.employee+'|'+v.date;ok(!seen.has(k),'Duplicate attendance day in batch');seen.add(k);}
 return db.transaction(()=>values.map(v=>recordAttendance({...db,transaction:f=>f()},a,v)));
}
export function attendancePeriod(db,a,from,to,employee=null){
 auth(a,'hr:read');ok(date(from)&&date(to)&&from<=to&&(Date.parse(to)-Date.parse(from))/86400000<=366&&(employee===null||key(employee)),'Invalid attendance period');
 return db.rows('SELECT d.* FROM h_day d WHERE d.tenant=? AND d.date BETWEEN ? AND ? AND (? IS NULL OR d.employee=?) AND d.revision=(SELECT MAX(x.revision) FROM h_day x WHERE x.tenant=d.tenant AND x.employee=d.employee AND x.date=d.date) ORDER BY d.date,d.employee',a.tenant,from,to,employee,employee).map(r=>({...r,details:JSON.parse(r.input)}));
}
