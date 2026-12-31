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
