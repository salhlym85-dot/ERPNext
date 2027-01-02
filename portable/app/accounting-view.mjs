import {financialBudgetPage} from './financial-budget.mjs';
import {reportingState,classificationRows,cashClassification} from './reporting-policy.mjs';
import {hasModule,moduleForDocument} from './entitlement-policy.mjs';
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
 ok(v&&Object.keys(v).every(k=>['tab','from','to','account','query','page','root','report','cashScope'].includes(k)),'Invalid accounting query');
 const q={tab:v.tab??'overview',from:v.from??company.open_from,to:v.to??company.open_to,account:v.account??'',query:v.query??'',page:v.page??1,root:v.root??'',report:v.report??'trial',cashScope:v.cashScope??'current'};
 ok(['overview','chart','journals','ledger','reports','bank','fiscal','presentation','budgets'].includes(q.tab)&&iso(q.from)&&iso(q.to)&&q.from<=q.to&&(!q.account||accountKey(q.account))&&typeof q.query==='string'&&q.query.length<=120&&Number.isSafeInteger(q.page)&&q.page>=1&&q.page<=100000&&(!q.root||ROOTS.includes(q.root))&&['trial','income','position','equity','cash','vat'].includes(q.report)&&['current','comparative'].includes(q.cashScope),'Invalid accounting query');q.query=q.query.trim();return q;
}
function allAccounts(db,a,q,legacy=false){
 const accounts=db.rows('SELECT code,name,root,control,active FROM g_account WHERE tenant=? ORDER BY code',a.tenant),lookup=new Map(accounts.map(ac=>[ac.code,ac])),labels=new Map(accounts.map(ac=>[ac.code+' - '+ac.name,ac]));
 const rows=legacy?db.rows(CTE+`SELECT code,label,root,control,COALESCE(SUM(CASE WHEN date<? THEN debit-credit ELSE 0 END),0) opening,
 COALESCE(SUM(CASE WHEN date>=? THEN debit ELSE 0 END),0) debit,COALESCE(SUM(CASE WHEN date>=? THEN credit ELSE 0 END),0) credit,
 COALESCE(SUM(CASE WHEN date>=? AND closing=0 THEN debit ELSE 0 END),0) operatingDebit,COALESCE(SUM(CASE WHEN date>=? AND closing=0 THEN credit ELSE 0 END),0) operatingCredit
 FROM ledger GROUP BY code,label,root,control`,...args(a.tenant,q.to),q.from,q.from,q.from,q.from,q.from):db.rows(`SELECT 'P' source,l.account account,COALESCE(SUM(CASE WHEN d.date<? THEN l.debit-l.credit ELSE 0 END),0) opening,
 COALESCE(SUM(CASE WHEN d.date>=? THEN l.debit ELSE 0 END),0) debit,COALESCE(SUM(CASE WHEN d.date>=? THEN l.credit ELSE 0 END),0) credit,
 COALESCE(SUM(CASE WHEN d.date>=? THEN l.debit ELSE 0 END),0) operatingDebit,COALESCE(SUM(CASE WHEN d.date>=? THEN l.credit ELSE 0 END),0) operatingCredit
 FROM p_doc d JOIN p_gl l ON l.tenant=d.tenant AND l.id=d.id WHERE d.tenant=? AND d.sealed=1 AND d.date<=? GROUP BY l.account
 UNION ALL SELECT 'G',l.account,COALESCE(SUM(CASE WHEN j.date<? THEN l.debit-l.credit ELSE 0 END),0),
 COALESCE(SUM(CASE WHEN j.date>=? THEN l.debit ELSE 0 END),0),COALESCE(SUM(CASE WHEN j.date>=? THEN l.credit ELSE 0 END),0),
 COALESCE(SUM(CASE WHEN j.date>=? AND j.request NOT LIKE 'NEXT-FISCAL-CLOSE:%' THEN l.debit ELSE 0 END),0),COALESCE(SUM(CASE WHEN j.date>=? AND j.request NOT LIKE 'NEXT-FISCAL-CLOSE:%' THEN l.credit ELSE 0 END),0)
 FROM g_journal j JOIN g_line l ON l.tenant=j.tenant AND l.id=j.id WHERE j.tenant=? AND j.sealed=1 AND j.date<=? GROUP BY l.account`,...Array(5).fill(q.from),a.tenant,q.to,...Array(5).fill(q.from),a.tenant,q.to);
 const grouped=new Map();
 for(const r of rows){const ac=legacy?lookup.get(r.code):r.source==='P'?labels.get(r.account):lookup.get(r.account);ok(ac&&ROOTS.includes(ac.root),'Invalid accounting ledger classification');const x=grouped.get(ac.code)??{opening:0,debit:0,credit:0,operatingDebit:0,operatingCredit:0};for(const k of Object.keys(x))x[k]=safe(x[k]+safe(r[k]));grouped.set(ac.code,x);}

 return accounts.map(ac=>{
  const x=grouped.get(ac.code)??{opening:0,debit:0,credit:0,operatingDebit:0,operatingCredit:0},opening=safe(x.opening),movement=signed(x),ending=safe(opening+movement);
  return {...ac,label:ac.code+' - '+ac.name,openingDebit:debit(opening),openingCredit:credit(opening),debit:safe(x.debit),credit:safe(x.credit),endingDebit:debit(ending),endingCredit:credit(ending),openingMinor:opening,endingMinor:ending,periodResultMinor:safe(x.operatingCredit-x.operatingDebit)};
 });
}
function totals(rows){const keys=['openingDebit','openingCredit','debit','credit','endingDebit','endingCredit'];return Object.fromEntries(keys.map(k=>[k,sum(rows,r=>r[k])]));}
function summary(rows){
 const t=totals(rows),income=sum(rows.filter(r=>r.root==='Income'),r=>r.periodResultMinor),expenses=safe(0-sum(rows.filter(r=>r.root==='Expense'),r=>r.periodResultMinor));
 const assets=sum(rows.filter(r=>r.root==='Asset'),r=>r.endingMinor),liabilities=0-sum(rows.filter(r=>r.root==='Liability'),r=>r.endingMinor),postedEquity=0-sum(rows.filter(r=>r.root==='Equity'),r=>r.endingMinor),unclosedProfit=0-sum(rows.filter(r=>['Income','Expense'].includes(r.root)),r=>r.endingMinor),equity=safe(postedEquity+unclosedProfit);
 return {...t,balanced:t.openingDebit===t.openingCredit&&t.debit===t.credit&&t.endingDebit===t.endingCredit,income,expenses,profit:safe(income-expenses),assets,liabilities,postedEquity,unclosedProfit,equity,positionDifference:safe(assets-liabilities-equity),cashMinor:sum(rows.filter(r=>['cash','bank'].includes(r.control)),r=>r.endingMinor)};
}
function paginate(rows,page){const pages=Math.max(1,Math.ceil(rows.length/PAGE));page=Math.min(page,pages);return {rows:rows.slice((page-1)*PAGE,page*PAGE),count:rows.length,page,pages};}
function sqlPage(db,sql,params,page,all=false){const n=db.rows('SELECT COUNT(*) n FROM ('+sql+')',...params)[0].n,pages=Math.max(1,Math.ceil(n/PAGE));page=Math.min(page,pages);return {rows:all?db.rows(sql,...params):db.rows(sql+' LIMIT ? OFFSET ?',...params,PAGE,(page-1)*PAGE),count:n,page,pages};}
function journals(db,a,q,all=false,legacy=false){
 if(!all&&!legacy){
 const headers=`WITH headers AS (SELECT 'P' source,d.id,d.date,COALESCE(m.created,'') created,d.kind,COALESCE(m.party_code,'') reference,COALESCE(json_extract(m.party_json,'$.name'),'') memo,0 closing FROM p_doc d LEFT JOIN w_meta m ON m.tenant=d.tenant AND m.id=d.id WHERE d.tenant=? AND d.sealed=1 AND d.date BETWEEN ? AND ? AND EXISTS(SELECT 1 FROM p_gl l WHERE l.tenant=d.tenant AND l.id=d.id) UNION ALL SELECT 'G',j.id,j.date,j.created,j.kind,COALESCE(j.original,''),j.memo,CASE WHEN j.request LIKE 'NEXT-FISCAL-CLOSE:%' THEN 1 ELSE 0 END FROM g_journal j WHERE j.tenant=? AND j.sealed=1 AND j.date BETWEEN ? AND ? AND EXISTS(SELECT 1 FROM g_line l JOIN g_account ac ON ac.tenant=l.tenant AND ac.code=l.account WHERE l.tenant=j.tenant AND l.id=j.id))`,bound=[a.tenant,q.from,q.to,a.tenant,q.from,q.to,...Array(5).fill(q.query)],where=' FROM headers WHERE '+qmatch();
 const count=db.rows(headers+' SELECT COUNT(*) n'+where,...bound)[0].n,pages=Math.max(1,Math.ceil(count/PAGE)),page=Math.min(q.page,pages),offset=(page-1)*PAGE,n=Math.min(PAGE,Math.max(0,count-offset)),tail=count-offset-n,reverse=tail<offset;
 const rows=n?db.rows(headers+' SELECT *'+where+' ORDER BY '+(reverse?'date ASC,created ASC,source DESC,id ASC':'date DESC,created DESC,source ASC,id DESC')+' LIMIT ? OFFSET ?',...bound,n,reverse?tail:offset):[];if(reverse)rows.reverse();
 const totals=new Map();for(const source of ['P','G']){const ids=rows.filter(r=>r.source===source).map(r=>r.id);if(!ids.length)continue;const table=source==='P'?'p_gl':'g_line',join=source==='G'?' JOIN g_account ac ON ac.tenant=l.tenant AND ac.code=l.account':'',sql='SELECT l.id,SUM(l.debit) debit,SUM(l.credit) credit,COUNT(*) lineCount FROM '+table+' l'+join+' WHERE l.tenant=? AND l.id IN ('+ids.map(()=>'?').join(',')+') GROUP BY l.id';for(const r of db.rows(sql,a.tenant,...ids))totals.set(source+':'+r.id,r);}
 const manualIds=rows.filter(r=>r.source==='G').map(r=>r.id),reversed=new Set(manualIds.length?db.rows('SELECT original FROM g_journal WHERE tenant=? AND sealed=1 AND original IN ('+manualIds.map(()=>'?').join(',')+')',a.tenant,...manualIds).map(r=>r.original):[]);return {count,pages,page,rows:rows.map(r=>{const t=totals.get(r.source+':'+r.id);ok(t,'Invalid journal source');return {...r,debit:safe(t.debit),credit:safe(t.credit),lineCount:t.lineCount,reversed:r.source==='G'&&reversed.has(r.id)};})};
 }
 const group=CTE+` SELECT source,id,date,created,kind,reference,memo,closing,EXISTS(SELECT 1 FROM g_journal rev WHERE rev.tenant=? AND rev.original=ledger.id AND rev.sealed=1) reversed,SUM(debit) debit,SUM(credit) credit,COUNT(*) lineCount FROM ledger WHERE date>=? AND ${qmatch()} GROUP BY source,id,date,created,kind,reference,memo,closing ORDER BY date DESC,created DESC,source,id DESC`,params=[...args(a.tenant,q.to),a.tenant,q.from,...Array(5).fill(q.query)];
 const p=sqlPage(db,group,params,q.page,all);return {...p,rows:p.rows.map(r=>({...r,reversed:r.source==='G'&&!!r.reversed}))};
}
function accountLedger(db,a,q,rows,all=false){
 const ac=rows.find(r=>r.code===q.account);if(!ac)return {account:null,rows:[],count:0,page:1,pages:1};
 // Window balance is computed before filtering by text, so searching never
 // falsifies the actual running balance.
 const sql=CTE+`, ordered AS (SELECT *,?+SUM(debit-credit) OVER(ORDER BY date,created,source,id,idx ROWS UNBOUNDED PRECEDING) balanceMinor FROM ledger WHERE code=? AND date>=?) SELECT * FROM ordered WHERE ${qmatch()} ORDER BY date,created,source,id,idx`;
 return {...sqlPage(db,sql,[...args(a.tenant,q.to),ac.openingMinor,q.account,q.from,...Array(5).fill(q.query)],q.page,all),account:ac};
}
function cashMovements(db,a,q,rows){
 const cash=rows.filter(r=>['cash','bank'].includes(r.control)),sql=CTE+` SELECT source,id,date,kind,memo,SUM(CASE WHEN control IN('cash','bank') THEN debit-credit ELSE 0 END) netMinor,SUM(CASE WHEN control IN('cash','bank') THEN debit ELSE 0 END) cashDebit,SUM(CASE WHEN control IN('cash','bank') THEN credit ELSE 0 END) cashCredit,SUM(CASE WHEN control NOT IN('cash','bank') OR control IS NULL THEN 1 ELSE 0 END) nonCashLines FROM ledger WHERE date>=? GROUP BY source,id,date,kind,memo HAVING cashDebit>0 OR cashCredit>0 ORDER BY date,source,id`;
 const movements=db.rows(sql,...args(a.tenant,q.to),q.from),opening=sum(cash,r=>r.openingMinor),closing=sum(cash,r=>r.endingMinor),net=sum(movements,r=>r.netMinor);ok(safe(opening+net)===closing,'Cash ledger reconciliation failed');return {cash,movements,opening,closing,net};
}
function reportComparative(db,a,q,state){const p=state.policy;if(!p||p.compareFrom===null)return null;const cq={...q,from:p.compareFrom,to:p.compareTo};const rows=allAccounts(db,a,cq),hasEvidence=db.rows("SELECT 1 FROM p_doc WHERE tenant=? AND sealed=1 AND date<=? UNION ALL SELECT 1 FROM g_journal WHERE tenant=? AND sealed=1 AND date<=? LIMIT 1",a.tenant,cq.to,a.tenant,cq.to).length>0;return {query:cq,rows,metrics:summary(rows),hasEvidence};}
function reports(db,a,q,rows,metrics,all=false,state={policy:null,mappings:[],cash:[]},legacy=false){
 const comparative=reportComparative(db,a,q,state),prior=comparative?.hasEvidence?comparative.rows:null,priorM=prior?comparative.metrics:null;
 const comparativeInfo=comparative?{from:comparative.query.from,to:comparative.query.to,hasEvidence:comparative.hasEvidence}:null;
 const meta={presentationPolicy:state.policy,comparative:comparativeInfo,comparativeMetrics:priorM};

 if(q.report==='trial')return {report:'trial',rows,totals:totals(rows),...meta};
 if(q.report==='income')return {report:'income',...meta,classified:classificationRows(rows,state,'income',prior),rows:rows.filter(r=>['Income','Expense'].includes(r.root)).map(r=>({...r,amountMinor:r.root==='Income'?r.periodResultMinor:-r.periodResultMinor})),income:metrics.income,expenses:metrics.expenses,profit:metrics.profit,includesClosing:false};
 if(q.report==='position')return {report:'position',...meta,classified:classificationRows(rows,state,'position',prior),rows:rows.filter(r=>['Asset','Liability','Equity'].includes(r.root)).map(r=>({...r,amountMinor:r.root==='Asset'?r.endingMinor:-r.endingMinor})),assets:metrics.assets,liabilities:metrics.liabilities,postedEquity:metrics.postedEquity,unclosedProfit:metrics.unclosedProfit,equity:metrics.equity,difference:metrics.positionDifference};
 if(q.report==='equity'){const equity=rows.filter(r=>r.root==='Equity'),openingEquity=0-sum(equity,r=>r.openingMinor),openingUnclosed=0-sum(rows.filter(r=>['Income','Expense'].includes(r.root)),r=>r.openingMinor),openingTotal=safe(openingEquity+openingUnclosed),directEquityMovement=sum(equity,r=>r.credit-r.debit),unclosedMovement=safe(metrics.unclosedProfit-openingUnclosed),totalMovement=safe(metrics.equity-openingTotal);ok(safe(directEquityMovement+unclosedMovement)===totalMovement,'Equity movement reconciliation failed');return {report:'equity',...meta,rows:equity.map(r=>({...r,comparativeMinor:prior?0-((prior.find(x=>x.code===r.code)?.endingMinor)??0):null})),openingEquity,openingUnclosed,openingTotal,directEquityMovement,unclosedMovement,totalMovement,closingEquity:metrics.postedEquity,unclosedProfit:metrics.unclosedProfit,totalEquity:metrics.equity};}
 if(q.report==='vat'){const input=rows.find(r=>r.code==='1104'),output=rows.find(r=>r.code==='2102'),inputMinor=input?safe(input.debit-input.credit):0,outputMinor=output?safe(output.credit-output.debit):0;
 let details,sums;
 if(legacy){const sql=CTE+`, taxdocs AS (SELECT source,id,date,kind,memo,reference,SUM(CASE WHEN code='1104' THEN debit-credit ELSE 0 END) inputMinor,SUM(CASE WHEN code='2102' THEN credit-debit ELSE 0 END) outputMinor FROM ledger WHERE date>=? GROUP BY source,id,date,kind,memo,reference HAVING SUM(CASE WHEN code IN('1104','2102') THEN 1 ELSE 0 END)>0 OR (source='P' AND kind IN('Sales Invoice','Sales Return','Sales Credit Note','Sales Debit Note','Purchase Invoice','Purchase Return','Purchase Credit Note','Purchase Debit Note')))
 SELECT t.*,json_extract(p.result,'$.calculation.netMinor') documentNetMinor,json_extract(p.result,'$.calculation.taxMinor') documentTaxMinor,json_extract(p.result,'$.calculation.totalMinor') documentTotalMinor,json_extract(p.result,'$.original') original FROM taxdocs t LEFT JOIN p_doc p ON t.source='P' AND p.tenant=? AND p.id=t.id ORDER BY t.date,t.source,t.id`,params=[...args(a.tenant,q.to),q.from,a.tenant];
 details=sqlPage(db,sql,params,q.page,all);sums=db.rows('SELECT COALESCE(SUM(inputMinor),0) input,COALESCE(SUM(outputMinor),0) output,COALESCE(SUM(CASE WHEN documentTaxMinor IS NOT NULL AND documentTaxMinor<>inputMinor+outputMinor THEN 1 ELSE 0 END),0) sourceDifferences FROM ('+sql+')',...params)[0];}

 else{
  // Tax details only need the VAT source accounts and the fiscal headers,
  // not every revenue, expense, stock and payment posting line.
  const sql=`WITH ptax AS (SELECT l.id,SUM(CASE WHEN ac.code='1104' THEN l.debit-l.credit ELSE 0 END) inputMinor,SUM(CASE WHEN ac.code='2102' THEN l.credit-l.debit ELSE 0 END) outputMinor FROM g_account ac JOIN p_gl l ON l.tenant=ac.tenant AND l.account=ac.code||' - '||ac.name JOIN p_doc d ON d.tenant=l.tenant AND d.id=l.id WHERE ac.tenant=? AND ac.code IN('1104','2102') AND d.sealed=1 AND d.date BETWEEN ? AND ? GROUP BY l.id),
 gtax AS (SELECT l.id,SUM(CASE WHEN ac.code='1104' THEN l.debit-l.credit ELSE 0 END) inputMinor,SUM(CASE WHEN ac.code='2102' THEN l.credit-l.debit ELSE 0 END) outputMinor FROM g_account ac JOIN g_line l ON l.tenant=ac.tenant AND l.account=ac.code JOIN g_journal j ON j.tenant=l.tenant AND j.id=l.id WHERE ac.tenant=? AND ac.code IN('1104','2102') AND j.sealed=1 AND j.date BETWEEN ? AND ? GROUP BY l.id),
 taxdocs AS (SELECT 'P' source,d.id,d.date,d.kind,COALESCE(json_extract(m.party_json,'$.name'),'') memo,COALESCE(m.party_code,'') reference,COALESCE(t.inputMinor,0) inputMinor,COALESCE(t.outputMinor,0) outputMinor,json_extract(d.result,'$.calculation.netMinor') documentNetMinor,json_extract(d.result,'$.calculation.taxMinor') documentTaxMinor,json_extract(d.result,'$.calculation.totalMinor') documentTotalMinor,json_extract(d.result,'$.original') original FROM p_doc d LEFT JOIN ptax t ON t.id=d.id LEFT JOIN w_meta m ON m.tenant=d.tenant AND m.id=d.id WHERE d.tenant=? AND d.sealed=1 AND d.date BETWEEN ? AND ? AND (t.id IS NOT NULL OR (d.kind IN('Sales Invoice','Sales Return','Sales Credit Note','Sales Debit Note','Purchase Invoice','Purchase Return','Purchase Credit Note','Purchase Debit Note') AND EXISTS(SELECT 1 FROM p_gl l WHERE l.tenant=d.tenant AND l.id=d.id)))
 UNION ALL SELECT 'G',j.id,j.date,j.kind,j.memo,COALESCE(j.original,''),t.inputMinor,t.outputMinor,NULL,NULL,NULL,NULL FROM gtax t JOIN g_journal j ON j.tenant=? AND j.id=t.id) SELECT * FROM taxdocs`,params=[a.tenant,q.from,q.to,a.tenant,q.from,q.to,a.tenant,q.from,q.to,a.tenant];
  if(all){const data=db.rows(sql+' ORDER BY date,source,id',...params),n=data.length,pages=Math.max(1,Math.ceil(n/PAGE)),page=Math.min(q.page,pages);details={rows:data,count:n,page,pages};sums={input:sum(data,r=>r.inputMinor),output:sum(data,r=>r.outputMinor),sourceDifferences:data.filter(r=>r.documentTaxMinor!==null&&r.documentTaxMinor!==safe(r.inputMinor+r.outputMinor)).length};}
  else{sums=db.rows('SELECT COUNT(*) n,COALESCE(SUM(inputMinor),0) input,COALESCE(SUM(outputMinor),0) output,COALESCE(SUM(CASE WHEN documentTaxMinor IS NOT NULL AND documentTaxMinor<>inputMinor+outputMinor THEN 1 ELSE 0 END),0) sourceDifferences FROM ('+sql+')',...params)[0];const n=sums.n,pages=Math.max(1,Math.ceil(n/PAGE)),page=Math.min(q.page,pages),start=(page-1)*PAGE,count=Math.min(PAGE,Math.max(0,n-start)),tail=n-start-count,reverse=tail<start,data=count?db.rows(sql+' ORDER BY '+(reverse?'date DESC,source DESC,id DESC':'date ASC,source ASC,id ASC')+' LIMIT ? OFFSET ?',...params,count,reverse?tail:start):[];if(reverse)data.reverse();details={rows:data,count:n,page,pages};}
 }
 ok(sums.input===inputMinor&&sums.output===outputMinor,'VAT ledger source reconciliation failed');
 return {report:'vat',...meta,rows:rows.filter(r=>r.control==='tax'),inputMinor,outputMinor,netMinor:safe(outputMinor-inputMinor),details,sourceDifferences:sums.sourceDifferences,filingVerified:false};}
 const c=cashMovements(db,a,q,rows),classification=cashClassification(c.movements,state),priorCash=prior?cashMovements(db,a,comparative.query,prior):null,priorClassification=priorCash?cashClassification(priorCash.movements,state):null;
 const selected=q.cashScope==='comparative'&&priorClassification?priorClassification.rows:classification.rows;const page=all?{rows:selected,count:selected.length,page:1,pages:1}:paginate(selected,q.page);
 const {rows:discard,...classifiedSummary}=classification;
 return {report:'cash',...meta,rows:c.cash,opening:c.opening,closing:c.closing,net:c.net,receipts:sum(c.movements.filter(r=>r.netMinor>0),r=>r.netMinor),payments:-sum(c.movements.filter(r=>r.netMinor<0),r=>r.netMinor),internalTransfers:c.movements.filter(r=>r.nonCashLines===0&&r.cashDebit===r.cashCredit).length,movements:page,cashScope:q.cashScope==='comparative'&&priorClassification?'comparative':'current',...classifiedSummary,priorCash:priorCash?{opening:priorCash.opening,closing:priorCash.closing,net:priorCash.net,categories:priorClassification.categories,openingAdjustment:priorClassification.openingAdjustment,unclassifiedCount:priorClassification.unclassifiedCount,unclassifiedReceipts:priorClassification.unclassifiedReceipts,unclassifiedPayments:priorClassification.unclassifiedPayments}:null};
}
export function accountingPage(db,a,company,input,all=false,{legacy=false,readCache=null}={}){
 const q=accountingInput(input,company);
 if(q.tab==='budgets'){const accounts=db.rows("SELECT code,name,root,control,active FROM g_account WHERE tenant=? ORDER BY code",a.tenant);return {query:q,accounts,metrics:null,data:financialBudgetPage(db,{...a,capabilities:['budget:read',...((['owner','accountant'].includes(a.role)&&(!a.roleProfile||a.roleProfile.operations.includes('journal')))?['budget:write']:[])]},q,all)};}
 const rows=readCache&&!legacy?readCache.get(db,a,'accounting-period-summary',{from:q.from,to:q.to},()=>allAccounts(db,a,q)):allAccounts(db,a,q,legacy),metrics=summary(rows),restricted=new Set(db.rows('SELECT account FROM h_payroll_control WHERE tenant=? UNION SELECT account FROM h_claim_control WHERE tenant=? UNION SELECT account FROM a_asset_control WHERE tenant=?',a.tenant,a.tenant,a.tenant).map(r=>r.account)),accounts=rows.map(({code,name,root,control,active})=>({code,name,root,control,active,manualAllowed:active===1&&['ordinary','cash','bank'].includes(control)&&!restricted.has(code)}));let data;
 if(q.tab==='chart'){const filtered=rows.filter(r=>(!q.root||r.root===q.root)&&(!q.query||r.label.toLowerCase().includes(q.query.toLowerCase())));data=all?{rows:filtered,count:filtered.length,page:1,pages:1}:paginate(filtered,q.page);}
 else if(q.tab==='journals')data=journals(db,a,q,all,legacy);
 else if(q.tab==='ledger')data=accountLedger(db,a,q,rows,all);
 else if(q.tab==='reports')data=reports(db,a,q,rows,metrics,all,reportingState(db,a,q.from,q.to),legacy);
 else if(q.tab==='presentation'){const r=reportingState(db,a,q.from,q.to);data={policy:r.policy,mappings:r.mappings,cashRevisionCount:r.cash.length};}
 else data={rows:rows.filter(r=>r.debit||r.credit||r.openingMinor).slice(0,10),recent:journals(db,a,{...q,query:'',page:1},false,legacy).rows.slice(0,5)};
 return {query:q,accounts,metrics,data};
}
export function protectedJournalSource(db,a,id){
 for(const [table,column,label] of [['ps_drawer','journal','POS drawer'],['e_expense','id','expense'],['e_reversal','id','expense reversal'],['e_expense_event','id','expense lifecycle'],['h_payroll_run','id','payroll accrual'],['h_payroll_payment','id','payroll settlement'],['h_payroll_payment_reversal','id','payroll settlement reversal'],['h_payroll_void','id','payroll reversal'],['h_claim_decision','journal','employee claim'],['h_claim_payment','id','employee reimbursement'],['h_claim_payment_reversal','id','employee reimbursement reversal'],['h_claim_void','id','employee claim reversal'],['a_asset','journal','asset acquisition'],['a_asset_event','journal','asset movement']]){
  if(db.rows('SELECT 1 FROM '+table+' WHERE tenant=? AND '+column+'=? LIMIT 1',a.tenant,id).length)return label;
 }
 const j=db.rows('SELECT request FROM g_journal WHERE tenant=? AND id=?',a.tenant,id)[0];return j?.request.startsWith('NEXT-FISCAL-CLOSE:')?'fiscal close':null;
}
export function accountingDetail(db,a,v){
 ok(v&&Object.keys(v).length===2&&['P','G'].includes(v.source)&&key(v.id),'Invalid accounting detail');
 // Detail selects only the requested sealed record; do not materialize the
 // complete period ledger merely to read a single journal.
 const rows=v.source==='P'?db.rows(`SELECT 'P' source,d.id,d.date,COALESCE(m.created,'') created,d.kind,COALESCE(m.party_code,'') reference,COALESCE(json_extract(m.party_json,'$.name'),'') memo,l.idx,a.code,l.account label,a.root,a.control,l.debit,l.credit,0 closing FROM p_doc d JOIN p_gl l ON l.tenant=d.tenant AND l.id=d.id LEFT JOIN g_account a ON a.tenant=l.tenant AND l.account=a.code||' - '||a.name LEFT JOIN w_meta m ON m.tenant=d.tenant AND m.id=d.id WHERE d.tenant=? AND d.id=? AND d.sealed=1 ORDER BY l.idx`,a.tenant,v.id):db.rows(`SELECT 'G' source,j.id,j.date,j.created,j.kind,COALESCE(j.original,'') reference,j.memo,l.idx,a.code,a.code||' - '||a.name label,a.root,a.control,l.debit,l.credit,CASE WHEN j.request LIKE 'NEXT-FISCAL-CLOSE:%' THEN 1 ELSE 0 END closing FROM g_journal j JOIN g_line l ON l.tenant=j.tenant AND l.id=j.id JOIN g_account a ON a.tenant=l.tenant AND a.code=l.account WHERE j.tenant=? AND j.id=? AND j.sealed=1 ORDER BY l.idx`,a.tenant,v.id);
 ok(rows.length,'Unknown accounting record');const first=rows[0],totals={debit:sum(rows,r=>r.debit),credit:sum(rows,r=>r.credit)};ok(totals.debit===totals.credit,'Unbalanced accounting record');
 const manual=v.source==='G'?db.rows('SELECT kind,actor,original,request FROM g_journal WHERE tenant=? AND id=? AND sealed=1',a.tenant,v.id)[0]:null,protectedJournal=manual?protectedJournalSource(db,a,v.id):null;
 const reversedBy=manual?db.rows('SELECT id FROM g_journal WHERE tenant=? AND original=? AND sealed=1',a.tenant,v.id)[0]?.id??null:null;
 const posSource=v.source==='P'&&moduleForDocument(db,a,v.id)==='pos';
 const posReceipt=posSource&&hasModule(a,'pos')&&['owner','accountant'].includes(a.role)&&(!a.roleProfile||a.roleProfile.operations.includes('pos-read'))?(db.rows('SELECT id FROM ps_sale WHERE tenant=? AND invoice=? UNION ALL SELECT id FROM ps_refund WHERE tenant=? AND credit=?',a.tenant,v.id,a.tenant,v.id)[0]?.id??null):null;
 return {source:v.source,id:v.id,posSource,posReceipt,date:first.date,kind:first.kind,memo:first.memo,reference:first.reference,created:first.created,closing:!!first.closing,manual:!!manual,protectedSource:protectedJournal,actor:manual?.actor??db.rows('SELECT actor FROM w_meta WHERE tenant=? AND id=?',a.tenant,v.id)[0]?.actor??null,original:manual?.original??null,reversedBy,canReverse:!!manual&&!protectedJournal&&!['Reversal','Opening Balance'].includes(manual.kind)&&!reversedBy,totals,lines:rows.map(({idx,code,label,debit,credit})=>({idx,code,label,debit,credit}))};
}
