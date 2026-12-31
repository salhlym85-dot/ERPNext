// Bounded full-month straight-line book depreciation. Explicit first day
// in service and residual; no tax-specific rate or proration assumptions.
const ok=(v,m)=>{if(!v)throw Error(m);};
const money=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e12;
const validMonth=v=>typeof v==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(v)&&Number(v.slice(0,4))>=1900&&Number(v.slice(0,4))<=9900;
export function fixedAssetSchedule({costMinor,residualMinor,startMonth,months}){
 ok(money(costMinor)&&costMinor>0&&money(residualMinor)&&residualMinor<costMinor&&validMonth(startMonth)&&Number.isSafeInteger(months)&&months>=1&&months<=600,'Invalid asset depreciation policy');
 const base=BigInt(costMinor-residualMinor),regular=(base+BigInt(months)/2n)/BigInt(months),[year,month]=startMonth.split('-').map(Number);let accumulated=0n;
 return Array.from({length:months},(_,i)=>{
  const y=year+Math.floor((month-1+i)/12),m=(month-1+i)%12+1,last=new Date(Date.UTC(y,m,0)).getUTCDate();
  const remaining=base-accumulated,amount=i===months-1?remaining:regular<remaining?regular:remaining;accumulated+=amount;
  return {period:i+1,date:String(y).padStart(4,'0')+'-'+String(m).padStart(2,'0')+'-'+String(last).padStart(2,'0'),depreciationMinor:Number(amount),accumulatedMinor:Number(accumulated),bookMinor:costMinor-Number(accumulated)};
 });
}
export function assetDisposal({costMinor,accumulatedMinor,proceedsMinor}){
 ok(money(costMinor)&&costMinor>0&&money(accumulatedMinor)&&accumulatedMinor<=costMinor&&money(proceedsMinor),'Invalid asset disposal');
 const bookMinor=costMinor-accumulatedMinor,delta=proceedsMinor-bookMinor;
 return {bookMinor,gainMinor:Math.max(delta,0),lossMinor:Math.max(-delta,0),proceedsMinor};
}
