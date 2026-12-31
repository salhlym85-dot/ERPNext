import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueInvoice,issueReceipt,issueReturn,workspaceState,workspaceExport,restoreWorkspace} from '../app/workspace.mjs';
const actor=(n,role='owner')=>({tenant:'WS-'+String(n).padStart(8,'0')+'-0000-4000-8000-000000000000',login:'owner'+n,role});
const a=actor(1),b=actor(2),date='2026-12-31';
function setup(db,count=2){
 initializeWorkspace(db);
 saveCompany(db,a,{name:'Test',legalName:'شركة اختبار',vat:'',city:'',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});
 saveParty(db,a,{code:'S',kind:'Supplier',name:'Supplier',vat:'',city:''});saveParty(db,a,{code:'C',kind:'Customer',name:'Customer',vat:'',city:''});
 saveItem(db,a,{code:'A',name:'Inventory',stock:true,wholeUnit:true,warehouse:'MAIN'});
 issueInvoice(db,a,{requestId:'buy',kind:'Purchase Invoice',date,party:'S',discount:'0',included:false,lines:[{item:'A',warehouse:'MAIN',quantity:String(count+20),unitPrice:'10'}]});
 for(let i=0;i<count;i++)issueInvoice(db,a,{requestId:'sale-'+i,kind:'Sales Invoice',date,party:'C',discount:'0',included:false,lines:[{item:'A',warehouse:'MAIN',quantity:'1',unitPrice:'20'}]});
 issueReceipt(db,a,{requestId:'receipt',invoice:'SI-2026-000001',date,amountMinor:500});
 issueReturn(db,a,{requestId:'return',original:'SI-2026-000002',date,lines:[{originalLineIndex:0,quantity:'1'}]});
 return workspaceExport(db,a);
}
test('recover 123 actual postings and preserve source in a different tenant, no sequence reuse',()=>{
 const db=nodeStore();try{
  const archive=setup(db,120),source=workspaceState(db,a);
  assert.equal(archive.data.p_doc.length,123);
  assert.equal(restoreWorkspace(db,b,archive).restored,123);
  const after=workspaceState(db,b);
  assert.deepEqual(after.ledger,source.ledger);assert.deepEqual(after.stocks,source.stocks);assert.deepEqual(after.documents.map(x=>[x.id,x.outstanding]),source.documents.map(x=>[x.id,x.outstanding]));
  const n=issueInvoice(db,b,{requestId:'next',kind:'Sales Invoice',date,party:'C',discount:'0',included:false,lines:[{item:'A',warehouse:'MAIN',quantity:'1',unitPrice:'20'}]});assert.equal(n.id,'SI-2026-000121');
  assert.deepEqual(workspaceState(db,a),source);
 }finally{db.close();}
});
test('reject all altered financial tables, inconsistent request/audit and foreign tenant; rollback empty target',()=>{
 const db=nodeStore();try{
  const archive=setup(db),source=workspaceState(db,a);
  for(const table of ['p_doc','p_gl','p_ple','p_stock','p_fifo','p_return','p_return_line','w_seq','w_request','w_meta','w_audit']){
   const bad=structuredClone(archive);bad.data[table].pop();
   assert.throws(()=>restoreWorkspace(db,b,bad),undefined,table);
   assert.equal(workspaceState(db,b).company,null,table);
  }
  const alien=structuredClone(archive);alien.data.w_party[0].tenant=b.tenant;
  assert.throws(()=>restoreWorkspace(db,b,alien),/tenant/);
  assert.throws(()=>restoreWorkspace(db,{...b,role:'accountant'},archive),/Permission denied/);
  const broken={...db,run(sql,...args){if(sql.startsWith('INSERT INTO w_audit ('))throw Error('injected final audit failure');return db.run(sql,...args);}};
  assert.throws(()=>restoreWorkspace(broken,b,archive),/injected final audit failure/);
  assert.equal(workspaceState(db,b).company,null);assert.deepEqual(workspaceState(db,a),source);
  assert.equal(restoreWorkspace(db,b,archive).restored,5);
  assert.throws(()=>restoreWorkspace(db,b,archive),/must be empty/);
 }finally{db.close();}
});

test('prior v4 archive is restored with an additive core chart and unchanged financial history',()=>{
 const db=nodeStore();try{
  const archive=setup(db,2),old=structuredClone(archive);old.schemaVersion=4;for(const t of ['m_bom','m_order','m_completion','m_cancel'])delete old.data[t];for(const t of ['r_unit','r_contract','r_event','r_invoice'])delete old.data[t];for(const t of ['x_task','x_task_status','x_time','x_time_void'])delete old.data[t];for(const t of ['x_project','x_project_status','x_project_alloc','x_project_release'])delete old.data[t];for(const t of ['a_asset_control','a_asset_intent','a_asset','a_asset_event'])delete old.data[t];for(const t of ['h_claim_control','h_claim_intent','h_claim','h_claim_decision','h_claim_payment','h_claim_void'])delete old.data[t];for(const t of ['h_payroll_control','h_payroll_intent','h_payroll_run','h_payroll_slip','h_payroll_payment','h_payroll_allocation','h_payroll_void'])delete old.data[t];delete old.data.h_day;for(const t of ['h_employee','h_profile','h_compensation'])delete old.data[t];for(const t of ['e_expense','e_reversal'])delete old.data[t];for(const t of ['b_statement','b_event','b_line'])delete old.data[t];
  for(const t of ['g_account','g_journal','g_line','g_sequence','w_count','w_reservation','w_fulfillment','w_fulfillment_credit','w_fulfillment_return'])delete old.data[t];
  const before=workspaceState(db,a);
  assert.equal(restoreWorkspace(db,b,old).restored,5);
  const restored=workspaceState(db,b);assert.deepEqual(restored.ledger,before.ledger);assert.deepEqual(restored.chart,before.chart);assert.deepEqual(restored.journals,[]);
 }finally{db.close();}
});

test('v5 chart archive remains readable before stock entry support',()=>{
 const db=nodeStore();try{const archive=setup(db,2);archive.schemaVersion=5;for(const t of ['m_bom','m_order','m_completion','m_cancel'])delete archive.data[t];for(const t of ['r_unit','r_contract','r_event','r_invoice'])delete archive.data[t];for(const t of ['x_task','x_task_status','x_time','x_time_void'])delete archive.data[t];for(const t of ['x_project','x_project_status','x_project_alloc','x_project_release'])delete archive.data[t];for(const t of ['a_asset_control','a_asset_intent','a_asset','a_asset_event'])delete archive.data[t];for(const t of ['h_claim_control','h_claim_intent','h_claim','h_claim_decision','h_claim_payment','h_claim_void'])delete archive.data[t];for(const t of ['h_payroll_control','h_payroll_intent','h_payroll_run','h_payroll_slip','h_payroll_payment','h_payroll_allocation','h_payroll_void'])delete archive.data[t];delete archive.data.h_day;for(const t of ['h_employee','h_profile','h_compensation'])delete archive.data[t];for(const t of ['e_expense','e_reversal'])delete archive.data[t];for(const t of ['b_statement','b_event','b_line'])delete archive.data[t];delete archive.data.w_count;delete archive.data.w_reservation;delete archive.data.w_fulfillment;delete archive.data.w_fulfillment_credit;delete archive.data.w_fulfillment_return;const before=workspaceState(db,a);assert.equal(restoreWorkspace(db,b,archive).restored,5);assert.deepEqual(workspaceState(db,b).ledger,before.ledger);assert.deepEqual(workspaceState(db,b).chart,before.chart);}finally{db.close();}
});
test('prior v7 archive before count engine is restored without fabricated count records',()=>{
 const db=nodeStore();try{
  const archive=setup(db,2),old=structuredClone(archive);old.schemaVersion=7;for(const t of ['m_bom','m_order','m_completion','m_cancel'])delete old.data[t];for(const t of ['r_unit','r_contract','r_event','r_invoice'])delete old.data[t];for(const t of ['x_task','x_task_status','x_time','x_time_void'])delete old.data[t];for(const t of ['x_project','x_project_status','x_project_alloc','x_project_release'])delete old.data[t];for(const t of ['a_asset_control','a_asset_intent','a_asset','a_asset_event'])delete old.data[t];for(const t of ['h_claim_control','h_claim_intent','h_claim','h_claim_decision','h_claim_payment','h_claim_void'])delete old.data[t];for(const t of ['h_payroll_control','h_payroll_intent','h_payroll_run','h_payroll_slip','h_payroll_payment','h_payroll_allocation','h_payroll_void'])delete old.data[t];delete old.data.h_day;for(const t of ['h_employee','h_profile','h_compensation'])delete old.data[t];for(const t of ['e_expense','e_reversal'])delete old.data[t];for(const t of ['b_statement','b_event','b_line'])delete old.data[t];delete old.data.w_count;delete old.data.w_reservation;delete old.data.w_fulfillment;delete old.data.w_fulfillment_credit;delete old.data.w_fulfillment_return;
  const before=workspaceState(db,a);assert.equal(restoreWorkspace(db,b,old).restored,5);
  const restored=workspaceState(db,b);assert.deepEqual(restored.ledger,before.ledger);assert.deepEqual(restored.stocks,before.stocks);assert.deepEqual(restored.inventoryCounts,[]);
 }finally{db.close();}
});

test('v9 archive without fulfillment records remains readable',()=>{
 const db=nodeStore();try{const archive=setup(db,2);archive.schemaVersion=9;for(const t of ['m_bom','m_order','m_completion','m_cancel'])delete archive.data[t];for(const t of ['r_unit','r_contract','r_event','r_invoice'])delete archive.data[t];for(const t of ['x_task','x_task_status','x_time','x_time_void'])delete archive.data[t];for(const t of ['x_project','x_project_status','x_project_alloc','x_project_release'])delete archive.data[t];for(const t of ['a_asset_control','a_asset_intent','a_asset','a_asset_event'])delete archive.data[t];for(const t of ['h_claim_control','h_claim_intent','h_claim','h_claim_decision','h_claim_payment','h_claim_void'])delete archive.data[t];for(const t of ['h_payroll_control','h_payroll_intent','h_payroll_run','h_payroll_slip','h_payroll_payment','h_payroll_allocation','h_payroll_void'])delete archive.data[t];delete archive.data.h_day;for(const t of ['h_employee','h_profile','h_compensation'])delete archive.data[t];for(const t of ['e_expense','e_reversal'])delete archive.data[t];for(const t of ['b_statement','b_event','b_line'])delete archive.data[t];delete archive.data.w_fulfillment;delete archive.data.w_fulfillment_credit;delete archive.data.w_fulfillment_return;const before=workspaceState(db,a);assert.equal(restoreWorkspace(db,b,archive).restored,5);assert.deepEqual(workspaceState(db,b).ledger,before.ledger);assert.deepEqual(workspaceState(db,b).stocks,before.stocks);}finally{db.close();}
});

test('v11 archive without physical returns remains readable',()=>{
 const db=nodeStore();try{const archive=setup(db,2);archive.schemaVersion=11;for(const t of ['m_bom','m_order','m_completion','m_cancel'])delete archive.data[t];for(const t of ['r_unit','r_contract','r_event','r_invoice'])delete archive.data[t];for(const t of ['x_task','x_task_status','x_time','x_time_void'])delete archive.data[t];for(const t of ['x_project','x_project_status','x_project_alloc','x_project_release'])delete archive.data[t];for(const t of ['a_asset_control','a_asset_intent','a_asset','a_asset_event'])delete archive.data[t];for(const t of ['h_claim_control','h_claim_intent','h_claim','h_claim_decision','h_claim_payment','h_claim_void'])delete archive.data[t];for(const t of ['h_payroll_control','h_payroll_intent','h_payroll_run','h_payroll_slip','h_payroll_payment','h_payroll_allocation','h_payroll_void'])delete archive.data[t];delete archive.data.h_day;for(const t of ['h_employee','h_profile','h_compensation'])delete archive.data[t];for(const t of ['e_expense','e_reversal'])delete archive.data[t];for(const t of ['b_statement','b_event','b_line'])delete archive.data[t];delete archive.data.w_fulfillment_return;const before=workspaceState(db,a);assert.equal(restoreWorkspace(db,b,archive).restored,5);assert.deepEqual(workspaceState(db,b).ledger,before.ledger);assert.deepEqual(workspaceState(db,b).stocks,before.stocks);}finally{db.close();}
});

test('v12 archive predating allocated payments remains readable',()=>{
 const db=nodeStore();try{const archive=setup(db,2);archive.schemaVersion=12;for(const t of ['m_bom','m_order','m_completion','m_cancel'])delete archive.data[t];for(const t of ['r_unit','r_contract','r_event','r_invoice'])delete archive.data[t];for(const t of ['x_task','x_task_status','x_time','x_time_void'])delete archive.data[t];for(const t of ['x_project','x_project_status','x_project_alloc','x_project_release'])delete archive.data[t];for(const t of ['a_asset_control','a_asset_intent','a_asset','a_asset_event'])delete archive.data[t];for(const t of ['h_claim_control','h_claim_intent','h_claim','h_claim_decision','h_claim_payment','h_claim_void'])delete archive.data[t];for(const t of ['h_payroll_control','h_payroll_intent','h_payroll_run','h_payroll_slip','h_payroll_payment','h_payroll_allocation','h_payroll_void'])delete archive.data[t];delete archive.data.h_day;for(const t of ['h_employee','h_profile','h_compensation'])delete archive.data[t];for(const t of ['e_expense','e_reversal'])delete archive.data[t];for(const t of ['b_statement','b_event','b_line'])delete archive.data[t];const before=workspaceState(db,a);assert.equal(restoreWorkspace(db,b,archive).restored,5);assert.deepEqual(workspaceState(db,b).ledger,before.ledger);assert.deepEqual(workspaceState(db,b).stocks,before.stocks);}finally{db.close();}
});

test('v13 archive predating bank engine remains readable with empty bank history',()=>{
 const db=nodeStore();try{const archive=setup(db,2);archive.schemaVersion=13;for(const t of ['m_bom','m_order','m_completion','m_cancel'])delete archive.data[t];for(const t of ['r_unit','r_contract','r_event','r_invoice'])delete archive.data[t];for(const t of ['x_task','x_task_status','x_time','x_time_void'])delete archive.data[t];for(const t of ['x_project','x_project_status','x_project_alloc','x_project_release'])delete archive.data[t];for(const t of ['a_asset_control','a_asset_intent','a_asset','a_asset_event'])delete archive.data[t];for(const t of ['h_claim_control','h_claim_intent','h_claim','h_claim_decision','h_claim_payment','h_claim_void'])delete archive.data[t];for(const t of ['h_payroll_control','h_payroll_intent','h_payroll_run','h_payroll_slip','h_payroll_payment','h_payroll_allocation','h_payroll_void'])delete archive.data[t];delete archive.data.h_day;for(const t of ['h_employee','h_profile','h_compensation'])delete archive.data[t];for(const t of ['e_expense','e_reversal'])delete archive.data[t];for(const t of ['b_statement','b_event','b_line'])delete archive.data[t];const before=workspaceState(db,a);assert.equal(restoreWorkspace(db,b,archive).restored,5);assert.deepEqual(workspaceState(db,b).ledger,before.ledger);assert.equal(db.rows('SELECT COUNT(*) n FROM b_statement WHERE tenant=?',b.tenant)[0].n,0);}finally{db.close();}
});

test('v14 archive predating credit refunds remains readable',()=>{
 const db=nodeStore();try{const archive=setup(db,2);archive.schemaVersion=14;for(const t of ['m_bom','m_order','m_completion','m_cancel'])delete archive.data[t];for(const t of ['r_unit','r_contract','r_event','r_invoice'])delete archive.data[t];for(const t of ['x_task','x_task_status','x_time','x_time_void'])delete archive.data[t];for(const t of ['x_project','x_project_status','x_project_alloc','x_project_release'])delete archive.data[t];for(const t of ['a_asset_control','a_asset_intent','a_asset','a_asset_event'])delete archive.data[t];for(const t of ['h_claim_control','h_claim_intent','h_claim','h_claim_decision','h_claim_payment','h_claim_void'])delete archive.data[t];for(const t of ['h_payroll_control','h_payroll_intent','h_payroll_run','h_payroll_slip','h_payroll_payment','h_payroll_allocation','h_payroll_void'])delete archive.data[t];delete archive.data.h_day;for(const t of ['h_employee','h_profile','h_compensation'])delete archive.data[t];for(const t of ['e_expense','e_reversal'])delete archive.data[t];const before=workspaceState(db,a);assert.equal(restoreWorkspace(db,b,archive).restored,5);assert.deepEqual(workspaceState(db,b).ledger,before.ledger);}finally{db.close();}
});

test('v15 archive predating advances stays compatible without invented records',()=>{
 const db=nodeStore();try{const archive=setup(db,2);archive.schemaVersion=15;for(const t of ['m_bom','m_order','m_completion','m_cancel'])delete archive.data[t];for(const t of ['r_unit','r_contract','r_event','r_invoice'])delete archive.data[t];for(const t of ['x_task','x_task_status','x_time','x_time_void'])delete archive.data[t];for(const t of ['x_project','x_project_status','x_project_alloc','x_project_release'])delete archive.data[t];for(const t of ['a_asset_control','a_asset_intent','a_asset','a_asset_event'])delete archive.data[t];for(const t of ['h_claim_control','h_claim_intent','h_claim','h_claim_decision','h_claim_payment','h_claim_void'])delete archive.data[t];for(const t of ['h_payroll_control','h_payroll_intent','h_payroll_run','h_payroll_slip','h_payroll_payment','h_payroll_allocation','h_payroll_void'])delete archive.data[t];delete archive.data.h_day;for(const t of ['h_employee','h_profile','h_compensation'])delete archive.data[t];for(const t of ['e_expense','e_reversal'])delete archive.data[t];const before=workspaceState(db,a);assert.equal(restoreWorkspace(db,b,archive).restored,5);assert.deepEqual(workspaceState(db,b).ledger,before.ledger);}finally{db.close();}
});

test('v16 archive predating direct expenses remains readable and preserves all journals',()=>{
 const db=nodeStore();try{const archive=setup(db,2);archive.schemaVersion=16;for(const t of ['m_bom','m_order','m_completion','m_cancel'])delete archive.data[t];for(const t of ['r_unit','r_contract','r_event','r_invoice'])delete archive.data[t];for(const t of ['x_task','x_task_status','x_time','x_time_void'])delete archive.data[t];for(const t of ['x_project','x_project_status','x_project_alloc','x_project_release'])delete archive.data[t];for(const t of ['a_asset_control','a_asset_intent','a_asset','a_asset_event'])delete archive.data[t];for(const t of ['h_claim_control','h_claim_intent','h_claim','h_claim_decision','h_claim_payment','h_claim_void'])delete archive.data[t];for(const t of ['h_payroll_control','h_payroll_intent','h_payroll_run','h_payroll_slip','h_payroll_payment','h_payroll_allocation','h_payroll_void'])delete archive.data[t];delete archive.data.h_day;for(const t of ['h_employee','h_profile','h_compensation'])delete archive.data[t];for(const t of ['e_expense','e_reversal'])delete archive.data[t];const before=workspaceState(db,a);assert.equal(restoreWorkspace(db,b,archive).restored,5);assert.deepEqual(workspaceState(db,b).ledger,before.ledger);}finally{db.close();}
});

test('v17 archive predating HR restores without invented employee records',()=>{
 const db=nodeStore();try{const archive=setup(db,2);archive.schemaVersion=17;for(const t of ['m_bom','m_order','m_completion','m_cancel'])delete archive.data[t];for(const t of ['r_unit','r_contract','r_event','r_invoice'])delete archive.data[t];for(const t of ['x_task','x_task_status','x_time','x_time_void'])delete archive.data[t];for(const t of ['x_project','x_project_status','x_project_alloc','x_project_release'])delete archive.data[t];for(const t of ['a_asset_control','a_asset_intent','a_asset','a_asset_event'])delete archive.data[t];for(const t of ['h_claim_control','h_claim_intent','h_claim','h_claim_decision','h_claim_payment','h_claim_void'])delete archive.data[t];for(const t of ['h_payroll_control','h_payroll_intent','h_payroll_run','h_payroll_slip','h_payroll_payment','h_payroll_allocation','h_payroll_void'])delete archive.data[t];delete archive.data.h_day;for(const t of ['h_employee','h_profile','h_compensation'])delete archive.data[t];const before=workspaceState(db,a);assert.equal(restoreWorkspace(db,b,archive).restored,5);assert.deepEqual(workspaceState(db,b).ledger,before.ledger);}finally{db.close();}
});

test('v18 archive predating attendance remains readable without manufactured time records',()=>{
 const db=nodeStore();try{const archive=setup(db,2);archive.schemaVersion=18;for(const t of ['m_bom','m_order','m_completion','m_cancel'])delete archive.data[t];for(const t of ['r_unit','r_contract','r_event','r_invoice'])delete archive.data[t];for(const t of ['x_task','x_task_status','x_time','x_time_void'])delete archive.data[t];for(const t of ['x_project','x_project_status','x_project_alloc','x_project_release'])delete archive.data[t];for(const t of ['a_asset_control','a_asset_intent','a_asset','a_asset_event'])delete archive.data[t];for(const t of ['h_claim_control','h_claim_intent','h_claim','h_claim_decision','h_claim_payment','h_claim_void'])delete archive.data[t];for(const t of ['h_payroll_control','h_payroll_intent','h_payroll_run','h_payroll_slip','h_payroll_payment','h_payroll_allocation','h_payroll_void'])delete archive.data[t];delete archive.data.h_day;const before=workspaceState(db,a);assert.equal(restoreWorkspace(db,b,archive).restored,5);assert.deepEqual(workspaceState(db,b).ledger,before.ledger);}finally{db.close();}
});

test('v19 archive predating payroll restores without invented pay runs',()=>{
 const db=nodeStore();try{const archive=setup(db,2);archive.schemaVersion=19;for(const t of ['m_bom','m_order','m_completion','m_cancel'])delete archive.data[t];for(const t of ['r_unit','r_contract','r_event','r_invoice'])delete archive.data[t];for(const t of ['x_task','x_task_status','x_time','x_time_void'])delete archive.data[t];for(const t of ['x_project','x_project_status','x_project_alloc','x_project_release'])delete archive.data[t];for(const t of ['a_asset_control','a_asset_intent','a_asset','a_asset_event'])delete archive.data[t];for(const t of ['h_claim_control','h_claim_intent','h_claim','h_claim_decision','h_claim_payment','h_claim_void'])delete archive.data[t];for(const t of ['h_payroll_control','h_payroll_intent','h_payroll_run','h_payroll_slip','h_payroll_payment','h_payroll_allocation','h_payroll_void'])delete archive.data[t];const before=workspaceState(db,a);assert.equal(restoreWorkspace(db,b,archive).restored,5);assert.deepEqual(workspaceState(db,b).ledger,before.ledger);}finally{db.close();}
});

test('v20 archive predating employee claims remains compatible',()=>{
 const db=nodeStore();try{const archive=setup(db,2);archive.schemaVersion=20;for(const t of ['m_bom','m_order','m_completion','m_cancel'])delete archive.data[t];for(const t of ['r_unit','r_contract','r_event','r_invoice'])delete archive.data[t];for(const t of ['x_task','x_task_status','x_time','x_time_void'])delete archive.data[t];for(const t of ['x_project','x_project_status','x_project_alloc','x_project_release'])delete archive.data[t];for(const t of ['a_asset_control','a_asset_intent','a_asset','a_asset_event'])delete archive.data[t];for(const t of ['h_claim_control','h_claim_intent','h_claim','h_claim_decision','h_claim_payment','h_claim_void'])delete archive.data[t];const before=workspaceState(db,a);assert.equal(restoreWorkspace(db,b,archive).restored,5);assert.deepEqual(workspaceState(db,b).ledger,before.ledger);}finally{db.close();}
});

test('v21 archive predating assets restores exact historical journals',()=>{
 const db=nodeStore();try{const archive=setup(db,2);archive.schemaVersion=21;for(const t of ['m_bom','m_order','m_completion','m_cancel'])delete archive.data[t];for(const t of ['r_unit','r_contract','r_event','r_invoice'])delete archive.data[t];for(const t of ['x_task','x_task_status','x_time','x_time_void'])delete archive.data[t];for(const t of ['x_project','x_project_status','x_project_alloc','x_project_release'])delete archive.data[t];for(const t of ['a_asset_control','a_asset_intent','a_asset','a_asset_event'])delete archive.data[t];const before=workspaceState(db,a);assert.equal(restoreWorkspace(db,b,archive).restored,5);assert.deepEqual(workspaceState(db,b).ledger,before.ledger);}finally{db.close();}
});

test('v22 archive predating project analytics stays readable',()=>{
 const db=nodeStore();try{const archive=setup(db,2);archive.schemaVersion=22;for(const t of ['m_bom','m_order','m_completion','m_cancel'])delete archive.data[t];for(const t of ['r_unit','r_contract','r_event','r_invoice'])delete archive.data[t];for(const t of ['x_task','x_task_status','x_time','x_time_void'])delete archive.data[t];for(const t of ['x_project','x_project_status','x_project_alloc','x_project_release'])delete archive.data[t];const before=workspaceState(db,a);assert.equal(restoreWorkspace(db,b,archive).restored,5);assert.deepEqual(workspaceState(db,b).ledger,before.ledger);}finally{db.close();}
});

test('v23 archive predating project time stays readable without fake timesheets',()=>{
 const db=nodeStore();try{const archive=setup(db,2);archive.schemaVersion=23;for(const t of ['m_bom','m_order','m_completion','m_cancel'])delete archive.data[t];for(const t of ['r_unit','r_contract','r_event','r_invoice'])delete archive.data[t];for(const t of ['x_task','x_task_status','x_time','x_time_void'])delete archive.data[t];const before=workspaceState(db,a);assert.equal(restoreWorkspace(db,b,archive).restored,5);assert.deepEqual(workspaceState(db,b).ledger,before.ledger);}finally{db.close();}
});

test('v24 archive predating rentals remains readable without fabricated contracts',()=>{
 const db=nodeStore();try{const archive=setup(db,2);archive.schemaVersion=24;for(const t of ['m_bom','m_order','m_completion','m_cancel'])delete archive.data[t];for(const t of ['r_unit','r_contract','r_event','r_invoice'])delete archive.data[t];const before=workspaceState(db,a);assert.equal(restoreWorkspace(db,b,archive).restored,5);assert.deepEqual(workspaceState(db,b).ledger,before.ledger);assert.equal(db.rows('SELECT COUNT(*) n FROM r_contract WHERE tenant=?',b.tenant)[0].n,0);}finally{db.close();}
});

test('v25 archive predating manufacturing remains readable',()=>{
 const db=nodeStore();try{const archive=setup(db,2);archive.schemaVersion=25;for(const t of ['m_bom','m_order','m_completion','m_cancel'])delete archive.data[t];const before=workspaceState(db,a);assert.equal(restoreWorkspace(db,b,archive).restored,5);assert.deepEqual(workspaceState(db,b).ledger,before.ledger);}finally{db.close();}
});
