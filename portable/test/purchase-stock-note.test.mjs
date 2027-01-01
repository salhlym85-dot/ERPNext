import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueInvoice,issueReturn,issueTrade,issueFulfillment,issueFulfillmentCredit,issueStockEntry,createWorkspaceAccount,createWorkspaceBOM,createWorkspaceWorkOrder,completeWorkspaceWorkOrder,issueWorkspacePriceNote,workspaceState,workspaceExport,restoreWorkspace,workspacePrint,createWorkspaceBranch,createWorkspaceBranchWarehouse,workspaceStockLedger} from '../app/workspace.mjs';
const a={tenant:'WS-00000081-0000-4000-8000-000000000000',login:'owner',role:'owner'},b={...a,tenant:'WS-00000082-0000-4000-8000-000000000000'},date='2026-12-31';
const base={date,kind:'Purchase Invoice',party:'SUP',lines:[{item:'A',warehouse:'MAIN',quantity:'10',unitPrice:'100'}],discount:'0',included:false};
function setup(){const db=nodeStore();initializeWorkspace(db);saveCompany(db,a,{name:'Price',legalName:'Price',vat:'',city:'',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});saveParty(db,a,{code:'SUP',kind:'Supplier',name:'Supplier',vat:'',city:''});saveParty(db,a,{code:'C',kind:'Customer',name:'Customer',vat:'',city:''});saveItem(db,a,{code:'A',name:'Stock',stock:true,wholeUnit:true,warehouse:'MAIN'});return db;}
test('supplier price credit follows source through sale and warehouse transfer, adjusts actual inventory and COGS with immutable zero-quantity rows',()=>{
 const db=setup();try{
  const inv=issueInvoice(db,a,{...base,requestId:'buy'});
  issueInvoice(db,a,{...base,requestId:'sale',kind:'Sales Invoice',party:'C',lines:[{item:'A',warehouse:'MAIN',quantity:'4',unitPrice:'200'}]});
  createWorkspaceBranch(db,a,{requestId:'branch',code:'WEST',nameAr:'غرب',nameEn:'West',city:''});createWorkspaceBranchWarehouse(db,a,{requestId:'warehouse',branch:'WEST',warehouse:'WW',name:'West warehouse'});
  issueStockEntry(db,a,{requestId:'transfer',date,purpose:'Material Transfer',differenceAccount:null,memo:'Transfer',lines:[{item:'A',fromWarehouse:'MAIN',toWarehouse:'WW',quantity:'3'}]});
  const before=workspaceState(db,a),n=issueWorkspacePriceNote(db,a,{requestId:'rebate',original:inv.id,date,direction:'Credit',reason:'New supplier discount',lines:[{originalLineIndex:0,netMinor:10000}]});
  assert.equal(n.stockCostAdjustment,true);assert.equal(n.calculation.netMinor,-10000);assert.equal(n.calculation.taxMinor,-1500);assert.equal(n.costAllocation[0].inventoryMinor,-6000);
  assert.equal(n.costAllocation[0].expenses[0].amountMinor,-4000);assert.equal(n.stocks.length,2);assert.ok(n.stocks.every(s=>s.quantity===0&&s.valueDiffMinor===-3000));
  const after=workspaceState(db,a);assert.deepEqual(after.stocks.map(s=>[s.warehouse,s.qty,s.value]),[['MAIN',3,27000],['WW',3,27000]]);
  assert.equal(n.gl.reduce((x,g)=>x+g.debit-g.credit,0),0);
  assert.equal(issueWorkspacePriceNote(db,a,{requestId:'rebate',original:inv.id,date,direction:'Credit',reason:'New supplier discount',lines:[{originalLineIndex:0,netMinor:10000}]}).replayed,true);
  assert.equal(workspaceStockLedger(db,a,{item:'A',warehouse:'MAIN',from:date,to:date,page:1}).rows.at(-1).quantity,0);
  const s=issueInvoice(db,a,{...base,requestId:'after',kind:'Sales Invoice',party:'C',lines:[{item:'A',warehouse:'WW',quantity:'1',unitPrice:'200'}]});assert.equal(s.stocks[0].valueDiffMinor,-9000);
  const debit=issueWorkspacePriceNote(db,a,{requestId:'price-up',original:inv.id,date,direction:'Debit',reason:'Later supplier correction',lines:[{originalLineIndex:0,netMinor:5000}]});assert.equal(debit.costAllocation[0].inventoryMinor,2500);assert.equal(debit.costAllocation[0].expenses[0].amountMinor,2500);
  assert.match(workspacePrint(db,a,n.id),/Purchase cost adjustment/);
  const archive=workspaceExport(db,a);assert.equal(archive.schemaVersion,42);assert.throws(()=>restoreWorkspace(db,b,{...archive,schemaVersion:41}),/requires archive v42/);restoreWorkspace(db,b,archive);assert.deepEqual(workspaceState(db,b).ledger,workspaceState(db,a).ledger);assert.deepEqual(workspaceState(db,b).stocks,workspaceState(db,a).stocks);
 }finally{db.close();}
});

test('price note preceding partial supplier goods return uses the revised commercial amount and adjusts the exact remaining lot',()=>{
 const db=setup();try{
  const inv=issueInvoice(db,a,{...base,requestId:'buy'});
  issueWorkspacePriceNote(db,a,{requestId:'credit',original:inv.id,date,direction:'Credit',reason:'Price reduction',lines:[{originalLineIndex:0,netMinor:10000}]});
  const r=issueReturn(db,a,{requestId:'return',original:inv.id,date,lines:[{originalLineIndex:0,quantity:'2'}]});assert.equal(r.calculation.netMinor,-18000);assert.equal(r.stocks[0].valueDiffMinor,-18000);
  const note=issueWorkspacePriceNote(db,a,{requestId:'second',original:inv.id,date,direction:'Credit',reason:'Additional discount',lines:[{originalLineIndex:0,netMinor:8000}]});assert.equal(note.costAllocation[0].inventoryMinor,-8000);assert.equal(note.stocks[0].balanceValueMinor,64000);
  restoreWorkspace(db,b,workspaceExport(db,a));assert.deepEqual(workspaceState(db,b).ledger,workspaceState(db,a).ledger);
 }finally{db.close();}
});
test('a billed receipt credit follows the specific billed positions, not the entire physical receipt',()=>{
 const db=setup();try{
  const order=issueTrade(db,a,{...base,requestId:'po',kind:'Purchase Order',original:null});
  issueFulfillment(db,a,{requestId:'receive',date,order:order.id,event:'Receive',lines:[{lineIndex:0,quantity:10}]});
  const billed=issueFulfillment(db,a,{requestId:'bill',date,order:order.id,event:'Bill',lines:[{lineIndex:0,quantity:4}]});
  issueInvoice(db,a,{...base,requestId:'sale',kind:'Sales Invoice',party:'C',lines:[{item:'A',warehouse:'MAIN',quantity:'2',unitPrice:'200'}]});
  const note=issueWorkspacePriceNote(db,a,{requestId:'rebate',original:billed.id,date,direction:'Credit',reason:'Supplier billed price correction',lines:[{originalLineIndex:0,netMinor:4000}]});
  assert.equal(note.costAllocation[0].inventoryMinor,-2000);assert.equal(note.costAllocation[0].expenses[0].amountMinor,-2000);assert.deepEqual(note.stocks[0].fifo.layers,[[2,9000],[6,10000]]);
  restoreWorkspace(db,b,workspaceExport(db,a));assert.deepEqual(workspaceState(db,b).ledger,workspaceState(db,a).ledger);
 }finally{db.close();}
});
test('source freight or purchase price correction follows raw materials into finished goods and sold products',()=>{
 const db=setup();try{
  const inv=issueInvoice(db,a,{...base,requestId:'buy'});
  saveItem(db,a,{code:'FG',name:'Goods',stock:true,wholeUnit:true,warehouse:'MAIN'});createWorkspaceAccount(db,a,{code:'5209',name:'Manufacturing clearing',root:'Expense',control:'ordinary'});
  const bom=createWorkspaceBOM(db,a,{requestId:'bom',number:'B1',name:'BOM',output:'FG',batchSize:1,materials:[{item:'A',quantity:2}]});
  const wo=createWorkspaceWorkOrder(db,a,{requestId:'wo',bom:bom.id,quantity:2,sourceWarehouse:'MAIN',targetWarehouse:'MAIN',date});completeWorkspaceWorkOrder(db,a,{requestId:'complete',order:wo.id,date,differenceAccount:'5209',quantity:2});
  issueInvoice(db,a,{...base,requestId:'sale-fg',kind:'Sales Invoice',party:'C',lines:[{item:'FG',warehouse:'MAIN',quantity:'1',unitPrice:'300'}]});
  const note=issueWorkspacePriceNote(db,a,{requestId:'rebate',original:inv.id,date,direction:'Credit',reason:'Supplier discount',lines:[{originalLineIndex:0,netMinor:10000}]});
  assert.equal(note.costAllocation[0].inventoryMinor,-8000);assert.equal(note.costAllocation[0].expenses[0].amountMinor,-2000);assert.equal(note.stocks.find(s=>s.item==='A').valueDiffMinor,-6000);assert.equal(note.stocks.find(s=>s.item==='FG').valueDiffMinor,-2000);
  restoreWorkspace(db,b,workspaceExport(db,a));assert.deepEqual(workspaceState(db,b).ledger,workspaceState(db,a).ledger);
 }finally{db.close();}
});

test('a complete supplier rebate preserves zero-cost on-hand quantity, transfer and sale without fictitious COGS',()=>{
 const db=setup();try{
  const inv=issueInvoice(db,a,{...base,requestId:'buy',lines:[{item:'A',warehouse:'MAIN',quantity:'3',unitPrice:'100'}]});
  const note=issueWorkspacePriceNote(db,a,{requestId:'full-rebate',original:inv.id,date,direction:'Credit',reason:'Full supplier rebate',lines:[{originalLineIndex:0,netMinor:30000}]});
  assert.equal(note.stocks[0].balanceQty,3);assert.equal(note.stocks[0].balanceValueMinor,0);assert.equal(note.stocks[0].rateMinor,0);
  createWorkspaceBranch(db,a,{requestId:'branch',code:'WEST',nameAr:'غرب',nameEn:'West',city:''});createWorkspaceBranchWarehouse(db,a,{requestId:'warehouse',branch:'WEST',warehouse:'WW',name:'West warehouse'});
  const transfer=issueStockEntry(db,a,{requestId:'zero-transfer',date,purpose:'Material Transfer',differenceAccount:null,memo:'Zero value transfer',lines:[{item:'A',fromWarehouse:'MAIN',toWarehouse:'WW',quantity:'2'}]});assert.equal(transfer.valueMinor,0);assert.deepEqual(transfer.gl,[]);
  const sale=issueInvoice(db,a,{...base,requestId:'zero-cost-sale',kind:'Sales Invoice',party:'C',lines:[{item:'A',warehouse:'WW',quantity:'1',unitPrice:'150'}]});assert.equal(sale.stocks[0].valueDiffMinor,0);assert.ok(!sale.gl.some(l=>l.account.startsWith('5101')));
  const issue=issueStockEntry(db,a,{requestId:'zero-issue',date,purpose:'Material Issue',differenceAccount:'5101',memo:'Free stock issued',lines:[{item:'A',warehouse:'MAIN',quantity:'1'}]});assert.equal(issue.valueMinor,0);assert.deepEqual(issue.gl,[]);
  restoreWorkspace(db,b,workspaceExport(db,a));assert.deepEqual(workspaceState(db,b).ledger,workspaceState(db,a).ledger);
 }finally{db.close();}
});

test('multiple original lines on the same SKU are revalued sequentially and preserve unrelated stock; tampered adjustment rolls back',()=>{
 const db=setup();try{
  const inv=issueInvoice(db,a,{...base,requestId:'buy',lines:[{item:'A',warehouse:'MAIN',quantity:'2',unitPrice:'100'},{item:'A',warehouse:'MAIN',quantity:'3',unitPrice:'200'}]});
  const cmd={requestId:'multi',original:inv.id,date,direction:'Credit',reason:'Two source rows',lines:[{originalLineIndex:0,netMinor:1000},{originalLineIndex:1,netMinor:3000}]};
  const before=workspaceExport(db,a);const broken={...db,run(sql,...args){if(sql.startsWith('INSERT INTO p_doc')){const r=JSON.parse(args[5]);if(r.stockCostAdjustment){r.costAllocation[0].inventoryMinor++;args[5]=JSON.stringify(r);}}return db.run(sql,...args);}};
  assert.throws(()=>issueWorkspacePriceNote(broken,a,cmd),/Invalid stock cost note seal/);assert.deepEqual(workspaceExport(db,a).data,before.data);
  const note=issueWorkspacePriceNote(db,a,cmd);assert.equal(note.stocks.length,2);assert.equal(note.stocks[1].seq,note.stocks[0].seq+1);assert.deepEqual(note.stocks[1].fifo.layers,[[2,9500],[3,19000]]);
  const branchActor={...a,role:'accountant',roleProfile:{branchCodes:['MAIN'],viewModules:['purchasing','inventory','accounting'],operations:['price-note'],costs:true,profits:true}};
  assert.throws(()=>issueWorkspacePriceNote(db,branchActor,{...cmd,requestId:'scoped'}),/Permission denied/);
  restoreWorkspace(db,b,workspaceExport(db,a));assert.deepEqual(workspaceState(db,b).stocks,workspaceState(db,a).stocks);
 }finally{db.close();}
});
