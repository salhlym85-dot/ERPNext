import test from 'node:test';
import assert from 'node:assert/strict';
import {amountWords,invoiceTaxes} from '../src/invoice-presentation.mjs';
import {applyCompanyLetterhead} from '../src/company-letterhead.mjs';
import {emptyPrintProfile,validatePrintProfile} from '../app/commercial-print-data.mjs';

test('currency words use the posted grand total in halalas',()=>{
 assert.deepEqual(amountWords(38525),{ar:'ثلاثمائة وخمسة وثمانون ريالًا وخمس وعشرون هللة فقط',en:'THREE HUNDRED AND EIGHTY-FIVE RIYAL AND TWENTY-FIVE HALALA'});
 assert.equal(amountWords(100000000).en,'ONE MILLION RIYAL');
 assert.equal(amountWords(200000).ar,'ألفا ريال فقط');
 assert.throws(()=>amountWords(4.11));
});
test('invoice VAT display resolves exactly to posted totals',()=>{
 const doc={lines:[{netMinor:15500},{netMinor:18000}],taxMinor:5025,netMinor:33500};
 assert.deepEqual(invoiceTaxes(doc),[2325,2700]);
 for(let n=1;n<100;n++){
  const taxMinor=Math.round(n*.15);
  const amounts=invoiceTaxes({lines:Array(n).fill({netMinor:1}),taxMinor,netMinor:n});
  assert.equal(amounts.reduce((a,b)=>a+b,0),taxMinor);
 }
 assert.deepEqual(invoiceTaxes({taxInclusive:true,netMinor:11,taxMinor:1,lines:[{netMinor:6,amountMinor:6},{netMinor:5,amountMinor:6}]}),[0,1]);
});
test('center mark only appears on quotations and invoices, preserving orientation',()=>{
 const html='<html><head><style>@page{size:A4 landscape}</style></head><body>Test</body></html>';
 const profile={paperSize:'Letter',letterhead:{watermarkData:'data:image/png;base64,YQ=='}};
 for(const documentKind of ['Quotation','Sales Invoice','Purchase Invoice','Sales Order','Purchase Order','Sales Return','Journal','Report',undefined]){
  const result=applyCompanyLetterhead(html,profile,{documentKind});
  assert.equal(result.includes('class="next-sheet-watermark"'),['Quotation','Sales Invoice','Purchase Invoice'].includes(documentKind));
  assert.match(result,/size:Letter landscape/);
 }
});
test('older profiles work, partial IBANs and unrelated paper sizes are rejected',()=>{
 const p=emptyPrintProfile();
 validatePrintProfile(p);
 validatePrintProfile({...p,paperSize:'Letter',bankName:'Sample bank'});
 assert.throws(()=>validatePrintProfile({...p,iban:'SA0310'}));
 assert.throws(()=>validatePrintProfile({...p,paperSize:'A3'}));
});
