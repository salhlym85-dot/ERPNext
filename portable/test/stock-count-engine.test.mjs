import test from 'node:test';
import assert from 'node:assert/strict';
import {planStockCount,finishStockCount} from '../app/stock-count-engine.mjs';
const date='2026-12-31',balances={A:{seq:2,quantity:10,valueMinor:40000,date:'2026-12-30'},B:{seq:0,quantity:0,valueMinor:0,date:null},C:{seq:1,quantity:1,valueMinor:100,date:'2026-12-31'}};
const lines=[{item:'A',warehouse:'W',expectedSeq:2,expectedQuantity:10,countedQuantity:8,receiptRateMinor:null},{item:'B',warehouse:'W',expectedSeq:0,expectedQuantity:0,countedQuantity:3,receiptRateMinor:500},{item:'C',warehouse:'W',expectedSeq:1,expectedQuantity:1,countedQuantity:1,receiptRateMinor:null}];
test('count builds only positive/negative differences, no revaluation or invented zero movement',()=>{
 const p=planStockCount(date,lines,i=>balances[i]);
 assert.deepEqual(p.receiptLines,[{item:'B',warehouse:'W',quantity:'3',rateMinor:500}]);
 assert.deepEqual(p.issueLines,[{item:'A',warehouse:'W',quantity:'2'}]);
 const result=finishStockCount(p,{id:'SE1',stocks:[{item:'B',warehouse:'W',seq:1,quantity:3,balanceQty:3,balanceValueMinor:1500,valueDiffMinor:1500}]},{id:'SE2',stocks:[{item:'A',warehouse:'W',seq:3,quantity:-2,balanceQty:8,balanceValueMinor:32000,valueDiffMinor:-8000}]});
 assert.equal(result.lines[0].adjustmentValueMinor,-8000);assert.equal(result.lines[1].afterValueMinor,1500);assert.equal(result.lines[2].adjustmentDoc,null);
});
test('stale read even equal quantity, duplicate, backdating and invalid valuation fail closed',()=>{
 assert.throws(()=>planStockCount(date,[{...lines[0],expectedSeq:1}],i=>balances[i]),/refresh/);
 assert.throws(()=>planStockCount(date,[lines[0],lines[0]],i=>balances[i]),/Duplicate/);
 assert.throws(()=>planStockCount('2026-12-29',[lines[0]],i=>balances[i]),/Backdated/);
 assert.throws(()=>planStockCount(date,[{...lines[1],receiptRateMinor:null}],i=>balances[i]),/valuation/);
 assert.throws(()=>planStockCount(date,[{...lines[2],receiptRateMinor:100}],i=>balances[i]),/rate-only/);
});

import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveItem,saveWarehouse,createWorkspaceAccount,issueStockEntry,issueStockCount,workspaceState,workspaceExport,restoreWorkspace} from '../app/workspace.mjs';
const a={tenant:'WS-00000000-0000-4000-8000-000000000001',role:'owner',login:'owner'},b={tenant:'WS-00000000-0000-4000-8000-000000000002',role:'owner',login:'second'};
const setup={name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:date,taxRateBps:1500};
test('two count adjustments roll back together if the second posting fails; count zero, restore and immutability',()=>{
 const db=nodeStore();try{
  initializeWorkspace(db);saveCompany(db,a,setup);saveItem(db,a,{code:'A',name:'A',stock:true,wholeUnit:true,warehouse:'MAIN'});saveItem(db,a,{code:'B',name:'B',stock:true,wholeUnit:true,warehouse:'MAIN'});
  createWorkspaceAccount(db,a,{code:'5300',name:'Adjustment',root:'Expense',control:'ordinary'});
  issueStockEntry(db,a,{requestId:'initial',date:'2026-12-28',purpose:'Material Receipt',differenceAccount:'5300',memo:'initial',lines:[{item:'A',warehouse:'MAIN',quantity:'10',rateMinor:4000}]});
  const c={requestId:'physical',date,differenceAccount:'5300',memo:'count',lines:[{item:'A',warehouse:'MAIN',expectedSeq:1,expectedQuantity:10,countedQuantity:8,receiptRateMinor:null},{item:'B',warehouse:'MAIN',expectedSeq:0,expectedQuantity:0,countedQuantity:3,receiptRateMinor:500}]};
  const before=workspaceState(db,a);let inserts=0;const broken={...db,run(sql,...args){if(sql.startsWith('INSERT INTO p_doc')&&++inserts===2)throw Error('forced second posting failure');return db.run(sql,...args);}};
  assert.throws(()=>issueStockCount(broken,a,c),/forced second posting/);assert.deepEqual(workspaceState(db,a),before);
  const result=issueStockCount(db,a,c);assert.equal(result.id,'SC-2026-000001');assert.equal(result.lines[0].adjustmentValueMinor,-8000);assert.equal(result.lines[1].adjustmentValueMinor,1500);
  assert.equal(issueStockCount(db,a,c).replayed,true);assert.throws(()=>issueStockCount(db,a,{...c,memo:'altered'}),/conflict/);assert.throws(()=>db.run("UPDATE w_count SET result='{}' WHERE tenant=?",a.tenant),/Immutable/);
  const zero={...c,requestId:'zero',lines:[{item:'A',warehouse:'MAIN',expectedSeq:2,expectedQuantity:8,countedQuantity:8,receiptRateMinor:null}]};
  const beforeZero=workspaceState(db,a);assert.equal(issueStockCount(db,a,zero).receiptDoc,null);assert.deepEqual(workspaceState(db,a).ledger,beforeZero.ledger);
  const archive=workspaceExport(db,a);assert.equal(restoreWorkspace(db,b,archive).restored,3);assert.deepEqual(workspaceState(db,b).inventoryCounts,workspaceState(db,a).inventoryCounts);assert.deepEqual(workspaceState(db,b).stocks,workspaceState(db,a).stocks);
 }finally{db.close();}
});
test('same-quantity stale stock sequence is refused and zero-count locks fiscal dates',()=>{
 const db=nodeStore();try{
  initializeWorkspace(db);saveCompany(db,a,setup);saveWarehouse(db,a,{code:'T',name:'Transfer'});saveItem(db,a,{code:'A',name:'A',stock:true,wholeUnit:true,warehouse:'MAIN'});createWorkspaceAccount(db,a,{code:'5300',name:'Adjustment',root:'Expense',control:'ordinary'});
  issueStockEntry(db,a,{requestId:'initial',date:'2026-12-28',purpose:'Material Receipt',differenceAccount:'5300',memo:'initial',lines:[{item:'A',warehouse:'MAIN',quantity:'10',rateMinor:4000}]});
  for(const [requestId,fromWarehouse,toWarehouse] of [['out','MAIN','T'],['in','T','MAIN']])issueStockEntry(db,a,{requestId,date:'2026-12-29',purpose:'Material Transfer',differenceAccount:null,memo:'transfer',lines:[{item:'A',fromWarehouse,toWarehouse,quantity:'2'}]});
  const c={requestId:'stale',date,differenceAccount:'5300',memo:'count',lines:[{item:'A',warehouse:'MAIN',expectedSeq:1,expectedQuantity:10,countedQuantity:10,receiptRateMinor:null}]};
  assert.throws(()=>issueStockCount(db,a,c),/refresh/);
  saveCompany(db,b,setup);saveItem(db,b,{code:'A',name:'A',stock:true,wholeUnit:true,warehouse:'MAIN'});createWorkspaceAccount(db,b,{code:'5300',name:'Adjustment',root:'Expense',control:'ordinary'});
  const zero={...c,requestId:'zero',lines:[{item:'A',warehouse:'MAIN',expectedSeq:0,expectedQuantity:0,countedQuantity:0,receiptRateMinor:null}]};issueStockCount(db,b,zero);
  assert.throws(()=>saveCompany(db,b,{...setup,openTo:'2026-12-30'}),/locked/);
  assert.equal(issueStockCount(db,b,zero).replayed,true);
 }finally{db.close();}
});
