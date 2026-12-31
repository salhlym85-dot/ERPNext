import {cumulativeMinor} from "./fifo-exact.mjs";
// A physical return may consume only unbilled quantities of an immutable
// receipt or delivery. Any billed goods must first be financially cancelled,
// reopening those exact source quantities. The order row identity, not SKU,
// is the controlling reference. This planner makes no ledger mutations.
const ok=(v,m)=>{if(!v)throw Error(m);};
const qty=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e9;
const money=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e12;
const id=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(s);
const strict=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&Object.keys(o).every(x=>k.includes(x));
export function planPhysicalReturn(sourceLines,sourceStock,requested,sourceUsage,exactCost=null){
 ok(Array.isArray(sourceLines)&&Array.isArray(sourceStock)&&sourceLines.length===sourceStock.length&&sourceLines.length>0&&sourceLines.length<=100&&Array.isArray(requested)&&requested.length>0&&requested.length<=100,'Invalid physical return references');
 const orderIndices=new Set();for(const x of sourceLines){
  ok(x&&Number.isInteger(x.lineIndex)&&x.lineIndex>=0&&x.lineIndex<100&&!orderIndices.has(x.lineIndex)&&id(x.item)&&id(x.warehouse)&&typeof x.quantity==='string'&&/^\d+$/.test(x.quantity)&&qty(Number(x.quantity))&&Number(x.quantity)>0,'Invalid original physical line');orderIndices.add(x.lineIndex);
 }
 const seen=new Set();
 return requested.map(x=>{
  ok(strict(x,['lineIndex','quantity'])&&Number.isInteger(x.lineIndex)&&x.lineIndex>=0&&x.lineIndex<100&&!seen.has(x.lineIndex)&&qty(x.quantity)&&x.quantity>0,'Invalid physical return line');seen.add(x.lineIndex);
  const idx=sourceLines.findIndex(l=>l.lineIndex===x.lineIndex),l=sourceLines[idx],s=sourceStock.find(r=>r.lineIndex===idx);
  ok(l&&s&&s.item===l.item&&s.warehouse===l.warehouse&&Math.abs(s.quantity)===Number(l.quantity)&&money(Math.abs(s.valueDiffMinor))&&s.valueDiffMinor!==0&&s.fifo,'Invalid original stock evidence');
  const original=Number(l.quantity),usage=sourceUsage(x.lineIndex);
  ok(usage&&qty(usage.billed)&&qty(usage.returned)&&usage.billed+usage.returned<=original,'Invalid physical source usage');
  ok(x.quantity<=original-usage.billed-usage.returned,'Return exceeds unbilled physical quantity');
  const originalCost=Math.abs(s.valueDiffMinor);
  const exact=originalCost%original!==0||Object.hasOwn(l,'netMinor');
  ok(!exact||typeof exactCost==='function','Fractional original valuation needs native contract');
  const rateMinor=cumulativeMinor(originalCost,original,1),originalValueMinor=exact?exactCost({line:l,stock:s,usage,quantity:x.quantity}):x.quantity*rateMinor;
  ok(money(originalValueMinor)&&originalValueMinor>=x.quantity,'Physical return value limit');
  return {lineIndex:x.lineIndex,sourceIndex:idx,item:l.item,warehouse:l.warehouse,quantity:x.quantity,rateMinor,originalValueMinor,returned:usage.returned+x.quantity,...(exact?{sourceValueMinor:originalCost}:{})};
 }).sort((a,b)=>a.lineIndex-b.lineIndex);
}
