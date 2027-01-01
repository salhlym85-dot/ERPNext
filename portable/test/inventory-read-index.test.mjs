import test from 'node:test';import assert from 'node:assert/strict';import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveWarehouse,saveItem,createWorkspaceAccount,issueStockEntry,issueStockCount,issueTrade,issueReservation,issueInvoice,invoiceTrade,workspaceInventorySource,workspaceInventoryPagedSource,workspaceInventoryControls,workspaceStockLedger,workspaceExport,restoreWorkspace} from '../app/workspace.mjs';
import {unifiedReport} from '../app/report-preview.mjs';
import {stockEntrySearchReady} from '../app/inventory-history-index.mjs';
import {inventoryDirectory} from '../app/inventory-view.mjs';import {inventoryReadIndexReady} from '../app/inventory-read-index.mjs';
const a={tenant:'WS-00000001-0000-4000-8000-000000000000',role:'owner',login:'owner'},b={...a,tenant:'WS-00000002-0000-4000-8000-000000000000'},date='2026-12-31';
test('derived stocks and reservations retain exact FIFO values across bounded migration, new writes and restoration',()=>{
 const db=nodeStore(),target=nodeStore();try{
 initializeWorkspace(db);initializeWorkspace(target);saveCompany(db,a,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});saveWarehouse(db,a,{code:'W2',name:'Second'});saveItem(db,a,{code:'A',name:'A',stock:true,wholeUnit:true,warehouse:'MAIN'});saveParty(db,a,{code:'C',kind:'Customer',name:'Customer',vat:'',city:''});createWorkspaceAccount(db,a,{code:'5300',name:'Adjustment',root:'Expense',control:'ordinary'});
 for(let i=0;i<200;i++)issueStockEntry(db,a,{requestId:'r-'+i,date,purpose:'Material Receipt',differenceAccount:'5300',memo:'Receipt',lines:[{item:'A',warehouse:'MAIN',quantity:'1',rateMinor:i%2?100:200}]});
 const order=issueTrade(db,a,{requestId:'order',kind:'Sales Order',date,party:'C',discount:'0',included:false,lines:[{item:'A',warehouse:'MAIN',quantity:'5',unitPrice:'100'}],original:null});
 issueReservation(db,a,{requestId:'reserve',order:order.id,date,event:'Reserve',lines:[{lineIndex:0,quantity:5}]});
 const parity=()=>assert.deepEqual(workspaceInventorySource(db,a,{tab:'catalog'}).stocks,workspaceInventorySource(db,a,{tab:'catalog'},{legacy:true}).stocks);parity();
 // Simulate existing tenant without any cache. Only derived tables are reset.
 for(const t of ['w_stock_latest','w_stock_latest_sync','w_inventory_reserved','w_inventory_reserved_sync','w_inventory_reservation_seen'])db.run('DELETE FROM '+t+' WHERE tenant=?',a.tenant);
 assert.equal(inventoryReadIndexReady(db,a.tenant,20),false);
 issueInvoice(db,a,{requestId:'direct-sale',kind:'Sales Invoice',date,party:'C',discount:'0',included:false,lines:[{item:'A',warehouse:'MAIN',quantity:'3',unitPrice:'100'}]});
 while(!inventoryReadIndexReady(db,a.tenant,50)){}parity();
 invoiceTrade(db,a,{requestId:'order-invoice',order:order.id,date});parity();assert.equal(workspaceInventorySource(db,a,{tab:'catalog'}).stocks[0].reserved,0);
 saveItem(db,a,{code:'SERVICE',name:'Service',stock:false,wholeUnit:false,warehouse:''});saveItem(db,a,{code:'EMPTY',name:'Empty',stock:true,wholeUnit:true,warehouse:'W2'});
 const controls=workspaceInventoryControls(db,a);
 for(const tab of ['catalog','balances'])for(const warehouse of ['','MAIN','W2'])for(const status of ['All','Stock','Service','Available','Zero','Reserved','Low'])for(const page of [1,99999]){const q={tab,warehouse,status,query:'',page};assert.deepEqual(workspaceInventoryPagedSource(db,a,q,controls,25),inventoryDirectory(workspaceInventorySource(db,a,{tab},{legacy:true}),controls,q,false,25),JSON.stringify(q));}
 saveItem(db,a,{code:'U',name:'ＡＢＣ صنف',stock:true,wholeUnit:true,warehouse:'MAIN'});
 for(const tab of ['catalog','balances'])for(const query of ['A','abc','صنف','MAIN','nonexistent','A A','٣١']){const q={tab,warehouse:'',status:'All',query,page:1};assert.deepEqual(workspaceInventoryPagedSource(db,a,q,controls,25),inventoryDirectory(workspaceInventorySource(db,a,{tab},{legacy:true}),controls,q,false,25),JSON.stringify(q));}
 for(const who of [a,{...a,role:'viewer'}])for(const [from,to] of [['2026-01-01',date],[date,date],['2026-01-01','2026-12-30']])for(const page of [undefined,1,2,4,99999]){const v={item:'A',warehouse:'MAIN',from,to,...(page?{page}:{})};assert.deepEqual(workspaceStockLedger(db,who,v),workspaceStockLedger(db,who,v,{legacy:true}),JSON.stringify(v));}
 for(const t of ['w_stock_entry_search','w_stock_entry_search_sync'])db.run('DELETE FROM '+t+' WHERE tenant=?',a.tenant);assert.equal(stockEntrySearchReady(db,a.tenant,20),false);issueStockEntry(db,a,{requestId:'search-migrate-receipt',date,purpose:'Material Receipt',differenceAccount:'5300',memo:'Arabic اختبار',lines:[{item:'A',warehouse:'MAIN',quantity:'1',rateMinor:100}]});while(!stockEntrySearchReady(db,a.tenant,40)){}assert.equal(db.rows('SELECT COUNT(*) n FROM w_stock_entry_search WHERE tenant=?',a.tenant)[0].n,201);
 const counted=workspaceInventorySource(db,a,{tab:'balances'}).stocks.find(x=>x.item==='A'&&x.warehouse==='MAIN');issueStockCount(db,a,{requestId:'audit-count',date,differenceAccount:'5300',memo:'Physical inventory count',lines:[{item:'A',warehouse:'MAIN',expectedSeq:counted.seq,expectedQuantity:counted.qty,countedQuantity:counted.qty+1,receiptRateMinor:100}]});
 for(const tab of ['entries','counts','reservations','warehouses'])for(const warehouse of ['','MAIN','W2'])for(const query of ['','Receipt','count','A','MAIN','Reserve','missing','2026-12-31'])for(const page of [1,99999]){const q={tab,warehouse,status:'All',query,page};assert.deepEqual(workspaceInventoryPagedSource(db,a,q,controls,25),inventoryDirectory(workspaceInventorySource(db,a,{tab},{legacy:true}),controls,q,false,25),JSON.stringify(q));}
 for(const selector of ['','MAIN','W2'])for(const query of ['','A','missing'])for(const page of [1,99999]){const q={id:'stock',from:'2026-01-01',to:date,query,selector,month:'',status:'All',page};assert.deepEqual(unifiedReport(db,a,q),unifiedReport(db,a,q,'preview',{legacy:true}),JSON.stringify(q));}
 const archive=workspaceExport(db,a);assert.ok(!Object.hasOwn(archive.data,'w_stock_entry_search'));assert.ok(!Object.hasOwn(archive.data,'w_stock_latest'));restoreWorkspace(target,b,archive);
 assert.deepEqual(workspaceInventorySource(target,b,{tab:'catalog'}).stocks,workspaceInventorySource(db,a,{tab:'catalog'}).stocks);
 }finally{db.close();target.close();}
});
