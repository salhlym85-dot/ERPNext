import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {openNativeFinancialRead} from '../src/native-financial-read.mjs';
const full=JSON.parse(readFileSync(new URL('./native-financial-reference.json',import.meta.url)));
const {expected,...source}=full;const model=openNativeFinancialRead(source,source.tenant);
test('native general ledger: exact 23 rows and native order',()=>assert.deepEqual(model.generalLedger(),expected.generalLedger));
test('native gross trial balance: exact account order and amounts',()=>assert.deepEqual(model.trialBalance(),expected.trialBalance));
const sorted=rows=>[...rows].sort((a,b)=>a.id.localeCompare(b.id));
for(const typ of ['Receivable','Payable'])test('native '+typ+' including partial payment',()=>assert.deepEqual(sorted(model.balances(typ)),sorted(expected.balances[typ])));
test('native stock ledger exact movement and valuation rows',()=>assert.deepEqual(model.stockLedger(),expected.stockLedger));
test('native stock balance exact 7 units SAR350',()=>assert.deepEqual(model.stockBalance(),expected.stockBalance));
test('native discount/VAT totals and line detail unaltered',()=>{for(const d of source.documents)assert.deepEqual(model.document(d.type,d.id),d)});
test('tenant mismatch rejected',()=>assert.throws(()=>openNativeFinancialRead(source,'wrong'),/Tenant/));
for(const [name,change] of [
 ['tax tampering',x=>{x.documents.find(d=>d.taxMinor>0).taxMinor++}],
 ['unbalanced GL',x=>{x.ledger[0].debit++}],
 ['allocation tampering',x=>{x.paymentLedger.find(r=>r.type==='Payment Entry').amountMinor--}],
 ['stock value discontinuity',x=>{x.stock[1].valueMinor++}],
 ['stock direction wrong',x=>{x.stock[1].quantity=3}],
 ['missing stock move',x=>{x.stock.pop()}],
 ['missing payment',x=>{x.paymentLedger=x.paymentLedger.filter(r=>r.type!=='Payment Entry')}]
])test('reject '+name,()=>{const bad=structuredClone(source);change(bad);assert.throws(()=>openNativeFinancialRead(bad,bad.tenant));});
