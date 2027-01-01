// Revisioned management reporting presentation: never changes a posting.
// A configured basis is a selection by management, not a compliance certificate.
const ok=(v,m)=>{if(!v)throw Error(m);};
const iso=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString().slice(0,10)===v;
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const text=v=>typeof v==='string'&&v.trim()===v&&v.length<=240&&!/[\u0000-\u001f\u007f]/.test(v);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const canonical=v=>JSON.stringify(Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])));
const amt=v=>Number.isSafeInteger(v)&&v>=0;
const sum=(rows,f)=>rows.reduce((a,r)=>{const n=a+f(r);ok(Number.isSafeInteger(n),'Report amount overflow');return n;},0);
export const REPORT_BASES=['Management','IFRS18','IFRS-SME-2025','IAS1','IFRS-SME-2015'];
export const POSITION_CLASSES={Asset:['Current','Noncurrent'],Liability:['Current','Noncurrent'],Equity:['Equity']};
export const PROFIT_CLASSES=['Operating','Investing','Financing','IncomeTax','Discontinued'];
export const CASH_CLASSES=['Operating','Investing','Financing'];
export function initializeReportingPolicy(db){db.transaction(()=>{
 db.run("CREATE TABLE IF NOT EXISTS g_report_event(tenant TEXT NOT NULL,id TEXT NOT NULL,period_from TEXT NOT NULL,period_to TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN('Policy','Mapping','Cash')),target TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>0),request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),UNIQUE(tenant,period_from,period_to,kind,target,revision)) STRICT");
 for(const e of ['UPDATE','DELETE'])db.run("CREATE TRIGGER IF NOT EXISTS g_report_event_"+e.toLowerCase()+" BEFORE "+e+" ON g_report_event BEGIN SELECT RAISE(ABORT,'Immutable reporting revision'); END");
 db.run("CREATE TRIGGER IF NOT EXISTS g_report_event_revision BEFORE INSERT ON g_report_event WHEN NEW.revision<>COALESCE((SELECT MAX(revision) FROM g_report_event WHERE tenant=NEW.tenant AND period_from=NEW.period_from AND period_to=NEW.period_to AND kind=NEW.kind AND target=NEW.target),0)+1 BEGIN SELECT RAISE(ABORT,'Invalid reporting revision'); END");
});}
const latest=(db,a,from,to,kind,target)=>db.rows('SELECT * FROM g_report_event WHERE tenant=? AND period_from=? AND period_to=? AND kind=? AND target=? ORDER BY revision DESC LIMIT 1',a.tenant,from,to,kind,target)[0];
const record=r=>r?{id:r.id,revision:r.revision,actor:r.actor,created:r.created,...JSON.parse(r.input)}:null;
export function reportingState(db,a,from,to){
 const rows=db.rows('SELECT e.* FROM g_report_event e WHERE tenant=? AND period_from=? AND period_to=? AND revision=(SELECT MAX(revision) FROM g_report_event WHERE tenant=e.tenant AND period_from=e.period_from AND period_to=e.period_to AND kind=e.kind AND target=e.target) ORDER BY kind,target',a.tenant,from,to);
 return {policy:record(rows.find(r=>r.kind==='Policy')),mappings:rows.filter(r=>r.kind==='Mapping').map(record),cash:rows.filter(r=>r.kind==='Cash').map(record)};
}
// Cash lines come from immutable GL, not an invoice total or a manually entered balance.
export function cashEvidence(db,a,source,id){
 ok(['P','G'].includes(source)&&key(id),'Invalid cash movement source');
 const rows=source==='P'?db.rows("SELECT d.date,d.kind,l.debit,l.credit,ac.control FROM p_doc d JOIN p_gl l ON l.tenant=d.tenant AND l.id=d.id JOIN g_account ac ON ac.tenant=l.tenant AND ac.code||' - '||ac.name=l.account WHERE d.tenant=? AND d.id=? AND d.sealed=1",a.tenant,id):db.rows("SELECT j.date,j.kind,l.debit,l.credit,ac.control FROM g_journal j JOIN g_line l ON l.tenant=j.tenant AND l.id=j.id JOIN g_account ac ON ac.tenant=l.tenant AND ac.code=l.account WHERE j.tenant=? AND j.id=? AND j.sealed=1",a.tenant,id);
 ok(rows.length,'Unknown cash movement');const cash=rows.filter(r=>['cash','bank'].includes(r.control)),cashDebit=sum(cash,r=>r.debit),cashCredit=sum(cash,r=>r.credit);
 ok(cashDebit||cashCredit,'No cash movement');
 return {date:rows[0].date,kind:rows[0].kind,cashDebit,cashCredit,pureTransfer:rows.length===cash.length&&cashDebit===cashCredit};
}
function periodContains(v,date){return date>=v.from&&date<=v.to||v.compareFrom!==null&&date>=v.compareFrom&&date<=v.compareTo;}
export function saveReportingEvent(db,a,v,created=new Date().toISOString()){
 ok(a.capabilities?.includes('chart:admin'),'Permission denied');
 const base=['requestId','kind','from','to','expectedRevision'],sets={Policy:[...base,'basis','compareFrom','compareTo','note'],Mapping:[...base,'account','classification','note'],Cash:[...base,'source','id','splits','internalTransfer','note']};
 ok(sets[v?.kind]&&exact(v,sets[v.kind])&&key(v.requestId)&&iso(v.from)&&iso(v.to)&&v.from<=v.to&&Number.isSafeInteger(v.expectedRevision)&&v.expectedRevision>=0&&text(v.note)&&typeof created==='string'&&Number.isFinite(Date.parse(created))&&new Date(created).toISOString()===created,'Invalid reporting revision');
 const target=v.kind==='Policy'?'policy':v.kind==='Mapping'?v.account:v.source+':'+v.id;
 return db.transaction(()=>{
  const prior=db.rows('SELECT * FROM g_report_event WHERE tenant=? AND request=?',a.tenant,v.requestId)[0];if(prior){ok(prior.input===canonical(v),'Reporting request conflict');return {...prior,replayed:true};}
  const old=latest(db,a,v.from,v.to,v.kind,target);ok((old?.revision??0)===v.expectedRevision,'Reporting revision changed');
  const policy=record(latest(db,a,v.from,v.to,'Policy','policy'));
  if(v.kind==='Policy'){
   ok(REPORT_BASES.includes(v.basis)&&(v.compareFrom===null&&v.compareTo===null||iso(v.compareFrom)&&iso(v.compareTo)&&v.compareFrom<=v.compareTo&&v.compareTo<v.from),'Invalid reporting policy or comparative period');
   ok(!['IAS1','IFRS-SME-2015'].includes(v.basis)||v.from<'2027-01-01','Prior reporting basis is not selectable for periods beginning in 2027 or later');
  }else if(v.kind==='Mapping'){
   ok(policy&&typeof v.account==='string'&&/^\d{4,12}$/.test(v.account),'Choose reporting policy first');
   const ac=db.rows('SELECT root FROM g_account WHERE tenant=? AND code=?',a.tenant,v.account)[0];ok(ac&&[...(POSITION_CLASSES[ac.root]??PROFIT_CLASSES),'Unclassified'].includes(v.classification),'Invalid account presentation classification');
  }else{
   ok(policy&&['P','G'].includes(v.source)&&key(v.id)&&Array.isArray(v.splits)&&v.splits.length<=3&&amt(v.internalTransfer)&&v.note.length>0,'Invalid cash classification');
   const ev=cashEvidence(db,a,v.source,v.id);ok(periodContains(policy,ev.date)&&ev.kind!=='Opening Balance'&&!ev.pureTransfer,'Cash source outside reporting scope or automatic internal/opening movement');
   const cats=new Set();for(const s of v.splits){ok(exact(s,['category','receipts','payments'])&&CASH_CLASSES.includes(s.category)&&!cats.has(s.category)&&amt(s.receipts)&&amt(s.payments)&&(s.receipts||s.payments),'Invalid cash classification split');cats.add(s.category);}
   ok(v.internalTransfer<=Math.min(ev.cashDebit,ev.cashCredit)&&sum(v.splits,s=>s.receipts)+v.internalTransfer===ev.cashDebit&&sum(v.splits,s=>s.payments)+v.internalTransfer===ev.cashCredit,'Cash split must reconcile exact gross ledger receipts and payments');
  }
  const seq=db.rows('SELECT MAX(id) id FROM g_report_event WHERE tenant=?',a.tenant)[0].id,n=seq?Number(seq.slice(4))+1:1;ok(Number.isSafeInteger(n)&&n<=99999999,'Reporting sequence exhausted');const id='RPT-'+String(n).padStart(8,'0');
  db.run('INSERT INTO g_report_event VALUES(?,?,?,?,?,?,?,?,?,?,?)',a.tenant,id,v.from,v.to,v.kind,target,(old?.revision??0)+1,v.requestId,canonical(v),a.login,created);
  return {...db.rows('SELECT * FROM g_report_event WHERE tenant=? AND id=?',a.tenant,id)[0],replayed:false};
 });
}
export function classificationRows(rows,state,mode,comparative=null){
 const map=new Map(state.mappings.map(x=>[x.account,x.classification])),prior=new Map((comparative??[]).map(r=>[r.code,r])),codes=mode==='income'?PROFIT_CLASSES:['CurrentAsset','NoncurrentAsset','CurrentLiability','NoncurrentLiability','Equity','UnclassifiedAsset','UnclassifiedLiability','UnclassifiedEquity'];
 const reportRows=rows.filter(r=>mode==='income'?['Income','Expense'].includes(r.root):['Asset','Liability','Equity'].includes(r.root)).map(r=>{
  const cat=map.get(r.code)??'Unclassified',category=mode==='income'?cat:cat==='Unclassified'?cat+r.root:r.root==='Equity'?'Equity':cat+r.root,prev=prior.get(r.code),amountMinor=mode==='income'?r.periodResultMinor:r.root==='Asset'?r.endingMinor:-r.endingMinor,comparativeMinor=comparative===null?null:prev?(mode==='income'?prev.periodResultMinor:prev.root==='Asset'?prev.endingMinor:-prev.endingMinor):0;
  return {code:r.code,label:r.label,root:r.root,category,amountMinor,comparativeMinor};
 });
 const groups=[...codes,...(mode==='income'?['Unclassified']:[])].map(category=>({category,amountMinor:sum(reportRows.filter(r=>r.category===category),r=>r.amountMinor),comparativeMinor:comparative===null?null:sum(reportRows.filter(r=>r.category===category),r=>r.comparativeMinor)}));
 return {rows:reportRows,groups,unclassified:reportRows.filter(r=>r.category.startsWith('Unclassified')&&(r.amountMinor||r.comparativeMinor)).map(r=>r.code)};
}
export function cashClassification(rows,state){
 // Gross, not net: cancellation or mixed cash receipts/payments cannot be
 // silently mistaken for an internal transfer.
 const map=new Map(state.cash.map(x=>[x.source+':'+x.id,x])),totals=Object.fromEntries(CASH_CLASSES.map(c=>[c,{receipts:0,payments:0}]));let openingAdjustment=0,transfers=0,unclassifiedReceipts=0,unclassifiedPayments=0,unclassifiedCount=0;
 const classified=rows.map(r=>{
  const saved=map.get(r.source+':'+r.id),pure=r.nonCashLines===0&&r.cashDebit===r.cashCredit,opening=r.kind==='Opening Balance',valid=saved&&sum(saved.splits,s=>s.receipts)+saved.internalTransfer===r.cashDebit&&sum(saved.splits,s=>s.payments)+saved.internalTransfer===r.cashCredit;
  let status='Unclassified';if(opening){openingAdjustment+=r.netMinor;status='Opening';}else if(pure){transfers+=r.cashDebit;status='Transfer';}else if(valid){for(const x of saved.splits){totals[x.category].receipts+=x.receipts;totals[x.category].payments+=x.payments;}transfers+=saved.internalTransfer;status='Confirmed';}else{unclassifiedReceipts+=r.cashDebit;unclassifiedPayments+=r.cashCredit;unclassifiedCount++;}
  return {...r,status,classification:valid?saved:null};
 });
 const categories=CASH_CLASSES.map(category=>({category,...totals[category],netMinor:totals[category].receipts-totals[category].payments}));
 const netMinor=sum(categories,r=>r.netMinor)+openingAdjustment+unclassifiedReceipts-unclassifiedPayments;
 ok(Number.isSafeInteger(netMinor)&&netMinor===sum(rows,r=>r.netMinor),'Cash flow classification reconciliation failed');
 return {rows:classified,categories,openingAdjustment,transfers,unclassifiedReceipts,unclassifiedPayments,unclassifiedCount,netMinor,classificationVerified:!!state.policy&&unclassifiedCount===0};
}
