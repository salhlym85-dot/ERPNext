import test from 'node:test';import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveItem,createWorkspaceAccount,issueStockEntry,createWorkspaceBOM,createWorkspaceWorkOrder,completeWorkspaceWorkOrder,workspaceManufacturingDetail,workspaceState,workspacePrint,workspaceExport} from '../app/workspace.mjs';
test('1001 actual manufacturing completion batches retain all FIFO value and print history beyond the old cap',()=>{
 const db=nodeStore(),a={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},date='2026-12-01';try{
 initializeWorkspace(db);saveCompany(db,a,{name:'Factory',legalName:'Factory',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});for(const code of ['RAW','FG'])saveItem(db,a,{code,name:code,stock:true,wholeUnit:true,warehouse:'MAIN'});createWorkspaceAccount(db,a,{code:'5209',name:'Manufacturing clearing',root:'Expense',control:'ordinary'});
 issueStockEntry(db,a,{requestId:'stock',date,purpose:'Material Receipt',differenceAccount:'5209',memo:'Raw',lines:[{item:'RAW',warehouse:'MAIN',quantity:'1001',rateMinor:100}]});
 const b=createWorkspaceBOM(db,a,{requestId:'b',number:'B1',name:'Batch',output:'FG',batchSize:1,materials:[{item:'RAW',quantity:1}]}),o=createWorkspaceWorkOrder(db,a,{requestId:'w',bom:b.id,quantity:1001,sourceWarehouse:'MAIN',targetWarehouse:'MAIN',date});
 let last;for(let i=0;i<1001;i++)last=completeWorkspaceWorkOrder(db,a,{requestId:'c-'+i,order:o.id,date,differenceAccount:'5209',quantity:1});
 const d=workspaceManufacturingDetail(db,a,{kind:'order',id:o.id,page:9999});assert.equal(d.order.completed,1001);assert.equal(d.order.remaining,0);assert.equal(d.order.valueMinor,100100);assert.equal(d.rows.count,1001);assert.equal(d.rows.pages,41);
 const state=workspaceState(db,a);assert.equal(state.stocks.find(r=>r.item==='FG').qty,1001);assert.equal(state.stocks.find(r=>r.item==='FG').value,100100);assert.equal(state.stocks.find(r=>r.item==='RAW')?.qty??0,0);assert.equal(state.ledger.reduce((n,r)=>n+r.debit-r.credit,0),0);
 assert.ok(workspacePrint(db,a,o.id).includes(last.id));const archive=workspaceExport(db,a);assert.equal(archive.data.m_completion.length,1001);console.log(JSON.stringify({batches:1001,finishedQuantity:1001,valueMinor:100100,pages:d.rows.pages,archiveBytes:Buffer.byteLength(JSON.stringify(archive))}));
 }finally{db.close();}
});
