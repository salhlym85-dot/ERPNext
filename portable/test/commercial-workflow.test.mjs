import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueInvoice,issueTrade,invoiceTrade,issueFulfillment,workspaceState,workspaceExport,restoreWorkspace,workspacePrint} from '../app/workspace.mjs';
const d='2026-12-31',a={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},b={tenant:'WS-00000002-0000-4000-8000-000000000000',login:'newowner',role:'owner'};
const company={name:'Test',legalName:'Test legal',vat:'',city:'',openFrom:'2026-01-01',openTo:d,taxRateBps:1500};
function setup(db){
 initializeWorkspace(db);saveCompany(db,a,company);saveParty(db,a,{code:'C',kind:'Customer',name:'Customer',vat:'',city:''});saveParty(db,a,{code:'S',kind:'Supplier',name:'Supplier',vat:'',city:''});saveItem(db,a,{code:'A',name:'Stock',stock:true,wholeUnit:true,warehouse:'MAIN'});
}
const quote={requestId:'q',kind:'Quotation',date:d,party:'C',lines:[{item:'A',quantity:'2',unitPrice:'11',warehouse:'MAIN'}],discount:'0',included:false,original:null};
test('commercial order and quotation create no fiscal/stock rows; exact conversion, no duplicates; failed stock issue rolls back',()=>{
 const db=nodeStore();try{
 setup(db);const base=workspaceState(db,a);
 const q=issueTrade(db,a,quote);assert.equal(q.id,'QT-2026-000001');assert.equal(q.calculation.totalMinor,2530);
 const so={...quote,requestId:'so',kind:'Sales Order',original:q.id};const o=issueTrade(db,a,so);assert.equal(o.id,'SO-2026-000001');
 assert.deepEqual(workspaceState(db,a).ledger,base.ledger);assert.deepEqual(workspaceState(db,a).stocks,base.stocks);
 assert.throws(()=>issueTrade(db,a,{...so,requestId:'duplicate-conversion'}),/already converted/);
 assert.throws(()=>invoiceTrade(db,a,{requestId:'bill',order:o.id,date:d}),/delivery before invoicing/);
 assert.throws(()=>issueFulfillment(db,a,{requestId:'deliver',order:o.id,date:d,event:'Deliver',lines:[{lineIndex:0,quantity:2}]}),/Insufficient/);
 assert.equal(workspaceState(db,a).commercial.find(x=>x.id===o.id).linkedInvoice,null);
 const po=issueTrade(db,a,{...quote,requestId:'po',kind:'Purchase Order',party:'S'});
 assert.equal(invoiceTrade(db,a,{requestId:'receive',order:po.id,date:d}).id,'PI-2026-000001');
 const delivery={requestId:'deliver',order:o.id,date:d,event:'Deliver',lines:[{lineIndex:0,quantity:2}]};issueFulfillment(db,a,delivery);const billing={...delivery,requestId:'bill',event:'Bill'};const sale=issueFulfillment(db,a,billing);assert.equal(sale.id,'SI-2026-000001');assert.equal(sale.calculation.totalMinor,q.calculation.totalMinor);
 assert.equal(issueFulfillment(db,a,billing).replayed,true);
 assert.throws(()=>invoiceTrade(db,a,{requestId:'again',order:o.id,date:d}),/requires fulfillment/);assert.throws(()=>issueFulfillment(db,a,{...billing,requestId:'again'}),/remaining|delivered|fulfilled|available|overbilling/i);
 assert.equal(workspaceState(db,a).documents.find(x=>x.id===sale.id).commercialReference,o.id);
 assert.match(workspacePrint(db,a,q.id),/Quotation/);assert.equal(workspacePrint(db,{...a,role:'purchasing'},q.id),null);
 const archive=workspaceExport(db,a),bad=structuredClone(archive);bad.data.w_trade_link[0].invoice_id=sale.id;
 assert.throws(()=>restoreWorkspace(db,b,bad),/Invalid archived order invoice link/);assert.equal(workspaceState(db,b).company,null);
 assert.equal(restoreWorkspace(db,b,archive).restored,3);assert.equal(workspaceState(db,b).commercial.length,3);
 assert.deepEqual(workspaceState(db,b).stocks,workspaceState(db,a).stocks);
 }finally{db.close();}
});
test('older v3 archives retain compatibility; changed fiscal policy blocks order mispricing; permissions enforced',()=>{
 const db=nodeStore();try{
 setup(db);const v3=workspaceExport(db,a);v3.schemaVersion=3;for(const t of ['z_setting','z_message','z_message_state','z_note','z_note_rev','z_notice','z_notice_state','z_alert','w_branch','w_branch_rev','w_branch_warehouse','w_service_branch'])delete v3.data[t];delete v3.data.ps_drawer;for(const t of ['ps_table','ps_cart','ps_cart_rev','ps_cart_final','ps_kitchen'])delete v3.data[t];for(const t of ['ps_terminal','ps_price','ps_shift','ps_sale','ps_refund','ps_payment','ps_close'])delete v3.data[t];for(const t of ['m_bom','m_order','m_completion','m_cancel'])delete v3.data[t];for(const t of ['r_unit','r_contract','r_event','r_invoice'])delete v3.data[t];for(const t of ['x_task','x_task_status','x_time','x_time_void'])delete v3.data[t];for(const t of ['x_project','x_project_status','x_project_alloc','x_project_release'])delete v3.data[t];for(const t of ['a_asset_control','a_asset_intent','a_asset','a_asset_event'])delete v3.data[t];for(const t of ['h_claim_control','h_claim_intent','h_claim','h_claim_decision','h_claim_payment','h_claim_void'])delete v3.data[t];for(const t of ['h_payroll_control','h_payroll_intent','h_payroll_run','h_payroll_slip','h_payroll_payment','h_payroll_allocation','h_payroll_void'])delete v3.data[t];delete v3.data.h_day;for(const t of ['h_employee','h_profile','h_compensation'])delete v3.data[t];for(const t of ['e_expense','e_reversal'])delete v3.data[t];for(const t of ['b_statement','b_event','b_line'])delete v3.data[t];for(const t of ['w_trade','w_trade_seq','w_trade_link','g_account','g_journal','g_line','g_sequence','w_count','w_reservation','w_fulfillment','w_fulfillment_credit','w_fulfillment_return'])delete v3.data[t];assert.equal(restoreWorkspace(db,b,v3).restored,0);
 const order=issueTrade(db,a,{...quote,kind:'Sales Order'});saveCompany(db,a,{...company,taxRateBps:0});
 assert.throws(()=>invoiceTrade(db,a,{requestId:'bad-tax',order:order.id,date:d}),/Original order calculation differs/);
 assert.throws(()=>issueTrade(db,{...a,role:'purchasing'},quote),/Permission denied/);
 assert.throws(()=>invoiceTrade(db,{...a,role:'viewer'},{requestId:'unauthorized',order:order.id,date:d}),/Permission denied/);
 assert.equal(workspaceState(db,a).documents.length,0);
 }finally{db.close();}
});
