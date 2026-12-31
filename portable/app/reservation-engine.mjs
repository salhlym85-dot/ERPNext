// Whole-unit Sales Order reservation contract. Native ERPNext caps a
// reservation by min(physical qty - all active reservations,
// order qty - delivered qty - already reserved qty). No stock/GL movement
// is fabricated for a reservation. The trusted caller supplies balances
// from the same atomic transaction that persists the reservation event.
const ok=(v,m)=>{if(!v)throw Error(m);};
const qty=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e9;
const positive=n=>qty(n)&&n>0;
const stockQty=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e12;
const movementQty=n=>stockQty(n)&&n>0;
const key=(item,warehouse)=>item+'\0'+warehouse;
const code=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(s);
const lineQty=l=>{ok(l&&l.stock===true&&code(l.item)&&code(l.warehouse)&&typeof l.quantity==='string'&&/^\d+$/.test(l.quantity)&&positive(Number(l.quantity)),'Invalid reservable order line');return Number(l.quantity);};
function balance(b){
 ok(b&&stockQty(b.physical)&&stockQty(b.totalReserved)&&b.totalReserved<=b.physical,'Invalid authoritative reservation balance');
 return b;
}
export function planReservation(kind,orderLines,inputs,getBalance,getLineReserved,getLineFulfilled=()=>0){
 ok(['Reserve','Release'].includes(kind)&&Array.isArray(orderLines)&&Array.isArray(inputs)&&inputs.length>0&&inputs.length<=100,'Invalid reservation request');
 const seen=new Set(),requested=new Map();
 const result=inputs.map(x=>{
  ok(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===2&&Object.keys(x).every(k=>['lineIndex','quantity'].includes(k))&&Number.isInteger(x.lineIndex)&&x.lineIndex>=0&&x.lineIndex<orderLines.length&&positive(x.quantity),'Invalid reservation line');
  ok(!seen.has(x.lineIndex),'Duplicate reservation line');seen.add(x.lineIndex);
  const l=orderLines[x.lineIndex],ordered=lineQty(l),already=getLineReserved(x.lineIndex),fulfilled=getLineFulfilled(x.lineIndex);ok(qty(already)&&qty(fulfilled)&&fulfilled+already<=ordered,'Invalid order reservation balance');
  if(kind==='Reserve'){
   ok(x.quantity<=ordered-fulfilled-already,'Reservation exceeds remaining order quantity');
   const k=key(l.item,l.warehouse),prior=requested.get(k)??0,b=balance(getBalance(l.item,l.warehouse));
   ok(x.quantity+prior<=b.physical-b.totalReserved,'Insufficient unreserved stock');
   requested.set(k,prior+x.quantity);
  }else ok(x.quantity<=already,'Release exceeds reserved quantity');
  return {lineIndex:x.lineIndex,item:l.item,warehouse:l.warehouse,quantity:x.quantity,change:kind==='Reserve'?x.quantity:-x.quantity,afterReserved:already+(kind==='Reserve'?x.quantity:-x.quantity)};
 });
 return result;
}
// The optional own-order allowance is only granted by a trusted linked
// order conversion; never accepted from an independent client document.
export function assertReservedWithdrawal(lines,getBalance,getOwnAllowance=()=>0){
 ok(Array.isArray(lines),'Invalid withdrawal lines');
 const totals=new Map();
 for(const l of lines){
  ok(l&&code(l.item)&&code(l.warehouse)&&movementQty(l.quantity),'Invalid withdrawal quantity');
  const k=key(l.item,l.warehouse),current=totals.get(k)??{item:l.item,warehouse:l.warehouse,quantity:0};
  current.quantity+=l.quantity;ok(movementQty(current.quantity),'Withdrawal quantity limit');totals.set(k,current);
 }
 for(const {item,warehouse,quantity} of totals.values()){
  const b=balance(getBalance(item,warehouse)),own=getOwnAllowance(item,warehouse);
  ok(stockQty(own)&&own<=b.totalReserved,'Invalid reservation allowance');
  ok(quantity<=b.physical-b.totalReserved+own,'Insufficient unreserved stock');
 }
}
export function planFullReservationConsumption(orderLines,getLineReserved){
 const result=[];
 for(let i=0;i<orderLines.length;i++){
  const already=getLineReserved(i);ok(qty(already),'Invalid reservation balance');
  if(already===0)continue;
  const l=orderLines[i];ok(already<=lineQty(l),'Invalid reserved order balance');
  result.push({lineIndex:i,item:l.item,warehouse:l.warehouse,quantity:already,change:-already,afterReserved:0});
 }
 return result;
}
