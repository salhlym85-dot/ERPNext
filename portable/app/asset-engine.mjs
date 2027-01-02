// Book asset register and fixed monthly straight-line depreciation.
// Cash-funded gross acquisition or verified opening journal adoption /
// allocation; recoverable VAT, supplier invoice capitalization and fiscal
// sale are separate workflows. Asset GL uses the shared immutable accounting engine.
import {fixedAssetSchedule,assetDisposal} from './asset-calculation.mjs';
import {postGeneralJournal,readJournal} from './accounting-engine.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const txt=(v,max=120)=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const money=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e12;
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const canonical=v=>JSON.stringify(Array.isArray(v)?v.map(x=>JSON.parse(canonical(x))):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,JSON.parse(canonical(v[k]))])):v);
const schema=[
 "CREATE TABLE IF NOT EXISTS a_asset_control(tenant TEXT NOT NULL,account TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN('Cost','Accumulated')),PRIMARY KEY(tenant,account),FOREIGN KEY(tenant,account) REFERENCES g_account(tenant,code)) STRICT",
 "CREATE TABLE IF NOT EXISTS a_asset_intent(tenant TEXT NOT NULL,request TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(tenant,request)) STRICT",
 "CREATE TABLE IF NOT EXISTS a_asset(tenant TEXT NOT NULL,id TEXT NOT NULL,number TEXT NOT NULL,request TEXT NOT NULL,journal TEXT NOT NULL,receipt_key TEXT,input TEXT NOT NULL,result TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,number),UNIQUE(tenant,request),UNIQUE(tenant,journal),UNIQUE(tenant,receipt_key),FOREIGN KEY(tenant,journal) REFERENCES g_journal(tenant,id)) STRICT",
 "CREATE TABLE IF NOT EXISTS a_asset_event(tenant TEXT NOT NULL,id TEXT NOT NULL,asset TEXT NOT NULL,request TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN('Depreciation','Dispose')),period INTEGER,journal TEXT,input TEXT NOT NULL,result TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),UNIQUE(tenant,asset,period),UNIQUE(tenant,journal),FOREIGN KEY(tenant,asset) REFERENCES a_asset(tenant,id),FOREIGN KEY(tenant,journal) REFERENCES g_journal(tenant,id)) STRICT",
 "CREATE UNIQUE INDEX IF NOT EXISTS a_asset_one_disposal ON a_asset_event(tenant,asset) WHERE kind='Dispose'",
 ...['a_asset_control','a_asset_intent','a_asset','a_asset_event'].flatMap(t=>["CREATE TRIGGER IF NOT EXISTS "+t+"_update BEFORE UPDATE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable asset history'); END","CREATE TRIGGER IF NOT EXISTS "+t+"_delete BEFORE DELETE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable asset history'); END"]),
 "CREATE TRIGGER IF NOT EXISTS a_asset_control_line BEFORE INSERT ON g_line WHEN EXISTS(SELECT 1 FROM a_asset_control WHERE tenant=NEW.tenant AND account=NEW.account) AND NOT EXISTS(SELECT 1 FROM g_journal j JOIN a_asset_intent i ON i.tenant=j.tenant AND i.request=j.request AND i.payload=j.payload WHERE j.tenant=NEW.tenant AND j.id=NEW.id) BEGIN SELECT RAISE(ABORT,'Protected fixed asset account'); END",
 "CREATE TRIGGER IF NOT EXISTS a_asset_no_generic_reversal BEFORE INSERT ON g_journal WHEN NEW.kind='Reversal' AND (EXISTS(SELECT 1 FROM a_asset WHERE tenant=NEW.tenant AND journal=NEW.original) OR EXISTS(SELECT 1 FROM a_asset_event WHERE tenant=NEW.tenant AND journal=NEW.original)) BEGIN SELECT RAISE(ABORT,'Asset reversal requires controlled workflow'); END",
 "CREATE TRIGGER IF NOT EXISTS a_asset_event_order BEFORE INSERT ON a_asset_event WHEN EXISTS(SELECT 1 FROM a_asset_event WHERE tenant=NEW.tenant AND asset=NEW.asset AND kind='Dispose') OR (NEW.kind='Depreciation' AND (NEW.period IS NULL OR NEW.period<>COALESCE((SELECT MAX(period)+1 FROM a_asset_event WHERE tenant=NEW.tenant AND asset=NEW.asset AND kind='Depreciation'),1))) OR (NEW.kind='Dispose' AND NEW.period IS NOT NULL) BEGIN SELECT RAISE(ABORT,'Invalid asset event chronology'); END"
];
export function initializeAssets(db){db.transaction(()=>{for(const q of schema)db.run(q);});}
function auth(a){ok(a&&key(a.tenant)&&key(a.login)&&a.capabilities?.includes('asset:post'),'Permission denied');}
const nested=db=>({...db,transaction:f=>f()});
function ac(db,a,id,root,controls=['ordinary']){const r=db.rows('SELECT * FROM g_account WHERE tenant=? AND code=?',a.tenant,id)[0];ok(r?.active===1&&r.root===root&&controls.includes(r.control),'Invalid asset account '+id);return r;}
function read(db,a,t,k,id){return db.rows('SELECT * FROM '+t+' WHERE tenant=? AND '+k+'=?',a.tenant,id)[0];}
function replay(db,a,t,v){const old=read(db,a,t,'request',v.requestId);if(old){ok(old.input===canonical(v),'Asset request conflict');return {...old,replayed:true};}return null;}
function ensureControl(db,a,id,kind,existingJournal=null,restoring=false){
 const account=ac(db,a,id,'Asset');const current=read(db,a,'a_asset_control','account',id);
 if(current){ok(current.kind===kind&&!existingJournal,'Already managed asset account');return;}
 if(!restoring){
  ok(!db.rows('SELECT 1 FROM p_gl WHERE tenant=? AND account=? LIMIT 1',a.tenant,account.code+' - '+account.name).length,'Asset account has source postings');
  const rows=db.rows('SELECT DISTINCT id FROM g_line WHERE tenant=? AND account=?',a.tenant,id);
  ok(rows.every(r=>existingJournal&&r.id===existingJournal),'Asset control account has unmatched prior journals');
 }
 db.run('INSERT INTO a_asset_control VALUES(?,?,?)',a.tenant,id,kind);
}
function journal(db,a,cmd,restore=null){
 db.run('INSERT INTO a_asset_intent VALUES(?,?,?)',a.tenant,cmd.requestId,canonical(cmd));
 if(restore?.journal){const j=readJournal(db,a,restore.journal);ok(j?.payload===canonical(cmd),'Asset journal parity mismatch');return j;}
 const j=postGeneralJournal(nested(db),a,cmd);ok(!j.replayed,'Asset journal request conflict');return j;
}
function cmd(requestId,date,memo,lines){return {requestId,kind:'Manual Journal',date,memo,lines,original:null};}
function next(db,a,table,prefix,max){const n=db.rows('SELECT COUNT(*) n FROM '+table+' WHERE tenant=?',a.tenant)[0].n+1;ok(n<=max,'Asset capacity reached');return prefix+String(n).padStart(8,'0');}
function basePlan(db,a,v){
 const existing=v?.source==='Existing Opening',allocated=v?.source==='Allocated Opening',common=['requestId','number','name','date','startMonth','months','costMinor','residualMinor','openingAccumulatedMinor','costAccount','accumulatedAccount','expenseAccount','source'];
 ok(exact(v,existing?[...common,'sourceJournal']:allocated?[...common,'sourceJournal','openingCostAccount','openingAccumulatedAccount']:[...common,'paymentAccount','payee','reference','taxTreatment'])&&key(v.requestId)&&key(v.number)&&txt(v.name)&&date(v.date)&&typeof v.startMonth==='string'&&/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(v.startMonth)&&v.startMonth+'-01'>=v.date&&money(v.costMinor)&&v.costMinor>0&&money(v.residualMinor)&&money(v.openingAccumulatedMinor)&&v.openingAccumulatedMinor+v.residualMinor<=v.costMinor&&['Paid Acquisition','Existing Opening','Allocated Opening'].includes(v.source)&&Number.isSafeInteger(v.months)&&v.months>=0&&v.months<=600&&new Set([v.costAccount,v.accumulatedAccount,v.expenseAccount]).size===3,'Invalid asset acquisition policy');
 ac(db,a,v.costAccount,'Asset');ac(db,a,v.accumulatedAccount,'Asset');ac(db,a,v.expenseAccount,'Expense');ok(v.expenseAccount!=='5101','Select depreciation expense account');
 const book=v.costMinor-v.openingAccumulatedMinor;ok((book===v.residualMinor)===(v.months===0),'Invalid remaining depreciable life');
 const schedule=v.months?fixedAssetSchedule({costMinor:book,residualMinor:v.residualMinor,startMonth:v.startMonth,months:v.months}):[];
 if(existing||allocated){ok(key(v.sourceJournal),'Invalid asset opening source');if(allocated){ok(key(v.openingCostAccount)&&key(v.openingAccumulatedAccount)&&new Set([v.openingCostAccount,v.openingAccumulatedAccount,v.costAccount,v.accumulatedAccount]).size===4,'Opening clearing accounts must differ from managed asset accounts');ac(db,a,v.openingCostAccount,'Asset');ac(db,a,v.openingAccumulatedAccount,'Asset');}return {schedule,book,receiptKey:null};}
 ok(v.openingAccumulatedMinor===0&&v.taxTreatment==='gross-no-input-vat'&&txt(v.payee)&&txt(v.reference),'Invalid paid asset acquisition');
 ac(db,a,v.paymentAccount,'Asset',['cash','bank']);ok(!read(db,a,'a_asset_control','account',v.paymentAccount),'Invalid asset payment account');
 const receiptKey=JSON.stringify([v.payee.normalize('NFKC').toLowerCase().replace(/\s+/g,' '),v.reference.normalize('NFKC').toLowerCase().replace(/\s+/g,' ')]);
 return {schedule,book,receiptKey};
}
// A single aggregate opening journal may contain many physical assets.
// Allocate its cost and accumulated-depreciation clearing balances by balanced
// reclassification journals. This preserves opening totals and avoids the
// UNIQUE journal constraint of individual asset records without a destructive
// migration. No allocation may consume the same opening amount twice.
function openingAllocation(db,a,v,restore){
 const opening=readJournal(db,a,v.sourceJournal);
 ok(opening?.kind==='Opening Balance'&&opening.date===v.date&&v.date===a.openFrom,'Invalid opening allocation source or date');
 const source=ac(db,a,v.openingCostAccount,'Asset'),acc=ac(db,a,v.openingAccumulatedAccount,'Asset');
 ok(!read(db,a,'a_asset_control','account',source.code)&&!read(db,a,'a_asset_control','account',acc.code),'Opening clearing account is already managed');
 const originals=opening.lines.filter(r=>r.account===source.code),accOriginals=opening.lines.filter(r=>r.account===acc.code);
 ok(originals.length===1&&originals[0].debit>0&&originals[0].credit===0&&accOriginals.length<=1&&(!accOriginals.length||accOriginals[0].credit>0&&accOriginals[0].debit===0),'Opening clearing journal amounts do not match');
 const prior=db.rows("SELECT journal,input FROM a_asset WHERE tenant=? AND json_extract(input,'$.source')='Allocated Opening' AND json_extract(input,'$.sourceJournal')=?",a.tenant,opening.id).map(r=>({...r,v:JSON.parse(r.input)}));
 const usedCost=prior.filter(r=>r.v.openingCostAccount===source.code).reduce((n,r)=>n+r.v.costMinor,0),usedAcc=prior.filter(r=>r.v.openingAccumulatedAccount===acc.code).reduce((n,r)=>n+r.v.openingAccumulatedMinor,0);
 ok(Number.isSafeInteger(usedCost+v.costMinor)&&Number.isSafeInteger(usedAcc+v.openingAccumulatedMinor)&&usedCost+v.costMinor<=originals[0].debit&&usedAcc+v.openingAccumulatedMinor<=(accOriginals[0]?.credit??0),'Opening allocation exceeds remaining balance');
 if(!restore){const allowed=new Set([opening.id,...prior.map(r=>r.journal)]);for(const c of [source,acc]){ok(!db.rows('SELECT 1 FROM p_gl WHERE tenant=? AND account=? LIMIT 1',a.tenant,c.code+' - '+c.name).length,'Opening clearing account has source postings');ok(db.rows('SELECT DISTINCT id FROM g_line WHERE tenant=? AND account=?',a.tenant,c.code).every(r=>allowed.has(r.id)),'Opening clearing account has unrelated journal movements');}}
 const lines=[{account:v.costAccount,debit:v.costMinor,credit:0},{account:source.code,debit:0,credit:v.costMinor}];
 if(v.openingAccumulatedMinor)lines.push({account:acc.code,debit:v.openingAccumulatedMinor,credit:0},{account:v.accumulatedAccount,debit:0,credit:v.openingAccumulatedMinor});
 return lines;
}
export function registerAsset(db,a,v,restore=null){
 auth(a);
 return db.transaction(()=>{
  const old=replay(db,a,'a_asset',v);if(old)return old;const p=basePlan(db,a,v),number=v.number.toUpperCase();
  ok(!read(db,a,'a_asset','number',number),'Duplicate asset number');
  const id=next(db,a,'a_asset','AS-',99999999),existing=v.source==='Existing Opening',allocated=v.source==='Allocated Opening';let j;
  if(existing){
   j=readJournal(db,a,v.sourceJournal);
   ok(j?.kind==='Opening Balance'&&j.date===v.date&&!read(db,a,'a_asset','journal',j.id)&&!db.rows('SELECT 1 FROM g_journal WHERE tenant=? AND original=?',a.tenant,j.id).length,'Invalid asset opening journal');
   const cost=j.lines.filter(r=>r.account===v.costAccount),acc=j.lines.filter(r=>r.account===v.accumulatedAccount);
   ok(cost.length===1&&cost[0].debit===v.costMinor&&cost[0].credit===0&&(v.openingAccumulatedMinor===0?acc.length===0:acc.length===1&&acc[0].debit===0&&acc[0].credit===v.openingAccumulatedMinor),'Opening asset journal amounts do not match');
   ensureControl(db,a,v.costAccount,'Cost',j.id,!!restore);ensureControl(db,a,v.accumulatedAccount,'Accumulated',j.id,!!restore);
  }else if(allocated){
   const lines=openingAllocation(db,a,v,restore);ensureControl(db,a,v.costAccount,'Cost',null,!!restore);ensureControl(db,a,v.accumulatedAccount,'Accumulated',null,!!restore);
   j=journal(db,a,cmd(v.requestId,v.date,'Opening asset allocation '+id,lines),restore);
  }else{
   ok(!read(db,a,'a_asset','receipt_key',p.receiptKey)&&!read(db,a,'e_expense','receipt_key',p.receiptKey)&&!read(db,a,'h_claim','receipt_key',p.receiptKey),'Duplicate expense or asset receipt');
   ensureControl(db,a,v.costAccount,'Cost',null,!!restore);ensureControl(db,a,v.accumulatedAccount,'Accumulated',null,!!restore);
   j=journal(db,a,cmd(v.requestId,v.date,'Asset acquisition '+id,[{account:v.costAccount,debit:v.costMinor,credit:0},{account:v.paymentAccount,debit:0,credit:v.costMinor}]),restore);
  }
  const companyName=restore?.companyName??db.rows('SELECT legal_name FROM w_company WHERE tenant=?',a.tenant)[0]?.legal_name;ok(txt(companyName),'Missing asset company snapshot');
  const result=canonical({schedule:p.schedule,openingBookMinor:p.book,companyName});
  db.run('INSERT INTO a_asset VALUES(?,?,?,?,?,?,?,?,?,?)',a.tenant,id,number,v.requestId,j.id,p.receiptKey,canonical(v),result,a.login,restore?.created??(existing?new Date().toISOString():j.created));
  return {...read(db,a,'a_asset','id',id),replayed:false};
 });
}
function assetState(db,a,id){
 const row=read(db,a,'a_asset','id',id);ok(row,'Unknown asset');const input=JSON.parse(row.input),result=JSON.parse(row.result),events=db.rows('SELECT * FROM a_asset_event WHERE tenant=? AND asset=? ORDER BY rowid',a.tenant,id);
 const depreciation=events.filter(e=>e.kind==='Depreciation'),accumulated=input.openingAccumulatedMinor+depreciation.reduce((n,e)=>n+JSON.parse(e.result).depreciationMinor,0);
 ok(money(accumulated)&&accumulated<=input.costMinor-input.residualMinor,'Invalid accumulated depreciation');
 const disposed=events.some(e=>e.kind==='Dispose');return {row,input,result,events,accumulated,bookBeforeDisposalMinor:input.costMinor-accumulated,bookMinor:disposed?0:input.costMinor-accumulated,disposed,next:disposed?null:result.schedule[depreciation.length]??null};
}
export function postAssetDepreciation(db,a,v,restore=null){
 auth(a);ok(exact(v,['requestId','asset','period','date'])&&key(v.requestId)&&key(v.asset)&&Number.isSafeInteger(v.period)&&v.period>0&&date(v.date),'Invalid depreciation request');
 return db.transaction(()=>{
  const old=replay(db,a,'a_asset_event',v);if(old)return old;
  const s=assetState(db,a,v.asset),p=s.next;ok(!s.disposed&&p&&p.period===v.period&&p.date===v.date,'Depreciation period not next due');
  ok(v.date>=a.openFrom&&v.date<=a.openTo,'Posting period closed');
  const id=next(db,a,'a_asset_event','AE-',99999999),amount=p.depreciationMinor;
  let j=null;if(amount>0)j=journal(db,a,cmd(v.requestId,v.date,'Asset depreciation '+v.asset+' '+v.period,[{account:s.input.expenseAccount,debit:amount,credit:0},{account:s.input.accumulatedAccount,debit:0,credit:amount}]),restore);
  const result=canonical({...p,accumulatedMinor:s.input.openingAccumulatedMinor+p.accumulatedMinor});
  db.run('INSERT INTO a_asset_event VALUES(?,?,?,?,?,?,?,?,?,?,?)',a.tenant,id,v.asset,v.requestId,'Depreciation',v.period,j?.id??null,canonical(v),result,a.login,j?.created??restore?.created??new Date().toISOString());
  return {...read(db,a,'a_asset_event','id',id),replayed:false};
 });
}
export function disposeAsset(db,a,v,restore=null){
 auth(a);ok(exact(v,['requestId','asset','date','proceedsMinor','paymentAccount','gainAccount','lossAccount','reason','taxTreatment'])&&key(v.requestId)&&key(v.asset)&&date(v.date)&&money(v.proceedsMinor)&&txt(v.reason,256)&&v.taxTreatment==='internal-book-only','Invalid asset disposal');
 return db.transaction(()=>{
  const old=replay(db,a,'a_asset_event',v);if(old)return old;
  const s=assetState(db,a,v.asset);if(db.rows("SELECT 1 FROM sqlite_master WHERE type='table' AND name='r_contract'").length)ok(!db.rows("SELECT 1 FROM r_unit u JOIN r_contract c ON c.tenant=u.tenant AND c.unit=u.id WHERE u.tenant=? AND u.asset=? AND (NOT EXISTS(SELECT 1 FROM r_event e WHERE e.tenant=c.tenant AND e.contract=c.id AND e.kind IN('Return','Cancel')) OR EXISTS(SELECT 1 FROM r_event e WHERE e.tenant=c.tenant AND e.contract=c.id AND e.kind='Return' AND json_extract(e.input,'$.date')>?)) LIMIT 1",a.tenant,v.asset,v.date).length,'Asset has active rental bookings or later actual return');if(db.rows("SELECT 1 FROM sqlite_master WHERE type='table' AND name='w_service_order_event'").length)ok(!db.rows("SELECT 1 FROM r_unit u JOIN w_trade t ON t.tenant=u.tenant AND t.kind='Sales Order' JOIN json_each(t.request_json,'$.layout') l ON json_extract(l.value,'$.equipment.id')=u.id JOIN w_service_order_event h ON h.tenant=t.tenant AND h.order_id=t.id AND h.event='Handover' LEFT JOIN w_service_order_event r ON r.tenant=t.tenant AND r.order_id=t.id AND r.event='Return' WHERE u.tenant=? AND u.asset=? AND (r.request IS NULL OR json_extract(r.input,'$.date')>?) LIMIT 1",a.tenant,v.asset,v.date).length,'Asset has active sales-order custody or later return');ok(!s.disposed&&v.date>=s.input.date&&s.events.every(e=>JSON.parse(e.input).date<=v.date)&&(!s.next||s.next.date>v.date),'Post due depreciation before disposal');
  ac(db,a,v.gainAccount,'Income');ac(db,a,v.lossAccount,'Expense');ok(v.lossAccount!=='5101','Select asset disposal loss account');
  if(v.proceedsMinor>0)ac(db,a,v.paymentAccount,'Asset',['cash','bank']);else ok(v.paymentAccount===null,'Scrap without proceeds has no cash account');
  const result=assetDisposal({costMinor:s.input.costMinor,accumulatedMinor:s.accumulated,proceedsMinor:v.proceedsMinor});
  const lines=[];if(s.accumulated)lines.push({account:s.input.accumulatedAccount,debit:s.accumulated,credit:0});if(v.proceedsMinor)lines.push({account:v.paymentAccount,debit:v.proceedsMinor,credit:0});if(result.lossMinor)lines.push({account:v.lossAccount,debit:result.lossMinor,credit:0});
  lines.push({account:s.input.costAccount,debit:0,credit:s.input.costMinor});if(result.gainMinor)lines.push({account:v.gainAccount,debit:0,credit:result.gainMinor});
  const j=journal(db,a,cmd(v.requestId,v.date,'Asset disposal '+v.asset,lines),restore),id=next(db,a,'a_asset_event','AE-',99999999);
  db.run('INSERT INTO a_asset_event VALUES(?,?,?,?,?,?,?,?,?,?,?)',a.tenant,id,v.asset,v.requestId,'Dispose',null,j.id,canonical(v),canonical({...result,accumulatedMinor:s.accumulated}),a.login,j.created);
  return {...read(db,a,'a_asset_event','id',id),replayed:false};
 });
}
export function fixedAssets(db,a){auth(a);return db.rows('SELECT id FROM a_asset WHERE tenant=? ORDER BY number',a.tenant).map(({id})=>assetState(db,a,id));}
