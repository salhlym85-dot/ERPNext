// Exact minor-unit FIFO, with compact rational receipt layers. Legacy
// [quantity, rateMinor] layers are retained byte-for-byte. Fractional layers
// [remainingQuantity, roundedRateMinor, receivedQuantity, receivedValueMinor,
// consumedQuantity] preserve the cumulative rounding origin and prevent
// drift when a receipt is issued over several documents. No floating point
// rates or per-unit array expansion. The original integer FIFO remains the
// reference for historical movements.
const ok=(v,m)=>{if(!v)throw Error(m);};
const cap=1_000_000_000_000;
const int=(n,min=0,max=cap)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const bounded=n=>{ok(int(n),'FIFO exact bound');return n;};
const sum=(a,b)=>bounded(a+b);
export function cumulativeMinor(total,quantity,units){
 ok(int(total)&&int(quantity,1)&&int(units,0,quantity),'Invalid cumulative valuation');
 return Number((BigInt(total)*BigInt(units)*2n+BigInt(quantity))/(2n*BigInt(quantity)));
}
export function fifoExactLayer(layer){
 ok(Array.isArray(layer)&&(layer.length===2||layer.length===5)&&int(layer[0],1)&&int(layer[1],1),'Invalid exact FIFO layer');
 if(layer.length===2)return {quantity:layer[0],value:bounded(layer[0]*layer[1]),rateNumerator:layer[1],rateDenominator:1};
 const [remaining,rate,quantity,value,consumed]=layer;
 ok(int(quantity,1)&&int(value,quantity)&&int(consumed,0,quantity-1)&&remaining===quantity-consumed&&value%quantity!==0&&rate===cumulativeMinor(value,quantity,1),'Invalid rational FIFO layer');
 return {quantity:remaining,value:bounded(value-cumulativeMinor(value,quantity,consumed)),rateNumerator:value,rateDenominator:quantity};
}
export function fifoExactTotals(layers){
 ok(Array.isArray(layers),'Invalid exact FIFO queue');
 return layers.reduce((t,l)=>{const x=fifoExactLayer(l);return {quantity:sum(t.quantity,x.quantity),value:sum(t.value,x.value)};},{quantity:0,value:0});
}
export function fifoExactReceiptLayer(quantity,value){
 ok(int(quantity,1)&&int(value,quantity),'Receipt must have positive cost of at least one minor unit per unit');
 if(value%quantity===0)return [quantity,value/quantity];
 return [quantity,cumulativeMinor(value,quantity,1),quantity,value,0];
}
function rateRatio(rate){if(int(rate,1))return [rate,1];ok(rate&&Object.keys(rate).length===2&&int(rate.numerator,1)&&int(rate.denominator,1),'Invalid exact return rate');return [rate.numerator,rate.denominator];}
function sameRate(l,rate){const v=fifoExactLayer(l),[n,d]=rateRatio(rate);return BigInt(v.rateNumerator)*BigInt(d)===BigInt(n)*BigInt(v.rateDenominator);}
export function stepFifoExact(previous,{quantity,receiptValueMinor,purchaseReturnRateMinor}){
 ok(Number.isSafeInteger(quantity)&&quantity!==0&&Math.abs(quantity)<=cap,'Invalid exact FIFO movement');
 ok(quantity>0?receiptValueMinor!==undefined&&purchaseReturnRateMinor===undefined:receiptValueMinor===undefined&&(purchaseReturnRateMinor===undefined||!!rateRatio(purchaseReturnRateMinor)),'Invalid exact FIFO parameters');
 const old=fifoExactTotals(previous),layers=previous.map(l=>[...l]);
 let valueDiff=0;
 if(quantity>0){
  const l=fifoExactReceiptLayer(quantity,receiptValueMinor);
  if(l.length===2&&layers.at(-1)?.length===2&&layers.at(-1)[1]===l[1])layers.at(-1)[0]=sum(layers.at(-1)[0],l[0]);else layers.push(l);
  valueDiff=receiptValueMinor;
 }else{
  let remaining=-quantity;ok(old.quantity>=remaining,'Insufficient FIFO inventory');
  while(remaining>0){
   const match=purchaseReturnRateMinor===undefined?-1:layers.findIndex(l=>sameRate(l,purchaseReturnRateMinor));
   const index=match<0?0:match,l=layers[index],take=Math.min(remaining,l[0]);
   const amount=l.length===2?bounded(take*l[1]):cumulativeMinor(l[3],l[2],l[4]+take)-cumulativeMinor(l[3],l[2],l[4]);
   valueDiff-=amount;remaining-=take;l[0]-=take;if(l.length===5)l[4]+=take;if(!l[0])layers.splice(index,1);
  }
 }
 const t=fifoExactTotals(layers);
 ok(t.quantity===old.quantity+quantity&&t.value===old.value+valueDiff,'Exact FIFO reconciliation failed');
 return {layers,balanceQty:t.quantity,balanceValueMinor:t.value,valueDiffMinor:valueDiff,valuationNumerator:t.value,valuationDenominator:t.quantity,displayRateMinor:t.quantity?cumulativeMinor(t.value,t.quantity,1):0};
}
