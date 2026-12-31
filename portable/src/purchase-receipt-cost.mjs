// Each receipt owns exact posted net cost. Later bills, cancellations and
// physical returns consume/release a quantity AND that receipt's remaining
// monetary consideration. No rounding penny disappears into clearing.
import {cumulativeMinor} from './fifo-exact.mjs';
import {calculateReferenceInvoice,calculateReferenceReturn} from './exact-invoice-calculation.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const int=(n,min=0,max=1e12)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
export function allocateReceiptCost(quantity,value,take){
 ok(int(quantity,1,1e9)&&int(value,quantity)&&int(take,1,quantity),'Invalid available receipt value');
 const netMinor=cumulativeMinor(value,quantity,take);
 ok(int(netMinor,take,value),'Invalid allocated receipt cost');return netMinor;
}
export function purchaseCostCalculation(costs,taxRate,{credit=false}={}){
 ok(Array.isArray(costs)&&costs.length>0&&costs.length<=100,'Invalid purchase cost calculation');
 const amounts=costs.map(c=>{
  ok(Array.isArray(c.links)&&c.links.length>0,'Missing purchase cost links');
  const total=c.links.reduce((n,l)=>{ok(int(l.quantity,1,1e9)&&int(l.netMinor,l.quantity)&&int(n+l.netMinor),'Invalid purchase cost link');return n+l.netMinor;},0);
  const quantity=c.links.reduce((n,l)=>n+l.quantity,0);ok(int(quantity,1,1e9),'Invalid purchase quantity');return {total,quantity};
 });
 const money=n=>String(Math.floor(n/100))+'.'+String(n%100).padStart(2,'0');
 const c=(credit?calculateReferenceReturn:calculateReferenceInvoice)({lines:amounts.map(x=>({quantity:'1',unitPrice:money(x.total)})),wholeUnit:true,taxRateBps:taxRate,discount:'0',included:false});
 c.lines=c.lines.map((l,i)=>({...l,netRateMinor:cumulativeMinor(amounts[i].total,amounts[i].quantity,1),unitMinor:cumulativeMinor(amounts[i].total,amounts[i].quantity,1)}));return c;
}
export function purchaseCreditCosts(originalCosts,priorCosts,allocations){
 return allocations.map(a=>{
  const source=originalCosts[a.originalLineIndex];ok(source?.lineIndex===a.orderLineIndex,'Invalid original purchase cost allocation');
  const links=a.links.map(l=>{
   const base=source.links.find(k=>k.doc===l.doc);ok(base,'Unknown original receipt cost');
   let quantity=base.quantity,value=base.netMinor;
   for(const c of priorCosts.filter(c=>c.originalLineIndex===a.originalLineIndex))for(const k of c.links.filter(k=>k.doc===l.doc)){quantity-=k.quantity;value-=k.netMinor;}
   const netMinor=allocateReceiptCost(quantity,value,l.quantity);return {...l,netMinor};
  });
  return {originalLineIndex:a.originalLineIndex,orderLineIndex:a.orderLineIndex,links};
 });
}
