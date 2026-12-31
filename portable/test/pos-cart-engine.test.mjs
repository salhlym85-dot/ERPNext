import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueStockEntry,createWorkspacePOSTerminal,setWorkspacePOSPrice,openWorkspacePOSShift,closeWorkspacePOSShift,createWorkspacePOSTable,createWorkspacePOSCart,reviseWorkspacePOSCart,checkoutWorkspacePOSCart,cancelWorkspacePOSCart,dispatchWorkspacePOSKitchen,readWorkspacePOSCarts,workspaceState,workspaceExport,restoreWorkspace} from '../app/workspace.mjs';
const owner={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},cashier={...owner,login:'cashier',role:'sales'};
test('first item persists a table draft, optimistic revisions and atomic checkout release without duplicate financial activity',()=>{
 const db=nodeStore();try{
 const date='2026-12-01';initializeWorkspace(db);saveCompany(db,owner,{name:'Restaurant',legalName:'Restaurant',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
 saveParty(db,owner,{code:'C',kind:'Customer',name:'Walk-in',vat:'',city:''});saveItem(db,owner,{code:'FOOD',name:'Food',stock:true,wholeUnit:true,warehouse:'MAIN'});
 issueStockEntry(db,owner,{requestId:'stock',date,purpose:'Material Receipt',differenceAccount:'5101',memo:'Stock',lines:[{item:'FOOD',warehouse:'MAIN',quantity:'4',rateMinor:1000}]});
 const terminal=createWorkspacePOSTerminal(db,owner,{requestId:'t',number:'T1',name:'Till',warehouse:'MAIN',customer:'C',taxInclusive:true,operators:['cashier'],methods:[{method:'CASH',kind:'Cash',account:'1102'}]});
 setWorkspacePOSPrice(db,owner,{requestId:'price',terminal:terminal.id,item:'FOOD',date,priceMinor:1150});
 const shift=openWorkspacePOSShift(db,cashier,{requestId:'open',terminal:terminal.id,date,openingCashMinor:0}),table=createWorkspacePOSTable(db,owner,{requestId:'table',terminal:terminal.id,number:'01',name:'Table one',kitchenRequired:true});
 const prior=workspaceState(db,owner),draft={requestId:'draft',shift:shift.id,table:table.id,customer:null,lines:[{item:'FOOD',quantity:'1'}]};
 const c=createWorkspacePOSCart(db,cashier,draft);assert.equal(createWorkspacePOSCart(db,cashier,draft).replayed,true);
 assert.equal(readWorkspacePOSCarts(db,cashier).tables[0].occupied,true);assert.deepEqual(workspaceState(db,owner),prior);
 assert.throws(()=>createWorkspacePOSCart(db,cashier,{...draft,requestId:'other'}),/occupied/);
 assert.throws(()=>closeWorkspacePOSShift(db,cashier,{requestId:'close',shift:shift.id,countedCashMinor:0,reason:''}),/drafts/);
 const k1=dispatchWorkspacePOSKitchen(db,cashier,{requestId:'kitchen1',cart:c.id,expectedRevision:1});assert.deepEqual(JSON.parse(k1.result).changes,[{item:'FOOD',direction:'Add',quantity:'1'}]);
 const v={requestId:'revision',cart:c.id,expectedRevision:1,customer:null,lines:[{item:'FOOD',quantity:'2'}]};reviseWorkspacePOSCart(db,cashier,v);
 assert.throws(()=>reviseWorkspacePOSCart(db,cashier,{...v,requestId:'stale'}),/revision conflict/);
 setWorkspacePOSPrice(db,owner,{requestId:'new-price',terminal:terminal.id,item:'FOOD',date,priceMinor:2300});
 const k2=dispatchWorkspacePOSKitchen(db,cashier,{requestId:'kitchen2',cart:c.id,expectedRevision:2});assert.deepEqual(JSON.parse(k2.result).changes,[{item:'FOOD',direction:'Add',quantity:'1'}]);
 const check={requestId:'checkout',cart:c.id,expectedRevision:2,payments:[{method:'CASH',amountMinor:2300,tenderedMinor:2300}]};
 assert.throws(()=>checkoutWorkspacePOSCart(db,cashier,check),/price changed/);assert.deepEqual(workspaceState(db,owner),prior);
 reviseWorkspacePOSCart(db,cashier,{...v,requestId:'refresh',expectedRevision:2});
 assert.throws(()=>checkoutWorkspacePOSCart(db,cashier,{...check,expectedRevision:3}),/equal invoice/);
 assert.equal(readWorkspacePOSCarts(db,cashier).tables[0].occupied,true);
 const final=checkoutWorkspacePOSCart(db,cashier,{...check,expectedRevision:3,payments:[{method:'CASH',amountMinor:4600,tenderedMinor:5000}]});assert.equal(JSON.parse(final.result).totalMinor,4600);
 assert.equal(checkoutWorkspacePOSCart(db,cashier,{...check,expectedRevision:3,payments:[{method:'CASH',amountMinor:4600,tenderedMinor:5000}]}).replayed,true);
 assert.equal(readWorkspacePOSCarts(db,cashier).tables[0].occupied,false);assert.equal(workspaceState(db,owner).stocks[0].qty,2);
 const c2=createWorkspacePOSCart(db,cashier,{...draft,requestId:'new'});dispatchWorkspacePOSKitchen(db,cashier,{requestId:'kitchen3',cart:c2.id,expectedRevision:1});const beforeCancel=workspaceState(db,owner),cancel={requestId:'cancel',cart:c2.id,expectedRevision:1,reason:'Customer left'};
 assert.throws(()=>cancelWorkspacePOSCart(db,cashier,cancel),/Permission/);const canceled=cancelWorkspacePOSCart(db,owner,cancel);assert.ok(JSON.parse(canceled.result).kitchen);assert.equal(readWorkspacePOSCarts(db,cashier).kitchens.at(-1).kind,'Cancel');assert.deepEqual(workspaceState(db,owner),beforeCancel);assert.equal(readWorkspacePOSCarts(db,cashier).tables[0].occupied,false);
 closeWorkspacePOSShift(db,cashier,{requestId:'close',shift:shift.id,countedCashMinor:4600,reason:''});
 const b={...owner,tenant:'WS-00000002-0000-4000-8000-000000000000'},archive=workspaceExport(db,owner);assert.equal(archive.schemaVersion,30);
 const tamper=structuredClone(archive);tamper.data.ps_kitchen[0].result='{}';assert.throws(()=>restoreWorkspace(db,b,tamper),/POS archive event parity/);assert.equal(workspaceState(db,b).company,null);
 assert.equal(restoreWorkspace(db,b,archive).restored,3);assert.deepEqual(workspaceState(db,b).ledger,workspaceState(db,owner).ledger);assert.equal(readWorkspacePOSCarts(db,b).tables[0].occupied,false);assert.equal(readWorkspacePOSCarts(db,b).kitchens.length,4);
 }finally{db.close();}
});

test('draft-only workspace locks historical quote tax policy and refuses unserved kitchen changes',()=>{
 const db=nodeStore();try{
 const date='2026-12-01',company={name:'Cafe',legalName:'Cafe',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500};
 initializeWorkspace(db);saveCompany(db,owner,company);
 saveParty(db,owner,{code:'C',kind:'Customer',name:'Walk-in',vat:'',city:''});saveItem(db,owner,{code:'DRINK',name:'Drink',stock:false,wholeUnit:false,warehouse:''});
 const t=createWorkspacePOSTerminal(db,owner,{requestId:'t',number:'CAFE',name:'Cafe',warehouse:'MAIN',customer:'C',taxInclusive:false,operators:['cashier'],methods:[{method:'CASH',kind:'Cash',account:'1102'}]});
 setWorkspacePOSPrice(db,owner,{requestId:'p',terminal:t.id,item:'DRINK',date,priceMinor:1000});
 const s=openWorkspacePOSShift(db,cashier,{requestId:'o',terminal:t.id,date,openingCashMinor:0}),tab=createWorkspacePOSTable(db,owner,{requestId:'tab',terminal:t.id,number:'01',name:'Table',kitchenRequired:true});
 const cart=createWorkspacePOSCart(db,cashier,{requestId:'c',shift:s.id,table:tab.id,customer:null,lines:[{item:'DRINK',quantity:'1'}]});
 assert.equal(workspaceState(db,owner).documents.length,0);assert.throws(()=>saveCompany(db,owner,{...company,taxRateBps:0}),/locked/);
 const checkout={requestId:'pay',cart:cart.id,expectedRevision:1,payments:[{method:'CASH',amountMinor:1150,tenderedMinor:1150}]};
 assert.throws(()=>checkoutWorkspacePOSCart(db,cashier,checkout),/kitchen/);
 dispatchWorkspacePOSKitchen(db,cashier,{requestId:'send',cart:cart.id,expectedRevision:1});
 assert.throws(()=>dispatchWorkspacePOSKitchen(db,cashier,{requestId:'same',cart:cart.id,expectedRevision:1}),/No kitchen/);
 reviseWorkspacePOSCart(db,cashier,{requestId:'rev',cart:cart.id,expectedRevision:1,customer:null,lines:[{item:'DRINK',quantity:'1.5'}]});
 assert.throws(()=>checkoutWorkspacePOSCart(db,cashier,{...checkout,expectedRevision:2}),/kitchen/);
 const archive=workspaceExport(db,owner),b={...owner,tenant:'WS-00000003-0000-4000-8000-000000000000'};
 assert.equal(restoreWorkspace(db,b,archive).restored,0);assert.equal(readWorkspacePOSCarts(db,b).tables[0].occupied,true);assert.equal(readWorkspacePOSCarts(db,b).carts[0].revision,2);
 }finally{db.close();}
});
