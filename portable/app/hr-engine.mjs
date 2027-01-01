// Effective-dated employment and compensation evidence. Private HR domain;
// no national IDs, bank details, or invented statutory deduction rates.
const ok=(v,m)=>{if(!v)throw Error(m);};
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const txt=(v,max=120)=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const exact=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const money=v=>Number.isSafeInteger(v)&&v>=0&&v<=1e12;
const canonical=v=>JSON.stringify(Array.isArray(v)?v.map(x=>JSON.parse(canonical(x))):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,JSON.parse(canonical(v[k]))])):v);
const schema=[
 "CREATE TABLE IF NOT EXISTS h_employee(tenant TEXT NOT NULL,id TEXT NOT NULL,number TEXT NOT NULL,joined TEXT NOT NULL,request TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,number),UNIQUE(tenant,request)) STRICT",
 "CREATE TABLE IF NOT EXISTS h_profile(tenant TEXT NOT NULL,employee TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>0),effective TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN('Hire','Update','End')),request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,employee,revision),UNIQUE(tenant,employee,effective),UNIQUE(tenant,request),FOREIGN KEY(tenant,employee) REFERENCES h_employee(tenant,id)) STRICT",
 "CREATE TABLE IF NOT EXISTS h_compensation(tenant TEXT NOT NULL,employee TEXT NOT NULL,effective TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,employee,effective),UNIQUE(tenant,request),FOREIGN KEY(tenant,employee) REFERENCES h_employee(tenant,id)) STRICT",
 ...['h_employee','h_profile','h_compensation'].flatMap(t=>["CREATE TRIGGER IF NOT EXISTS "+t+"_update BEFORE UPDATE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable employment history'); END","CREATE TRIGGER IF NOT EXISTS "+t+"_delete BEFORE DELETE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable employment history'); END"]),
 "CREATE TRIGGER IF NOT EXISTS h_profile_revision BEFORE INSERT ON h_profile WHEN NEW.revision<>COALESCE((SELECT MAX(revision)+1 FROM h_profile WHERE tenant=NEW.tenant AND employee=NEW.employee),1) OR (NEW.revision=1 AND (NEW.kind<>'Hire' OR NOT EXISTS(SELECT 1 FROM h_employee WHERE tenant=NEW.tenant AND id=NEW.employee AND joined=NEW.effective))) OR (NEW.revision>1 AND (NEW.kind='Hire' OR EXISTS(SELECT 1 FROM h_profile WHERE tenant=NEW.tenant AND employee=NEW.employee AND (effective>=NEW.effective OR kind='End')))) BEGIN SELECT RAISE(ABORT,'Invalid employment revision'); END",
 "CREATE TRIGGER IF NOT EXISTS h_compensation_order BEFORE INSERT ON h_compensation WHEN NOT EXISTS(SELECT 1 FROM h_employee WHERE tenant=NEW.tenant AND id=NEW.employee AND joined<=NEW.effective) OR EXISTS(SELECT 1 FROM h_profile WHERE tenant=NEW.tenant AND employee=NEW.employee AND kind='End' AND effective<=NEW.effective) OR EXISTS(SELECT 1 FROM h_compensation WHERE tenant=NEW.tenant AND employee=NEW.employee AND effective>=NEW.effective) BEGIN SELECT RAISE(ABORT,'Invalid compensation chronology'); END"
];
export function initializeHR(db){db.transaction(()=>{for(const sql of schema)db.run(sql);});}
function unlocked(db,a,effective){if(db.rows("SELECT 1 FROM sqlite_master WHERE type='table' AND name='h_payroll_run'").length)ok(!db.rows('SELECT 1 FROM h_payroll_run r WHERE r.tenant=? AND r.month>=? AND NOT EXISTS(SELECT 1 FROM h_payroll_void z WHERE z.tenant=r.tenant AND z.original=r.id) LIMIT 1',a.tenant,effective.slice(0,7)).length,'Payroll history locked');}
function authorize(a,cap='hr:admin'){ok(a&&key(a.tenant)&&key(a.login)&&a.capabilities?.includes(cap),'Permission denied');}
function stamp(v){ok(typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v,'Invalid HR timestamp');return v;}
function employee(db,a,id){return db.rows('SELECT * FROM h_employee WHERE tenant=? AND id=?',a.tenant,id)[0];}
function profile(db,a,id,asOf='9999-12-31'){return db.rows('SELECT * FROM h_profile WHERE tenant=? AND employee=? AND effective<=? ORDER BY revision DESC LIMIT 1',a.tenant,id,asOf)[0];}
function profileValid(v){ok(txt(v.name)&&txt(v.department)&&txt(v.designation),'Invalid employee profile');}
function replay(db,a,table,request,input){const old=db.rows('SELECT * FROM '+table+' WHERE tenant=? AND request=?',a.tenant,request)[0];if(old){ok(old.input===input,'HR request conflict');return {...old,replayed:true};}return null;}
export function hireEmployee(db,a,v,created=new Date().toISOString()){
 authorize(a);stamp(created);ok(exact(v,['requestId','number','name','department','designation','joined'])&&key(v.requestId)&&key(v.number)&&date(v.joined),'Invalid employee hire');profileValid(v);
 const input=canonical(v);
 return db.transaction(()=>{
  const old=replay(db,a,'h_profile',v.requestId,input);if(old){ok(old.kind==='Hire','HR request conflict');return old;}
  unlocked(db,a,v.joined);const number=v.number.toUpperCase();ok(!db.rows('SELECT 1 FROM h_employee WHERE tenant=? AND number=?',a.tenant,number).length,'Duplicate employee number');
  const prior=db.rows('SELECT MAX(id) id FROM h_employee WHERE tenant=?',a.tenant)[0].id,n=prior?Number(prior.slice(4))+1:1;ok(Number.isSafeInteger(n)&&n>=1&&n<=99999999,'Employee number limit');
  const id='EMP-'+String(n).padStart(8,'0');db.run('INSERT INTO h_employee VALUES(?,?,?,?,?,?,?)',a.tenant,id,number,v.joined,v.requestId,a.login,created);
  db.run('INSERT INTO h_profile VALUES(?,?,?,?,?,?,?,?,?)',a.tenant,id,1,v.joined,'Hire',v.requestId,input,a.login,created);
  return {...profile(db,a,id),replayed:false};
 });
}
export function updateEmployment(db,a,v,created=new Date().toISOString()){
 authorize(a);stamp(created);
 const end=v?.kind==='End';ok(exact(v,[...(end?['requestId','employee','effective','kind','reason']:['requestId','employee','effective','kind','name','department','designation']),...(v?.expectedRevision!==undefined?['expectedRevision']:[])])&&(v.expectedRevision===undefined||Number.isSafeInteger(v.expectedRevision)&&v.expectedRevision>0)&&key(v.requestId)&&key(v.employee)&&date(v.effective)&&['Update','End'].includes(v.kind),'Invalid employment update');
 if(end)ok(txt(v.reason,256),'Missing end reason');else profileValid(v);
 const input=canonical(v);
 return db.transaction(()=>{
  const old=replay(db,a,'h_profile',v.requestId,input);if(old)return old;
  unlocked(db,a,v.effective);const current=profile(db,a,v.employee);ok(current&&current.kind!=='End'&&v.effective>current.effective,'Invalid employment chronology');ok(v.expectedRevision===undefined||current.revision===v.expectedRevision,'Stale employment revision');
  if(end){if(db.rows("SELECT 1 FROM sqlite_master WHERE type='table' AND name='x_time'").length)ok(!db.rows("SELECT 1 FROM x_time t WHERE t.tenant=? AND t.employee=? AND t.date>=? AND NOT EXISTS(SELECT 1 FROM x_time_void z WHERE z.tenant=t.tenant AND z.original=t.id)",a.tenant,v.employee,v.effective).length,'End conflicts with project time history');if(db.rows("SELECT 1 FROM sqlite_master WHERE type='table' AND name='h_claim'").length)ok(!db.rows("SELECT 1 FROM h_claim WHERE tenant=? AND employee=? AND json_extract(input,'$.date')>=?",a.tenant,v.employee,v.effective).length,'End conflicts with employee claim history');if(db.rows("SELECT 1 FROM sqlite_master WHERE type='table' AND name='h_day'").length)ok(!db.rows('SELECT 1 FROM h_day WHERE tenant=? AND employee=? AND date>=?',a.tenant,v.employee,v.effective).length,'End conflicts with attendance history');ok(!db.rows('SELECT 1 FROM h_compensation WHERE tenant=? AND employee=? AND effective>=?',a.tenant,v.employee,v.effective).length,'End conflicts with compensation history');}
  db.run('INSERT INTO h_profile VALUES(?,?,?,?,?,?,?,?,?)',a.tenant,v.employee,current.revision+1,v.effective,v.kind,v.requestId,input,a.login,created);
  return {...profile(db,a,v.employee),replayed:false};
 });
}
export function setCompensation(db,a,v,created=new Date().toISOString()){
 authorize(a);stamp(created);
 ok(exact(v,['requestId','employee','effective','baseMinor','allowancesMinor',...(v?.expectedEffective!==undefined?['expectedEffective']:[])])&&(v.expectedEffective===undefined||v.expectedEffective===null||date(v.expectedEffective))&&key(v.requestId)&&key(v.employee)&&date(v.effective)&&money(v.baseMinor)&&v.baseMinor>0&&money(v.allowancesMinor)&&money(v.baseMinor+v.allowancesMinor),'Invalid compensation');
 const input=canonical(v);
 return db.transaction(()=>{
  const old=replay(db,a,'h_compensation',v.requestId,input);if(old)return old;
  unlocked(db,a,v.effective);const p=profile(db,a,v.employee,v.effective);ok(p&&p.kind!=='End','Employee not active at compensation date');
  const latest=db.rows('SELECT MAX(effective) effective FROM h_compensation WHERE tenant=? AND employee=?',a.tenant,v.employee)[0].effective;ok(v.expectedEffective===undefined||latest===v.expectedEffective,'Stale compensation revision');ok(!latest||latest<v.effective,'Invalid compensation chronology');
  db.run('INSERT INTO h_compensation VALUES(?,?,?,?,?,?,?)',a.tenant,v.employee,v.effective,v.requestId,input,a.login,created);
  return {...db.rows('SELECT * FROM h_compensation WHERE tenant=? AND employee=? AND effective=?',a.tenant,v.employee,v.effective)[0],replayed:false};
 });
}
export function employeeAt(db,a,id,asOf){
 authorize(a,'hr:read');ok(key(id)&&date(asOf),'Invalid employee query');
 const e=employee(db,a,id),p=profile(db,a,id,asOf);if(!e||!p)return null;
 const ended=p.kind==='End',details=JSON.parse(ended?db.rows("SELECT input FROM h_profile WHERE tenant=? AND employee=? AND revision=?",a.tenant,id,p.revision-1)[0].input:p.input);
 const salary=db.rows('SELECT input FROM h_compensation WHERE tenant=? AND employee=? AND effective<=? ORDER BY effective DESC LIMIT 1',a.tenant,id,asOf)[0];
 return {id:e.id,number:e.number,joined:e.joined,name:details.name,department:details.department,designation:details.designation,status:ended?'Inactive':'Active',endDate:ended?p.effective:null,compensation:salary?JSON.parse(salary.input):null};
}
export function employeeDirectory(db,a,asOf){
 authorize(a,'hr:read');ok(date(asOf),'Invalid employee query');return db.rows('SELECT id FROM h_employee WHERE tenant=? ORDER BY number',a.tenant).map(e=>employeeAt(db,a,e.id,asOf)).filter(Boolean);
}
