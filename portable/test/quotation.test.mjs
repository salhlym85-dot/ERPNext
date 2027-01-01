import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueInvoice,issueTrade,invoiceTrade,workspaceState,workspaceExport,restoreWorkspace,workspacePrint} from '../app/workspace.mjs';
const d='2026-12-31',a={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},b={tenant:'WS-00000002-0000-4000-8000-000000000000',login:'newowner',role:'owner'};
const company={name:'Test',legalName:'Test legal',vat:'',city:'',openFrom:'2026-01-01',openTo:d,taxRateBps:1500};
function setup(db){
 initializeWorkspace(db);saveCompany(db,a,company);saveParty(db,a,{code:'C',kind:'Customer',name:'Customer',vat:'',city:''});saveParty(db,a,{code:'S',kind:'Supplier',name:'Supplier',vat:'',city:''});saveItem(db,a,{code:'A',name:'Stock',stock:true,wholeUnit:true,warehouse:'MAIN'});
}
const quote={requestId:'q',kind:'Quotation',date:d,party:'C',lines:[{item:'A',quantity:'2',unitPrice:'11',warehouse:'MAIN'}],discount:'0',included:false,original:null};
test('quotation snapshots, service periods, separate freight, conversion and restore',()=>{
 const db=nodeStore();
 try{
  setup(db);
  for(const code of ['LAB','SHIP'])saveItem(db,a,{code,name:code,stock:false,wholeUnit:false,warehouse:''});
  const lines=[{item:'LAB',quantity:'10',unitPrice:'280'},{item:'SHIP',quantity:'1',unitPrice:'300'}];
  const offer={attention:'Ali & Co',terms:'<test>\nsecond',payment:'45 days',validUntil:d,specs:[{basis:'hour',description:'Crane'},{basis:'delivery',description:'Truck'}]};
  for(const basis of ['day','month','week','hour']){
   const q=issueTrade(db,a,{...quote,requestId:basis,lines,offer:{...offer,specs:[{basis,description:'Crane'},offer.specs[1]]}});
   assert.equal(q.calculation.totalMinor,356500);
  }
  const q=issueTrade(db,a,{...quote,lines,offer});
  const html=workspacePrint(db,a,q.id);
  assert.match(html,/Ali &amp; Co/);assert.match(html,/&lt;test&gt;/);assert.match(html,/3,565.00/);
  assert.doesNotMatch(html,/INTERNAL DOCUMENT|posted workspace/);
  const so=issueTrade(db,a,{...quote,kind:'Sales Order',requestId:'so',lines,original:q.id});
  assert.equal(invoiceTrade(db,a,{requestId:'bill',order:so.id,date:d}).calculation.totalMinor,356500);
  for(const overrides of [{validUntil:'2026-12-30'},{specs:[]},{terms:'x'.repeat(2401)},{specs:[{basis:'invalid',description:''},offer.specs[1]]}]){
   assert.throws(()=>issueTrade(db,a,{...quote,requestId:'bad',lines,offer:{...offer,...overrides}}),/Invalid quotation/);
  }
  restoreWorkspace(db,b,workspaceExport(db,a));
  assert.equal(workspacePrint(db,b,q.id),html);
 }finally{db.close();}
});
