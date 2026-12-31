// Whole-unit, non-negative single-currency FIFO valuation. Rates are exact minor
// units. Mixed rates are preserved as ordered immutable layers; display average
// is derived as a rational, never used for stock issue costing.
const ensure=(v,msg)=>{if(!v)throw new Error(msg);};
const bound=n=>{ensure(Number.isSafeInteger(n)&&n>=0&&n<=1e12,"FIFO bounds");return n;};
export function stepFifo(previous,{quantity,receiptRateMinor,purchaseReturnRateMinor}){
 ensure(Array.isArray(previous)&&Number.isSafeInteger(quantity)&&quantity!==0&&Math.abs(quantity)<=1e12,"Invalid FIFO movement");
 ensure(purchaseReturnRateMinor===undefined||quantity<0,"Purchase return rate is only valid for withdrawals");
 ensure(quantity>0||receiptRateMinor===undefined,"Receipt rate is only valid for receipts");
 if(purchaseReturnRateMinor!==undefined)bound(purchaseReturnRateMinor);
 const layers=previous.map(l=>{ensure(Array.isArray(l)&&l.length===2&&bound(l[0])>0&&bound(l[1])>=0,"Invalid FIFO layer");return [...l];});
 let valueDiff=0;
 if(quantity>0){
  const cost=bound(receiptRateMinor);valueDiff=bound(quantity*cost);
  if(layers.length&&layers.at(-1)[1]===cost)layers.at(-1)[0]=bound(layers.at(-1)[0]+quantity);
  else layers.push([quantity,cost]);
 }else{
  let need=-quantity;
  while(need>0){
   ensure(layers.length,"Insufficient FIFO inventory");
   // The native FIFOValuation purchase-return path consumes matching-rate
   // layers first and falls back to FIFO when the rate is exhausted.
   const match=purchaseReturnRateMinor===undefined?-1:layers.findIndex(l=>l[1]===purchaseReturnRateMinor);
   const index=match<0?0:match;
   const l=layers[index],take=Math.min(need,l[0]);valueDiff-=bound(take*l[1]);need-=take;l[0]-=take;
   if(l[0]===0)layers.splice(index,1);
  }
 }
 const balanceQty=layers.reduce((n,l)=>bound(n+l[0]),0),balanceValueMinor=layers.reduce((n,l)=>bound(n+bound(l[0]*l[1])),0);
 const oldValue=previous.reduce((n,l)=>bound(n+bound(l[0]*l[1])),0);
 ensure(balanceValueMinor===oldValue+valueDiff&&Number.isSafeInteger(valueDiff),"FIFO value reconciliation failed");
 const displayRate=balanceQty?Number((2n*BigInt(balanceValueMinor)+BigInt(balanceQty))/(2n*BigInt(balanceQty))):0;
 return {layers,balanceQty,balanceValueMinor,valueDiffMinor:valueDiff,valuationNumerator:balanceValueMinor,valuationDenominator:balanceQty,displayRateMinor:displayRate};
}

// Native Stock Entry target inward leg uses the actual outward value
// divided by transferred quantity (stock_ledger.get_incoming_rate_from_outward_leg).
// This bounded exact minor-unit contract never rounds away stock value.
// Fractional minor-unit rates need a rational-value FIFO extension.
export function stepFifoTransfer(sourceLayers,destinationLayers,quantity){
 ensure(Number.isSafeInteger(quantity)&&quantity>0,'Invalid transfer quantity');
 ensure(Array.isArray(sourceLayers)&&Array.isArray(destinationLayers),'Invalid warehouse FIFO state');
 ensure(sourceLayers.every(l=>Array.isArray(l)&&l[1]>0)&&destinationLayers.every(l=>Array.isArray(l)&&l[1]>0),'Zero-cost transfer requires native contract');
 const outward=stepFifo(sourceLayers,{quantity:-quantity});
 const amount=bound(-outward.valueDiffMinor);
 ensure(amount>0&&amount%quantity===0,'Fractional transfer valuation requires native contract');
 const incomingRateMinor=amount/quantity;
 const inward=stepFifo(destinationLayers,{quantity,receiptRateMinor:incomingRateMinor});
 ensure(outward.valueDiffMinor+inward.valueDiffMinor===0,'Transfer value reconciliation failed');
 return {outward,inward,incomingRateMinor,amountMinor:amount};
}
