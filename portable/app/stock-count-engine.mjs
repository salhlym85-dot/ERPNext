// Immutable quantity-count plan. No rate-only revaluation and no replacement
// of FIFO layers: only observed positive/negative quantity differences post.
const ok=(v,m)=>{if(!v)throw Error(m);};
const code=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(s);
const qty=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e9;
const money=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e12;
const iso=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const allKeys=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&Object.keys(v).every(x=>k.includes(x));
const key=l=>l.item+'\0'+l.warehouse;
export function planStockCount(date,lines,getBalance){
 ok(iso(date)&&Array.isArray(lines)&&lines.length>0&&lines.length<=100,'Invalid stock count');
 const seen=new Set(),planned=[],receiptLines=[],issueLines=[];
 for(const l of lines){
  ok(allKeys(l,['item','warehouse','expectedSeq','expectedQuantity','countedQuantity','receiptRateMinor'])&&code(l.item)&&code(l.warehouse)&&qty(l.expectedSeq)&&qty(l.expectedQuantity)&&qty(l.countedQuantity),'Invalid count line');
  ok(!seen.has(key(l)),'Duplicate count item and warehouse');seen.add(key(l));
  const b=getBalance(l.item,l.warehouse);
  ok(b&&qty(b.seq)&&qty(b.quantity)&&money(b.valueMinor)&&(b.date===null||iso(b.date)),'Invalid authoritative count balance');
  ok(b.seq===l.expectedSeq&&b.quantity===l.expectedQuantity,'Stock count changed; refresh before posting');
  ok(b.date===null||date>=b.date,'Backdated stock count');
  const difference=l.countedQuantity-b.quantity;
  if(difference>0){
   ok(money(l.receiptRateMinor)&&l.receiptRateMinor>0&&money(difference*l.receiptRateMinor),'Positive count requires explicit valuation');
   receiptLines.push({item:l.item,warehouse:l.warehouse,quantity:String(difference),rateMinor:l.receiptRateMinor});
  }else{
   ok(l.receiptRateMinor===null,'Count does not support rate-only or issue valuation');
   if(difference<0)issueLines.push({item:l.item,warehouse:l.warehouse,quantity:String(-difference)});
  }
  planned.push({...l,difference,beforeValueMinor:b.valueMinor});
 }
 return {planned,receiptLines,issueLines};
}
export function finishStockCount(plan,receipt,issue){
 const byKey=new Map();for(const [doc,expected] of [[receipt,plan.receiptLines],[issue,plan.issueLines]]){
  ok(expected.length===0?doc===null:doc&&typeof doc.id==='string'&&Array.isArray(doc.stocks)&&doc.stocks.length===expected.length,'Invalid count adjustment document');
  if(!doc)continue;
  for(let i=0;i<expected.length;i++){
   const l=doc.stocks[i],e=expected[i];ok(l.item===e.item&&l.warehouse===e.warehouse&&!byKey.has(key(l)),'Invalid count adjustment stock row');
   byKey.set(key(l),{...l,doc:doc.id});
  }
 }
 const result=plan.planned.map(l=>{
  const m=byKey.get(key(l));if(l.difference===0){ok(!m,'Unexpected count adjustment');return {...l,afterSeq:l.expectedSeq,afterValueMinor:l.beforeValueMinor,adjustmentValueMinor:0,adjustmentDoc:null};}
  ok(m&&m.seq===l.expectedSeq+1&&m.quantity===l.difference&&m.balanceQty===l.countedQuantity&&m.balanceValueMinor===l.beforeValueMinor+m.valueDiffMinor&&money(m.balanceValueMinor),'Count adjustment mismatch');
  ok(l.difference<0?m.valueDiffMinor<0:m.valueDiffMinor===l.difference*l.receiptRateMinor,'Count adjustment valuation mismatch');
  return {...l,afterSeq:m.seq,afterValueMinor:m.balanceValueMinor,adjustmentValueMinor:m.valueDiffMinor,adjustmentDoc:m.doc};
 });
 return {lines:result,receiptDoc:receipt?.id??null,issueDoc:issue?.id??null};
}
