import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace, saveCompany, saveParty,saveItem,issueInvoice,issueReturn,issueTrade,issueFulfillment,issueFulfillmentCredit,issuePhysicalReturn,issueServiceProgress,issueStockEntry,workspaceState,workspaceSalesTradeSource,workspaceStockLedger,workspaceExport,restoreWorkspace,createWorkspaceBranch,createWorkspaceBranchWarehouse} from '../app/workspace.mjs';
const a={tenant:'WS-00000071-0000-4000-8000-000000000000',login:'owner',role:'owner'},b={...a,tenant:'WS-00000072-0000-4000-8000-000000000000'},date='2026-12-31';
function setup(){const db=nodeStore();initializeWorkspace(db);saveCompany(db,a,{name:'Exact',legalName:'Exact',vat:'',city:'',openFrom:'2026-01-01',openTo:date,taxRateBps:0});saveParty(db,a,{code:'SUP',kind:'Supplier',name:'Supplier',vat:'',city:''});saveParty(db,a,{code:'C',kind:'Customer',name:'Customer',vat:'',city:''});saveItem(db,a,{code:'A',name:'Stock',stock:true,wholeUnit:true,warehouse:'MAIN'});saveItem(db,a,{code:'S',name:'Service',stock:false,wholeUnit:false,warehouse:''});return db;}
const buy={requestId:'buy',date,kind:'Purchase Invoice',party:'SUP',lines:[{item:'A',warehouse:'MAIN',quantity:'3',unitPrice:'100'}],discount:'0.01',included:false};
test('direct discounted procurement conserves 29,999 halalas through FIFO partial sales and financial reports, restores exact v41',()=>{
 const db=setup();try{
  const r=issueInvoice(db,a,buy);assert.equal(r.calculation.netMinor,29999);assert.deepEqual(r.stocks[0].fifo.layers,[[3,10000,3,29999,0]]);
  for(let i=0;i<3;i++){const s=issueInvoice(db,a,{...buy,requestId:'sale'+i,kind:'Sales Invoice',party:'C',lines:[{item:'A',warehouse:'MAIN',quantity:'1',unitPrice:'200'}],discount:'0'});assert.equal(s.stocks[0].valueDiffMinor,i===1?-9999:-10000);}
  const x=workspaceState(db,a);assert.equal(x.stocks[0].qty,0);assert.equal(x.stocks[0].value,0);assert.equal(x.ledger.reduce((n,l)=>n+l.debit-l.credit,0),0);
  const ledger=workspaceStockLedger(db,a,{item:'A',warehouse:'MAIN',from:'2026-01-01',to:date,page:1});assert.equal(ledger.closingValue,0);
  const archive=workspaceExport(db,a);assert.equal(archive.schemaVersion,41);assert.throws(()=>restoreWorkspace(db,b,{...archive,schemaVersion:40}),/requires archive v41/);restoreWorkspace(db,b,archive);assert.deepEqual(workspaceState(db,b).ledger,x.ledger);
 }finally{db.close();}
});
test('partial discounted purchase return uses original remaining consideration, exact stock and no repeated full discount',()=>{
 const db=setup();try{const r=issueInvoice(db,a,buy);let net=0;
 for(let i=0;i<3;i++){const ret=issueReturn(db,a,{requestId:'return'+i,original:r.id,date,lines:[{originalLineIndex:0,quantity:'1'}]});net-=ret.calculation.netMinor;assert.equal(ret.gl.reduce((n,l)=>n+l.debit-l.credit,0),0);}
 assert.equal(net,29999);const x=workspaceState(db,a);assert.equal(x.stocks[0].qty,0);assert.equal(x.stocks[0].value,0);
 const archive=workspaceExport(db,a);assert.equal(archive.schemaVersion,41);restoreWorkspace(db,b,archive);assert.deepEqual(workspaceState(db,b).ledger,x.ledger);
 }finally{db.close();}
});

test('fractional discounted purchase order receipt, partial invoice, cancel, physical return, replacement and exact clearing',()=>{
 const db=setup();try{
  const order=issueTrade(db,a,{...buy,requestId:'order',kind:'Purchase Order',original:null});
  const fulfill=(id,event,q)=>issueFulfillment(db,a,{requestId:id,date,order:order.id,event,lines:[{lineIndex:0,quantity:q}]});
  const receipt=fulfill('receive','Receive',3);assert.equal(receipt.valueMinor,29999);
  const bill=fulfill('bill','Bill',2);assert.equal(bill.calculation.netMinor,19999);assert.equal(bill.purchaseCosts[0].links[0].netMinor,19999);
  const reversal=issueFulfillmentCredit(db,a,{requestId:'cancel',date,original:bill.id,reason:'Correction',lines:[{originalLineIndex:0,quantity:'1'}]});assert.equal(reversal.calculation.netMinor,-10000);
  const returned=issuePhysicalReturn(db,a,{requestId:'return',date,original:receipt.id,reason:'Return',lines:[{lineIndex:0,quantity:1}]});assert.equal(returned.originalValueMinor,10000);
  const second=fulfill('re-receive','Receive',1);assert.equal(second.valueMinor,10000);
  const final=fulfill('final-bill','Bill',2);assert.equal(final.calculation.netMinor,20000);
  assert.equal(bill.calculation.netMinor+reversal.calculation.netMinor+final.calculation.netMinor,29999);
  const st=workspaceState(db,a);assert.equal(st.stocks[0].qty,3);assert.equal(st.stocks[0].value,29999);
  const clearing=st.ledger.find(l=>l.account.includes('219999999999'));assert.equal(clearing.debit,clearing.credit);
  const archive=workspaceExport(db,a);assert.equal(archive.schemaVersion,41);restoreWorkspace(db,b,archive);assert.deepEqual(workspaceState(db,b).ledger,st.ledger);assert.deepEqual(workspaceState(db,b).stocks,st.stocks);
 }finally{db.close();}
});

test('purchase receipt monetary witness tamper is rejected atomically before clearing advances',()=>{
 const db=setup();try{
  const order=issueTrade(db,a,{...buy,requestId:'order',kind:'Purchase Order',original:null});
  const receipt=issueFulfillment(db,a,{requestId:'receipt',date,order:order.id,event:'Receive',lines:[{lineIndex:0,quantity:3}]});
  const prior=workspaceExport(db,a);const wrapped={...db,run(sql,...args){if(sql.startsWith('INSERT INTO p_doc')){const x=JSON.parse(args[5]);if(x.purchaseCosts){x.purchaseCosts[0].links[0].netMinor++;args[5]=JSON.stringify(x);}}return db.run(sql,...args);}};
  assert.throws(()=>issueFulfillment(wrapped,a,{requestId:'bill',date,order:order.id,event:'Bill',lines:[{lineIndex:0,quantity:2}]}),/Invalid purchase cost seal/);
  assert.deepEqual(workspaceExport(db,a).data,prior.data);
  assert.equal(issueFulfillment(db,a,{requestId:'bill',date,order:order.id,event:'Bill',lines:[{lineIndex:0,quantity:2}]}).calculation.netMinor,19999);
 }finally{db.close();}
});

test('free material in a mixed purchase order physically completes without a fictional supplier invoice',()=>{
 const db=setup();try{
  const order=issueTrade(db,a,{...buy,requestId:'no-charge',kind:'Purchase Order',discount:'0',original:null,lines:[{item:'A',warehouse:'MAIN',quantity:'2',unitPrice:'0'},{item:'S',quantity:'1',unitPrice:'50'}]});
  const r=issueFulfillment(db,a,{requestId:'free-receipt',date,order:order.id,event:'Receive',lines:[{lineIndex:0,quantity:2}]});assert.equal(r.valueMinor,0);assert.deepEqual(r.gl,[]);
  assert.equal(workspaceState(db,a).commercial.find(x=>x.id===order.id).billingComplete,false);
  assert.equal(workspaceSalesTradeSource(db,a,'Purchase Order',true).commercial[0].billingComplete,false);
  const p=issueServiceProgress(db,a,{requestId:'service',order:order.id,date,reference:'Progress',lines:[{lineIndex:1,netMinor:5000}]},true);assert.equal(p.calculation.totalMinor,5000);assert.equal(workspaceState(db,a).commercial.find(x=>x.id===order.id).billingComplete,true);assert.equal(workspaceSalesTradeSource(db,a,'Purchase Order',true).commercial[0].billingComplete,true);
  assert.equal(workspaceExport(db,a).schemaVersion,42);
 }finally{db.close();}
});
