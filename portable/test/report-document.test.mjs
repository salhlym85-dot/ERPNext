import test from 'node:test';import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveWorkspaceSettings,readWorkspaceSettings,saveParty,saveItem,issueInvoice,issueWorkspacePriceNote} from '../app/workspace.mjs';
import {emptyPrintProfile} from '../app/commercial-print-data.mjs';
import {reportDocument} from '../app/report-document.mjs';
import {unifiedReport} from '../app/report-preview.mjs';
const a={tenant:'WS-00000000-0000-4000-8000-000000000007',login:'owner',role:'owner'},date='2026-12-31',from='2026-01-01';
const q=id=>({id,from,to:date,query:'',selector:'',item:'',month:'',status:'All',page:1});
function setup(){const db=nodeStore();initializeWorkspace(db);saveCompany(db,a,{name:'Example',legalName:'Actual Legal Company',vat:'300000000000003',city:'Khobar',openFrom:from,openTo:date,taxRateBps:1500});return db;}
test('report document decorates authoritative HTML with tenant identity, exact filters, orientation and pagination without changing native rows',()=>{
 const db=setup();try{
  const p=readWorkspaceSettings(db,a).company,logo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jL1sAAAAASUVORK5CYII=';
  const original='<!doctype html><html><head><style>body{color:black}</style></head><body><h1>Actual report</h1><table><thead><tr><th>Account</th><th>Amount</th></tr></thead><tbody><tr><td>1000</td><td>125.50</td></tr></tbody></table></body></html>';
  const empty=reportDocument(db,a,original,false,q('trial'));assert.match(empty,/Actual Legal Company/);assert.match(empty,/size:A4 portrait/);
  saveWorkspaceSettings(db,a,{requestId:'report-profile',scope:'company',expectedRevision:p.revision,value:{...p.value,printing:{...emptyPrintProfile(),nameAr:'شركة تقرير اختبار',footer:'<unsafe> footer',logoData:logo,commercialId:'7000000000'}}});
  const styled=reportDocument(db,a,original,false,{...q('sales'),query:'<script>'});assert.match(styled,/شركة تقرير اختبار/);assert.ok(styled.includes(logo));assert.match(styled,/&lt;unsafe&gt; footer/);assert.match(styled,/&lt;script&gt;/);assert.match(styled,/counter\(pages\)/);assert.ok(styled.includes('<tr><td>1000</td><td>125.50</td></tr>'));assert.doesNotMatch(styled,/<script>/);
  const wide=reportDocument(db,a,original.replace('<th>Amount</th>','<th colspan="7">Amount</th>'),true,q('trial'));assert.match(wide,/size:A4 landscape/);assert.match(wide,/@media screen/);
 }finally{db.close();}
});
test('operational daily/customer summary reconciles positive invoices and actual negative credit documents',()=>{
 const db=setup();try{saveParty(db,a,{code:'C',kind:'Customer',name:'Customer',vat:'',city:''});saveItem(db,a,{code:'I',name:'Service',stock:false,wholeUnit:false,warehouse:''});
 const inv=issueInvoice(db,a,{requestId:'sale',kind:'Sales Invoice',date,party:'C',discount:'0',included:false,lines:[{item:'I',quantity:'2',unitPrice:'100'}]});
 issueWorkspacePriceNote(db,a,{requestId:'cn',original:inv.id,date,direction:'Credit',lines:[{originalLineIndex:0,netMinor:5000}],reason:'Actual credit'});
 const day=unifiedReport(db,a,q('sales-by-day')).model.rows[0];assert.deepEqual(day.slice(0,6),[date,2,'230.00','0.00','-57.50','172.50']);assert.equal(unifiedReport(db,a,q('sales-by-customer')).model.rows[0][5],'172.50');
 }finally{db.close();}
});
test('native print envelopes preserve the original paper, exact rows and escaped literal footer across legacy fragment templates',()=>{
 const db=setup();try{
  const p=readWorkspaceSettings(db,a).company;
  saveWorkspaceSettings(db,a,{requestId:'native-print-profile',scope:'company',expectedRevision:p.revision,value:{...p.value,printing:{...emptyPrintProfile(),nameAr:'شركة تجربة',footer:'Literal $& $1 $\x27 <footer>'}}});
  const row='<tr><td>مرجع 123</td><td dir="ltr">97,750.00</td></tr>';
  const html='<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>سجل</title><style>@page{size:A4 landscape;margin:12mm}</style><h1>سجل</h1><table><tbody>'+row+'</tbody></table></html>';
  const rendered=reportDocument(db,a,html,false,{}, {preservePaper:true});
  assert.match(rendered,/size:A4 landscape/);assert.ok(rendered.includes(row));assert.ok(rendered.includes('Literal $&amp; $1 $&#39; &lt;footer&gt;'));assert.ok(rendered.indexOf('class="next-report-letterhead"')>rendered.lastIndexOf('</style>'));assert.match(rendered,/NotoSansArabic-Bold.ttf/);
  assert.ok(rendered.includes('counter(pages)'));assert.equal((rendered.match(/class="next-report-letterhead"/g)||[]).length,1);
 }finally{db.close();}
});
