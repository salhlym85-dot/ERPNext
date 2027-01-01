// Exact tender validation. Cash tendered is not the booked payment;
// only the allocated amount posts and change is computed separately.
const ok=(v,m)=>{if(!v)throw Error(m);};
const money=v=>Number.isSafeInteger(v)&&v>=0&&v<=1e12;
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
export function minorPrice(value){ok(money(value)&&value>0,'Invalid POS price');return String(Math.floor(value/100))+'.'+String(value%100).padStart(2,'0');}
export function planPOSTenders(methods,payments,totalMinor){
 ok(money(totalMinor)&&totalMinor>0&&Array.isArray(methods)&&Array.isArray(payments)&&payments.length>0&&payments.length<=8,'Invalid POS tenders');
 const map=new Map(methods.map(m=>[m.method,m])),seen=new Set();let sum=0,change=0;
 const rows=payments.map(p=>{
  ok(exact(p,['method','amountMinor','tenderedMinor'])&&map.has(p.method)&&!seen.has(p.method)&&money(p.amountMinor)&&p.amountMinor>0&&money(p.tenderedMinor),'Invalid or duplicate POS tender');seen.add(p.method);
  const m=map.get(p.method);ok(m.kind==='Cash'?p.tenderedMinor>=p.amountMinor:m.kind==='Credit'?p.tenderedMinor===0:p.tenderedMinor===p.amountMinor,'Invalid POS tendered amount');
  sum+=p.amountMinor;change+=m.kind==='Credit'?0:p.tenderedMinor-p.amountMinor;ok(money(sum)&&money(change),'POS tender amount limit');
  return {...p,account:m.account,kind:m.kind,changeMinor:m.kind==='Credit'?0:p.tenderedMinor-p.amountMinor};
 });
 ok(sum===totalMinor,'POS tenders must equal invoice total');
 return {rows,totalMinor:sum,changeMinor:change,cashMinor:rows.filter(p=>p.kind==='Cash').reduce((s,p)=>s+p.amountMinor,0)};
}
export function planPOSRefund(methods,payments,totalMinor,original,priorRefunded){
 ok(money(totalMinor)&&totalMinor>0&&Array.isArray(payments)&&payments.length>0&&payments.length<=8,'Invalid POS refund');
 const map=new Map(methods.map(m=>[m.method,m])),originalMap=new Map(original.map(m=>[m.method,m.amountMinor])),seen=new Set();let sum=0;
 const rows=payments.map(p=>{
  ok(exact(p,['method','amountMinor'])&&map.has(p.method)&&!seen.has(p.method)&&money(p.amountMinor)&&p.amountMinor>0,'Invalid POS refund tender');seen.add(p.method);
  ok(p.amountMinor<=(originalMap.get(p.method)??0)-(priorRefunded.get(p.method)??0),'Refund exceeds original tender remaining');
  const m=map.get(p.method);sum+=p.amountMinor;ok(money(sum),'POS refund limit');
  return {...p,account:m.account,kind:m.kind};
 });
 ok(sum===totalMinor,'POS refunds must equal credit note total');return {rows,totalMinor:sum,cashMinor:rows.filter(p=>p.kind==='Cash').reduce((s,p)=>s+p.amountMinor,0)};
}
export function planPOSClose(openingCashMinor,sales,refunds,countedCashMinor,movements=[],settlements=[]){
 ok(money(openingCashMinor)&&money(countedCashMinor)&&Array.isArray(sales)&&Array.isArray(refunds)&&Array.isArray(movements)&&Array.isArray(settlements),'Invalid POS cash close');
 const aggregate=new Map();let salesMinor=0,refundsMinor=0,cashSalesMinor=0,cashRefundsMinor=0;
 for(const [direction,rows] of [['sale',sales],['refund',refunds]])for(const p of rows){
  ok(typeof p.method==='string'&&money(p.amountMinor)&&p.amountMinor>0,'Invalid POS movement');
  if(!aggregate.has(p.method))aggregate.set(p.method,{method:p.method,salesMinor:0,refundsMinor:0});
  const r=aggregate.get(p.method);if(direction==='sale'){r.salesMinor+=p.amountMinor;salesMinor+=p.amountMinor;if(p.kind==='Cash')cashSalesMinor+=p.amountMinor;}
  else{r.refundsMinor+=p.amountMinor;refundsMinor+=p.amountMinor;if(p.kind==='Cash')cashRefundsMinor+=p.amountMinor;}
  ok(money(r.salesMinor)&&money(r.refundsMinor)&&money(salesMinor)&&money(refundsMinor),'POS close amount limit');
 }
 let cashInMinor=0,cashOutMinor=0;
 for(const m of movements){ok(m&&['In','Out'].includes(m.direction)&&money(m.amountMinor)&&m.amountMinor>0,'Invalid POS drawer movement');if(m.direction==='In')cashInMinor+=m.amountMinor;else cashOutMinor+=m.amountMinor;ok(money(cashInMinor)&&money(cashOutMinor),'POS drawer movement limit');}
 let collectionMinor=0,payoutMinor=0,cashCollectionMinor=0,cashPayoutMinor=0;
 for(const m of settlements){ok(m&&['Collect','Payout'].includes(m.direction)&&['Cash','Electronic'].includes(m.kind)&&money(m.amountMinor)&&m.amountMinor>0,'Invalid POS account settlement');
  if(!aggregate.has(m.method))aggregate.set(m.method,{method:m.method,salesMinor:0,refundsMinor:0});
  const row=aggregate.get(m.method),collect=m.direction==='Collect';const k=collect?'collectionMinor':'payoutMinor';row[k]=(row[k]??0)+m.amountMinor;
  if(collect){collectionMinor+=m.amountMinor;if(m.kind==='Cash')cashCollectionMinor+=m.amountMinor;}else{payoutMinor+=m.amountMinor;if(m.kind==='Cash')cashPayoutMinor+=m.amountMinor;}
  ok(money(collectionMinor)&&money(payoutMinor),'POS settlement limit');
 }
 const expectedCashMinor=openingCashMinor+cashSalesMinor-cashRefundsMinor+cashInMinor-cashOutMinor+cashCollectionMinor-cashPayoutMinor;
 ok(money(expectedCashMinor),'Insufficient accountable till cash');
 return {openingCashMinor,salesMinor,refundsMinor,netSalesMinor:salesMinor-refundsMinor,expectedCashMinor,countedCashMinor,differenceMinor:countedCashMinor-expectedCashMinor,...(movements.length?{cashInMinor,cashOutMinor}:{}),...(settlements.length?{collectionMinor,payoutMinor,cashCollectionMinor,cashPayoutMinor}:{}),methods:[...aggregate.values()].sort((a,b)=>a.method.localeCompare(b.method,'en'))};
}
