import test from 'node:test';import assert from 'node:assert/strict';import {planPaymentReversal} from '../src/payment-reversal-plan.mjs';
const date='2027-01-01',account='1101 - AR',cash='1105 - Bank',target=(initialMinor,currentMinor)=>({sealed:1,date,account,initialMinor,currentMinor});
test('exact opposite entries for allocated payment, refund, advance and zero-GL allocation, with dependent settlement caps',()=>{
 const receive={id:'P',date,kind:'Allocated Payment',amountMinor:500,gl:[{account:cash,debit:500,credit:0},{account,debit:0,credit:500}],pleRows:[{invoice:'I1',account,amountMinor:-200},{invoice:'I2',account,amountMinor:-300}]};
 const r=planPaymentReversal(receive,date,key=>key==='I1'?target(1000,800):target(500,200));assert.deepEqual(r.gl,[{account:cash,debit:0,credit:500},{account,debit:500,credit:0}]);assert.deepEqual(r.pleRows.map(x=>x.amountMinor),[200,300]);
 const allocation={...receive,kind:'Credit Allocation',amountMinor:200,gl:[],pleRows:[{invoice:'CN',account,amountMinor:200},{invoice:'I1',account,amountMinor:-200}]};const x=planPaymentReversal(allocation,date,k=>k==='CN'?target(-500,-300):target(1000,800));assert.deepEqual(x.gl,[]);assert.deepEqual(x.pleRows.map(y=>y.amountMinor),[-200,200]);
 const advance={...receive,id:'ADV',kind:'Customer Advance',pleRows:[{invoice:'ADV',account,amountMinor:-500}]};assert.throws(()=>planPaymentReversal(advance,date,()=>target(-500,-100)),/dependent/);assert.equal(planPaymentReversal(advance,date,()=>target(-500,-500)).pleRows[0].amountMinor,500);
 const refund={...receive,kind:'Credit Refund',gl:[{account:cash,debit:0,credit:500},{account,debit:500,credit:0}],pleRows:[{invoice:'CN',account,amountMinor:500}]};assert.equal(planPaymentReversal(refund,date,()=>target(-500,0)).pleRows[0].amountMinor,-500);
 assert.throws(()=>planPaymentReversal(receive,'2026-12-31',()=>target(1000,100)),/source/);
});
