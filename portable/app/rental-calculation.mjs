// Explicit inclusive-day rental policy. Contract booking is not an invoice;
// actual dispatch and return determine earned service quantity. No VAT or
// inventory transaction is fabricated by an operational equipment event.
import {calculateReferenceInvoice} from '../src/exact-invoice-calculation.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString().slice(0,10)===v;
const money=v=>Number.isSafeInteger(v)&&v>0&&v<=1e12;
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
export function rentalDays(from,to){
 ok(date(from)&&date(to)&&from<=to,'Invalid rental date range');
 const days=(Date.parse(to)-Date.parse(from))/86400000+1;ok(Number.isSafeInteger(days)&&days<=730,'Rental period exceeds supported duration');return days;
}
export function dailyRentalAmount(from,to,rateMinor){
 ok(money(rateMinor),'Invalid daily rental rate');const days=rentalDays(from,to),amountMinor=days*rateMinor;ok(money(amountMinor),'Rental amount limit');return {days,rateMinor,amountMinor};
}
export const RENTAL_MEASURED_UNITS=Object.freeze(['hour','week','month','shift']);
// Contractual measured pricing deliberately does not infer a prorated month,
// a number of shifts, or an hour count from calendar dates.
export function measuredRentalAmount(from,to,rateMinor,billingUnit,quantity,wholeUnit=false){
 ok(money(rateMinor)&&RENTAL_MEASURED_UNITS.includes(billingUnit)&&typeof wholeUnit==='boolean','Invalid measured rental rate or unit');
 const days=rentalDays(from,to),unitPrice=String(Math.floor(rateMinor/100))+'.'+String(rateMinor%100).padStart(2,'0'),calculation=calculateReferenceInvoice({lines:[{quantity,unitPrice}],wholeUnit,taxRateBps:0,discount:'0',included:false});
 ok(money(calculation.netMinor),'Rental amount limit');return {days,rateMinor,billingUnit,quantity,amountMinor:calculation.netMinor};
}
export function validateRentalBooking(unit,from,to,contracts){
 ok(key(unit)&&Array.isArray(contracts),'Invalid rental unit');rentalDays(from,to);
 for(const c of contracts){
  if(c.unit!==unit||c.status==='Cancelled')continue;
  if(c.status==='Returned'){ok(date(c.dispatched)&&date(c.returned)&&c.dispatched<=c.returned,'Invalid rental return history');ok(to<c.dispatched||from>c.returned,'Equipment already occupied for date range');}
  else if(c.status==='Booked'||c.status==='Dispatched'){ok(date(c.from)&&date(c.to)&&c.from<=c.to,'Invalid rental booking history');ok(to<c.from||from>c.to,'Equipment already reserved for date range');}
  else throw Error('Unknown rental state');
 }
}
export function validateRentalDispatch(contract,day,contracts){
 ok(contract?.status==='Booked'&&date(day)&&day>=contract.from&&day<=contract.to,'Dispatch outside active booking');
 for(const c of contracts){
  if(c.id===contract.id||c.unit!==contract.unit||c.status==='Cancelled')continue;
  ok(c.status!=='Dispatched','Equipment remains dispatched on another contract');
  if(c.status==='Returned')ok(day>c.returned,'Equipment already occupied on dispatch date');
 }
 return day;
}
export function planRentalReturn(contract,day,usage=null){
 ok(contract?.status==='Dispatched'&&date(contract.dispatched)&&date(day)&&day>=contract.dispatched,'Invalid rental return');
 if(contract.billingUnit==='day'){ok(usage===null,'Unexpected measured rental quantity');const result=dailyRentalAmount(contract.dispatched,day,contract.rateMinor);return {...result,billingUnit:'day',quantity:String(result.days),returned:day,late:day>contract.to};}
 if(contract.billingUnit){ok(usage&&typeof usage.quantity==='string'&&typeof usage.wholeUnit==='boolean','Measured rental return requires actual billed quantity');return {...measuredRentalAmount(contract.dispatched,day,contract.rateMinor,contract.billingUnit,usage.quantity,usage.wholeUnit),returned:day,late:day>contract.to};}
 ok(usage===null,'Unexpected measured rental quantity');return {...dailyRentalAmount(contract.dispatched,day,contract.rateMinor),returned:day,late:day>contract.to};
}

// Billing periods are inclusive actual service dates and are separate from the
// invoice issuance date. Use fixed precision for measured quantities, never
// a JS float. An interim billing slice may be created only after service has
// elapsed; a final reconciliation never silently re-invoices earlier usage.
const SCALE=1000000n;
function quantityTicks(value){
 ok(typeof value==='string'&&/^\d{1,10}(?:\.\d{1,6})?$/.test(value),'Invalid rental billing quantity');
 const [whole,fraction='']=value.split('.'),n=BigInt(whole)*SCALE+BigInt(fraction.padEnd(6,'0'));ok(n<=1000000000n*SCALE,'Rental billing quantity limit');return n;
}
function quantityText(n){ok(n>=0n&&n<=1000000000n*SCALE,'Rental billing quantity limit');const rest=(n%SCALE).toString().padStart(6,'0').replace(/0+$/,'');return (n/SCALE).toString()+(rest?'.'+rest:'');}
function nextDay(d){return new Date(Date.parse(d)+86400000).toISOString().slice(0,10);}
function progressHistory(contract,history){
 ok(date(contract.dispatched)&&Array.isArray(history),'Invalid rental progress history');
 let from=contract.dispatched,ticks=0n,last=null;
 for(const entry of history){
  const sameDayFinal=contract.billingUnit&&contract.billingUnit!=='day'&&entry?.periodKind==='Final'&&last&&entry.from===last&&entry.to===last;ok(entry&&(entry.from===from||sameDayFinal)&&date(entry.to)&&entry.to>=entry.from,'Discontinuous rental billing period');
  const quantity=quantityTicks(entry.quantity);ok(quantity>0n,'Invalid billed rental quantity');
  if(!contract.billingUnit||contract.billingUnit==='day')ok(quantity===BigInt(rentalDays(from,entry.to))*SCALE,'Invalid billed daily duration');
  ok(entry.billingUnit===(contract.billingUnit??'day'),'Rental billing unit mismatch');ticks+=quantity;quantityText(ticks);last=entry.to;from=nextDay(entry.to);
 }
 return {from,ticks,last};
}
export function planRentalInterim(contract,history,{through,actualQuantity=null,asOf,wholeUnit=false}){
 ok(contract?.status==='Dispatched'&&date(through)&&date(asOf)&&through<=asOf,'Rental interim service not yet elapsed or unavailable');
 const previous=progressHistory(contract,history),from=previous.from;ok(through>=from,'Rental service period already billed');
 rentalDays(contract.dispatched,through);
 const measured=contract.billingUnit&&contract.billingUnit!=='day';
 ok(measured?typeof actualQuantity==='string':actualQuantity===null,'Measured quantity required only for measured rental');
 const result=measured?measuredRentalAmount(from,through,contract.rateMinor,contract.billingUnit,actualQuantity,wholeUnit):dailyRentalAmount(from,through,contract.rateMinor);
 const quantity=measured?quantityText(quantityTicks(actualQuantity)):String(result.days);
 return {...result,from,to:through,billingUnit:contract.billingUnit??'day',quantity};
}
export function planRentalFinalBalance(contract,history,{wholeUnit=false,creditedQuantity='0'}={}){
 ok(contract?.status==='Returned'&&contract.actual&&date(contract.returned),'Rental return evidence required');
 const previous=progressHistory(contract,history),actual=contract.actual,billingUnit=contract.billingUnit??'day',total=quantityTicks(billingUnit==='day'?String(actual.days):actual.quantity);
 const credited=quantityTicks(creditedQuantity),grossBalance=total-previous.ticks;
 ok(credited<=previous.ticks,'Invalid credited rental quantity');
 // Quantity credits correct excess billed usage; never silently convert them
 // into a new period or re-invoice a returned quantity.
 const balance=grossBalance+credited;
 if(balance<0n)return {status:'CorrectionRequired',billingUnit,actualQuantity:quantityText(total),billedQuantity:quantityText(previous.ticks-credited),excessQuantity:quantityText(-balance)};
 if(balance===0n)return {status:'FullyBilled',billingUnit,actualQuantity:quantityText(total),billedQuantity:quantityText(previous.ticks-credited),quantity:'0',amountMinor:0};
 if(credited>0n)return {status:'CorrectionRequired',billingUnit,actualQuantity:quantityText(total),billedQuantity:quantityText(previous.ticks-credited),unbilledQuantity:quantityText(balance)};
 const from=billingUnit!=='day'&&previous.last===contract.returned?contract.returned:previous.from;
 if(from>contract.returned)return {status:'CorrectionRequired',billingUnit,actualQuantity:quantityText(total),billedQuantity:quantityText(previous.ticks-credited),unbilledQuantity:quantityText(balance)};
 const quantity=quantityText(balance),result=billingUnit==='day'?dailyRentalAmount(from,contract.returned,contract.rateMinor):measuredRentalAmount(from,contract.returned,contract.rateMinor,billingUnit,quantity,wholeUnit);
 if(billingUnit==='day')ok(String(result.days)===quantity,'Rental daily balance mismatch');
 return {...result,status:'Remaining',billingUnit,from,to:contract.returned,quantity,actualQuantity:quantityText(total),billedQuantity:quantityText(previous.ticks)};
}
