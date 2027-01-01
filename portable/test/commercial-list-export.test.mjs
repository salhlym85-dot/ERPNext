import test from 'node:test';
import assert from 'node:assert/strict';
import {commercialSalesPage,commercialTradePage,commercialListCSV} from '../app/sales-query.mjs';
const date='2027-01-01',party={code:'X',name:'=1+1'},docs=Array.from({length:32},(_,i)=>({id:'SI-'+i,kind:'Sales Invoice',date,channel:'Commercial',party,totalMinor:10000+i,outstanding:i%2?1000:0,original:null}));
test('all matching filtered sales rows export, exact signed values and safe spreadsheet text',()=>{
 const state={documents:[...docs,{id:'POS-hidden',kind:'Sales Invoice',date,channel:'POS',party,totalMinor:42,outstanding:0}]};
 const query={kind:'All',status:'Open',query:'',from:date,to:date,page:1},page=commercialSalesPage(state,query,false,5),all=commercialSalesPage(state,query,false,5,true);
 assert.equal(page.salesPage.rows.length,5);assert.equal(all.salesPage.rows.length,16);
 const csv=commercialListCSV(all);assert.equal(csv.split('\r\n').length,17);assert.match(csv,/"'=1\+1"/);assert.doesNotMatch(csv,/POS-hidden/);assert.match(csv,/100\.01,10/);
});
test('trade export includes all filtered rows and excludes other categories',()=>{
 const commercial=Array.from({length:31},(_,i)=>({id:'QT-'+i,kind:'Quotation',date,party:{name:'Buyer',code:'C'},calculation:{totalMinor:11500},linkedOrder:i===0?'SO-1':null}));
 const page=commercialTradePage({commercial:[...commercial,{...commercial[0],id:'PO-1',kind:'Purchase Order'}]},{kind:'Quotation',query:'Buyer',from:date,to:date,page:1},false,10,true);
 const csv=commercialListCSV(page,true);assert.equal(csv.split('\r\n').length,32);assert.match(csv,/"SO-1"/);assert.doesNotMatch(csv,/PO-1/);
});
test('commercial workflow filters retain all and only delivery or correction documents',()=>{
 const documents=['Sales Invoice','Sales Credit Note','Sales Debit Note','Sales Return','Delivery Note','Delivery Return'].map((kind,i)=>({id:'R-'+i,kind,date,channel:'Commercial',party,totalMinor:1000,outstanding:i>3?null:0}));
 const v={kind:'Physical',status:'All',query:'',from:'',to:'',page:1};
 assert.deepEqual(commercialSalesPage({documents},v).salesPage.rows.map(x=>x.kind),['Delivery Note','Delivery Return']);
 assert.deepEqual(commercialSalesPage({documents},{...v,kind:'Adjustments'}).salesPage.rows.map(x=>x.kind),['Sales Credit Note','Sales Debit Note','Sales Return']);
});
test('exact customer drilldown excludes a different customer with a similar code',()=>{
 const common={kind:'Sales Invoice',date,channel:'Commercial',totalMinor:10000,outstanding:10000},documents=[{...common,id:'SI-C1',party:{code:'C1',name:'Customer 1'}},{...common,id:'SI-C10',party:{code:'C10',name:'Customer 10'}}];
 const q={kind:'All',status:'All',query:'',party:'C1',from:date,to:date,page:1};
 const data=commercialSalesPage({documents},q,false,25,true);assert.deepEqual(data.salesPage.rows.map(r=>r.id),['SI-C1']);assert.equal(data.salesPage.metrics.invoices,10000);assert.doesNotMatch(commercialListCSV(data),/Customer 10/);
});
