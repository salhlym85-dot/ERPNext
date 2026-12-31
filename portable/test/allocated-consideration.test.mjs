import test from 'node:test';
import assert from 'node:assert/strict';
import {remainingConsideration,allocatedBillingCalculation} from '../src/allocated-consideration.mjs';
import {calculateReferenceInvoice} from '../src/exact-invoice-calculation.mjs';
test('discounted original consideration allocated across deliveries without a halala lost or duplicated',()=>{
 const original=calculateReferenceInvoice({lines:[{quantity:'3',unitPrice:'100'}],wholeUnit:true,taxRateBps:1500,discount:'0.01',included:false});
 assert.equal(original.netMinor,29999);
 let billedQuantity=0,billedNetMinor=0;
 for(const quantity of [1,1,1]){const p=remainingConsideration({ordered:3,originalNetMinor:original.netMinor,billedQuantity,billedNetMinor,quantity});const c=allocatedBillingCalculation([p],1500);assert.equal(c.netMinor,p.netMinor);billedQuantity=p.afterQuantity;billedNetMinor=p.afterNetMinor;}
 assert.equal(billedQuantity,3);assert.equal(billedNetMinor,29999);
});
test('tax-inclusive source net is allocated independently, with VAT recalculated per invoice',()=>{
 const original=calculateReferenceInvoice({lines:[{quantity:'5',unitPrice:'115'}],wholeUnit:true,taxRateBps:1500,discount:'0',included:true});
 assert.equal(original.netMinor,50000);
 const a=remainingConsideration({ordered:5,originalNetMinor:50000,billedQuantity:0,billedNetMinor:0,quantity:2});
 const b=remainingConsideration({ordered:5,originalNetMinor:50000,billedQuantity:2,billedNetMinor:a.netMinor,quantity:3});
 assert.equal(allocatedBillingCalculation([a],1500).totalMinor,23000);
 assert.equal(allocatedBillingCalculation([b],1500).totalMinor,34500);
});
test('after cancellation of a rounded allocated line, replacement uses remaining actual amount',()=>{
 const n=10001,first=remainingConsideration({ordered:3,originalNetMinor:n,billedQuantity:0,billedNetMinor:0,quantity:1});
 const second=remainingConsideration({ordered:3,originalNetMinor:n,billedQuantity:1,billedNetMinor:first.netMinor,quantity:1});
 // First bill was cancelled; only the second actual amount remains billed.
 const replacement=remainingConsideration({ordered:3,originalNetMinor:n,billedQuantity:1,billedNetMinor:second.netMinor,quantity:2});
 assert.equal(second.netMinor+replacement.netMinor,n);
});
test('source limits, client tampering, and unsafe or zero value reject',()=>{
 const x={ordered:3,originalNetMinor:100,billedQuantity:1,billedNetMinor:40,quantity:2};
 const p=remainingConsideration(x);assert.equal(p.netMinor,60);
 assert.throws(()=>remainingConsideration({...x,quantity:3}),/quantity/);
 assert.throws(()=>remainingConsideration({...x,billedNetMinor:101}),/history/);
 assert.throws(()=>allocatedBillingCalculation([{...p,netMinor:61}],1500),/differs/);
 assert.throws(()=>allocatedBillingCalculation([remainingConsideration({...x,originalNetMinor:40})],1500),/Zero/);
});
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueStockEntry,issueTrade,issueFulfillment,issueFulfillmentCredit,workspaceState,workspaceExport,restoreWorkspace,workspacePrint} from '../app/workspace.mjs';
const a={tenant:'WS-00000125-0000-4000-8000-000000000000',login:'owner',role:'owner'},b={...a,tenant:'WS-00000126-0000-4000-8000-000000000000'},date='2026-12-31';
function fixture(){
 const db=nodeStore();initializeWorkspace(db);saveCompany(db,a,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});saveParty(db,a,{code:'C',kind:'Customer',name:'Customer',vat:'',city:''});saveItem(db,a,{code:'G',name:'Goods',stock:true,wholeUnit:true,warehouse:'MAIN'});issueStockEntry(db,a,{requestId:'stock',date,purpose:'Material Receipt',differenceAccount:'5101',memo:'Fixture',lines:[{item:'G',warehouse:'MAIN',quantity:'10',rateMinor:4000}]});return db;
}
function order(db,quantity,unitPrice,discount,included){return issueTrade(db,a,{requestId:'order',kind:'Sales Order',date,party:'C',lines:[{item:'G',warehouse:'MAIN',quantity:String(quantity),unitPrice}],discount,included,original:null});}
function move(db,order,requestId,event,quantity){return issueFulfillment(db,a,{requestId,order,date,event,lines:[{lineIndex:0,quantity}]});}
test('posted discounted partial delivery, cancel one bill, reissue, final net exact, archive v39 and no repeated FIFO',()=>{
 const db=fixture();try{
 const o=order(db,3,'100','0.01',false);move(db,o.id,'deliver','Deliver',2);
 const first=move(db,o.id,'bill1','Bill',1),second=move(db,o.id,'bill2','Bill',1);
 assert.equal(first.allocatedConsideration,true);assert.equal(second.allocatedConsideration,true);
 const credit=issueFulfillmentCredit(db,a,{requestId:'cancel',original:first.id,date,reason:'Cancel one billing',lines:[{originalLineIndex:0,quantity:'1'}]});
 assert.equal(credit.calculation.totalMinor,-first.calculation.totalMinor);
 assert.equal(workspaceState(db,a).stocks[0].qty,8);
 const replacement=move(db,o.id,'replace','Bill',1);assert.equal(replacement.allocatedConsideration,true);
 move(db,o.id,'deliver2','Deliver',1);move(db,o.id,'bill3','Bill',1);
 const s=workspaceState(db,a);assert.equal(s.stocks[0].qty,7);assert.equal(s.stocks[0].value,28000);
 const net=s.documents.filter(d=>['Sales Invoice','Sales Return'].includes(d.kind)).reduce((n,d)=>n+d.calculation.netMinor,0);
 assert.equal(net,29999);assert.equal(s.ledger.reduce((n,x)=>n+x.debit-x.credit,0),0);assert.equal(s.commercial[0].billingComplete,true);
 assert.match(workspacePrint(db,a,replacement.id),/allocated contractual net/);
 const archive=workspaceExport(db,a);assert.equal(archive.schemaVersion,39);restoreWorkspace(db,b,archive);assert.deepEqual(workspaceState(db,b).ledger,s.ledger);assert.deepEqual(workspaceState(db,b).stocks,s.stocks);
 }finally{db.close();}
});
test('tax-inclusive order partial billing separates actual VAT and posted net, no arbitrary discount',()=>{
 const db=fixture();try{
 const o=order(db,5,'115','0',true);move(db,o.id,'deliver1','Deliver',2);
 const first=move(db,o.id,'bill1','Bill',2);assert.equal(first.calculation.netMinor,20000);assert.equal(first.calculation.taxMinor,3000);assert.equal(first.calculation.totalMinor,23000);
 move(db,o.id,'deliver2','Deliver',3);const second=move(db,o.id,'bill2','Bill',3);assert.equal(second.calculation.netMinor,30000);assert.equal(second.calculation.taxMinor,4500);assert.equal(second.calculation.totalMinor,34500);
 assert.equal(workspaceState(db,a).stocks[0].qty,5);
 assert.equal(workspaceState(db,a).commercial[0].billingComplete,true);
 assert.equal(workspaceExport(db,a).schemaVersion,39);
 }finally{db.close();}
});
test('altering the persisted allocation witness causes atomic rejection and preserves sequence and ledgers',()=>{
 const db=fixture();try{
 const o=order(db,3,'100','0.01',false);move(db,o.id,'deliver','Deliver',1);const before=workspaceState(db,a);
 const wrapper={...db,run(sql,...args){if(sql.startsWith('INSERT INTO w_fulfillment VALUES')){const w=JSON.parse(args[5]);if(w.priceAllocation){w.priceAllocation[0].originalNetMinor++;args[5]=JSON.stringify(w);}}return db.run(sql,...args);}};
 assert.throws(()=>issueFulfillment(wrapper,a,{requestId:'bad-bill',order:o.id,date,event:'Bill',lines:[{lineIndex:0,quantity:1}]}),/allocated order consideration witness/);
 assert.deepEqual(workspaceState(db,a),before);
 assert.equal(move(db,o.id,'good-bill','Bill',1).id,'SI-2026-000001');
 }finally{db.close();}
});
