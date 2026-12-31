import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveItem,createWorkspaceAccount,issueStockEntry,createWorkspaceBOM,createWorkspaceWorkOrder,completeWorkspaceWorkOrder,cancelWorkspaceWorkOrder,readWorkspaceManufacturing,workspaceState,workspaceExport,restoreWorkspace} from '../app/workspace.mjs';
const a={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'};
test('actual whole-batch manufacturing converts FIFO inputs into output atomically and preserves inventory value',()=>{
 const db=nodeStore();try{
 initializeWorkspace(db);saveCompany(db,a,{name:'Factory',legalName:'Factory',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
 for(const code of ['RAW','PART','FG'])saveItem(db,a,{code,name:code,stock:true,wholeUnit:true,warehouse:'MAIN'});
 createWorkspaceAccount(db,a,{code:'5209',name:'Manufacturing clearing',root:'Expense',control:'ordinary'});
 const date='2026-12-01',receipt={requestId:'stock',date,purpose:'Material Receipt',differenceAccount:'5209',memo:'Opening stock',lines:[{item:'RAW',warehouse:'MAIN',quantity:'6',rateMinor:5000},{item:'PART',warehouse:'MAIN',quantity:'2',rateMinor:5500}]};issueStockEntry(db,a,receipt);
 const bom=createWorkspaceBOM(db,a,{requestId:'bom',number:'B1',name:'BOM',output:'FG',batchSize:2,materials:[{item:'RAW',quantity:3},{item:'PART',quantity:1}]});
 assert.throws(()=>createWorkspaceBOM(db,a,{requestId:'cycle',number:'B2',name:'Cycle',output:'RAW',batchSize:1,materials:[{item:'FG',quantity:1}]}),/Circular/);
 const order=createWorkspaceWorkOrder(db,a,{requestId:'wo',bom:bom.id,quantity:4,sourceWarehouse:'MAIN',targetWarehouse:'MAIN',date}),cmd={requestId:'complete',order:order.id,date,differenceAccount:'5209',quantity:4};
 const pre=workspaceState(db,a);assert.throws(()=>completeWorkspaceWorkOrder(db,{...a,role:'viewer'},cmd),/Permission/);
 const result=completeWorkspaceWorkOrder(db,a,cmd);assert.equal(JSON.parse(result.result).valueMinor,41000);assert.equal(JSON.parse(result.result).unitRateMinor,10250);
 assert.equal(completeWorkspaceWorkOrder(db,a,cmd).replayed,true);assert.throws(()=>completeWorkspaceWorkOrder(db,a,{...cmd,requestId:'different'}),/already completed/);
 const post=workspaceState(db,a);assert.equal(post.documents.length,pre.documents.length+2);assert.deepEqual(post.ledger.map(r=>[r.account,r.debit-r.credit]),pre.ledger.map(r=>[r.account,r.debit-r.credit]));
 assert.equal(post.stocks.find(x=>x.item==='FG').qty,4);assert.equal(post.stocks.find(x=>x.item==='FG').value,41000);
 assert.equal(readWorkspaceManufacturing(db,a).orders[0].completion,result.id);
 const second=createWorkspaceWorkOrder(db,a,{requestId:'wo2',bom:bom.id,quantity:4,sourceWarehouse:'MAIN',targetWarehouse:'MAIN',date});
 const beforeFailure=workspaceState(db,a);assert.throws(()=>completeWorkspaceWorkOrder(db,a,{...cmd,order:second.id,requestId:'missing-stock'}),/stock|FIFO/i);assert.deepEqual(workspaceState(db,a),beforeFailure);
 const b={...a,tenant:'WS-00000002-0000-4000-8000-000000000000'},archive=workspaceExport(db,a);assert.equal(archive.schemaVersion,32);
 const bad=structuredClone(archive);bad.data.m_completion[0].result='{}';assert.throws(()=>restoreWorkspace(db,b,bad),/archive event parity/);assert.equal(workspaceState(db,b).company,null);
 assert.equal(restoreWorkspace(db,b,archive).restored,3);assert.deepEqual(workspaceState(db,b).ledger,post.ledger);assert.equal(readWorkspaceManufacturing(db,b).orders[0].completion,result.id);
 // The FIFO issue is executed first; a fractional finished-unit value
 // must roll back both stock and number allocation rather than truncate.
 issueStockEntry(db,a,{...receipt,requestId:'restock',lines:[{item:'RAW',warehouse:'MAIN',quantity:'6',rateMinor:1},{item:'PART',warehouse:'MAIN',quantity:'2',rateMinor:2}]});
 const beforeFraction=workspaceState(db,a);assert.throws(()=>completeWorkspaceWorkOrder(db,a,{...cmd,order:second.id,requestId:'fractional'}),/Fractional manufacturing/);assert.deepEqual(workspaceState(db,a),beforeFraction);
 }finally{db.close();}
});


test('partial whole batches use actual FIFO cost per completion; cancellation closes only unproduced remainder',()=>{
 const db=nodeStore();try{
 initializeWorkspace(db);saveCompany(db,a,{name:'Factory',legalName:'Factory',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
 for(const code of ['RAW','FG'])saveItem(db,a,{code,name:code,stock:true,wholeUnit:true,warehouse:'MAIN'});
 createWorkspaceAccount(db,a,{code:'5209',name:'Manufacturing clearing',root:'Expense',control:'ordinary'});
 const date='2026-12-01',rec={requestId:'r1',date,purpose:'Material Receipt',differenceAccount:'5209',memo:'Raw',lines:[{item:'RAW',warehouse:'MAIN',quantity:'2',rateMinor:1000}]};issueStockEntry(db,a,rec);issueStockEntry(db,a,{...rec,requestId:'r2',lines:[{...rec.lines[0],quantity:'6',rateMinor:2000}]});
 const bom=createWorkspaceBOM(db,a,{requestId:'b',number:'B1',name:'BOM',output:'FG',batchSize:2,materials:[{item:'RAW',quantity:2}]});
 const order=createWorkspaceWorkOrder(db,a,{requestId:'w',bom:bom.id,quantity:8,sourceWarehouse:'MAIN',targetWarehouse:'MAIN',date}),cmd={requestId:'c1',order:order.id,date,differenceAccount:'5209',quantity:2};
 const first=completeWorkspaceWorkOrder(db,a,cmd);assert.equal(JSON.parse(first.result).valueMinor,2000);
 const second=completeWorkspaceWorkOrder(db,a,{...cmd,requestId:'c2',quantity:4});assert.equal(JSON.parse(second.result).valueMinor,8000);
 assert.equal(completeWorkspaceWorkOrder(db,a,cmd).replayed,true);assert.throws(()=>completeWorkspaceWorkOrder(db,a,{...cmd,requestId:'over',quantity:4}),/exceeds remaining/);
 const before=workspaceState(db,a),cancel={requestId:'cancel',order:order.id,date,reason:'Demand cancelled'};
 const cancelled=cancelWorkspaceWorkOrder(db,a,cancel);assert.equal(JSON.parse(cancelled.result).cancelled,2);
 assert.equal(cancelWorkspaceWorkOrder(db,a,cancel).replayed,true);assert.deepEqual(workspaceState(db,a),before);
 assert.throws(()=>completeWorkspaceWorkOrder(db,a,{...cmd,requestId:'after-cancel'}),/cancelled/);
 const row=readWorkspaceManufacturing(db,a).orders[0];assert.equal(row.status,'Cancelled');assert.equal(row.completed,6);assert.equal(row.remaining,2);assert.equal(row.completions.length,2);
 const b={...a,tenant:'WS-00000003-0000-4000-8000-000000000000'},archive=workspaceExport(db,a);assert.equal(restoreWorkspace(db,b,archive).restored,6);assert.deepEqual(workspaceState(db,b).ledger,before.ledger);
 assert.equal(readWorkspaceManufacturing(db,b).orders[0].status,'Cancelled');
 assert.throws(()=>readWorkspaceManufacturing(db,{...a,role:'sales'}),/Permission/);
 }finally{db.close();}
});
