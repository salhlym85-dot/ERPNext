// Exact SAR minor-unit allocations for a single verified party. The trusted
// caller reads invoices, party IDs and PLE balances inside the same atomic
// posting transaction. No unallocated cash, account guessing or automatic
// credit application. Both customer and supplier PLE balances use a
// positive outstanding invoice and a negative outstanding credit note.
const ok=(v,m)=>{if(!v)throw Error(m);};
const amount=n=>Number.isSafeInteger(n)&&n>0&&n<=1e12;
const id=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(s);
const iso=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const strict=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&Object.keys(o).every(x=>k.includes(x));
function plan(direction,party,date,requested,getDocument){
 ok(['Receive','Pay'].includes(direction)&&id(party)&&iso(date)&&Array.isArray(requested)&&requested.length>0&&requested.length<=100,'Invalid payment allocations');
 let total=0;const seen=new Set();
 const allocations=requested.map(r=>{
  ok(strict(r,['invoice','amountMinor'])&&id(r.invoice)&&amount(r.amountMinor)&&!seen.has(r.invoice),'Invalid payment allocation');seen.add(r.invoice);
  const doc=getDocument(r.invoice);
  ok(doc&&(direction==='Receive'?['Sales Invoice','Sales Debit Note']:['Purchase Invoice','Purchase Debit Note']).includes(doc.kind)&&doc.party===party&&iso(doc.date)&&doc.date<=date,'Invalid invoice party, type or date');
  ok(Number.isSafeInteger(doc.outstanding)&&doc.outstanding>=r.amountMinor,'Payment exceeds outstanding');
  total+=r.amountMinor;ok(amount(total),'Payment allocation amount limit');
  return {invoice:r.invoice,amountMinor:r.amountMinor};
 }).sort((a,b)=>a.invoice<b.invoice?-1:a.invoice>b.invoice?1:0);
 return {total,allocations};
}
export function planPaymentAllocation(direction,party,date,paidMinor,requested,getDocument){
 ok(amount(paidMinor),'Invalid payment amount');const p=plan(direction,party,date,requested,getDocument);
 ok(p.total===paidMinor,'Payment allocation total differs from cash amount');return p;
}
export function planCreditAllocation(direction,party,date,credit,requested,getDocument){
 ok(id(credit),'Invalid credit note');const note=getDocument(credit);
 ok(note&&(direction==='Receive'?['Sales Return','Customer Advance','Sales Credit Note']:['Purchase Return','Supplier Advance','Purchase Credit Note']).includes(note.kind)&&note.party===party&&iso(note.date)&&note.date<=date&&Number.isSafeInteger(note.outstanding)&&note.outstanding<0,'Invalid credit party, type or date');
 const p=plan(direction,party,date,requested,getDocument);
 ok(p.total<=-note.outstanding,'Allocation exceeds available credit');
 return {credit,...p};
}

// A refund pays an existing customer credit or receives an existing
// supplier credit. It is not a new sales/purchase return and must not
// change VAT, stock or original invoice amounts.
export function planCreditRefund(direction,party,date,paidMinor,requested,getDocument){
 ok(['Receive','Pay'].includes(direction)&&id(party)&&iso(date)&&amount(paidMinor)&&Array.isArray(requested)&&requested.length>0&&requested.length<=100,'Invalid credit refund');
 let total=0;const seen=new Set(),allocations=requested.map(r=>{
  ok(strict(r,['credit','amountMinor'])&&id(r.credit)&&amount(r.amountMinor)&&!seen.has(r.credit),'Invalid refund allocation');seen.add(r.credit);
  const note=getDocument(r.credit);
  ok(note&&(direction==='Pay'?['Sales Return','Customer Advance','Sales Credit Note']:['Purchase Return','Supplier Advance','Purchase Credit Note']).includes(note.kind)&&note.party===party&&iso(note.date)&&note.date<=date,'Invalid refund credit party, type or date');
  ok(Number.isSafeInteger(note.outstanding)&&note.outstanding<0&&r.amountMinor<=-note.outstanding,'Refund exceeds available credit');
  total+=r.amountMinor;ok(amount(total),'Refund allocation amount limit');
  return {credit:r.credit,amountMinor:r.amountMinor};
 }).sort((a,b)=>a.credit<b.credit?-1:a.credit>b.credit?1:0);
 ok(total===paidMinor,'Refund allocation total differs from cash amount');
 return {total,allocations};
}
