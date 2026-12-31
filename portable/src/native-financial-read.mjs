// Read-only importer for the proven synthetic native fiscal/stock reference.
// This does not post transactions, compute ZATCA tax, or value new inventory.
// Unsupported adjustments (returns, foreign currency, opening balances, multiple
// payment allocations) must acquire their own golden fixtures before enabling.
function check(ok,msg){if(!ok)throw new Error(msg);}
function int(v){check(Number.isSafeInteger(v),'Invalid exact integer');return v;}
function positive(v){check(int(v)>=0,'Negative monetary amount');return v;}
function add(a,b){return int(a+b);}
const key=(type,id)=>JSON.stringify([type,id]);
function orderChart(chart){
 const children=new Map(),rank=new Map();
 for(const a of chart.values()){
  const p=a.parent_account||null;check(!p||chart.has(p),'Missing account parent');
  const rows=children.get(p)||[];rows.push(a);children.set(p,rows);
 }
 const types=['Asset','Liability','Equity','Income','Expense'];
 const lex=(a,b)=>a===b?0:a<b?-1:1;
 function walk(p){
  const rows=[...(children.get(p)||[])];
  rows.sort((a,b)=>p===null&&!/^\d+\b/.test(a.name)&&!/^\d+\b/.test(b.name)?types.indexOf(a.root_type)-types.indexOf(b.root_type)||lex(a.name,b.name):lex(a.name,b.name));
  for(const a of rows){check(types.includes(a.root_type)&&!rank.has(a.name),'Invalid chart tree');rank.set(a.name,rank.size);walk(a.name);}
 }
 walk(null);check(rank.size===chart.size,'Disconnected chart');return rank;
}
export function openNativeFinancialRead(source,tenant){
 check(source&&typeof tenant==='string'&&tenant.length&&source.tenant===tenant,'Tenant denied');
 const input=structuredClone(source),docs=new Map(),chart=new Map(),bank=new Map(),glRows=[],jgl=new Map();
 const covered=on=>typeof on==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(on)&&on>=input.dateFrom&&on<=input.dateTo;
 for(const d of input.documents){
  check(['Sales Invoice','Purchase Invoice','Quotation'].includes(d.type)&&d.currency==='SAR'&&covered(d.date),'Unsupported document');
  const k=key(d.type,d.id);check(!docs.has(k),'Duplicate document');
  check(positive(d.netMinor)+positive(d.taxMinor)===positive(d.totalMinor),'Invoice total mismatch');
  check(d.lines.length>0&&d.lines.reduce((n,l)=>add(n,positive(l.netMinor)),0)===d.netMinor,'Line net mismatch');
  check(d.taxes.reduce((n,t)=>add(n,positive(t.amountMinor)),0)===d.taxMinor,'Tax rows mismatch');
  positive(d.discountMinor);
  docs.set(k,d);
 }
 for(const p of input.payments){
  check(p.type==='Receive'&&covered(p.date)&&positive(p.paidMinor)===positive(p.receivedMinor)&&p.references.length===1,'Unsupported payment flow');
  const ref=p.references[0],d=docs.get(key(ref.type,ref.id));
  check(d&&d.type==='Sales Invoice'&&d.date<=p.date&&positive(ref.allocatedMinor)===p.paidMinor&&p.paidMinor<=d.totalMinor&&!bank.has(p.id),'Payment allocation mismatch');
  bank.set(p.id,p);
 }
 for(const a of input.chart){check(!chart.has(a.name),'Duplicate account');chart.set(a.name,a);}
 const rank=orderChart(chart);
 for(const r of input.ledger){
  const d=r.type==='Payment Entry'?bank.get(r.id):docs.get(key(r.type,r.id)),a=chart.get(r.account);
  check(d&&r.type!=='Quotation'&&d.date===r.date&&a&&!a.is_group,'Unlinked ledger row');
  const debit=positive(r.debit),credit=positive(r.credit);check((debit>0&&credit===0)||(credit>0&&debit===0),'Invalid ledger direction');
  const k=key(r.type,r.id),lines=jgl.get(k)||[];lines.push(r);jgl.set(k,lines);glRows.push(r);
 }
 for(const [k,lines] of jgl){
  const debit=lines.reduce((n,r)=>add(n,r.debit),0),credit=lines.reduce((n,r)=>add(n,r.credit),0);
  check(debit===credit&&debit>0,'Unbalanced journal');
 }
 for(const d of docs.values()){
  if(d.type==='Quotation')continue;
  const lines=jgl.get(key(d.type,d.id));check(lines,'Missing invoice journal');
  const sales=d.type==='Sales Invoice';
  const party=lines.filter(r=>chart.get(r.account).account_type===(sales?'Receivable':'Payable'));
  check(party.length===1&&(sales?party[0].debit:party[0].credit)===d.totalMinor,'Party ledger mismatch');
  for(const t of d.taxes){const matches=lines.filter(r=>r.account===t.account);check(matches.length===1&&(sales?matches[0].credit:matches[0].debit)===t.amountMinor,'Tax ledger mismatch');}
 }
 for(const p of bank.values()){
  const lines=jgl.get(key('Payment Entry',p.id));
  check(lines&&lines.length===2&&lines.reduce((n,r)=>add(n,r.debit),0)===p.paidMinor&&lines.some(r=>chart.get(r.account).account_type==='Receivable'&&r.credit===p.paidMinor),'Payment journal mismatch');
 }
 const outstanding=new Map(),applied=new Set(),seen=new Set();
 for(const r of input.paymentLedger){
  check(!r.delinked&&r.currency==='SAR'&&covered(r.date),'Unsupported payment ledger row');
  const d=docs.get(key(r.againstType,r.againstId));check(d&&d.type!=='Quotation'&&r.accountType===(d.type==='Sales Invoice'?'Receivable':'Payable'),'Invalid referenced invoice');
  if(r.type===d.type&&r.id===d.id){
   const k=key(d.type,d.id);check(!seen.has(k)&&r.amountMinor===d.totalMinor&&r.date===d.date&&r.due===d.due,'Invalid invoice balance row');seen.add(k);
  }else{
   const p=bank.get(r.id);
   check(r.type==='Payment Entry'&&p&&p.date===r.date&&p.references[0].id===d.id&&p.references[0].type===d.type&&r.amountMinor===-p.paidMinor&&!applied.has(p.id),'Invalid allocation row');applied.add(p.id);
   outstanding.set(key(d.type,d.id),add(outstanding.get(key(d.type,d.id))||0,p.paidMinor));
  }
 }
 check(applied.size===bank.size&&seen.size===[...docs.values()].filter(d=>d.type!=='Quotation').length,'Missing payment ledger entries');
 const stockMoves=[],stockStates=new Map();
 for(const r of input.stock){
  const d=docs.get(key(r.type,r.id));check(d&&d.stock&&d.date===r.date&&d.lines.length===1&&d.lines[0].item===r.item,'Unlinked stock');
  const qty=int(r.quantity);check(qty!==0&&(d.type==='Purchase Invoice'?qty>0:qty<0),'Stock direction mismatch');
  check(Math.abs(qty)===Number(d.lines[0].qty),'Quantity mismatch');
  const k=key(r.item,r.warehouse),s=stockStates.get(k)||{item:r.item,warehouse:r.warehouse,openingQty:0,openingValueMinor:0,inQty:0,inValueMinor:0,outQty:0,outValueMinor:0,balanceQty:0,balanceValueMinor:0,rateMinor:0};
  const delta=int(r.valueDiffMinor);check((qty>0&&delta>0)||(qty<0&&delta<0),'Stock value direction mismatch');
  check(r.balanceQty===add(s.balanceQty,qty)&&r.valueMinor===add(s.balanceValueMinor,delta)&&r.balanceQty>=0&&r.valueMinor>=0,'Stock continuity mismatch');
  const slines=jgl.get(key(r.type,r.id)).filter(l=>chart.get(l.account).account_type==='Stock');
  check(slines.length===1&&(qty>0?slines[0].debit:-slines[0].credit)===delta,'Inventory ledger mismatch');
  if(qty>0){s.inQty=add(s.inQty,qty);s.inValueMinor=add(s.inValueMinor,delta);}
  else{s.outQty=add(s.outQty,-qty);s.outValueMinor=add(s.outValueMinor,-delta);}
  s.balanceQty=r.balanceQty;s.balanceValueMinor=r.valueMinor;s.rateMinor=positive(r.rateMinor);stockStates.set(k,s);stockMoves.push(r);
 }
 check(stockMoves.length===[...docs.values()].filter(d=>d.stock).length,'Missing stock move');
 function trialBalance(){
  const rows=new Map();
  for(const r of glRows){
   const a=rows.get(r.account)||{account:r.account,openingDebit:0,openingCredit:0,debit:0,credit:0,closingDebit:0,closingCredit:0};
   a.debit=add(a.debit,r.debit);a.credit=add(a.credit,r.credit);
   a.closingDebit=a.debit;a.closingCredit=a.credit;rows.set(r.account,a);
  }
  const ordered=[...rows.values()].sort((a,b)=>rank.get(a.account)-rank.get(b.account));
  const total={account:"'Total'",openingDebit:0,openingCredit:0,debit:0,credit:0,closingDebit:0,closingCredit:0};
  for(const a of ordered)for(const f of ['debit','credit','closingDebit','closingCredit'])total[f]=add(total[f],a[f]);
  check(total.debit===total.credit,'Trial balance mismatch');return [...ordered,total];
 }
 function balances(typ){
  check(['Receivable','Payable'].includes(typ),'Invalid account type');
  return [...docs.values()].filter(d=>d.type===(typ==='Receivable'?'Sales Invoice':'Purchase Invoice')).map(d=>{
   const paid=outstanding.get(key(d.type,d.id))||0;check(paid<=d.totalMinor,'Overpaid invoice');
   return {type:d.type,id:d.id,date:d.date,due:d.due,currency:d.currency,invoicedMinor:d.totalMinor,paidMinor:paid,creditMinor:0,outstandingMinor:d.totalMinor-paid};
  });
 }
 return Object.freeze({generalLedger:()=>structuredClone(glRows),trialBalance:()=>structuredClone(trialBalance()),balances:typ=>structuredClone(balances(typ)),stockLedger:()=>structuredClone(stockMoves),stockBalance:()=>structuredClone([...stockStates.values()]),document:(type,id)=>{const d=docs.get(key(type,id));check(d,'Document not found');return structuredClone(d);}});
}
