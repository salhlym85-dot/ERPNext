import {planBankReconciliation,bankLegClearance} from '../src/bank-reconciliation-engine.mjs';
const ok=(v,m)=>{if(!v)throw new Error(m);};
const key=v=>typeof v==='string'&&v.length>0&&v.length<=128&&!/[\u0000-\u001f\u007f]/.test(v);
const exact=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const canonical=v=>JSON.stringify(v);
const positive=v=>Number.isSafeInteger(v)&&v>0&&v<=1_000_000_000_000;
const schema=[
 "CREATE TABLE IF NOT EXISTS b_statement(tenant TEXT NOT NULL,id TEXT NOT NULL,account TEXT NOT NULL,date TEXT NOT NULL,direction TEXT NOT NULL CHECK(direction IN('Deposit','Withdrawal')),amount INTEGER NOT NULL CHECK(amount>0),reference TEXT NOT NULL,description TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,account,reference),UNIQUE(tenant,request),FOREIGN KEY(tenant,account) REFERENCES g_account(tenant,code)) STRICT",
 "CREATE TABLE IF NOT EXISTS b_event(tenant TEXT NOT NULL,id TEXT NOT NULL,statement TEXT NOT NULL,request TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN('Allocate','Release')),input TEXT NOT NULL,result TEXT NOT NULL,original TEXT,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),UNIQUE(tenant,original),FOREIGN KEY(tenant,statement) REFERENCES b_statement(tenant,id),FOREIGN KEY(tenant,original) REFERENCES b_event(tenant,id)) STRICT",
 "CREATE TABLE IF NOT EXISTS b_line(tenant TEXT NOT NULL,event TEXT NOT NULL,idx INTEGER NOT NULL CHECK(idx>=0),leg TEXT NOT NULL,amount INTEGER NOT NULL CHECK(amount>0),PRIMARY KEY(tenant,event,idx),UNIQUE(tenant,event,leg),FOREIGN KEY(tenant,event) REFERENCES b_event(tenant,id)) STRICT",
 "CREATE INDEX IF NOT EXISTS b_line_leg ON b_line(tenant,leg)",
 "CREATE TRIGGER IF NOT EXISTS b_line_evidence BEFORE INSERT ON b_line WHEN NOT EXISTS(SELECT 1 FROM b_event e WHERE e.tenant=NEW.tenant AND e.id=NEW.event AND e.kind='Allocate' AND json_valid(e.result) AND json_extract(e.result,'$.allocations['||NEW.idx||'].leg')=NEW.leg AND json_extract(e.result,'$.allocations['||NEW.idx||'].amountMinor')=NEW.amount) BEGIN SELECT RAISE(ABORT,'Invalid bank line evidence'); END",
 "CREATE TRIGGER IF NOT EXISTS b_statement_bank BEFORE INSERT ON b_statement WHEN NOT EXISTS(SELECT 1 FROM g_account WHERE tenant=NEW.tenant AND code=NEW.account AND root='Asset' AND control='bank' AND active=1) BEGIN SELECT RAISE(ABORT,'Invalid bank account'); END",
 "CREATE TRIGGER IF NOT EXISTS b_event_release BEFORE INSERT ON b_event WHEN (NEW.kind='Allocate' AND NEW.original IS NOT NULL) OR (NEW.kind='Release' AND NOT EXISTS(SELECT 1 FROM b_event WHERE tenant=NEW.tenant AND id=NEW.original AND statement=NEW.statement AND kind='Allocate')) BEGIN SELECT RAISE(ABORT,'Invalid bank release'); END",
 ...['b_statement','b_event','b_line'].flatMap(t=>["CREATE TRIGGER IF NOT EXISTS "+t+"_update BEFORE UPDATE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable reconciliation record'); END","CREATE TRIGGER IF NOT EXISTS "+t+"_delete BEFORE DELETE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable reconciliation record'); END"])
];
export function initializeBank(db){db.transaction(()=>{for(const sql of schema)db.run(sql);});}
function auth(a){ok(a&&key(a.tenant)&&key(a.login)&&a.capabilities?.includes('bank:reconcile'),'Permission denied');}
function timestamp(v){ok(typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v,'Invalid bank event timestamp');return v;}
function account(db,a,code){const ac=db.rows('SELECT * FROM g_account WHERE tenant=? AND code=?',a.tenant,code)[0];ok(ac?.root==='Asset'&&ac.control==='bank'&&ac.active===1,'Invalid bank account');return ac;}
function statement(db,a,id){return db.rows('SELECT * FROM b_statement WHERE tenant=? AND id=?',a.tenant,id)[0];}
function active(db,a,where,parameter){return db.rows("SELECT l.leg,l.amount,s.date,e.id,e.statement FROM b_line l JOIN b_event e ON e.tenant=l.tenant AND e.id=l.event JOIN b_statement s ON s.tenant=e.tenant AND s.id=e.statement WHERE e.tenant=? AND e.kind='Allocate' AND NOT EXISTS(SELECT 1 FROM b_event r WHERE r.tenant=e.tenant AND r.original=e.id) AND "+where+"=?",a.tenant,parameter);}
function allocated(rows){return rows.reduce((n,r)=>{ok(Number.isSafeInteger(n+r.amount),'Bank allocation overflow');return n+r.amount;},0);}
function sourceLeg(db,a,id){
 if(typeof id!=='string')return null;
 const m=/^([PG]):([A-Za-z0-9_-]{1,80}):(0|[1-9][0-9]{0,2})$/.exec(id);if(!m)return null;
 const [_,source,doc,i]=m,idx=Number(i);
 const r=source==='P'?db.rows('SELECT l.account,l.debit,l.credit,d.date FROM p_gl l JOIN p_doc d ON d.tenant=l.tenant AND d.id=l.id WHERE l.tenant=? AND l.id=? AND l.idx=? AND d.sealed=1',a.tenant,doc,idx)[0]:db.rows('SELECT l.account,l.debit,l.credit,d.date FROM g_line l JOIN g_journal d ON d.tenant=l.tenant AND d.id=l.id WHERE l.tenant=? AND l.id=? AND l.idx=? AND d.sealed=1',a.tenant,doc,idx)[0];
 if(!r)return null;
 const ac=source==='P'?db.rows("SELECT code FROM g_account WHERE tenant=? AND code||' - '||name=? AND root='Asset' AND control='bank' AND active=1",a.tenant,r.account)[0]:db.rows("SELECT code FROM g_account WHERE tenant=? AND code=? AND root='Asset' AND control='bank' AND active=1",a.tenant,r.account)[0];
 if(!ac)return null;
 return {account:ac.code,date:r.date,direction:r.debit>0?'Deposit':'Withdrawal',amountMinor:r.debit||r.credit,allocatedMinor:allocated(active(db,a,'l.leg',id))};
}
function next(db,a,table,prefix){const last=db.rows('SELECT MAX(id) id FROM '+table+' WHERE tenant=?',a.tenant)[0].id,n=last?Number(last.slice(prefix.length))+1:1;ok(Number.isSafeInteger(n)&&n>0&&n<=99999999,'Bank reconciliation sequence exhausted');return prefix+String(n).padStart(8,'0');}
export function importBankStatement(db,a,v,created=new Date().toISOString()){
 auth(a);timestamp(created);ok(exact(v,['requestId','account','date','direction','amountMinor','reference','description'])&&key(v.requestId)&&key(v.account)&&date(v.date)&&['Deposit','Withdrawal'].includes(v.direction)&&positive(v.amountMinor)&&key(v.reference)&&typeof v.description==='string'&&v.description.length<=256&&!/[\u0000-\u001f\u007f]/.test(v.description),'Invalid statement');
 const input=canonical([v.requestId,v.account,v.date,v.direction,v.amountMinor,v.reference,v.description]);
 return db.transaction(()=>{
  account(db,a,v.account);
  const old=db.rows('SELECT * FROM b_statement WHERE tenant=? AND (request=? OR (account=? AND reference=?))',a.tenant,v.requestId,v.account,v.reference);
  if(old.length){ok(old.length===1&&old[0].input===input,'Conflicting or duplicate bank reference');return {...old[0],replayed:true};}
  const id=next(db,a,'b_statement','BT-');db.run('INSERT INTO b_statement VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',a.tenant,id,v.account,v.date,v.direction,v.amountMinor,v.reference,v.description,v.requestId,input,a.login,created);
  return {...statement(db,a,id),replayed:false};
 });
}
export function postBankAllocation(db,a,v,created=new Date().toISOString()){
 auth(a);timestamp(created);ok(exact(v,['requestId','statement','allocations'])&&key(v.requestId)&&key(v.statement)&&Array.isArray(v.allocations)&&v.allocations.every(r=>exact(r,['leg','amountMinor'])),'Invalid allocation request');
 const requests=v.allocations.map(r=>({leg:r.leg,amountMinor:r.amountMinor})).sort((x,y)=>String(x.leg)<String(y.leg)?-1:String(x.leg)>String(y.leg)?1:0),input=canonical({statement:v.statement,allocations:requests});
 return db.transaction(()=>{
  const s=statement(db,a,v.statement);ok(s,'Unknown statement');
  const old=db.rows('SELECT * FROM b_event WHERE tenant=? AND request=?',a.tenant,v.requestId)[0];if(old){ok(old.kind==='Allocate'&&old.input===input,'Bank event conflict');return {...old,replayed:true};}
  account(db,a,s.account);
  const result=planBankReconciliation({id:s.id,account:s.account,date:s.date,direction:s.direction,amountMinor:s.amount,allocatedMinor:allocated(active(db,a,'e.statement',s.id))},requests,l=>sourceLeg(db,a,l));
  const id=next(db,a,'b_event','BR-');db.run('INSERT INTO b_event VALUES(?,?,?,?,?,?,?,?,?,?)',a.tenant,id,s.id,v.requestId,'Allocate',input,canonical(result),null,a.login,created);
  result.allocations.forEach((r,i)=>db.run('INSERT INTO b_line VALUES(?,?,?,?,?)',a.tenant,id,i,r.leg,r.amountMinor));
  ok(db.rows('SELECT COUNT(*) n FROM b_line WHERE tenant=? AND event=?',a.tenant,id)[0].n===result.allocations.length,'Missing bank allocation rows');
  return {...db.rows('SELECT * FROM b_event WHERE tenant=? AND id=?',a.tenant,id)[0],replayed:false};
 });
}
export function releaseBankAllocation(db,a,v,created=new Date().toISOString()){
 auth(a);timestamp(created);ok(exact(v,['requestId','original','reason'])&&key(v.requestId)&&key(v.original)&&key(v.reason),'Invalid release request');
 const input=canonical({original:v.original,reason:v.reason});
 return db.transaction(()=>{
  const event=db.rows('SELECT * FROM b_event WHERE tenant=? AND id=? AND kind=?',a.tenant,v.original,'Allocate')[0];ok(event,'Unknown allocation');
  const old=db.rows('SELECT * FROM b_event WHERE tenant=? AND request=?',a.tenant,v.requestId)[0];if(old){ok(old.kind==='Release'&&old.input===input,'Bank event conflict');return {...old,replayed:true};}
  ok(!db.rows('SELECT 1 FROM b_event WHERE tenant=? AND original=?',a.tenant,event.id).length,'Allocation already released');
  const id=next(db,a,'b_event','BR-');db.run('INSERT INTO b_event VALUES(?,?,?,?,?,?,?,?,?,?)',a.tenant,id,event.statement,v.requestId,'Release',input,canonical({released:event.id}),event.id,a.login,created);
  return {...db.rows('SELECT * FROM b_event WHERE tenant=? AND id=?',a.tenant,id)[0],replayed:false};
 });
}
export function bankState(db,a){
 auth(a);
 const statements=db.rows('SELECT * FROM b_statement WHERE tenant=? ORDER BY date,id',a.tenant).map(s=>{const n=allocated(active(db,a,'e.statement',s.id));ok(n<=s.amount,'Invalid statement allocation balance');return {...s,allocatedMinor:n,remainingMinor:s.amount-n,status:n===s.amount?'Reconciled':n===0?'Unreconciled':'Partial'};});
 const legs=db.rows("SELECT 'P:'||l.id||':'||l.idx leg FROM p_gl l JOIN p_doc d ON d.tenant=l.tenant AND d.id=l.id JOIN g_account a ON a.tenant=l.tenant AND a.code||' - '||a.name=l.account WHERE l.tenant=? AND d.sealed=1 AND a.control='bank' UNION ALL SELECT 'G:'||l.id||':'||l.idx leg FROM g_line l JOIN g_journal d ON d.tenant=l.tenant AND d.id=l.id JOIN g_account a ON a.tenant=l.tenant AND a.code=l.account WHERE l.tenant=? AND d.sealed=1 AND a.control='bank' ORDER BY leg",a.tenant,a.tenant).map(({leg})=>{const s=sourceLeg(db,a,leg);ok(s,'Invalid bank ledger');return {leg,...s,...bankLegClearance(s.amountMinor,active(db,a,'l.leg',leg).map(r=>({date:r.date,amountMinor:r.amount})))};});
 return {statements,legs,events:db.rows('SELECT * FROM b_event WHERE tenant=? ORDER BY id',a.tenant)};
}
