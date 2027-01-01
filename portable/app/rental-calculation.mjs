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
