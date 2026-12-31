import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {calculateReferenceInvoice,calculateReferenceReturn} from '../src/exact-invoice-calculation.mjs';
const native=JSON.parse(readFileSync(new URL('./native-multiline-return-reference.json',import.meta.url)));
const original=JSON.parse(readFileSync(new URL('./native-multiline-posted-reference.json',import.meta.url)));
const minor=x=>Math.round(Number(x)*100);
for(const note of native.notes)test('native submitted return monetary amounts '+note.label,()=>{
 const c=original.cases.find(r=>r.id===note.original);assert.ok(c);
 const lines=note.adjustments.map(([index,qty])=>({quantity:String(qty),unitPrice:String(c.input.lines[index][2]),wholeUnit:c.input.lines[index][0]!=='SERVICE'}));
 const r=calculateReferenceReturn({lines,wholeUnit:false,taxRateBps:1500,discount:String(c.input.discount),included:c.input.included});
 assert.deepEqual([r.netMinor,r.taxMinor,r.totalMinor,r.discountMinor],[minor(-note.net),minor(-note.tax),minor(-note.total),minor(Math.abs(note.discount))]);
 assert.deepEqual(r.lines,note.items.map(i=>({amountMinor:minor(-i.amount),netMinor:minor(-i.net_amount),netRateMinor:minor(i.net_rate),unitMinor:minor(i.rate)})));
});
test('signed legacy rounding differs at negative monetary half-cent only; unit rate does not become negative',()=>{
 const input={lines:[{quantity:'0.5',unitPrice:'33.37'}],wholeUnit:false,taxRateBps:1500,discount:'0',included:false};
 assert.equal(calculateReferenceInvoice(input).subtotalMinor,1669);assert.equal(calculateReferenceReturn(input).subtotalMinor,1668);
 assert.equal(calculateReferenceReturn(input).lines[0].netRateMinor,3336);
});
