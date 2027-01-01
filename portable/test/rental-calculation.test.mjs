import test from 'node:test';
import assert from 'node:assert/strict';
import {rentalDays,dailyRentalAmount,validateRentalBooking,validateRentalDispatch,planRentalReturn} from '../app/rental-calculation.mjs';
const booked={id:'R1',unit:'EQ1',from:'2026-12-01',to:'2026-12-10',rateMinor:25000,status:'Booked'};
test('inclusive daily rental, exact rate and actual duration, no unearned invoice',()=>{
 assert.equal(rentalDays('2028-02-28','2028-03-01'),3);assert.deepEqual(dailyRentalAmount('2026-12-01','2026-12-03',25000),{days:3,rateMinor:25000,amountMinor:75000});
 const late=planRentalReturn({...booked,status:'Dispatched',dispatched:'2026-12-03'},'2026-12-12');assert.equal(late.days,10);assert.equal(late.amountMinor,250000);assert.equal(late.late,true);
 assert.throws(()=>planRentalReturn(booked,'2026-12-03'),/Invalid rental return/);assert.throws(()=>dailyRentalAmount('2026-12-01','2026-12-03',1e12),/amount limit/);
});
test('overlapping bookings denied, returned units release future slot, overdue outstanding dispatch is blocked',()=>{
 assert.throws(()=>validateRentalBooking('EQ1','2026-12-10','2026-12-12',[booked]),/reserved/);
 validateRentalBooking('EQ1','2026-12-11','2026-12-12',[booked]);
 validateRentalBooking('EQ1','2026-12-05','2026-12-12',[{...booked,status:'Returned',dispatched:'2026-12-01',returned:'2026-12-04'}]);
 const next={...booked,id:'R2',from:'2026-12-11',to:'2026-12-12'};
 assert.throws(()=>validateRentalDispatch(next,'2026-12-11',[{...booked,status:'Dispatched',dispatched:'2026-12-01'}]),/remains dispatched/);
 assert.throws(()=>validateRentalDispatch(next,'2026-12-11',[{...booked,status:'Returned',dispatched:'2026-12-01',returned:'2026-12-11'}]),/occupied/);
 assert.equal(validateRentalDispatch(next,'2026-12-12',[{...booked,status:'Returned',dispatched:'2026-12-01',returned:'2026-12-11'}]),'2026-12-12');
});

import {planRentalInterim,planRentalFinalBalance} from '../app/rental-calculation.mjs';
test('actual daily progress crosses fiscal year without overlap and final bills only remaining days',()=>{
 const c={...booked,status:'Dispatched',dispatched:'2026-12-28',rateMinor:12345};
 const first=planRentalInterim(c,[],{through:'2026-12-31',asOf:'2027-01-01'});assert.equal(first.quantity,'4');assert.equal(first.amountMinor,49380);
 assert.throws(()=>planRentalInterim(c,[first],{through:'2026-12-31',asOf:'2027-01-01'}),/already billed/);
 assert.throws(()=>planRentalInterim(c,[first],{through:'2027-01-02',asOf:'2027-01-01'}),/not yet elapsed/);
 const returned={...c,status:'Returned',returned:'2027-01-03',actual:planRentalReturn(c,'2027-01-03')},final=planRentalFinalBalance(returned,[first]);
 assert.equal(final.quantity,'3');assert.equal(final.amountMinor,37035);assert.equal(final.from,'2027-01-01');
 assert.equal(planRentalFinalBalance(returned,[first,final]).status,'FullyBilled');
 const earlier={...c,status:'Returned',returned:'2026-12-30',actual:planRentalReturn(c,'2026-12-30')};assert.equal(planRentalFinalBalance(earlier,[first]).excessQuantity,'1');
});
test('measured interim quantities are exact and only actual unbilled usage remains',()=>{
 const c={...booked,status:'Dispatched',dispatched:'2026-12-28',billingUnit:'hour',rateMinor:12345};
 const first=planRentalInterim(c,[],{through:'2026-12-29',asOf:'2026-12-30',actualQuantity:'1.234567'}),second=planRentalInterim(c,[first],{through:'2026-12-30',asOf:'2026-12-30',actualQuantity:'2.000001'});
 assert.equal(second.from,'2026-12-30');assert.throws(()=>planRentalInterim(c,[],{through:'2026-12-30',asOf:'2026-12-30'}),/Measured quantity/);
 const r={...c,status:'Returned',returned:'2026-12-31',actual:planRentalReturn(c,'2026-12-31',{quantity:'4.234568',wholeUnit:false})},final=planRentalFinalBalance(r,[first,second]);
 assert.equal(final.quantity,'1');assert.equal(final.billedQuantity,'3.234568');assert.equal(final.amountMinor,12345);
 const short={...r,actual:planRentalReturn(c,'2026-12-31',{quantity:'2.9',wholeUnit:false})};assert.deepEqual(planRentalFinalBalance(short,[first,second]),{status:'CorrectionRequired',billingUnit:'hour',actualQuantity:'2.9',billedQuantity:'3.234568',excessQuantity:'0.334568'});
 assert.throws(()=>planRentalInterim(c,[{...first,from:'2026-12-29'}],{through:'2026-12-30',asOf:'2026-12-30',actualQuantity:'1'}),/Discontinuous/);
});
test('a measured contract may bill additional actual usage on its return day without billing any quantity twice',()=>{
 const c={...booked,billingUnit:'hour',status:'Dispatched',dispatched:'2026-12-28',rateMinor:12345};
 const first=planRentalInterim(c,[],{through:'2026-12-30',asOf:'2026-12-30',actualQuantity:'1.5'});
 const returned={...c,status:'Returned',returned:'2026-12-30',actual:planRentalReturn(c,'2026-12-30',{quantity:'2.5',wholeUnit:false})},final=planRentalFinalBalance(returned,[first]);
 assert.equal(final.from,'2026-12-30');assert.equal(final.to,'2026-12-30');assert.equal(final.quantity,'1');assert.equal(planRentalFinalBalance(returned,[first,{...final,periodKind:'Final'}]).status,'FullyBilled');
});
