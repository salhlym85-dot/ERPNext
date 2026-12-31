import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {calculateReferenceInvoice} from '../src/exact-invoice-calculation.mjs';
const fixture=JSON.parse(readFileSync(new URL('./native-calculation-draft-reference.json',import.meta.url)));
const native=JSON.parse(readFileSync(new URL('./native-print-data.json',import.meta.url)));
const minor=v=>Math.round(Number(v)*100);
for(const r of fixture)test('native draft calculation '+r.input.label,()=>{
 const f=r.input;
 const command={lines:f.lines.map(([quantity,unitPrice])=>({quantity,unitPrice})),wholeUnit:f.uom==='Nos',taxRateBps:1500,discount:String(f.discount),included:f.included};
 if(r.error){assert.throws(()=>calculateReferenceInvoice(command),/whole unit/);return;}
 const actual=calculateReferenceInvoice(command);
 assert.equal(actual.subtotalMinor,minor(r.total));assert.equal(actual.netMinor,minor(r.net_total));assert.equal(actual.taxMinor,minor(r.tax));assert.equal(actual.totalMinor,minor(r.grand));
 assert.deepEqual(actual.lines,r.items.map(i=>({amountMinor:minor(i.amount),netMinor:minor(i.net_amount),netRateMinor:minor(i.net_rate),unitMinor:minor(i.rate)})));
});
for(const d of native)test('native posted amount parity '+d.id,()=>{
 const command={lines:d.lines.map(i=>({quantity:i.qty,unitPrice:(i.unitMinor/100).toFixed(2)})),wholeUnit:true,taxRateBps:d.taxMinor?1500:0,discount:(d.discountMinor/100).toFixed(2),included:false};
 const result=calculateReferenceInvoice(command);
 assert.equal(result.subtotalMinor,d.subtotalMinor);assert.equal(result.netMinor,d.netMinor);assert.equal(result.taxMinor,d.taxMinor);assert.equal(result.totalMinor,d.totalMinor);
});
test('reject untrusted non-exact numeric quantity',()=>assert.throws(()=>calculateReferenceInvoice({lines:[{quantity:2.5,unitPrice:'1'}],wholeUnit:false,taxRateBps:1500,discount:'0',included:false})));
test('reject over-discount and unsupported inclusive discount',()=>{for(const included of [false,true])assert.throws(()=>calculateReferenceInvoice({lines:[{quantity:'1',unitPrice:'1'}],wholeUnit:true,taxRateBps:1500,discount:'2',included}));});
test('configured zero tax works, no unconditional hardcoded 15 percent',()=>assert.equal(calculateReferenceInvoice({lines:[{quantity:'1.25',unitPrice:'10.00'}],wholeUnit:false,taxRateBps:0,discount:'0',included:false}).totalMinor,1250));
