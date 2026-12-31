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
