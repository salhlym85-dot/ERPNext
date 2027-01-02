import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reportValue} from '../app/web/reports-screen.mjs';

test('report amounts gain separators without changing a digit; other text is left alone',()=>{
 const text=v=>reportValue(v)?.text??null;
 assert.equal(text('5999.97'),'5,999.97');
 assert.equal(text('-455.00'),'-455.00');
 assert.equal(text('-1234567.05'),'-1,234,567.05');
 assert.equal(text('SAR 1200.00'),'SAR 1,200.00');
 assert.equal(text('1200.00 SAR'),'1,200.00 SAR');
 assert.equal(text('0.05'),'0.05');
 // Codes, dates, counts and document numbers are not amounts.
 for(const v of ['4101','2027-01-02','SI-2027-000001','—','','12 سجل',null,undefined])assert.equal(text(v),null);
 // Quantities keep their own precision and do not trigger the currency note.
 assert.deepEqual(reportValue('1500.125'),{text:'1500.125',money:false});
 assert.equal(reportValue('12.50%').money,false);
});

test('the invoice form previews totals with the module that posts them',()=>{
 const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
 assert.match(read('../app/build.mjs'),/src\/exact-invoice-calculation\.mjs/);
 assert.match(read('../app/worker.mjs'),/exact-invoice-calculation\\\.mjs/);
 assert.match(read('../app/web/workspace.js'),/calculateInvoice=c\.calculateReferenceInvoice/);
 // The browser receives this single file, so it must stay free of imports.
 assert.doesNotMatch(read('../src/exact-invoice-calculation.mjs'),/^\s*import\s/m);
});
