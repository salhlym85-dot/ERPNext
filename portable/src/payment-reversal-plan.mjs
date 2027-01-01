// An erroneous posted settlement is corrected only by a new source-linked
// transaction that reverses every original GL and PLE row exactly. Never
// modify the original, fabricate cash, or undo unrelated FIFO/tax data.
const OK=(v,m)=>{if(!v)throw Error(m);};
const id=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const iso=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString().slice(0,10)===v;
const integer=n=>Number.isSafeInteger(n)&&Math.abs(n)<=1e12;
const add=(a,b)=>{const n=a+b;OK(Number.isSafeInteger(n),'Reversal amount overflow');return n;};
export const REVERSIBLE_PAYMENTS=['Payment Entry','Allocated Payment','Credit Allocation','Credit Refund','Customer Advance','Supplier Advance'];
export function planPaymentReversal(source,date,lookup){
 OK(source&&id(source.id)&&REVERSIBLE_PAYMENTS.includes(source.kind)&&iso(source.date)&&iso(date)&&date>=source.date&&integer(source.amountMinor)&&source.amountMinor>0&&Array.isArray(source.gl)&&Array.isArray(source.pleRows)&&source.pleRows.length>0&&source.pleRows.length<=101&&typeof lookup==='function','Invalid payment reversal source');
 OK(source.gl.length===(source.kind==='Credit Allocation'?0:2),'Invalid reversal posting');
 let debits=0,credits=0;
 const gl=source.gl.map(r=>{OK(typeof r.account==='string'&&r.account.length>0&&r.account.length<=256&&integer(r.debit)&&integer(r.credit)&&r.debit>=0&&r.credit>=0&&(r.debit>0)!==(r.credit>0),'Invalid source ledger row');debits=add(debits,r.debit);credits=add(credits,r.credit);return {account:r.account,debit:r.credit,credit:r.debit};});
 OK(debits===credits&&debits===(source.kind==='Credit Allocation'?0:source.amountMinor),'Unbalanced reversal source');
 const unique=new Set();let positive=0,negative=0;
 const pleRows=source.pleRows.map(r=>{
  OK(id(r.invoice)&&typeof r.account==='string'&&r.account.length>0&&integer(r.amountMinor)&&r.amountMinor!==0&&!unique.has(r.invoice),'Invalid source settlement row');unique.add(r.invoice);
  if(r.amountMinor>0)positive=add(positive,r.amountMinor);else negative=add(negative,-r.amountMinor);
  const target=lookup(r.invoice);
  OK(target&&target.sealed===1&&iso(target.date)&&target.date<=source.date&&target.account===r.account&&integer(target.initialMinor)&&target.initialMinor!==0&&integer(target.currentMinor),'Invalid reversal target');
  const next=add(target.currentMinor,-r.amountMinor),min=Math.min(0,target.initialMinor),max=Math.max(0,target.initialMinor);
  OK(target.currentMinor>=min&&target.currentMinor<=max&&next>=min&&next<=max,'Reverse dependent settlements first');
  return {invoice:r.invoice,account:r.account,amountMinor:-r.amountMinor};
 });
 if(source.kind==='Credit Allocation')OK(positive===source.amountMinor&&negative===source.amountMinor,'Invalid credit allocation reversal');
 else if(source.kind==='Credit Refund')OK(positive===source.amountMinor&&negative===0,'Invalid refund reversal');
 else OK(negative===source.amountMinor&&positive===0,'Invalid payment reversal');
 return {gl,pleRows,amountMinor:source.amountMinor};
}
