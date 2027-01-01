// Employee-paid expense reimbursement: submit evidence, explicit approval,
// aggregate shared GL payable, partial reimbursement and controlled void.
// Gross-only accounting; a receipt does not establish VAT deductibility.
import {employeeAt} from './hr-engine.mjs';
import {postGeneralJournal,readJournal} from './accounting-engine.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const txt=(v,max=120)=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const money=n=>Number.isSafeInteger(n)&&n>0&&n<=1e12;
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const canonical=v=>JSON.stringify(Array.isArray(v)?v.map(x=>JSON.parse(canonical(x))):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,JSON.parse(canonical(v[k]))])):v);
const schema=[
 "CREATE TABLE IF NOT EXISTS h_claim_control(tenant TEXT PRIMARY KEY,account TEXT NOT NULL,FOREIGN KEY(tenant,account) REFERENCES g_account(tenant,code)) STRICT",
 "CREATE TABLE IF NOT EXISTS h_claim_intent(tenant TEXT NOT NULL,request TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(tenant,request)) STRICT",
 "CREATE TABLE IF NOT EXISTS h_claim(tenant TEXT NOT NULL,id TEXT NOT NULL,employee TEXT NOT NULL,request TEXT NOT NULL,receipt_key TEXT NOT NULL,input TEXT NOT NULL,result TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),UNIQUE(tenant,receipt_key),FOREIGN KEY(tenant,employee) REFERENCES h_employee(tenant,id)) STRICT",
 "CREATE TABLE IF NOT EXISTS h_claim_decision(tenant TEXT NOT NULL,claim TEXT NOT NULL,request TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN('Approve','Reject')),journal TEXT,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,claim),UNIQUE(tenant,request),UNIQUE(tenant,journal),FOREIGN KEY(tenant,claim) REFERENCES h_claim(tenant,id),FOREIGN KEY(tenant,journal) REFERENCES g_journal(tenant,id)) STRICT",
 "CREATE TABLE IF NOT EXISTS h_claim_payment(tenant TEXT NOT NULL,id TEXT NOT NULL,claim TEXT NOT NULL,request TEXT NOT NULL,amount INTEGER NOT NULL CHECK(amount>0),input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),FOREIGN KEY(tenant,id) REFERENCES g_journal(tenant,id),FOREIGN KEY(tenant,claim) REFERENCES h_claim_decision(tenant,claim)) STRICT",
 "CREATE TABLE IF NOT EXISTS h_claim_void(tenant TEXT NOT NULL,id TEXT NOT NULL,claim TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,claim),UNIQUE(tenant,request),FOREIGN KEY(tenant,id) REFERENCES g_journal(tenant,id),FOREIGN KEY(tenant,claim) REFERENCES h_claim_decision(tenant,claim)) STRICT",
 "CREATE TRIGGER IF NOT EXISTS h_claim_payment_guard BEFORE INSERT ON h_claim_payment WHEN NOT EXISTS(SELECT 1 FROM h_claim_decision d WHERE d.tenant=NEW.tenant AND d.claim=NEW.claim AND d.kind='Approve') OR EXISTS(SELECT 1 FROM h_claim_void z WHERE z.tenant=NEW.tenant AND z.claim=NEW.claim) OR NEW.amount+COALESCE((SELECT SUM(amount) FROM h_claim_payment p WHERE p.tenant=NEW.tenant AND p.claim=NEW.claim),0)>COALESCE((SELECT json_extract(result,'$.amountMinor') FROM h_claim WHERE tenant=NEW.tenant AND id=NEW.claim),-1) BEGIN SELECT RAISE(ABORT,'Invalid reimbursement amount'); END",
 "CREATE TRIGGER IF NOT EXISTS h_claim_void_guard BEFORE INSERT ON h_claim_void WHEN NOT EXISTS(SELECT 1 FROM h_claim_decision d WHERE d.tenant=NEW.tenant AND d.claim=NEW.claim AND d.kind='Approve') OR EXISTS(SELECT 1 FROM h_claim_payment p WHERE p.tenant=NEW.tenant AND p.claim=NEW.claim) BEGIN SELECT RAISE(ABORT,'Invalid claim void evidence'); END",
 ...['h_claim_control','h_claim_intent','h_claim','h_claim_decision','h_claim_payment','h_claim_void'].flatMap(t=>["CREATE TRIGGER IF NOT EXISTS "+t+"_update BEFORE UPDATE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable employee claim'); END","CREATE TRIGGER IF NOT EXISTS "+t+"_delete BEFORE DELETE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable employee claim'); END"]),
 "CREATE TRIGGER IF NOT EXISTS h_claim_control_line BEFORE INSERT ON g_line WHEN EXISTS(SELECT 1 FROM h_claim_control WHERE tenant=NEW.tenant AND account=NEW.account) AND NOT EXISTS(SELECT 1 FROM g_journal j JOIN h_claim_intent i ON i.tenant=j.tenant AND i.request=j.request AND i.payload=j.payload WHERE j.tenant=NEW.tenant AND j.id=NEW.id) BEGIN SELECT RAISE(ABORT,'Protected employee reimbursement account'); END",
 "CREATE TRIGGER IF NOT EXISTS h_claim_no_generic_reversal BEFORE INSERT ON g_journal WHEN NEW.kind='Reversal' AND EXISTS(SELECT 1 FROM g_journal j JOIN h_claim_intent i ON i.tenant=j.tenant AND i.request=j.request WHERE j.tenant=NEW.tenant AND j.id=NEW.original) AND NOT EXISTS(SELECT 1 FROM h_claim_intent i WHERE i.tenant=NEW.tenant AND i.request=NEW.request AND i.payload=NEW.payload) BEGIN SELECT RAISE(ABORT,'Employee claim reversal requires controlled workflow'); END"
];
const paymentCorrectionTable="CREATE TABLE IF NOT EXISTS h_claim_payment_reversal(tenant TEXT NOT NULL,id TEXT NOT NULL,claim TEXT NOT NULL,original TEXT NOT NULL,request TEXT NOT NULL,amount INTEGER NOT NULL CHECK(amount>0),input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),UNIQUE(tenant,original),FOREIGN KEY(tenant,id) REFERENCES g_journal(tenant,id),FOREIGN KEY(tenant,original) REFERENCES h_claim_payment(tenant,id),FOREIGN KEY(tenant,claim) REFERENCES h_claim_decision(tenant,claim)) STRICT";
const paymentCorrectionGuard="CREATE TRIGGER IF NOT EXISTS h_claim_payment_reversal_guard BEFORE INSERT ON h_claim_payment_reversal WHEN NOT EXISTS(SELECT 1 FROM h_claim_payment p JOIN g_journal j ON j.tenant=p.tenant AND j.id=NEW.id JOIN g_journal o ON o.tenant=p.tenant AND o.id=p.id JOIN h_claim_intent i ON i.tenant=j.tenant AND i.request=NEW.request AND i.payload=j.payload WHERE p.tenant=NEW.tenant AND p.id=NEW.original AND p.claim=NEW.claim AND p.amount=NEW.amount AND j.kind='Reversal' AND j.sealed=1 AND j.original=p.id AND j.date>=o.date AND j.date=json_extract(NEW.input,'$.date') AND j.actor=NEW.actor AND j.created=NEW.created AND json_extract(NEW.input,'$.original')=p.id AND json_extract(NEW.input,'$.requestId')=NEW.request) OR EXISTS(SELECT 1 FROM h_claim_void z WHERE z.tenant=NEW.tenant AND z.claim=NEW.claim) BEGIN SELECT RAISE(ABORT,'Invalid reimbursement correction'); END";
const activePayment="NOT EXISTS(SELECT 1 FROM h_claim_payment_reversal r WHERE r.tenant=p.tenant AND r.original=p.id)";
function upgradeClaimGuard(db,name,old,updated){const actual=db.rows("SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?",name)[0]?.sql,normalize=q=>q.replace(' IF NOT EXISTS','');if(actual===normalize(updated))return;ok(actual===normalize(old),'Unknown employee claim guard');db.run('DROP TRIGGER '+name);db.run(updated);}
export function initializeClaims(db){db.transaction(()=>{for(const q of schema)db.run(q);db.run(paymentCorrectionTable);db.run(paymentCorrectionGuard);db.run("CREATE UNIQUE INDEX IF NOT EXISTS h_claim_single_successor ON h_claim(tenant,json_extract(input,'$.corrects')) WHERE json_type(input,'$.corrects')='text'");db.run("CREATE TRIGGER IF NOT EXISTS h_claim_corrects_guard BEFORE INSERT ON h_claim WHEN json_type(NEW.input,'$.corrects') IS NOT NULL AND NOT EXISTS(SELECT 1 FROM h_claim c JOIN h_claim_decision d ON d.tenant=c.tenant AND d.claim=c.id LEFT JOIN h_claim_void z ON z.tenant=c.tenant AND z.claim=c.id WHERE c.tenant=NEW.tenant AND c.id=json_extract(NEW.input,'$.corrects') AND (d.kind='Reject' OR z.id IS NOT NULL) AND json_extract(NEW.receipt_key,'$[0]')=json_extract(c.receipt_key,'$[0]') AND json_extract(NEW.receipt_key,'$[1]')=json_extract(c.receipt_key,'$[1]') AND json_extract(NEW.receipt_key,'$[2]')=c.id) BEGIN SELECT RAISE(ABORT,'Invalid linked claim correction'); END");for(const e of ['update','delete'])db.run("CREATE TRIGGER IF NOT EXISTS h_claim_payment_reversal_"+e+" BEFORE "+e.toUpperCase()+" ON h_claim_payment_reversal BEGIN SELECT RAISE(ABORT,'Immutable employee claim'); END");const p=schema.find(x=>x.startsWith('CREATE TRIGGER IF NOT EXISTS h_claim_payment_guard ')),v=schema.find(x=>x.startsWith('CREATE TRIGGER IF NOT EXISTS h_claim_void_guard '));upgradeClaimGuard(db,'h_claim_payment_guard',p,p.replace('p.claim=NEW.claim),0)','p.claim=NEW.claim AND '+activePayment+'),0)'));upgradeClaimGuard(db,'h_claim_void_guard',v,v.replace('p.claim=NEW.claim) BEGIN','p.claim=NEW.claim AND '+activePayment+') BEGIN'));});}
function auth(a){ok(a&&key(a.tenant)&&key(a.login)&&a.capabilities?.includes('claim:post'),'Permission denied');}
const nested=db=>({...db,transaction:f=>f()});
function ac(db,a,id,roots,controls){const r=db.rows('SELECT * FROM g_account WHERE tenant=? AND code=?',a.tenant,id)[0];ok(r?.active===1&&roots.includes(r.root)&&controls.includes(r.control),'Invalid claim account '+id);return r;}
function read(db,a,table,keyName,id){return db.rows('SELECT * FROM '+table+' WHERE tenant=? AND '+keyName+'=?',a.tenant,id)[0];}
function existing(db,a,table,v){const p=read(db,a,table,'request',v.requestId);if(p){ok(p.input===canonical(v),'Employee claim request conflict');return {...p,replayed:true};}return null;}
function plan(db,a,v){
 ok(exact(v,['requestId','employee','date','payee','reference','memo','taxTreatment','lines',...(v?.corrects!==undefined?['corrects']:[])])&&(v.corrects===undefined||key(v.corrects))&&key(v.requestId)&&key(v.employee)&&date(v.date)&&txt(v.payee)&&txt(v.reference)&&txt(v.memo)&&v.taxTreatment==='gross-no-input-vat'&&Array.isArray(v.lines)&&v.lines.length>0&&v.lines.length<=50,'Invalid employee expense claim');
 const emp=employeeAt(db,{...a,capabilities:[...a.capabilities,'hr:read']},v.employee,v.date);ok(emp?.status==='Active','Employee not active on expense date');
 const seen=new Set();let total=0;
 const lines=v.lines.map(r=>{ok(exact(r,['account','amountMinor'])&&key(r.account)&&money(r.amountMinor)&&!seen.has(r.account)&&r.account!=='5101','Invalid employee expense line');seen.add(r.account);ac(db,a,r.account,['Expense'],['ordinary']);total+=r.amountMinor;ok(money(total),'Claim amount limit');return {account:r.account,debit:r.amountMinor,credit:0};}).sort((x,y)=>x.account<y.account?-1:x.account>y.account?1:0);
 const receiptKey=JSON.stringify([v.payee.normalize('NFKC').toLowerCase().replace(/\s+/g,' '),v.reference.normalize('NFKC').toLowerCase().replace(/\s+/g,' ')]);
 return {employee:v.employee,employeeName:emp.name,department:emp.department,receiptKey:v.corrects?JSON.stringify([...JSON.parse(receiptKey),v.corrects]):receiptKey,amountMinor:total,lines};
}
export function submitEmployeeClaim(db,a,v,created=new Date().toISOString()){
 auth(a);
 return db.transaction(()=>{
  const old=existing(db,a,'h_claim',v);if(old)return old;const p=plan(db,a,v);
  if(v.corrects){const source=read(db,a,'h_claim','id',v.corrects),decision=source&&read(db,a,'h_claim_decision','claim',source.id),voided=source&&read(db,a,'h_claim_void','claim',source.id);ok(source&&(decision?.kind==='Reject'||voided)&&JSON.parse(source.receipt_key).slice(0,2).join('\u0000')===JSON.parse(p.receiptKey).slice(0,2).join('\u0000')&&!db.rows("SELECT 1 FROM h_claim WHERE tenant=? AND json_extract(input,'$.corrects')=?",a.tenant,v.corrects).length,'Invalid linked claim correction');}
  ok(!read(db,a,'h_claim','receipt_key',p.receiptKey)&&!read(db,a,'e_expense','receipt_key',p.receiptKey),'Duplicate expense receipt');
  if(db.rows("SELECT 1 FROM sqlite_master WHERE type='table' AND name='a_asset'").length)ok(!db.rows('SELECT 1 FROM a_asset WHERE tenant=? AND receipt_key=?',a.tenant,p.receiptKey).length,'Duplicate asset or expense receipt');
  const prior=db.rows('SELECT MAX(id) id FROM h_claim WHERE tenant=?',a.tenant)[0].id;const n=prior?Number(prior.slice(3))+1:1;ok(Number.isSafeInteger(n)&&n>=1&&n<=99999999,'Claim number limit');const id='EC-'+String(n).padStart(8,'0');
  db.run('INSERT INTO h_claim VALUES(?,?,?,?,?,?,?,?,?)',a.tenant,id,v.employee,v.requestId,p.receiptKey,canonical(v),canonical(p),a.login,created);
  return {...read(db,a,'h_claim','id',id),replayed:false};
 });
}
function ensureControl(db,a,id,restore=false){
 ac(db,a,id,['Liability'],['ordinary']);
 const old=db.rows('SELECT account FROM h_claim_control WHERE tenant=?',a.tenant)[0];if(old){ok(old.account===id,'Reimbursement control cannot change');return;}
 ok(!db.rows('SELECT 1 FROM h_payroll_control WHERE tenant=? AND account=?',a.tenant,id).length,'Payroll and reimbursement controls must differ');
 if(!restore)ok(!db.rows('SELECT 1 FROM g_line WHERE tenant=? AND account=? LIMIT 1',a.tenant,id).length,'Reimbursement payable must be unused');
 db.run('INSERT INTO h_claim_control VALUES(?,?)',a.tenant,id);
}
function journal(db,a,cmd,restore=null){
 db.run('INSERT INTO h_claim_intent VALUES(?,?,?)',a.tenant,cmd.requestId,canonical(cmd));
 if(restore?.journal){const j=readJournal(db,a,restore.journal);ok(j?.payload===canonical(cmd),'Employee claim journal parity mismatch');return j;}
 ok(cmd.date>=a.openFrom&&cmd.date<=a.openTo,'Posting period is not open');const j=postGeneralJournal(nested(db),a,cmd);ok(!j.replayed,'Claim journal request conflict');return j;
}
export function decideEmployeeClaim(db,a,v,restore=null){
 auth(a);const approve=v?.kind==='Approve';ok(exact(v,approve?['requestId','claim','date','kind','payableAccount','reason']:['requestId','claim','date','kind','reason'])&&key(v.requestId)&&key(v.claim)&&date(v.date)&&['Approve','Reject'].includes(v.kind)&&txt(v.reason,256)&&(!approve||key(v.payableAccount)),'Invalid claim decision');
 return db.transaction(()=>{
  const old=existing(db,a,'h_claim_decision',v);if(old)return old;
  if(!restore)ok(v.date>=a.openFrom&&v.date<=a.openTo,'Posting period is not open');const c=read(db,a,'h_claim','id',v.claim);ok(c&&!read(db,a,'h_claim_decision','claim',v.claim)&&v.date>=JSON.parse(c.input).date,'Invalid or decided claim');
  const corrected=JSON.parse(c.input).corrects;if(corrected){const oldDecision=read(db,a,'h_claim_decision','claim',corrected),priorVoid=read(db,a,'h_claim_void','claim',corrected);ok(oldDecision&&v.date>=JSON.parse(priorVoid?.input??oldDecision.input).date,'Decision date precedes original correction');}
  let j=null;const p=JSON.parse(c.result);
  if(approve){ensureControl(db,a,v.payableAccount,!!restore);const lines=[...p.lines,{account:v.payableAccount,debit:0,credit:p.amountMinor}];j=journal(db,a,{requestId:v.requestId,kind:'Manual Journal',date:v.date,memo:'Employee claim '+v.claim,lines,original:null},restore);}
  db.run('INSERT INTO h_claim_decision VALUES(?,?,?,?,?,?,?,?)',a.tenant,c.id,v.requestId,v.kind,j?.id??null,canonical(v),a.login,j?.created??restore?.created??new Date().toISOString());
  return {...read(db,a,'h_claim_decision','claim',c.id),replayed:false};
 });
}
function outstanding(db,a,claim){
 const c=read(db,a,'h_claim','id',claim),d=read(db,a,'h_claim_decision','claim',claim);
 if(!c||d?.kind!=='Approve'||read(db,a,'h_claim_void','claim',claim))return null;
 const n=JSON.parse(c.result).amountMinor-db.rows('SELECT COALESCE(SUM(p.amount),0) n FROM h_claim_payment p WHERE p.tenant=? AND p.claim=? AND '+activePayment,a.tenant,claim)[0].n;ok(Number.isSafeInteger(n)&&n>=0,'Invalid reimbursement outstanding');return n;
}
export function payEmployeeClaim(db,a,v,restore=null){
 auth(a);ok(exact(v,['requestId','claim','date','account','amountMinor'])&&key(v.requestId)&&key(v.claim)&&date(v.date)&&key(v.account)&&money(v.amountMinor),'Invalid claim reimbursement');
 return db.transaction(()=>{
  const old=existing(db,a,'h_claim_payment',v);if(old)return old;
  const n=outstanding(db,a,v.claim),d=read(db,a,'h_claim_decision','claim',v.claim);ok(n!==null&&v.amountMinor<=n&&v.date>=JSON.parse(d.input).date,'Reimbursement exceeds outstanding or invalid date');
  ac(db,a,v.account,['Asset'],['cash','bank']);const ctl=db.rows('SELECT account FROM h_claim_control WHERE tenant=?',a.tenant)[0];ok(ctl,'Missing reimbursement control');
  const j=journal(db,a,{requestId:v.requestId,kind:'Manual Journal',date:v.date,memo:'Employee reimbursement '+v.claim,lines:[{account:ctl.account,debit:v.amountMinor,credit:0},{account:v.account,debit:0,credit:v.amountMinor}],original:null},restore);
  db.run('INSERT INTO h_claim_payment VALUES(?,?,?,?,?,?,?,?)',a.tenant,j.id,v.claim,v.requestId,v.amountMinor,canonical(v),a.login,j.created);return {...read(db,a,'h_claim_payment','id',j.id),replayed:false};
 });
}
export function reverseEmployeeClaimPayment(db,a,v,restore=null){
 auth(a);ok(exact(v,['requestId','original','date','reason'])&&key(v.requestId)&&key(v.original)&&date(v.date)&&txt(v.reason,256),'Invalid reimbursement correction');
 return db.transaction(()=>{
  const old=existing(db,a,'h_claim_payment_reversal',v);if(old)return old;
  const source=read(db,a,'h_claim_payment','id',v.original),claim=source&&read(db,a,'h_claim','id',source.claim),decision=claim&&read(db,a,'h_claim_decision','claim',claim.id);
  ok(source&&claim&&decision?.kind==='Approve'&&!read(db,a,'h_claim_void','claim',claim.id)&&!read(db,a,'h_claim_payment_reversal','original',source.id),'Invalid or reversed reimbursement');
  ok(v.date>=JSON.parse(source.input).date&&!db.rows('SELECT 1 FROM h_claim_payment p JOIN g_journal j ON j.tenant=p.tenant AND j.id=p.id WHERE p.tenant=? AND p.claim=? AND j.date>? UNION ALL SELECT 1 FROM h_claim_payment_reversal r JOIN g_journal j ON j.tenant=r.tenant AND j.id=r.id WHERE r.tenant=? AND r.claim=? AND j.date>? LIMIT 1',a.tenant,claim.id,v.date,a.tenant,claim.id,v.date).length,'Correction date precedes a later reimbursement');
  const j=journal(db,a,{requestId:v.requestId,kind:'Reversal',date:v.date,memo:'Reimbursement reversal '+v.original,lines:[],original:v.original},restore);
  db.run('INSERT INTO h_claim_payment_reversal VALUES(?,?,?,?,?,?,?,?,?)',a.tenant,j.id,claim.id,source.id,v.requestId,source.amount,canonical(v),a.login,j.created);
  return {...read(db,a,'h_claim_payment_reversal','id',j.id),replayed:false};
 });
}
export function voidEmployeeClaim(db,a,v,restore=null){
 auth(a);ok(exact(v,['requestId','claim','date','reason'])&&key(v.requestId)&&key(v.claim)&&date(v.date)&&txt(v.reason,256),'Invalid claim void');
 return db.transaction(()=>{
  const old=existing(db,a,'h_claim_void',v);if(old)return old;
  const d=read(db,a,'h_claim_decision','claim',v.claim),n=outstanding(db,a,v.claim);ok(d?.kind==='Approve'&&n!==null&&v.date>=JSON.parse(d.input).date,'Invalid claim to void');
  ok(!db.rows("SELECT 1 FROM h_claim_payment_reversal WHERE tenant=? AND claim=? AND json_extract(input,'$.date')>? LIMIT 1",a.tenant,v.claim,v.date).length,'Void date precedes a reimbursement correction');
  ok(!db.rows('SELECT 1 FROM h_claim_payment p WHERE p.tenant=? AND p.claim=? AND '+activePayment,a.tenant,v.claim).length,'Paid claim requires payment correction');
  const j=journal(db,a,{requestId:v.requestId,kind:'Reversal',date:v.date,memo:'Employee claim void '+v.claim,lines:[],original:d.journal},restore);
  db.run('INSERT INTO h_claim_void VALUES(?,?,?,?,?,?,?)',a.tenant,j.id,v.claim,v.requestId,canonical(v),a.login,j.created);return {...read(db,a,'h_claim_void','id',j.id),replayed:false};
 });
}
export function employeeClaims(db,a){auth(a);return db.rows('SELECT * FROM h_claim WHERE tenant=? ORDER BY id DESC',a.tenant).map(c=>({...c,details:JSON.parse(c.input),calculation:JSON.parse(c.result),decision:read(db,a,'h_claim_decision','claim',c.id)??null,voided:read(db,a,'h_claim_void','claim',c.id)??null,remainingMinor:outstanding(db,a,c.id),payments:db.rows('SELECT p.*,(SELECT r.id FROM h_claim_payment_reversal r WHERE r.tenant=p.tenant AND r.original=p.id) reversedBy FROM h_claim_payment p WHERE p.tenant=? AND p.claim=? ORDER BY p.id',a.tenant,c.id)}));}
