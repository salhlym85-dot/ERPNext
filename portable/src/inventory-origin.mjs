// Track one immutable purchase source through actual FIFO movements. A
// provenance piece carries an exact rational number of original units, not
// a guessed average cost. Costs are taken from the authoritative FIFO queue;
// manufacturing transfers the component's provenance to the finished output.
import {fifoExactLayer,fifoExactTotals,fifoExactReceiptLayer,cumulativeMinor} from './fifo-exact.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const gcd=(a,b)=>{while(b){[a,b]=[b,a%b];}return a<0n?-a:a;};
const rat=(n,d=1n)=>{n=BigInt(n);d=BigInt(d);ok(d>0n,'Invalid provenance denominator');const g=gcd(n,d)||1n;return {n:n/g,d:d/g};};
const add=(a,b)=>rat(a.n*b.d+b.n*a.d,a.d*b.d);
const sub=(a,b)=>add(a,rat(-b.n,b.d));
const mul=(a,n,d)=>rat(a.n*BigInt(n),a.d*BigInt(d));
const zero=()=>rat(0n);
const weights=ps=>ps.reduce((w,p)=>add(w,p.weight),zero());
const whole=n=>Number.isSafeInteger(n)&&n>0&&n<=1e12;
const key=(i,w)=>JSON.stringify([i,w]);
const movementKey=(doc,line)=>JSON.stringify([doc,line]);
const piece=(quantity,weight=zero())=>({quantity,weight});
function layerSlice(l,offset,quantity){
 ok(whole(quantity)&&Number.isSafeInteger(offset)&&offset>=0&&offset+quantity<=l[0],'Invalid FIFO layer slice');
 return l.length===2?[quantity,l[1]]:[quantity,l[1],l[2],l[3],l[4]+offset];
}
function takePiece(p,q){
 ok(whole(q)&&q<=p.quantity,'Invalid provenance quantity');
 const w=mul(p.weight,q,p.quantity);
 const taken=piece(q,w);if(p.layer)taken.layer=layerSlice(p.layer,0,q);
 if(q===p.quantity)return [taken,null];
 const rest=piece(p.quantity-q,sub(p.weight,w));if(p.layer)rest.layer=layerSlice(p.layer,q,p.quantity-q);
 return [taken,rest];
}
function align(pieces,layers){
 const clean=[],out=[];for(const p of pieces){
  const last=clean.at(-1);
  if(last&&last.weight.n*p.weight.d*BigInt(p.quantity)===p.weight.n*last.weight.d*BigInt(last.quantity)){last.quantity+=p.quantity;last.weight=add(last.weight,p.weight);}
  else clean.push(piece(p.quantity,p.weight));
 }
 let j=0,offset=0;for(let p of clean){
  while(p){const l=layers[j];ok(l,'Provenance exceeds actual FIFO stock');
   const take=Math.min(p.quantity,l[0]-offset),[part,rest]=takePiece(p,take);part.layer=layerSlice(l,offset,take);out.push(part);p=rest;offset+=take;if(offset===l[0]){j++;offset=0;}
  }
 }
 ok(j===layers.length&&offset===0,'Actual FIFO stock exceeds traced provenance');
 return out;
}
function sameRate(p,rate){const c=fifoExactLayer(p.layer);return BigInt(c.rateNumerator)*BigInt(rate.denominator)===BigInt(rate.numerator)*BigInt(c.rateDenominator);}
function remove(ps,q,rate=null){
 ok(whole(q),'Invalid traced withdrawal');let left=q;const moved=[];
 while(left>0){const match=rate?ps.findIndex(p=>sameRate(p,rate)):-1,i=match>=0?match:0,p=ps[i];ok(p,'Insufficient traced stock');const [taken,rest]=takePiece(p,Math.min(left,p.quantity));moved.push(taken);left-=taken.quantity;if(rest)ps[i]=rest;else ps.splice(i,1);}
 return moved;
}
function roundShare(value,w,total){
 const n=BigInt(value)*w.n*total.d,d=w.d*total.n;
 ok(n>=0n&&d>0n,'Invalid source cost share');return Number((2n*n+d)/(2n*d));
}
function compact(layers){
 const out=[];for(const l of layers){const p=out.at(-1);if(p?.length===2&&l.length===2&&p[1]===l[1])p[0]+=l[0];else out.push([...l]);}return out;
}
// Event inputs come from actual sealed posting rows and their FIFO queues.
// seed is an array of immutable receipt line slices (offset, quantity);
// every movement has a unique document+line and chronological posting order.
export function traceInventoryOrigin(events,seeds,{manufacturing=[],saleReturns=[],supplierReturns=[]}={}){
 const queues=new Map(),withdrawals=new Map(),transfers=new Map(),manufactureWeights=new Map(),terminal=new Map();
 const seedMap=new Map(seeds.map(s=>[movementKey(s.doc,s.lineIndex),s.ranges]));
 const targetKeys=new Set(seedMap.keys()),returnMap=new Map(saleReturns.map(x=>[movementKey(x.doc,x.lineIndex),x])),supplierMap=new Map(supplierReturns.map(x=>[movementKey(x.doc,x.lineIndex),x]));
 const issueMap=new Map(manufacturing.map(x=>[x.issue,x.receipt])),receiptMap=new Map(manufacturing.map(x=>[x.receipt,x.issue]));
 let excluded=zero(),seeded=zero();
 function change(account,w){if(w.n===0n)return;ok(typeof account==='string'&&account.length>0,'Missing traced expense account');const next=add(terminal.get(account)??zero(),w);ok(next.n>=0n,'Traced expense reversal exceeds origin');terminal.set(account,next);}
 for(const e of events){
  const k=key(e.item,e.warehouse),mk=movementKey(e.doc,e.lineIndex),state=queues.get(k)??{item:e.item,warehouse:e.warehouse,pieces:[],seq:0,date:null};
  ok(e.seq===state.seq+1,'Non-contiguous inventory provenance sequence');
  let ps=state.pieces;const q=e.quantity;
  if(q>0){
   let incoming;
   if(e.transferKey){incoming=transfers.get(e.transferKey);ok(incoming&&incoming.reduce((n,p)=>n+p.quantity,0)===q,'Missing transfer provenance');transfers.delete(e.transferKey);}
   else if(receiptMap.has(e.doc)){const w=manufactureWeights.get(e.doc)??zero();incoming=[piece(q,w)];manufactureWeights.delete(e.doc);}
   else if(returnMap.has(mk)){
    const r=returnMap.get(mk),orig=withdrawals.get(movementKey(r.original,r.sourceIndex));ok(orig,'Missing original outgoing provenance');
    incoming=remove(orig.remaining,q);change(orig.account,rat(-weights(incoming).n,weights(incoming).d));
   }else if(seedMap.has(mk)){
    const ranges=seedMap.get(mk),sorted=[...ranges].sort((a,b)=>a.offset-b.offset);let cursor=0;incoming=[];
    for(const r of sorted){ok(Number.isSafeInteger(r.offset)&&r.offset>=cursor&&whole(r.quantity)&&r.offset+r.quantity<=q,'Invalid receipt origin range');if(cursor<r.offset)incoming.push(piece(r.offset-cursor));incoming.push(piece(r.quantity,rat(r.quantity)));seeded=add(seeded,rat(r.quantity));cursor=r.offset+r.quantity;}
    if(cursor<q)incoming.push(piece(q-cursor));
   }else incoming=[piece(q)];
   ps=[...ps,...incoming];
  }else if(q<0){
   const moved=remove(ps,-q,e.returnRate??null),w=weights(moved);
   if(e.transferKey){ok(!transfers.has(e.transferKey),'Duplicate transfer origin');transfers.set(e.transferKey,moved);}
   else if(issueMap.has(e.doc)){const out=issueMap.get(e.doc);manufactureWeights.set(out,add(manufactureWeights.get(out)??zero(),w));}
   else if(supplierMap.has(mk)&&supplierMap.get(mk).excluded){excluded=add(excluded,w);}
   else {change(e.expenseAccount,w);withdrawals.set(mk,{remaining:moved.map(p=>piece(p.quantity,p.weight)),account:e.expenseAccount});}
  }else ok(e.valuation===true,'Unexpected zero-quantity provenance event');
  const t=fifoExactTotals(e.layers);ok(t.quantity===e.balanceQty&&t.value===e.balanceValueMinor,'Invalid authoritative valuation snapshot');
  state.pieces=align(ps,e.layers);state.seq=e.seq;state.date=e.date;queues.set(k,state);
 }
 ok(!transfers.size&&!manufactureWeights.size,'Incomplete inventory provenance movement');
 const remaining=[...queues.values()].reduce((n,s)=>add(n,weights(s.pieces)),zero()),consumed=[...terminal.values()].reduce(add,zero());
 ok(add(add(remaining,consumed),excluded).n*seeded.d===seeded.n*add(add(remaining,consumed),excluded).d,'Source provenance quantity does not reconcile');
 return {queues,terminal,seeded,remaining,consumed,excluded};
}
// Distribute a signed price adjustment over the source units still held or
// consumed; the current amount of each FIFO piece is exact. Credits never
// make unrelated stock negative or silently divert value to an expense.
export function planOriginAdjustment(trace,delta){
 ok(Number.isSafeInteger(delta)&&delta!==0&&Math.abs(delta)<=1e12,'Invalid source value adjustment');const total=add(trace.remaining,trace.consumed);ok(total.n>0n,'No eligible source units remain');
 let running=zero(),assigned=0;const amount=Math.abs(delta),sign=delta<0?-1:1;
 const portion=w=>{running=add(running,w);const cumulative=roundShare(amount,running,total),v=(cumulative-assigned)*sign;assigned=cumulative;return v;};
 const stock=[],expenses=[];
 for(const s of [...trace.queues.values()].sort((a,b)=>key(a.item,a.warehouse)<key(b.item,b.warehouse)?-1:key(a.item,a.warehouse)>key(b.item,b.warehouse)?1:0)){
  let change=0;const before=s.pieces.map(p=>p.layer),after=s.pieces.map(p=>{const part=p.weight.n>0n?portion(p.weight):0;change+=part;if(part===0)return p.layer;const next=fifoExactLayer(p.layer).value+part;ok(next>=0,'Price adjustment would create negative stock cost');return fifoExactReceiptLayer(p.quantity,next);});
  if(change){const prior=fifoExactTotals(before),layers=compact(after),next=fifoExactTotals(layers);ok(next.quantity===prior.quantity&&next.value===prior.value+change,'Stock price adjustment does not reconcile');stock.push({item:s.item,warehouse:s.warehouse,seq:s.seq+1,date:s.date,quantity:0,balanceQty:next.quantity,balanceValueMinor:next.value,valueDiffMinor:change,rateMinor:cumulativeMinor(next.value,next.quantity,1),fifo:{layers,balanceQty:next.quantity,balanceValueMinor:next.value,valueDiffMinor:change,valuationNumerator:next.value,valuationDenominator:next.quantity,displayRateMinor:cumulativeMinor(next.value,next.quantity,1)}});}
 }
 for(const [account,w] of [...trace.terminal.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0)){if(w.n===0n)continue;const v=portion(w);if(v)expenses.push({account,amountMinor:v});}
 ok(assigned===amount&&stock.reduce((n,s)=>n+s.valueDiffMinor,0)+expenses.reduce((n,e)=>n+e.amountMinor,0)===delta,'Source price adjustment allocation mismatch');
 return {stock,expenses,inventoryMinor:stock.reduce((n,s)=>n+s.valueDiffMinor,0)};
}
// Receipt links specify a quantity rather than serial numbers. The billing
// contract assigns the earliest free positions of that immutable receipt;
// financial cancellation releases the exact assigned positions and physical
// return permanently consumes first-free positions. Rebuild from history.
export function billedReceiptRanges(receiptQuantity,events,target){
 ok(whole(receiptQuantity),'Invalid receipt position quantity');
 let free=[{offset:0,quantity:receiptQuantity}];const assigned=new Map();
 const take=(ranges,quantity)=>{
  ok(whole(quantity),'Invalid receipt position movement');let left=quantity;const out=[];
  while(left){const r=ranges[0];ok(r,'Receipt position capacity exceeded');const n=Math.min(left,r.quantity);out.push({offset:r.offset,quantity:n});r.offset+=n;r.quantity-=n;left-=n;if(!r.quantity)ranges.shift();}
  return out;
 };
 const merge=rs=>{const out=[];for(const r of rs.sort((a,b)=>a.offset-b.offset)){const prev=out.at(-1);ok(!prev||prev.offset+prev.quantity<=r.offset,'Duplicate receipt position');if(prev&&prev.offset+prev.quantity===r.offset)prev.quantity+=r.quantity;else out.push({...r});}return out;};
 for(const e of events){
  if(e.kind==='Bill'){ok(!assigned.has(e.key),'Duplicate receipt bill');assigned.set(e.key,take(free,e.quantity));}
  else if(e.kind==='Credit'){const r=assigned.get(e.key);ok(r,'Unknown receipt bill reversal');free=merge([...free,...take(r,e.quantity)]);}
  else if(e.kind==='Return')take(free,e.quantity);
  else throw Error('Invalid receipt position event');
 }
 return (assigned.get(target)??[]).map(r=>({...r}));
}
