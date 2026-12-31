// Exact bank-statement reconciliation planner. A statement is evidence only;
// it does not create a financial posting. Each target is one immutable bank
// GL leg. Both statement and GL-leg capacity are enforced independently.
const ok=(v,m)=>{if(!v)throw new Error(m);};
const positive=v=>Number.isSafeInteger(v)&&v>0;
const nonnegative=v=>Number.isSafeInteger(v)&&v>=0;
const key=v=>typeof v==='string'&&v.length>0&&v.length<=128&&!/[\u0000-\u001f\u007f]/.test(v);
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const exact=(v,fields)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===fields.length&&fields.every(k=>Object.hasOwn(v,k));
export function planBankReconciliation(statement,requests,lookupLeg){
 ok(exact(statement,['id','account','date','direction','amountMinor','allocatedMinor'])&&key(statement.id)&&key(statement.account)&&date(statement.date)&&['Deposit','Withdrawal'].includes(statement.direction)&&positive(statement.amountMinor)&&nonnegative(statement.allocatedMinor)&&statement.allocatedMinor<=statement.amountMinor,'Invalid bank statement');
 ok(Array.isArray(requests)&&requests.length>0&&requests.length<=100&&typeof lookupLeg==='function','Invalid reconciliation requests');
 const remaining=statement.amountMinor-statement.allocatedMinor,seen=new Set(),allocations=[];
 let total=0;
 for(const r of requests){
  ok(exact(r,['leg','amountMinor'])&&key(r.leg)&&positive(r.amountMinor)&&!seen.has(r.leg),'Invalid or duplicate bank allocation');seen.add(r.leg);
  const leg=lookupLeg(r.leg);
  ok(leg&&exact(leg,['account','date','direction','amountMinor','allocatedMinor'])&&leg.account===statement.account&&leg.direction===statement.direction&&date(leg.date)&&positive(leg.amountMinor)&&nonnegative(leg.allocatedMinor)&&leg.allocatedMinor<=leg.amountMinor,'Bank GL leg mismatch');
  const available=leg.amountMinor-leg.allocatedMinor;
  ok(r.amountMinor<=available,'Allocation exceeds unreconciled bank GL');
  ok(r.amountMinor<=remaining-total,'Allocation exceeds statement balance');
  total+=r.amountMinor;
  allocations.push({leg:r.leg,amountMinor:r.amountMinor,legRemainingMinor:available-r.amountMinor});
 }
 allocations.sort((a,b)=>a.leg<b.leg?-1:a.leg>b.leg?1:0);
 return {statement:statement.id,allocatedMinor:total,statementRemainingMinor:remaining-total,allocations};
}
// Status is computed from append-only active allocations, not a mutable
// flag written onto a fiscal document. A full clear date is the latest
// active statement date; a partial or reversed allocation is not cleared.
export function bankLegClearance(amountMinor,allocations){
 ok(positive(amountMinor)&&Array.isArray(allocations),'Invalid bank GL amount');
 let sum=0,latest=null;
 for(const r of allocations){
  ok(exact(r,['date','amountMinor'])&&date(r.date)&&positive(r.amountMinor)&&r.amountMinor<=amountMinor-sum,'Invalid active bank allocation');
  sum+=r.amountMinor;if(latest===null||r.date>latest)latest=r.date;
 }
 return {allocatedMinor:sum,remainingMinor:amountMinor-sum,clearanceDate:sum===amountMinor?latest:null};
}
