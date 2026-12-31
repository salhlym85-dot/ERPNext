// Exact bounded allocation of the contractual net consideration to actual
// delivered quantities. This is an internal accounting calculation, not a
// ZATCA tax document or a replacement for native invoice validation.
const ok=(v,m)=>{if(!v)throw Error(m);};
const amount=v=>Number.isSafeInteger(v)&&v>=0&&v<=1e12;
const qty=v=>Number.isSafeInteger(v)&&v>=0&&v<=1e9;
const integer=(n,max)=>{ok(Number.isSafeInteger(n)&&n>=0&&n<=max,'Value outside exact range');return n;};
const weighted=(value,quantity,total)=>{ok(amount(value)&&qty(quantity)&&qty(total)&&total>0&&quantity<=total,'Invalid allocation fraction');return Number((BigInt(value)*BigInt(quantity)*2n+BigInt(total))/(BigInt(total)*2n));};
const grossTax=(value,bps,credit=false)=>{
 ok(amount(value)&&Number.isInteger(bps)&&bps>=0&&bps<=10000,'Invalid tax policy');
 const n=BigInt(value)*BigInt(bps);
 // Native legacy signed rounding: a negative exact half cent rounds
 // toward zero; ordinary positive invoice halves round upward.
 return Number((n+5000n-(credit?1n:0n))/10000n);
};
export function remainingConsideration({ordered,originalNetMinor,billedQuantity,billedNetMinor,quantity}){
 ok(qty(ordered)&&ordered>0&&amount(originalNetMinor)&&qty(billedQuantity)&&billedQuantity<=ordered&&amount(billedNetMinor)&&billedNetMinor<=originalNetMinor&&qty(quantity)&&quantity>0,'Invalid consideration history');
 const remainingQty=ordered-billedQuantity,remainingNet=originalNetMinor-billedNetMinor;
 ok(quantity<=remainingQty,'Billing exceeds remaining quantity');
 ok(remainingQty>0,'Order already billed');
 const netMinor=weighted(remainingNet,quantity,remainingQty);
 ok(netMinor<=remainingNet,'Billing exceeds remaining consideration');
 return {ordered,originalNetMinor,billedQuantity,billedNetMinor,quantity,netMinor,afterQuantity:billedQuantity+quantity,afterNetMinor:billedNetMinor+netMinor};
}
export function allocatedBillingCalculation(allocations,taxRateBps,{credit=false}={}){
 ok(Array.isArray(allocations)&&allocations.length>0&&allocations.length<=100,'Invalid allocated billing calculation');
 const lines=allocations.map(a=>{
  const planned=remainingConsideration(a);
  ok(planned.netMinor===a.netMinor,'Allocated line amount differs from remaining consideration');
  const rate=weighted(planned.netMinor,1,planned.quantity);
  return {amountMinor:planned.netMinor,netMinor:planned.netMinor,netRateMinor:rate,unitMinor:rate};
 });
 const netMinor=integer(lines.reduce((n,r)=>n+r.netMinor,0),1e12);
 ok(netMinor>0,'Zero-value billing requires its own tax treatment');
 const taxMinor=grossTax(netMinor,taxRateBps,credit),totalMinor=integer(netMinor+taxMinor,1e12);
 return {subtotalMinor:netMinor,discountMinor:0,netMinor,taxMinor,totalMinor,lines};
}
