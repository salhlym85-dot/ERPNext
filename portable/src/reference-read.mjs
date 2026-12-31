// Phase 3 read-only reference adapter. It handles only the proven simple
// closed fixture shape (SAR, submitted sales/purchase/quotation, self-linked
// payment ledger, no opening balances, no adjustments). No issuance or writes.
function requireThat(condition,message){if(!condition)throw new Error(message);}
function amount(v){requireThat(Number.isSafeInteger(v)&&v>=0,'Invalid monetary integer');return v;}
function add(a,b){const n=a+b;requireThat(Number.isSafeInteger(n),'Monetary overflow');return n;}
function date(v){requireThat(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v,'Invalid date');return v;}
function text(v){requireThat(typeof v==='string'&&v.length>0&&v.length<=256,'Invalid text');return v;}
const key=(type,id)=>JSON.stringify([type,id]);
const split=n=>[Math.max(n,0),Math.max(-n,0)];
export function openReferenceReadModel(source,authorizedTenant){
  requireThat(source&&typeof source==='object'&&source.tenant===authorizedTenant&&typeof authorizedTenant==='string'&&authorizedTenant.length>0,'Tenant denied');
  const from=date(source.dateFrom),to=date(source.dateTo);requireThat(from<=to,'Invalid coverage');
  const documents=new Map(),chart=new Map(),ledger=[],payments=[];
  for(const doc of source.documents){
    requireThat(['Sales Invoice','Purchase Invoice','Quotation'].includes(doc.type)&&doc.docstatus===1&&doc.currency==='SAR','Unsupported document');
    const id=text(doc.id);requireThat(!documents.has(key(doc.type,id)),'Duplicate document');
    const on=date(doc.date);requireThat(on>=from&&on<=to,'Document outside coverage');
    if(doc.type!=='Quotation')date(doc.dueDate);
    requireThat(amount(doc.netMinor)===amount(doc.totalMinor),'Unsupported fiscal amount');
    requireThat(Array.isArray(doc.lines)&&doc.lines.length>0,'Missing lines');
    let lineTotal=0;
    const lines=doc.lines.map(r=>{
      text(r.item);requireThat(typeof r.qty==='string'&&/^\d{1,9}(?:\.\d{1,6})?$/.test(r.qty),'Invalid quantity');
      amount(r.unitMinor);amount(r.amountMinor);
      requireThat(amount(r.netMinor)===r.amountMinor,'Unsupported line discount');
      lineTotal=add(lineTotal,r.netMinor);
      return {item:r.item,qty:r.qty,unitMinor:r.unitMinor,amountMinor:r.amountMinor,netMinor:r.netMinor};
    });
    requireThat(lineTotal===doc.netMinor,'Document lines mismatch');
    documents.set(key(doc.type,id),{type:doc.type,id,docstatus:1,currency:doc.currency,date:on,dueDate:doc.dueDate,netMinor:doc.netMinor,totalMinor:doc.totalMinor,lines});
  }
  for(const a of source.chart){const name=text(a.name);requireThat(!chart.has(name)&&Number.isSafeInteger(a.lft),'Invalid account chart');chart.set(name,{name,rank:a.lft,isGroup:!!a.is_group,accountType:a.account_type,rootType:a.root_type,parent:a.parent_account||null});}
  // Native financial_statements.filter_accounts traverses the chart hierarchy
  // with root types Asset, Liability, Equity, Income, Expense; non-root
  // siblings are sorted by account name, not nested-set lft.
  const children=new Map();
  for(const account of chart.values()){
    requireThat(account.parent===null||chart.has(account.parent),'Missing chart parent');
    const list=children.get(account.parent)||[];list.push(account);children.set(account.parent,list);
  }
  const rootOrder=['Asset','Liability','Equity','Income','Expense'];
  const nameCompare=(a,b)=>{
    const x=Array.from(a,c=>c.codePointAt(0)),y=Array.from(b,c=>c.codePointAt(0));
    for(let i=0;i<Math.min(x.length,y.length);i++)if(x[i]!==y[i])return x[i]-y[i];
    return x.length-y.length;
  };
  const reportRank=new Map();
  function traverse(parent){
    const list=[...(children.get(parent)||[])];
    list.sort((a,b)=>{
      if(parent===null&&!/^\d+\b/.test(a.name)&&!/^\d+\b/.test(b.name)){
        const x=rootOrder.indexOf(a.rootType),y=rootOrder.indexOf(b.rootType);
        requireThat(x>=0&&y>=0,'Unsupported root account type');
        return x-y||nameCompare(a.name,b.name);
      }
      return nameCompare(a.name,b.name);
    });
    for(const a of list){requireThat(!reportRank.has(a.name),'Chart cycle');reportRank.set(a.name,reportRank.size);traverse(a.name);}
  }
  traverse(null);requireThat(reportRank.size===chart.size,'Disconnected chart');
  const sums=new Map();
  for(const row of source.ledger){
    const doc=documents.get(key(row.type,row.id));
    requireThat(doc&&doc.type!=='Quotation'&&doc.date===date(row.date),'Unlinked ledger row');
    const account=chart.get(text(row.account));requireThat(account&&!account.isGroup,'Invalid account');
    const debit=amount(row.debit),credit=amount(row.credit);
    requireThat((debit>0&&credit===0)||(credit>0&&debit===0),'Invalid ledger direction');
    const k=key(row.type,row.id),s=sums.get(k)||[0,0];
    sums.set(k,[add(s[0],debit),add(s[1],credit)]);
    ledger.push({type:row.type,id:row.id,account:row.account,date:row.date,debit,credit});
  }
  for(const doc of documents.values()){
    if(doc.type==='Quotation')continue;
    const s=sums.get(key(doc.type,doc.id));requireThat(s&&s[0]===s[1]&&s[0]===doc.totalMinor,'Unbalanced or missing native journal');
  }
  const seenPay=new Set();
  for(const row of source.paymentLedger){
    const doc=documents.get(key(row.type,row.id));const k=key(row.type,row.id);
    requireThat(doc&&doc.type!=='Quotation'&&!row.delinked&&row.type===row.againstType&&row.id===row.againstId&&row.currency==='SAR'&&row.date===doc.date&&row.dueDate===doc.dueDate&&!seenPay.has(k),'Unsupported payment ledger flow');
    requireThat(row.accountType===(doc.type==='Sales Invoice'?'Receivable':'Payable')&&amount(row.amountMinor)===doc.totalMinor,'Invalid outstanding');
    seenPay.add(k);payments.push({accountType:row.accountType,type:row.type,id:row.id,date:row.date,dueDate:row.dueDate,currency:row.currency,amountMinor:row.amountMinor});
  }
  requireThat(seenPay.size===[...documents.values()].filter(d=>d.type!=='Quotation').length,'Missing payment ledger');
  const period=(a,b)=>{date(a);date(b);requireThat(a>=from&&b<=to&&a<=b,'Filter outside captured coverage');};
  const generalLedger=(a,b)=>{period(a,b);return ledger.filter(r=>r.date>=a&&r.date<=b).map(r=>({...r}));};
  function trialBalance(a,b){
    period(a,b);const rows=new Map();
    for(const entry of ledger){
      if(entry.date>b)continue;
      const r=rows.get(entry.account)||{account:entry.account,openingDebit:0,openingCredit:0,debit:0,credit:0,closingDebit:0,closingCredit:0};
      if(entry.date<a){r.openingDebit=add(r.openingDebit,entry.debit);r.openingCredit=add(r.openingCredit,entry.credit);}
      else{r.debit=add(r.debit,entry.debit);r.credit=add(r.credit,entry.credit);}
      rows.set(entry.account,r);
    }
    const ordered=[...rows.values()].sort((x,y)=>reportRank.get(x.account)-reportRank.get(y.account));
    for(const r of ordered){
      [r.openingDebit,r.openingCredit]=split(r.openingDebit-r.openingCredit);
      [r.closingDebit,r.closingCredit]=split(r.openingDebit-r.openingCredit+r.debit-r.credit);
    }
    if(!ordered.length)return [];
    const total={account:"'Total'",openingDebit:0,openingCredit:0,debit:0,credit:0,closingDebit:0,closingCredit:0};
    for(const row of ordered)for(const k of Object.keys(total))if(k!=='account')total[k]=add(total[k],row[k]);
    requireThat(total.debit===total.credit&&total.closingDebit===total.closingCredit,'Unbalanced snapshot');
    return [...ordered,total];
  }
  function balances(accountType,asOf){
    requireThat(['Receivable','Payable'].includes(accountType),'Invalid balance type');period(from,asOf);
    return payments.filter(r=>r.accountType===accountType&&r.date<=asOf).map(r=>({type:r.type,id:r.id,invoicedMinor:r.amountMinor,paidMinor:0,creditMinor:0,outstandingMinor:r.amountMinor,currency:r.currency,date:r.date,dueDate:r.dueDate}));
  }
  function document(type,id){
    const doc=documents.get(key(type,id));requireThat(doc,'Document not found');return structuredClone(doc);
  }
  return Object.freeze({generalLedger,trialBalance,balances,document});
}
