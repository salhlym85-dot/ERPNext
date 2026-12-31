import test from 'node:test';
import assert from 'node:assert/strict';
import {minorPrice,planPOSTenders,planPOSRefund,planPOSClose} from '../app/pos-calculation.mjs';
const methods=[{method:'CASH',kind:'Cash',account:'1102'},{method:'MADA',kind:'Electronic',account:'1105'},{method:'VISA',kind:'Electronic',account:'1106'}];
test('POS exact mixed tender, change and no false overpay receipt',()=>{
 const p=planPOSTenders(methods,[{method:'CASH',amountMinor:3000,tenderedMinor:5000},{method:'MADA',amountMinor:8500,tenderedMinor:8500}],11500);
 assert.equal(p.changeMinor,2000);assert.equal(p.cashMinor,3000);assert.equal(p.totalMinor,11500);assert.equal(minorPrice(12345),'123.45');
 assert.throws(()=>planPOSTenders(methods,[{method:'CASH',amountMinor:3000,tenderedMinor:5000}],11500),/equal invoice/);
 assert.throws(()=>planPOSTenders(methods,[{method:'MADA',amountMinor:11500,tenderedMinor:12000}],11500),/tendered/);
 assert.throws(()=>planPOSTenders(methods,[{method:'CASH',amountMinor:3000,tenderedMinor:3000},{method:'CASH',amountMinor:8500,tenderedMinor:8500}],11500),/duplicate/);
});
test('POS refund capped per original tender and closure tracks cash only',()=>{
 const original=[{method:'CASH',amountMinor:3000},{method:'MADA',amountMinor:8500}],prior=new Map([['CASH',1000]]);
 const refund=planPOSRefund(methods,[{method:'CASH',amountMinor:2000},{method:'MADA',amountMinor:3750}],5750,original,prior);assert.equal(refund.cashMinor,2000);
 assert.throws(()=>planPOSRefund(methods,[{method:'CASH',amountMinor:3000}],3000,original,prior),/original tender/);
 assert.throws(()=>planPOSRefund(methods,[{method:'VISA',amountMinor:1000}],1000,original,prior),/original tender/);
 const close=planPOSClose(10000,[{method:'CASH',kind:'Cash',amountMinor:3000},{method:'MADA',kind:'Electronic',amountMinor:8500}],refund.rows,10900);
 assert.equal(close.expectedCashMinor,11000);assert.equal(close.differenceMinor,-100);assert.equal(close.netSalesMinor,5750);
});
