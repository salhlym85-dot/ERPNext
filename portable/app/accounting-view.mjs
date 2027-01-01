// Accounting reads share the actual sealed source-document and manual GL.
// All amounts are integer halalas; no client-side guessed ledger or balances.
const ok=(v,m)=>{if(!v)throw Error(m);},ROOTS=['Asset','Liability','Equity','Income','Expense'];
const iso=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString().slice(0,10)===v;
const safe=n=>{ok(Number.isSafeInteger(n),'Invalid accounting amount');return n;};
const sum=(rows,f)=>rows.reduce((a,r)=>safe(a+safe(f(r))),0);
const debit=n=>Math.max(0,n),credit=n=>Math.max(0,-n),signed=(r)=>safe(r.debit-r.credit);
const accountKey=x=>typeof x==='string'&&/^\d{4,12}$/.test(x);
const key=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(x);
const PAGE=50;
const CTE=`WITH ledger AS (
 SELECT 'P' source,d.id,d.date,COALESCE(m.created,'') created,d.kind,COALESCE(m.party_code,'') reference,COALESCE(json_extract(m.party_json,'$.name'),'') memo,
 l.idx,a.code,l.account label,a.root,a.control,l.debit,l.credit,0 closing
 FROM p_doc d JOIN p_gl l ON l.tenant=d.tenant AND l.id=d.id LEFT JOIN g_account a ON a.tenant=l.tenant AND l.account=a.code||' - '||a.name LEFT JOIN w_meta m ON m.tenant=d.tenant AND m.id=d.id
 WHERE d.tenant=? AND d.sealed=1 AND d.date<=?
 UNION ALL
 SELECT 'G',j.id,j.date,j.created,j.kind,COALESCE(j.original,''),j.memo,l.idx,a.code,a.code||' - '||a.name,a.root,a.control,l.debit,l.credit,CASE WHEN j.request LIKE 'NEXT-FISCAL-CLOSE:%' THEN 1 ELSE 0 END
 FROM g_journal j JOIN g_line l ON l.tenant=j.tenant AND l.id=j.id JOIN g_account a ON a.tenant=l.tenant AND a.code=l.account
 WHERE j.tenant=? AND j.sealed=1 AND j.date<=?
)`;
const args=(tenant,to)=>[tenant,to,tenant,to];
const qmatch=(alias='')=>`(?='' OR instr(lower(${alias}id),lower(?))>0 OR instr(lower(${alias}memo),lower(?))>0 OR instr(lower(${alias}reference),lower(?))>0 OR instr(lower(${alias}kind),lower(?))>0)`;
export function initializeAccountingView(db){db.transaction(()=>{for(const q of [
 'CREATE INDEX IF NOT EXISTS next_gl_doc_date ON p_doc(tenant,date,id)',
 'CREATE INDEX IF NOT EXISTS next_gl_account ON p_gl(tenant,account,id,idx)',
 'CREATE INDEX IF NOT EXISTS next_journal_date ON g_journal(tenant,date,id)',
 'CREATE INDEX IF NOT EXISTS next_journal_account ON g_line(tenant,account,id,idx)'
 ])db.run(q);});}
export function accountingInput(v,company){
 ok(v&&Object.keys(v).every(k=>['tab','from','to','account','query','page','root','report'].includes(k)),'Invalid accounting query');
 const q={tab:v.tab??'overview',from:v.from??company.open_from,to:v.to??company.open_to,account:v.account??'',query:v.query??'',page:v.page??1,root:v.root??'',report:v.report??'trial'};
 ok(['overview','chart','journals','ledger','reports','bank','fiscal'].includes(q.tab)&&iso(q.from)&&iso(q.to)&&q.from<=q.to&&(!q.account||accountKey(q.account))&&typeof q.query==='string'&&q.query.length<=120&&Number.isSafeInteger(q.page)&&q.page>=1&&q.page<=100000&&(!q.root||ROOTS.includes(q.root))&&['trial','income','position','equity','cash','vat'].includes(q.report),'Invalid accounting query');q.query=q.query.trim();return q;
}
function allAccounts(db,a,q){
 const rows=db.rows(CTE+`SELECT code,label,root,control,COALESCE(SUM(CASE WHEN date<? THEN debit-credit ELSE 0 END),0) opening,
 COALESCE(SUM(CASE WHEN date>=? THEN debit ELSE 0 END),0) debit,COALESCE(SUM(CASE WHEN date>=? THEN credit ELSE 0 END),0) credit,
 COALESCE(SUM(CASE WHEN date>=? AND closing=0 THEN debit ELSE 0 END),0) operatingDebit,COALESCE(SUM(CASE WHEN date>=? AND closing=0 THEN credit ELSE 0 END),0) operatingCredit
 FROM ledger GROUP BY code,label,root,control`,...args(a.tenant,q.to),q.from,q.from,q.from,q.from,q.from);
 ok(rows.every(r=>r.code&&ROOTS.includes(r.root)),'Invalid accounting ledger classification');const mapped=new Map(rows.map(r=>[r.code,r]));
 return db.rows('SELECT code,name,root,control,active FROM g_account WHERE tenant=? ORDER BY code',a.tenant).map(ac=>{
  const x=mapped.get(ac.code)??{opening:0,debit:0,credit:0,operatingDebit:0,operatingCredit:0},opening=safe(x.opening),movement=signed(x),ending=safe(opening+movement);
  return {...ac,label:ac.code+' - '+ac.name,openingDebit:debit(opening),openingCredit:credit(opening),debit:safe(x.debit),credit:safe(x.credit),endingDebit:debit(ending),endingCredit:credit(ending),openingMinor:opening,endingMinor:ending,periodResultMinor:safe(x.operatingCredit-x.operatingDebit)};
 });
}
function totals(rows){const keys=['openingDebit','openingCredit','debit','credit','endingDebit','endingCredit'];return Object.fromEntries(keys.map(k=>[k,sum(rows,r=>r[k])]));}
function summary(rows){
 const t=totals(rows),income=sum(rows.filter(r=>r.root==='Income'),r=>r.periodResultMinor),expenses=-sum(rows.filter(r=>r.root==='Expense'),r=>r.periodResultMinor);
 const assets=sum(rows.filter(r=>r.root==='Asset'),r=>r.endingMinor),liabilities=-sum(rows.filter(r=>r.root==='Liability'),r=>r.endingMinor),postedEquity=-sum(rows.filter(r=>r.root==='Equity'),r=>r.endingMinor),unclosedProfit=-sum(rows.filter(r=>['Income','Expense'].includes(r.root)),r=>r.endingMinor),equity=safe(postedEquity+unclosedProfit);
 return {...t,balanced:t.openingDebit===t.openingCredit&&t.debit===t.credit&&t.endingDebit===t.endingCredit,income,expenses,profit:safe(income-expenses),assets,liabilities,postedEquity,unclosedProfit,equity,positionDifference:safe(assets-liabilities-equity),cashMinor:sum(rows.filter(r=>['cash','bank'].includes(r.control)),r=>r.endingMinor)};
}
function paginate(rows,page){const pages=Math.max(1,Math.ceil(rows.length/PAGE));page=Math.min(page,pages);return {rows:rows.slice((page-1)*PAGE,page*PAGE),count:rows.length,page,pages};}
function sqlPage(db,sql,params,page,all=false){const n=db.rows('SELECT COUNT(*) n FROM ('+sql+')',...params)[0].n,pages=Math.max(1,Math.ceil(n/PAGE));page=Math.min(page,pages);return {rows:all?db.rows(sql,...params):db.rows(sql+' LIMIT ? OFFSET ?',...params,PAGE,(page-1)*PAGE),count:n,page,pages};}
function journals(db,a,q,all=false){
 const group=CTE+` SELECT source,id,date,created,kind,reference,memo,closing,SUM(debit) debit,SUM(credit) credit,COUNT(*) lineCount FROM ledger WHERE date>=? AND ${qmatch()} GROUP BY source,id,date,created,kind,reference,memo,closing ORDER BY date DESC,created DESC,source,id DESC`,params=[...args(a.tenant,q.to),q.from,...Array(5).fill(q.query)];
 const p=sqlPage(db,group,params,q.page,all);return {...p,rows:p.rows.map(r=>({...r,reversed:r.source==='G'&&!!db.rows('SELECT 1 FROM g_journal WHERE tenant=? AND original=? AND sealed=1',a.tenant,r.id).length}))};
}
function accountLedger(db,a,q,rows,all=false){
 const ac=rows.find(r=>r.code===q.account);if(!ac)return {account:null,rows:[],count:0,page:1,pages:1};
 // Window balance is computed before filtering by text, so searching never
 // falsifies the actual running balance.
 const sql=CTE+`, ordered AS (SELECT *,?+SUM(debit-credit) OVER(ORDER BY date,created,source,id,idx ROWS UNBOUNDED PRECEDING) balanceMinor FROM ledger WHERE code=? AND date>=?) SELECT * FROM ordered WHERE ${qmatch()} ORDER BY date,created,source,id,idx`;
 return {...sqlPage(db,sql,[...args(a.tenant,q.to),ac.openingMinor,q.account,q.from,...Array(5).fill(q.query)],q.page,all),account:ac};
}
function reports(db,a,q,rows,metrics,all=false){
 if(q.report==='trial')return {report:'trial',rows,totals:totals(rows)};
 if(q.report==='income')return {report:'income',rows:rows.filter(r=>['Income','Expense'].includes(r.root)).map(r=>({...r,amountMinor:r.root==='Income'?r.periodResultMinor:-r.periodResultMinor})),income:metrics.income,expenses:metrics.expenses,profit:metrics.profit,includesClosing:false};
 if(q.report==='position')return {report:'position',rows:rows.filter(r=>['Asset','Liability','Equity'].includes(r.root)).map(r=>({...r,amountMinor:r.root==='Asset'?r.endingMinor:-r.endingMinor})),assets:metrics.assets,liabilities:metrics.liabilities,postedEquity:metrics.postedEquity,unclosedProfit:metrics.unclosedProfit,equity:metrics.equity,difference:metrics.positionDifference};
 if(q.report==='equity'){const equity=rows.filter(r=>r.root==='Equity');return {report:'equity',rows:equity,openingEquity:-sum(equity,r=>r.openingMinor),closingEquity:metrics.postedEquity,unclosedProfit:metrics.unclosedProfit,totalEquity:metrics.equity};}
 if(q.report==='vat'){const input=rows.find(r=>r.code==='1104'),output=rows.find(r=>r.code==='2102'),inputMinor=input?safe(input.debit-input.credit):0,outputMinor=output?safe(output.credit-output.debit):0;return {report:'vat',rows:rows.filter(r=>r.control==='tax'),inputMinor,outputMinor,netMinor:safe(outputMinor-inputMinor),filingVerified:false};}
 const cash=rows.filter(r=>['cash','bank'].includes(r.control)),cashSQL=CTE+` SELECT source,id,date,kind,memo,SUM(CASE WHEN control IN('cash','bank') THEN debit-credit ELSE 0 END) netMinor, SUM(CASE WHEN control IN('cash','bank') THEN debit ELSE 0 END) cashDebit, SUM(CASE WHEN control IN('cash','bank') THEN credit ELSE 0 END) cashCredit FROM ledger WHERE date>=? GROUP BY source,id,date,kind,memo HAVING cashDebit>0 OR cashCredit>0 ORDER BY date,source,id`,par=[...args(a.tenant,q.to),q.from];
 const stats=db.rows('SELECT COALESCE(SUM(netMinor),0) net,COALESCE(SUM(CASE WHEN netMinor>0 THEN netMinor ELSE 0 END),0) receipts,COALESCE(SUM(CASE WHEN netMinor<0 THEN -netMinor ELSE 0 END),0) payments,COALESCE(SUM(CASE WHEN netMinor=0 THEN 1 ELSE 0 END),0) transfers FROM ('+cashSQL+')',...par)[0],opening=sum(cash,r=>r.openingMinor),closing=sum(cash,r=>r.endingMinor);ok(safe(opening+stats.net)===closing,'Cash ledger reconciliation failed');
 return {report:'cash',rows:cash,opening,closing,net:safe(stats.net),receipts:safe(stats.receipts),payments:safe(stats.payments),internalTransfers:stats.transfers,movements:sqlPage(db,cashSQL,par,q.page,all),classificationVerified:false};
}
export function accountingPage(db,a,company,input,all=false){
 const q=accountingInput(input,company),rows=allAccounts(db,a,q),metrics=summary(rows),restricted=new Set(db.rows('SELECT account FROM h_payroll_control WHERE tenant=? UNION SELECT account FROM h_claim_control WHERE tenant=? UNION SELECT account FROM a_asset_control WHERE tenant=?',a.tenant,a.tenant,a.tenant).map(r=>r.account)),accounts=rows.map(({code,name,root,control,active})=>({code,name,root,control,active,manualAllowed:active===1&&['ordinary','cash','bank'].includes(control)&&!restricted.has(code)}));let data;
 if(q.tab==='chart'){const filtered=rows.filter(r=>(!q.root||r.root===q.root)&&(!q.query||r.label.toLowerCase().includes(q.query.toLowerCase())));data=all?{rows:filtered,count:filtered.length,page:1,pages:1}:paginate(filtered,q.page);}
 else if(q.tab==='journals')data=journals(db,a,q,all);
 else if(q.tab==='ledger')data=accountLedger(db,a,q,rows,all);
 else if(q.tab==='reports')data=reports(db,a,q,rows,metrics,all);
 else data={rows:rows.filter(r=>r.debit||r.credit||r.openingMinor).slice(0,10),recent:journals(db,a,{...q,query:'',page:1}).rows.slice(0,5)};
 return {query:q,accounts,metrics,data};
}
export function protectedJournalSource(db,a,id){
 for(const [table,column,label] of [['ps_drawer','journal','POS drawer'],['e_expense','id','expense'],['e_reversal','id','expense reversal'],['h_payroll_run','id','payroll accrual'],['h_payroll_payment','id','payroll settlement'],['h_payroll_void','id','payroll reversal'],['h_claim_decision','journal','employee claim'],['h_claim_payment','id','employee reimbursement'],['h_claim_void','id','employee claim reversal'],['a_asset','journal','asset acquisition'],['a_asset_event','journal','asset movement']]){
  if(db.rows('SELECT 1 FROM '+table+' WHERE tenant=? AND '+column+'=? LIMIT 1',a.tenant,id).length)return label;
 }
 const j=db.rows('SELECT request FROM g_journal WHERE tenant=? AND id=?',a.tenant,id)[0];return j?.request.startsWith('NEXT-FISCAL-CLOSE:')?'fiscal close':null;
}
export function accountingDetail(db,a,v){
 ok(v&&Object.keys(v).length===2&&['P','G'].includes(v.source)&&key(v.id),'Invalid accounting detail');
 const rows=db.rows(CTE+' SELECT * FROM ledger WHERE source=? AND id=? ORDER BY idx',...args(a.tenant,'9999-12-31'),v.source,v.id);
 ok(rows.length,'Unknown accounting record');const first=rows[0],totals={debit:sum(rows,r=>r.debit),credit:sum(rows,r=>r.credit)};ok(totals.debit===totals.credit,'Unbalanced accounting record');
 const manual=v.source==='G'?db.rows('SELECT kind,actor,original,request FROM g_journal WHERE tenant=? AND id=? AND sealed=1',a.tenant,v.id)[0]:null,protectedJournal=manual?protectedJournalSource(db,a,v.id):null;
 return {source:v.source,id:v.id,date:first.date,kind:first.kind,memo:first.memo,reference:first.reference,created:first.created,closing:!!first.closing,manual:!!manual,protectedSource:protectedJournal,actor:manual?.actor??db.rows('SELECT actor FROM w_meta WHERE tenant=? AND id=?',a.tenant,v.id)[0]?.actor??null,original:manual?.original??null,canReverse:!!manual&&!protectedJournal&&!['Reversal','Opening Balance'].includes(manual.kind)&&!db.rows('SELECT 1 FROM g_journal WHERE tenant=? AND original=? AND sealed=1',a.tenant,v.id).length,totals,lines:rows.map(({idx,code,label,debit,credit})=>({idx,code,label,debit,credit}))};
}
