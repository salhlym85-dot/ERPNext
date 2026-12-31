import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueInvoice,workspaceState,workspaceSalesSource,workspaceSalesTradeSource,issueTrade} from '../app/workspace.mjs';
import {commercialSalesPage,commercialTradePage} from '../app/sales-query.mjs';
const owner={tenant:'WS-00000120-0000-4000-8000-000000000000',login:'owner',role:'owner'},date='2026-12-31';
function setup(){const db=nodeStore();initializeWorkspace(db);saveCompany(db,owner,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});saveParty(db,owner,{code:'C',kind:'Customer',name:'أعمال المقاولات',vat:'',city:''});saveItem(db,owner,{code:'S',name:'Service',stock:false,wholeUnit:false,warehouse:''});return db;}
test('1001 actual invoices: compact server page preserves exact aggregate amounts and filters',()=>{
 const db=setup();try{
  for(let i=1;i<=1001;i++)issueInvoice(db,owner,{requestId:'large-'+i,kind:'Sales Invoice',date,party:'C',lines:[{item:'S',quantity:'1',unitPrice:'100'}],discount:'0',included:false});
  const query={kind:'All',status:'All',query:'',from:'',to:'',page:1},start=performance.now(),page=commercialSalesPage(workspaceSalesSource(db,owner),query),elapsed=performance.now()-start;
  const fullStart=performance.now(),full=workspaceState(db,owner),fullElapsed=performance.now()-fullStart;
  assert.equal(page.salesPage.total,1001);assert.equal(page.salesPage.rows.length,25);assert.equal(page.salesPage.metrics.invoices,11500*1001);assert.equal(page.salesPage.metrics.open,11500*1001);
  assert.equal(commercialSalesPage(workspaceSalesSource(db,owner),{...query,page:41}).salesPage.rows.length,1);
  assert.equal(commercialSalesPage(workspaceSalesSource(db,owner),{...query,query:'اعمال المقاولات'}).salesPage.total,1001);
  assert.equal(commercialSalesPage(workspaceSalesSource(db,owner),{...query,query:'SI-2026-001001'}).salesPage.total,1);
  assert.equal(commercialSalesPage(workspaceSalesSource(db,owner),{...query,status:'Settled'}).salesPage.total,0);
  assert.throws(()=>commercialSalesPage(workspaceSalesSource(db,owner),{...query,from:false}),/Invalid/);
  const bytes=Buffer.byteLength(JSON.stringify(page)),fullBytes=Buffer.byteLength(JSON.stringify(full));assert.ok(bytes<20000&&bytes<fullBytes/10);
  console.log(JSON.stringify({actualInvoices:1001,compactBytes:bytes,fullBytes,localCompactMs:Math.round(elapsed),localFullMs:Math.round(fullElapsed)}));
 }finally{db.close();}
});
test('quotations page is compact and independent from orders, dates and Arabic search',()=>{
 const db=setup();try{
  for(let i=0;i<31;i++)issueTrade(db,owner,{requestId:'q'+i,kind:'Quotation',date,party:'C',lines:[{item:'S',quantity:'1',unitPrice:'100'}],discount:'0',included:false,original:null});
  const source=workspaceSalesTradeSource(db,owner,'Quotation'),query={kind:'Quotation',query:'اعمال',from:'',to:'',page:2},page=commercialTradePage(source,query);
  assert.equal(page.tradePage.rows.length,6);assert.equal(page.tradePage.metrics.totalMinor,31*11500);assert.equal(page.commercial.length,0);
  assert.equal(commercialTradePage(workspaceSalesTradeSource(db,owner,'Sales Order'),{...query,kind:'Sales Order'}).tradePage.total,0);
 }finally{db.close();}
});
