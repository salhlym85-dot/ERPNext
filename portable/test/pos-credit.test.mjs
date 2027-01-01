import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueStockEntry,createWorkspacePOSTerminal,setWorkspacePOSPrice,openWorkspacePOSShift,postWorkspacePOSSale,postWorkspacePOSRefund,closeWorkspacePOSShift,readWorkspacePOS,workspaceState,workspaceExport,restoreWorkspace,issuePaymentReversal,issueAllocatedPayment,issueCreditRefund,issueCreditAllocation,postWorkspacePOSSettlement,workspacePrint,workspacePOSRefundQuote} from '../app/workspace.mjs';
const a={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},b={...a,tenant:'WS-00000002-0000-4000-8000-000000000000'},cashier={...a,login:'cashier',role:'sales'},date='2026-12-01';
test('credit-only and mixed POS, account credit after later collection, replay and restore',()=>{
 const db=nodeStore();try{
 initializeWorkspace(db);saveCompany(db,a,{name:'Shop',legalName:'Shop',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
 for(const code of ['WALK','NAMED'])saveParty(db,a,{code,kind:'Customer',name:code,vat:'',city:''});
 saveItem(db,a,{code:'STOCK',name:'Stock',stock:true,wholeUnit:true,warehouse:'MAIN'});
 issueStockEntry(db,a,{requestId:'stock',date,purpose:'Material Receipt',differenceAccount:'5101',memo:'Opening',lines:[{item:'STOCK',warehouse:'MAIN',quantity:'8',rateMinor:4000}]});
 const t=createWorkspacePOSTerminal(db,a,{requestId:'terminal',number:'T1',name:'Till',warehouse:'MAIN',customer:'WALK',taxInclusive:true,operators:['cashier'],methods:[{method:'CASH',kind:'Cash',account:'1102'},{method:'CREDIT',kind:'Credit',account:null}]});
 setWorkspacePOSPrice(db,a,{requestId:'price',terminal:t.id,item:'STOCK',date,priceMinor:11500});
 const shift=openWorkspacePOSShift(db,cashier,{requestId:'open',terminal:t.id,date,openingCashMinor:5000});
 const s={requestId:'sale',shift:shift.id,customer:'NAMED',lines:[{item:'STOCK',quantity:'2'}],payments:[{method:'CASH',amountMinor:5000,tenderedMinor:7000},{method:'CREDIT',amountMinor:18000,tenderedMinor:0}]};
 assert.throws(()=>postWorkspacePOSSale(db,cashier,{...s,customer:null}),/named customer/);assert.throws(()=>postWorkspacePOSSale(db,cashier,{...s,payments:[{method:'CREDIT',amountMinor:23000,tenderedMinor:23000}]}),/tendered/);
 const sale=postWorkspacePOSSale(db,cashier,s);assert.equal(postWorkspacePOSSale(db,cashier,s).replayed,true);const q=JSON.parse(sale.result);assert.equal(q.changeMinor,2000);assert.equal(db.rows('SELECT COUNT(*) n FROM ps_payment')[0].n,1);
 const bal=id=>workspaceState(db,a).documents.find(r=>r.id===id).outstanding;
 assert.equal(bal(sale.invoice),18000);
 assert.throws(()=>issueAllocatedPayment(db,a,{requestId:'bypass',date,direction:'Receive',party:'NAMED',account:'1102',amountMinor:100,allocations:[{invoice:sale.invoice,amountMinor:100}]}),/Use POS settlement/);assert.equal(bal(sale.invoice),18000);
 const refund={requestId:'refund',shift:shift.id,sale:sale.id,lines:[{originalLineIndex:0,quantity:'1'}],payments:[{method:'CREDIT',amountMinor:11500}],reason:'Returned'};
 assert.equal(workspacePOSRefundQuote(db,cashier,{shift:shift.id,sale:sale.id,lines:refund.lines}).totalMinor,11500);const r=postWorkspacePOSRefund(db,a,refund);assert.equal(bal(sale.invoice),6500);assert.equal(bal(r.credit),0);assert.equal(JSON.parse(r.result).payments[0].appliedMinor,11500);
 // Later collection of part of the outstanding credit, then mixed return:
 const collection={requestId:'collect',shift:shift.id,record:sale.id,direction:'Collect',method:'CASH',amountMinor:4000,reason:'Receipt of balance'};const collected=postWorkspacePOSSettlement(db,cashier,collection);assert.equal(postWorkspacePOSSettlement(db,cashier,collection).replayed,true);assert.match(workspacePrint(db,cashier,collected.id),/40.00/);
 assert.equal(bal(sale.invoice),2500);assert.throws(()=>issuePaymentReversal(db,a,{requestId:'reverse-pos-bypass',original:collected.document,date,reason:'No ordinary correction'}),/Permission denied/);assert.equal(bal(sale.invoice),2500);
 const r2=postWorkspacePOSRefund(db,a,{...refund,requestId:'refund2',payments:[{method:'CASH',amountMinor:5000},{method:'CREDIT',amountMinor:6500}]});
 assert.equal(bal(sale.invoice),0);assert.equal(bal(r2.credit),-4000);assert.equal(JSON.parse(r2.result).payments[1].appliedMinor,2500);assert.equal(JSON.parse(r2.result).payments[1].onAccountMinor,4000);
 const payout={requestId:'refund-later',shift:shift.id,record:r2.id,direction:'Payout',method:'CASH',amountMinor:4000,reason:'Account refund'};assert.throws(()=>postWorkspacePOSSettlement(db,cashier,payout),/Permission/);postWorkspacePOSSettlement(db,a,payout);
 assert.equal(bal(r2.credit),0);
 const only=postWorkspacePOSSale(db,cashier,{...s,requestId:'only',lines:[{item:'STOCK',quantity:'1'}],payments:[{method:'CREDIT',amountMinor:11500,tenderedMinor:0}]});assert.equal(bal(only.invoice),11500);
 const summary=readWorkspacePOS(db,a).shifts[0].summary;assert.equal(summary.salesMinor,34500);assert.equal(summary.refundsMinor,23000);assert.equal(summary.expectedCashMinor,5000);assert.equal(summary.collectionMinor,4000);assert.equal(summary.payoutMinor,4000);
 closeWorkspacePOSShift(db,cashier,{requestId:'close',shift:shift.id,countedCashMinor:5000,reason:''});
 const archive=workspaceExport(db,a);assert.equal(archive.schemaVersion,44);const prior={...archive,schemaVersion:43,data:{...archive.data}};delete prior.data.ps_settlement;assert.throws(()=>restoreWorkspace(db,b,prior),/Invalid POS archive history|Orphan POS source/);
 const tampered=structuredClone(archive);const raw=JSON.parse(tampered.data.ps_refund[1].result);raw.payments[1].onAccountMinor++;tampered.data.ps_refund[1].result=JSON.stringify(raw);assert.throws(()=>restoreWorkspace(db,b,tampered),/POS/);
 restoreWorkspace(db,b,archive);assert.deepEqual(workspaceState(db,b).ledger,workspaceState(db,a).ledger);assert.deepEqual(readWorkspacePOS(db,b).shifts[0].summary,readWorkspacePOS(db,a).shifts[0].summary);
 }finally{db.close();}
});
