// A financial-only reversal of a fulfillment-linked invoice reopens the
// exact original billed quantities, not the physical delivery / receipt.
// The trusted caller supplies immutable invoice allocation and prior credit
// evidence from the same posting transaction. No stock movement occurs.
const ok=(v,m)=>{if(!v)throw Error(m);};
const qty=n=>Number.isSafeInteger(n)&&n>0&&n<=1e9;
const id=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(s);
const whole=s=>typeof s==='string'&&/^\d+$/.test(s)&&qty(Number(s));
function strict(o,k){return o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&Object.keys(o).every(x=>k.includes(x));}
function checkedLinks(links){
 ok(Array.isArray(links)&&links.length>0&&links.length<=1000,'Invalid billed source links');
 const seen=new Set();let total=0;
 for(const l of links){ok(strict(l,['doc','quantity'])&&id(l.doc)&&qty(l.quantity)&&!seen.has(l.doc),'Invalid billed source quantity');seen.add(l.doc);total+=l.quantity;ok(qty(total),'Invalid billed source quantity');}
 return total;
}
// Original line positions are not order line positions. Retaining both is
// necessary when an invoice bills only the second or later order row.
export function planFulfillmentCredit(invoiceLines,allocations,previousCredits,requested){
 ok(Array.isArray(invoiceLines)&&Array.isArray(allocations)&&invoiceLines.length===allocations.length&&invoiceLines.length>0&&invoiceLines.length<=100&&Array.isArray(previousCredits)&&Array.isArray(requested)&&requested.length>0&&requested.length<=100,'Invalid credit allocation');
 const original=invoiceLines.map((l,i)=>{
  const a=allocations[i];
  ok(l&&whole(l.quantity)&&strict(a,['lineIndex','links'])&&Number.isInteger(a.lineIndex)&&a.lineIndex>=0&&a.lineIndex<100&&checkedLinks(a.links)===Number(l.quantity),'Invalid original billed allocation');
  return {lineIndex:a.lineIndex,links:new Map(a.links.map(k=>[k.doc,k.quantity]))};
 });
 ok(new Set(original.map(l=>l.lineIndex)).size===original.length,'Duplicate original billed order line');
 for(const prior of previousCredits){
  ok(strict(prior,['originalLineIndex','orderLineIndex','quantity','links'])&&Number.isInteger(prior.originalLineIndex)&&prior.originalLineIndex>=0&&prior.originalLineIndex<original.length&&whole(prior.quantity)&&checkedLinks(prior.links)===Number(prior.quantity),'Invalid prior credit allocation');
  const source=original[prior.originalLineIndex];ok(source.lineIndex===prior.orderLineIndex,'Invalid prior credit order line');
  for(const l of prior.links){const before=source.links.get(l.doc);ok(Number.isSafeInteger(before)&&before>=l.quantity,'Credit exceeds original billed source');source.links.set(l.doc,before-l.quantity);}
 }
 const seen=new Set();
 const planned=requested.map(r=>{
  ok(strict(r,['originalLineIndex','quantity'])&&Number.isInteger(r.originalLineIndex)&&r.originalLineIndex>=0&&r.originalLineIndex<original.length&&whole(r.quantity)&&!seen.has(r.originalLineIndex),'Invalid credit request line');seen.add(r.originalLineIndex);
  const source=original[r.originalLineIndex];let remaining=Number(r.quantity);const links=[];
  for(const [doc,available] of source.links){const take=Math.min(available,remaining);if(take>0){links.push({doc,quantity:take});remaining-=take;}if(!remaining)break;}
  ok(remaining===0,'Credit exceeds uncredited invoice quantity');
  return {originalLineIndex:r.originalLineIndex,orderLineIndex:source.lineIndex,quantity:r.quantity,links};
 }).sort((a,b)=>a.originalLineIndex-b.originalLineIndex);
 ok(planned.reduce((n,r)=>n+r.links.length,0)<=1000,'Unsupported credit source link count');
 return planned;
}
