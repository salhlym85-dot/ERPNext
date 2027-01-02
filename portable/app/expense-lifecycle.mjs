// Protected settlement and deferred recognition for non-vendor company costs.
// Taxable supplier bills remain in Procurement. All amounts are integer halalas.
import {postGeneralJournal,readJournal} from './accounting-engine.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const minor=n=>Number.isSafeInteger(n)&&n>0&&n<=1e12;
const exact=(v,keys)=>v&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const canon=v=>JSON.stringify(Array.isArray(v)?v.map(x=>JSON.parse(canon(x))):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,JSON.parse(canon(v[k]))])):v);
const nested=db=>({...db,transaction:f=>f()});
const text=v=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=120&&!/[\u0000-\u001f\u007f]/.test(v);
const sum=v=>v.reduce((a,b)=>{const n=a+b;ok(Number.isSafeInteger(n),'Expense aggregate overflow');return n;},0);
const auth=a=>ok(a?.capabilities?.includes('expense:post')&&a.capabilities.includes('journal:post')&&key(a.tenant)&&key(a.login),'Permission denied');
export const EXPENSE_LIFECYCLE_TABLES=['e_expense_control','e_expense_intent','e_expense_event'];
export function initializeExpenseLifecycle(db){db.transaction(()=>{
 db.run("CREATE TABLE IF NOT EXISTS e_expense_control(tenant TEXT NOT NULL,account TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN('Accrued','Prepaid')),PRIMARY KEY(tenant,account),FOREIGN KEY(tenant,account) REFERENCES g_account(tenant,code)) STRICT");
 db.run("CREATE TABLE IF NOT EXISTS e_expense_intent(tenant TEXT NOT NULL,request TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(tenant,request)) STRICT");
 db.run("CREATE TABLE IF NOT EXISTS e_expense_event(tenant TEXT NOT NULL,id TEXT NOT NULL,expense TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN('Pay','Recognize','Reverse')),request TEXT NOT NULL,input TEXT NOT NULL,result TEXT NOT NULL,original TEXT,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),FOREIGN KEY(tenant,id) REFERENCES g_journal(tenant,id),FOREIGN KEY(tenant,expense) REFERENCES e_expense(tenant,id),FOREIGN KEY(tenant,original) REFERENCES e_expense_event(tenant,id)) STRICT");
 db.run("CREATE UNIQUE INDEX IF NOT EXISTS e_expense_event_single_reverse ON e_expense_event(tenant,original) WHERE original IS NOT NULL");
 db.run("CREATE INDEX IF NOT EXISTS e_expense_event_source ON e_expense_event(tenant,expense,id)");
 for(const t of EXPENSE_LIFECYCLE_TABLES)for(const e of ['UPDATE','DELETE'])db.run("CREATE TRIGGER IF NOT EXISTS "+t+'_'+e.toLowerCase()+' BEFORE '+e+" ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable expense lifecycle'); END");
 db.run("CREATE TRIGGER IF NOT EXISTS e_expense_control_line BEFORE INSERT ON g_line WHEN EXISTS(SELECT 1 FROM e_expense_control WHERE tenant=NEW.tenant AND account=NEW.account) AND NOT EXISTS(SELECT 1 FROM g_journal j JOIN e_expense_intent i ON i.tenant=j.tenant AND i.request=j.request AND i.payload=j.payload WHERE j.tenant=NEW.tenant AND j.id=NEW.id) BEGIN SELECT RAISE(ABORT,'Protected expense control account'); END");
 if(db.rows("SELECT 1 FROM sqlite_master WHERE type='table' AND name='p_gl'").length)db.run("CREATE TRIGGER IF NOT EXISTS e_expense_control_commercial_line BEFORE INSERT ON p_gl WHEN EXISTS(SELECT 1 FROM e_expense_control c JOIN g_account a ON a.tenant=c.tenant AND a.code=c.account WHERE c.tenant=NEW.tenant AND NEW.account=a.code||' - '||a.name) BEGIN SELECT RAISE(ABORT,'Protected expense control account'); END");
 db.run("CREATE TRIGGER IF NOT EXISTS e_expense_no_generic_reversal BEFORE INSERT ON g_journal WHEN NEW.kind='Reversal' AND EXISTS(SELECT 1 FROM g_journal j JOIN e_expense_intent i ON i.tenant=j.tenant AND i.request=j.request WHERE j.tenant=NEW.tenant AND j.id=NEW.original) AND NOT EXISTS(SELECT 1 FROM e_expense_intent i WHERE i.tenant=NEW.tenant AND i.request=NEW.request AND i.payload=NEW.payload) BEGIN SELECT RAISE(ABORT,'Expense correction requires controlled workflow'); END");
 db.run("CREATE TRIGGER IF NOT EXISTS e_expense_event_guard BEFORE INSERT ON e_expense_event WHEN NOT EXISTS(SELECT 1 FROM g_journal j JOIN e_expense_intent i ON i.tenant=j.tenant AND i.request=j.request AND i.payload=j.payload WHERE j.tenant=NEW.tenant AND j.id=NEW.id AND j.sealed=1 AND j.actor=NEW.actor AND j.created=NEW.created AND j.request=NEW.request AND ((NEW.kind='Reverse' AND j.kind='Reversal' AND j.original=NEW.original) OR (NEW.kind<>'Reverse' AND NEW.original IS NULL AND j.kind='Manual Journal'))) BEGIN SELECT RAISE(ABORT,'Invalid expense lifecycle journal'); END");
 });}
const monthKey=v=>typeof v==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(v);
export function prepaidSchedule(v){
 ok(Number.isSafeInteger(v.months)&&v.months>=2&&v.months<=60&&monthKey(v.startMonth)&&v.startMonth>=v.date.slice(0,7),'Invalid prepaid coverage');
 const [year,month]=v.startMonth.split('-').map(Number);
 return Array.from({length:v.months},(_,i)=>{const day=new Date(Date.UTC(year,month+i,0)).toISOString().slice(0,10),parts=v.lines.map(l=>({account:l.account,amountMinor:i===v.months-1?l.amountMinor-Math.floor(l.amountMinor/v.months)*(v.months-1):Math.floor(l.amountMinor/v.months)})).filter(l=>l.amountMinor>0).sort((x,y)=>x.account.localeCompare(y.account)),amountMinor=sum(parts.map(l=>l.amountMinor));ok(minor(amountMinor),'Prepaid amount too small for coverage');return {month:day.slice(0,7),date:day,amountMinor,lines:parts};});
}
export function expenseControlSpec(v){return v.mode==='Accrued'?{account:v.account,kind:'Accrued'}:v.mode==='Prepaid'?{account:v.prepaidAccount,kind:'Prepaid'}:null;}
export function beginExpenseControl(db,a,v,{restoring=false}={}){
 const c=expenseControlSpec(v);if(!c)return;
 const prior=db.rows('SELECT kind FROM e_expense_control WHERE tenant=? AND account=?',a.tenant,c.account)[0];
 if(prior){ok(prior.kind===c.kind,'Expense control type conflict');return;}
 const account=db.rows('SELECT * FROM g_account WHERE tenant=? AND code=?',a.tenant,c.account)[0];ok(account?.active===1&&account.control==='ordinary'&&account.root===(c.kind==='Accrued'?'Liability':'Asset'),'Choose dedicated expense control account');
 for(const t of ['h_claim_control','h_payroll_control','a_asset_control'])if(db.rows("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",t).length)ok(!db.rows('SELECT 1 FROM '+t+' WHERE tenant=? AND account=?',a.tenant,c.account).length,'Expense control already reserved');
 if(!restoring){ok(!db.rows('SELECT 1 FROM g_line WHERE tenant=? AND account=? LIMIT 1',a.tenant,c.account).length,'Choose unused dedicated expense control account');if(db.rows("SELECT 1 FROM sqlite_master WHERE type='table' AND name='p_gl'").length)ok(!db.rows('SELECT 1 FROM p_gl WHERE tenant=? AND account=? LIMIT 1',a.tenant,account.code+' - '+account.name).length,'Choose unused dedicated expense control account');}
 db.run('INSERT INTO e_expense_control VALUES(?,?,?)',a.tenant,c.account,c.kind);
}
export function reserveExpenseIntent(db,a,cmd){const payload=canon(cmd);const old=db.rows('SELECT payload FROM e_expense_intent WHERE tenant=? AND request=?',a.tenant,cmd.requestId)[0];if(old){ok(old.payload===payload,'Expense intent conflict');return;}db.run('INSERT INTO e_expense_intent VALUES(?,?,?)',a.tenant,cmd.requestId,payload);}
const activeEvents=(db,a,id)=>db.rows("SELECT e.*,j.date FROM e_expense_event e JOIN g_journal j ON j.tenant=e.tenant AND j.id=e.id WHERE e.tenant=? AND e.expense=? AND e.kind<>'Reverse' AND NOT EXISTS(SELECT 1 FROM e_expense_event r WHERE r.tenant=e.tenant AND r.original=e.id) ORDER BY j.date,e.id",a.tenant,id);
export function expenseLifecycleState(db,a,r,asOf='9999-12-31'){
 const v=JSON.parse(r.input),p=JSON.parse(r.result),mode=v.mode??'Paid';if(mode==='Paid')return null;
 const events=db.rows('SELECT e.*,j.date FROM e_expense_event e JOIN g_journal j ON j.tenant=e.tenant AND j.id=e.id WHERE e.tenant=? AND e.expense=? AND j.date<=? ORDER BY j.date,j.created,e.id',a.tenant,r.id,asOf),reversed=new Set(events.filter(e=>e.kind==='Reverse').map(e=>e.original)),active=events.filter(e=>e.kind!=='Reverse'&&!reversed.has(e.id)),recognized=sum(active.map(e=>JSON.parse(e.result).amountMinor));
 ok(recognized>=0&&recognized<=p.total,'Invalid expense lifecycle balance');
 const schedule=mode==='Prepaid'?p.schedule.map(m=>({...m,posted:active.some(e=>JSON.parse(e.result).month===m.month)})):[];
 const reversedOriginal=db.rows('SELECT 1 FROM e_reversal r JOIN g_journal j ON j.tenant=r.tenant AND j.id=r.id WHERE r.tenant=? AND r.original=? AND j.date<=?',a.tenant,r.id,asOf).length>0;
 return {mode,recognizedMinor:recognized,remainingMinor:reversedOriginal?0:p.total-recognized,voided:reversedOriginal,events:events.map(e=>({id:e.id,kind:e.kind,date:e.date,original:e.original,result:JSON.parse(e.result),details:JSON.parse(e.input),actor:e.actor,created:e.created,reversed:reversed.has(e.id)})),schedule};
}
export function canReverseExpense(db,a,r){return !activeEvents(db,a,r.id).length;}
export function validateExpenseReversalDate(db,a,r,day){const last=db.rows('SELECT MAX(j.date) date FROM e_expense_event e JOIN g_journal j ON j.tenant=e.tenant AND j.id=e.id WHERE e.tenant=? AND e.expense=?',a.tenant,r.id)[0].date;ok(!last||day>=last,'Expense reversal date precedes lifecycle history');}
function compileEvent(db,a,v,{restoring=false}={}){
 ok(v&&key(v.requestId)&&key(v.expense)&&date(v.date)&&['Pay','Recognize','Reverse'].includes(v.kind)&&text(v.reason),'Invalid expense lifecycle action');
 const r=db.rows('SELECT * FROM e_expense WHERE tenant=? AND id=?',a.tenant,v.expense)[0];ok(r,'Unknown expense');
 const src=JSON.parse(r.input),p=JSON.parse(r.result),mode=src.mode;ok(mode&&v.date>=src.date&&!db.rows('SELECT 1 FROM e_reversal WHERE tenant=? AND original=?',a.tenant,r.id).length,'Expense is not active');
 const events=activeEvents(db,a,r.id),last=db.rows('SELECT MAX(j.date) date FROM e_expense_event e JOIN g_journal j ON j.tenant=e.tenant AND j.id=e.id WHERE e.tenant=? AND e.expense=?',a.tenant,r.id)[0].date;ok(!last||v.date>=last,'Expense lifecycle date precedes existing event');
 const mk=(lines,original=null)=>({requestId:v.requestId,kind:original?'Reversal':'Manual Journal',date:v.date,memo:'Expense '+v.kind+': '+v.expense+' | '+v.reason,lines,original});
 if(v.kind==='Reverse'){ok(exact(v,['requestId','expense','date','kind','reason','original'])&&key(v.original),'Invalid expense event correction');const e=events.at(-1);ok(e?.id===v.original,'Reverse the latest active expense event first');return {cmd:mk([],e.id),result:JSON.parse(e.result),original:e.id};}
 if(v.kind==='Pay'){ok(mode==='Accrued'&&exact(v,['requestId','expense','date','kind','reason','account','amountMinor'])&&key(v.account)&&minor(v.amountMinor),'Invalid accrued expense settlement');const cash=db.rows('SELECT * FROM g_account WHERE tenant=? AND code=?',a.tenant,v.account)[0];ok(cash?.active===1&&cash.root==='Asset'&&['cash','bank'].includes(cash.control),'Invalid expense payment account');ok(sum(events.map(e=>JSON.parse(e.result).amountMinor))+v.amountMinor<=p.total,'Expense payment exceeds outstanding');return {cmd:mk([{account:src.account,debit:v.amountMinor,credit:0},{account:v.account,debit:0,credit:v.amountMinor}]),result:{amountMinor:v.amountMinor,account:v.account},original:null};}
 ok(mode==='Prepaid'&&exact(v,['requestId','expense','date','kind','reason','month'])&&monthKey(v.month),'Invalid deferred expense recognition');const m=p.schedule.find(m=>!events.some(e=>JSON.parse(e.result).month===m.month));ok(m&&m.month===v.month&&m.date===v.date&&(restoring||v.date<=new Date(Date.now()+10800000).toISOString().slice(0,10)),'Prepaid month is not the next due month');return {cmd:mk([...m.lines.map(l=>({account:l.account,debit:l.amountMinor,credit:0})),{account:src.prepaidAccount,debit:0,credit:m.amountMinor}]),result:{amountMinor:m.amountMinor,month:m.month},original:null};
}
export function postExpenseLifecycle(db,a,v){
 auth(a);return db.transaction(()=>{const input=canon(v),old=db.rows('SELECT * FROM e_expense_event WHERE tenant=? AND request=?',a.tenant,v?.requestId)[0];if(old){ok(old.input===input,'Expense lifecycle request conflict');return {...old,replayed:true};}
 const x=compileEvent(db,a,v);reserveExpenseIntent(db,a,x.cmd);const j=postGeneralJournal(nested(db),a,x.cmd);ok(!j.replayed,'Expense lifecycle journal request conflict');db.run('INSERT INTO e_expense_event VALUES(?,?,?,?,?,?,?,?,?,?)',a.tenant,j.id,v.expense,v.kind,v.requestId,input,canon(x.result),x.original,a.login,j.created);return {...db.rows('SELECT * FROM e_expense_event WHERE tenant=? AND id=?',a.tenant,j.id)[0],replayed:false};});}
export function verifyExpenseLifecycleEvent(db,a,row,event){
 auth(a);const v=JSON.parse(row.input),x=compileEvent(db,a,v,{restoring:true}),j=readJournal(db,a,row.id);
 ok(j&&row.actor===event.actor&&row.created===j.created&&row.actor===j.actor&&row.request===j.request&&row.expense===v.expense&&row.kind===v.kind&&row.original===x.original&&canon(v)===row.input&&canon(x.result)===row.result&&canon(x.cmd)===j.payload,'Invalid expense lifecycle archive parity');
 reserveExpenseIntent(db,a,x.cmd);
}
// As-of checks for fiscal closing and historical balance control.
export function expenseCloseFacts(db,tenant,end){
 const a={tenant},rows=db.rows("SELECT e.* FROM e_expense e JOIN g_journal j ON j.tenant=e.tenant AND j.id=e.id WHERE e.tenant=? AND j.date<=? AND json_type(e.input,'$.mode')='text'",tenant,end);if(!rows.length)return null;
 const expected=new Map(),overdue=[];let unpaid=0,prepaid=0;
 for(const r of rows){const v=JSON.parse(r.input),x=expenseLifecycleState(db,a,r,end),c=expenseControlSpec(v);expected.set(c.account,{kind:c.kind,minor:(expected.get(c.account)?.minor??0)+x.remainingMinor});if(c.kind==='Accrued')unpaid+=x.remainingMinor;else {prepaid+=x.remainingMinor;if(!x.voided)for(const m of x.schedule)if(m.date<=end&&!m.posted)overdue.push(r.id+':'+m.month);}}
 const accounts=[...expected.entries()].map(([account,x])=>{const n=db.rows("SELECT COALESCE(SUM(l.debit-l.credit),0) n FROM g_line l JOIN g_journal j ON j.tenant=l.tenant AND j.id=l.id AND j.sealed=1 WHERE l.tenant=? AND l.account=? AND j.date<=?",tenant,account,end)[0].n;return {account,kind:x.kind,glMinor:x.kind==='Accrued'?-n:n,subledgerMinor:x.minor,differenceMinor:(x.kind==='Accrued'?-n:n)-x.minor};});return {accounts,unpaidMinor:unpaid,prepaidMinor:prepaid,overdueCount:overdue.length,overdue:overdue.slice(0,20)};
}
