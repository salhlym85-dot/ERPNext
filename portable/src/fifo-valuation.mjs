// Whole-unit, positive single-currency FIFO valuation. Rates are exact minor
// units. Mixed rates are preserved as ordered immutable layers; display average
// is derived as a rational, never used for stock issue costing.
const ensure=(v,msg)=>{if(!v)throw new Error(msg);};
const bound=n=>{ensure(Number.isSafeInteger(n)&&n>=0&&n<=1e12,"FIFO bounds");return n;};
export function stepFifo(previous,{quantity,receiptRateMinor}){
 ensure(Array.isArray(previous)&&Number.isSafeInteger(quantity)&&quantity!==0,"Invalid FIFO movement");
 const layers=previous.map(l=>{ensure(Array.isArray(l)&&l.length===2&&bound(l[0])>0&&bound(l[1])>0,"Invalid FIFO layer");return [...l];});
 let valueDiff=0;
 if(quantity>0){
  const cost=bound(receiptRateMinor);ensure(cost>0,"Invalid receipt rate");valueDiff=bound(quantity*cost);
  if(layers.length&&layers.at(-1)[1]===cost)layers.at(-1)[0]=bound(layers.at(-1)[0]+quantity);
  else layers.push([quantity,cost]);
 }else{
  let need=-quantity;
  while(need>0){
   ensure(layers.length,"Insufficient FIFO inventory");
   const l=layers[0],take=Math.min(need,l[0]);valueDiff-=bound(take*l[1]);need-=take;l[0]-=take;
   if(l[0]===0)layers.shift();
  }
 }
 const balanceQty=layers.reduce((n,l)=>bound(n+l[0]),0),balanceValueMinor=layers.reduce((n,l)=>bound(n+bound(l[0]*l[1])),0);
 const oldValue=previous.reduce((n,l)=>bound(n+bound(l[0]*l[1])),0);
 ensure(balanceValueMinor===oldValue+valueDiff&&Number.isSafeInteger(valueDiff),"FIFO value reconciliation failed");
 const displayRate=balanceQty?Number((2n*BigInt(balanceValueMinor)+BigInt(balanceQty))/(2n*BigInt(balanceQty))):0;
 return {layers,balanceQty,balanceValueMinor,valueDiffMinor:valueDiff,valuationNumerator:balanceValueMinor,valuationDenominator:balanceQty,displayRateMinor:displayRate};
}
