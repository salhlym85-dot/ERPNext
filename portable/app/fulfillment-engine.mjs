// Order-line allocation shared by physical and financial fulfillment.
// This module is deliberately independent of storage; the enclosing posting
// transaction must read authoritative order/fulfillment rows and write both
// the allocation and fiscal/stock posting atomically.
const ok=(v,m)=>{if(!v)throw Error(m);};
const qty=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e9;
const money=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e12;
const code=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(s);
function orderLine(l){
 ok(l&&l.stock===true&&code(l.item)&&code(l.warehouse)&&typeof l.quantity==='string'&&/^\d+$/.test(l.quantity)&&qty(Number(l.quantity))&&Number(l.quantity)>0,'Unsupported physical order line');
 return Number(l.quantity);
}
function plan(kind,lines,inputs,getLineState){
 ok(['Deliver','Receive','Bill'].includes(kind)&&Array.isArray(lines)&&Array.isArray(inputs)&&inputs.length>0&&inputs.length<=100,'Invalid fulfillment request');
 const seen=new Set();
 return inputs.map(x=>{
  ok(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===2&&Object.keys(x).every(k=>['lineIndex','quantity'].includes(k))&&Number.isInteger(x.lineIndex)&&x.lineIndex>=0&&x.lineIndex<lines.length&&qty(x.quantity)&&x.quantity>0,'Invalid fulfillment line');
  ok(!seen.has(x.lineIndex),'Duplicate fulfillment line');seen.add(x.lineIndex);
  const l=lines[x.lineIndex],ordered=orderLine(l),state=getLineState(x.lineIndex);
  ok(state&&qty(state.fulfilled)&&qty(state.billed)&&state.billed<=state.fulfilled&&state.fulfilled<=ordered,'Invalid authoritative fulfillment balance');
  const available=kind==='Bill'?state.fulfilled-state.billed:ordered-state.fulfilled;
  ok(x.quantity<=available,kind==='Bill'?'Billing exceeds fulfilled quantity':'Fulfillment exceeds order quantity');
  return {lineIndex:x.lineIndex,item:l.item,warehouse:l.warehouse,quantity:x.quantity,fulfilled:state.fulfilled+(kind==='Bill'?0:x.quantity),billed:state.billed+(kind==='Bill'?x.quantity:0)};
 });
}
export function planPhysicalFulfillment(kind,lines,inputs,getLineState){
 ok(['Deliver','Receive'].includes(kind),'Unsupported fulfillment kind');
 return plan(kind,lines,inputs,getLineState);
}
export function planFulfillmentBilling(lines,inputs,getLineState){return plan('Bill',lines,inputs,getLineState);}
export function planDeliveryReservationConsumption(lines,allocation,getLineReserved){
 ok(Array.isArray(allocation)&&allocation.length<=100,'Invalid fulfillment allocation');
 const seen=new Set(),result=[];
 for(const l of allocation){
  ok(Number.isInteger(l.lineIndex)&&l.lineIndex>=0&&l.lineIndex<lines.length&&!seen.has(l.lineIndex),'Invalid fulfillment allocation line');
  seen.add(l.lineIndex);
  const ordered=orderLine(lines[l.lineIndex]),reserved=getLineReserved(l.lineIndex);
  ok(qty(reserved)&&qty(l.quantity)&&l.quantity>0&&l.quantity<=ordered&&reserved<=ordered,'Invalid reserved order balance');
  ok(l.item===lines[l.lineIndex].item&&l.warehouse===lines[l.lineIndex].warehouse,'Fulfillment line differs from order');
  const consume=Math.min(reserved,l.quantity);
  if(consume)result.push({lineIndex:l.lineIndex,item:l.item,warehouse:l.warehouse,quantity:consume,change:-consume,afterReserved:reserved-consume});
 }
 return result;
}
// Cumulative integer-minor allocation of immutable line value. This is a
// reconciliation witness, NOT an invoice tax rule. Independent invoice tax
// calculation must match the supported contract before the posting is allowed.
export function allocateLineValue(totalMinor,ordered,before,quantity){
 ok(money(totalMinor)&&qty(ordered)&&ordered>0&&qty(before)&&qty(quantity)&&quantity>0&&before+quantity<=ordered,'Invalid monetary allocation');
 const n=BigInt(totalMinor),d=BigInt(ordered);
 const cumulative=q=>((n*BigInt(q)*2n+d)/(2n*d));
 return Number(cumulative(before+quantity)-cumulative(before));
}
