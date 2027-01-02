// Bounded phase-4 native differential kernel: SAR invoices and note magnitudes,
// a single On Net Total tax rate, 2-decimal currency, quantity up to six
// decimal places, native legacy rounding. It does NOT submit invoices.
const guard=(ok,msg)=>{if(!ok)throw new Error(msg);};
const LIMIT=1000000000000n;
const POW8=100000000n;
function parseDecimal(value,precision,label){
 guard(typeof value==="string"&&/^\d{1,10}(?:\.\d{1,6})?$/.test(value),"Invalid "+label);
 const [whole,fraction=""]=value.split(".");
 guard(fraction.length<=precision,"Unsupported precision for "+label);
 return {n:BigInt(whole+fraction),d:10n**BigInt(fraction.length)};
}
function minorStr(value,label){const v=parseDecimal(value,2,label);return (v.n*100n)/v.d;}
function roundedHalfEven(n,d){const q=n/d,r=n%d;return r*2n>d||(r*2n===d&&q%2n===1n)?q+1n:q;}
// Frappe legacy rounded(): scaled amount pre-rounded to 8 decimals, followed
// by upward ties for positive values at nonzero currency precision.
function roundLegacy(n,d,negativeAmounts=false){
 guard(n>=0n&&d>0n,"Invalid rounded fraction");
 const micro=roundedHalfEven(n*POW8,d);
 // Native legacy rounding adds one to the signed floor at a half tie.
 // Thus a negative amount such as -16.685 becomes -16.68, not -16.69.
 return (micro+POW8/2n-(negativeAmounts?1n:0n))/POW8;
}
function safe(n){guard(n>=0n&&n<=LIMIT,"Amount outside supported range");return Number(n);}
export function calculateReferenceInvoice(input){return calculateReferenceDocument(input,false);}
// Return quantities and money are passed as magnitudes. Signed native
// rounding is applied to monetary amounts; the unit rate stays positive.
export function calculateReferenceReturn(input){return calculateReferenceDocument(input,true);}
function calculateReferenceDocument({lines,wholeUnit,taxRateBps,discount,included,allowInclusiveRounding=false},negativeAmounts){
 guard(Array.isArray(lines)&&lines.length>0&&lines.length<=500&&typeof wholeUnit==="boolean"&&typeof included==="boolean","Invalid invoice shape");
 guard(Number.isSafeInteger(taxRateBps)&&taxRateBps>=0&&taxRateBps<=10000,"Invalid configured tax rate");
 const bp=BigInt(taxRateBps),denom=10000n+bp;
 const parsed=lines.map(row=>{
  guard(row&&typeof row==="object"&&!Array.isArray(row),"Invalid invoice line");
  guard(row.wholeUnit===undefined||typeof row.wholeUnit==="boolean","Invalid line quantity policy");
  const q=parseDecimal(row.quantity,6,"quantity"),rate=minorStr(row.unitPrice,"price");
  guard(q.n>0n&&q.n<=1000000000n*q.d&&rate<=LIMIT,"Invalid line quantity or price");
  guard(!(wholeUnit||row.wholeUnit)||q.n%q.d===0n,"Quantity cannot be a fraction for whole unit");
  const gross=roundLegacy(q.n*rate,q.d,negativeAmounts);
  return {q,rate,gross};
 });
 const subtotal=parsed.reduce((n,r)=>n+r.gross,0n);safe(subtotal);
 const discountMinor=minorStr(discount,"discount");
 guard(!(included&&discountMinor!==0n),"Tax-inclusive discount requires separate native contract");
 let previous=0n,running=0n;
 const originalNet=parsed.map(row=>{
  running+=row.gross;
  const cumulative=included?roundLegacy(running*10000n,denom,negativeAmounts):running;
  const value=cumulative-previous;previous=cumulative;return value;
 });
 const originalTotal=originalNet.reduce((n,v)=>n+v,0n);
 guard(discountMinor<=originalTotal,"Discount exceeds net");
 const target=originalTotal-discountMinor;
 let runningOriginal=0n,distributed=0n;
 const output=parsed.map((r,i)=>{
  runningOriginal+=originalNet[i];
  const cumulative=originalTotal>0n?roundLegacy(runningOriginal*target,originalTotal,negativeAmounts):0n;
  const net=cumulative-distributed;distributed=cumulative;
  const netRate=roundLegacy(net*r.q.d,r.q.n);
  return {amountMinor:safe(r.gross),netMinor:safe(net),netRateMinor:safe(netRate),unitMinor:safe(r.rate)};
 });
 if(allowInclusiveRounding){
  // Only documents already posted with a separate rounding account, and their
  // returns, are still calculated this way (ERPNext's own treatment).
  const tax=roundLegacy(target*bp,10000n,negativeAmounts),grand=target+tax,difference=included?subtotal-grand:0n;
  guard(difference>=-5n&&difference<=5n,"Inclusive rounding adjustment requires native contract");
  return {subtotalMinor:safe(subtotal),discountMinor:safe(discountMinor),netMinor:safe(target),taxMinor:safe(tax),totalMinor:safe(grand+difference),...(difference?{roundingMinor:Number(difference)}:{}),lines:output};
 }
 // The agreed tax-inclusive price is never changed. Where net plus rounded tax
 // misses it by one halala, that halala belongs to the tax (owner's decision;
 // native ERPNext posts it to a separate rounding account).
 const tax=included?subtotal-target:roundLegacy(target*bp,10000n,negativeAmounts),grand=target+tax;
 return {subtotalMinor:safe(subtotal),discountMinor:safe(discountMinor),netMinor:safe(target),taxMinor:safe(tax),totalMinor:safe(grand),lines:output};
}
