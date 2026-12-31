import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderReferencePrintPreview} from '../src/reference-print-preview.mjs';
const docs=JSON.parse(readFileSync(new URL('./native-print-data.json',import.meta.url)));
const auth={tenant:'reference-synthetic',capabilities:['print:preview']};
for(const d of docs)test('render verified native fields '+d.id,()=>{
 const h=renderReferencePrintPreview(d,auth);
 assert.ok(h.includes(d.id)&&h.includes('TEST PREVIEW')&&h.includes('SAR '+(d.totalMinor/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})));
});
test('unauthorized tenant and missing capability rejected',()=>{assert.throws(()=>renderReferencePrintPreview(docs[0],{...auth,tenant:'wrong'}));assert.throws(()=>renderReferencePrintPreview(docs[0],{...auth,capabilities:[]}));});
test('invalid subtotal and tax/total refused',()=>{for(const key of ['subtotalMinor','netMinor','taxMinor','totalMinor']){const bad=structuredClone(docs[0]);bad[key]++;assert.throws(()=>renderReferencePrintPreview(bad,auth));}});
test('untrusted HTML escaped rather than executed',()=>{const d=structuredClone(docs[0]);d.party='<img src=x onerror=alert(1)>';d.lines[0].name='<script>alert(1)</script>';const html=renderReferencePrintPreview(d,auth);assert.ok(html.includes('&lt;script&gt;'));assert.ok(!html.includes('<script>')&&!html.includes('<img src=x'));});

test('tax-inclusive preview preserves gross, net and VAT independently',()=>{
 const d={tenant:'synthetic',type:'Sales Invoice',currency:'SAR',company:'Synthetic',id:'inclusive',party:'Synthetic buyer',date:'2026-12-31',taxInclusive:true,subtotalMinor:11500,discountMinor:0,netMinor:10000,taxMinor:1500,totalMinor:11500,lines:[{code:'SERVICE',name:'Service',uom:'Nos',qty:'1',unitMinor:11500,amountMinor:11500,netMinor:10000}]};
 const auth={tenant:'synthetic',capabilities:['print:preview']};
 const html=renderReferencePrintPreview(d,auth);assert.match(html,/Subtotal incl\. VAT/);assert.match(html,/Rate incl\. VAT/);assert.match(html,/SAR 115\.00/);assert.throws(()=>renderReferencePrintPreview({...d,taxInclusive:false},auth),/Print total mismatch/);
});

import {renderReferenceAllocationVoucher} from '../src/reference-print-preview.mjs';
const multi={tenant:auth.tenant,id:'RC-1',date:'2026-12-31',company:'Company',party:'<img src=x>',kind:'Allocated Payment',direction:'Receive',currency:'SAR',account:'1105 - Bank',amountMinor:1500,allocations:[{invoice:'SI-1',amountMinor:1000},{invoice:'SI-2',amountMinor:500}]};
test('multi-allocation voucher preserves every reference and posted amount, rejects tamper and foreign tenant',()=>{
 const html=renderReferenceAllocationVoucher(multi,auth);assert.match(html,/Receipt Voucher/);assert.match(html,/1105 - Bank/);assert.match(html,/SI-1/);assert.match(html,/SI-2/);assert.match(html,/SAR 15\.00/);assert.match(html,/SAR 10\.00/);assert.match(html,/SAR 5\.00/);assert.doesNotMatch(html,/<img src=x>/);
 assert.throws(()=>renderReferenceAllocationVoucher({...multi,amountMinor:1501},auth),/total mismatch/);
 assert.throws(()=>renderReferenceAllocationVoucher({...multi,allocations:[multi.allocations[0],multi.allocations[0]]},auth),/Invalid allocation row/);
 assert.throws(()=>renderReferenceAllocationVoucher(multi,{...auth,tenant:'foreign'}),/access denied/);
});
test('credit settlement clearly non-cash, preserves original credit and never renders a receipt',()=>{
 const {account,...base}=multi,d={...base,kind:'Credit Allocation',credit:'CN-1'};
 const html=renderReferenceAllocationVoucher(d,auth);assert.match(html,/CN-1/);assert.match(html,/NON-CASH ALLOCATION/);assert.doesNotMatch(html,/Receipt Voucher|Payment Voucher/);
 assert.throws(()=>renderReferenceAllocationVoucher({...d,account},auth),/cannot include payment/);
});
