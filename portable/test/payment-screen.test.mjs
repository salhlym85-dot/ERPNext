import test from 'node:test';import assert from 'node:assert/strict';import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueInvoice,issueAllocatedPayment,issueAdvance,issueCreditAllocation,issueCreditRefund,workspacePaymentView,workspacePaymentPartyLookup,workspacePaymentDetail,issueReceipt,workspaceExport,restoreWorkspace} from '../app/workspace.mjs';
import {paymentCSV,paymentPrint} from '../app/payment-print.mjs';
const a={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'}, b={...a,tenant:'WS-00000002-0000-4000-8000-000000000000'};
test('payment directory reflects ledger allocations, future-date cutoff, role/tenant restrictions, print and archive',()=>{
 const db=nodeStore();try{
 initializeWorkspace(db);saveCompany(db,a,{name:'Payments',legalName:'Payments',vat:'',city:'',openFrom:'2027-01-01',openTo:'2027-12-31',taxRateBps:1500});
 saveParty(db,a,{code:'C',kind:'Customer',name:'=Customer',vat:'',city:''});saveParty(db,a,{code:'C',kind:'Supplier',name:'Supplier',vat:'',city:''});saveItem(db,a,{code:'I',name:'Service',stock:false,wholeUnit:true,warehouse:''});
 const invoice=(requestId,date,unitPrice,kind='Sales Invoice')=>issueInvoice(db,a,{requestId,date,party:'C',kind,discount:'0',included:false,lines:[{item:'I',quantity:'1',unitPrice}]});
 const first=invoice('first','2027-01-01','100'),second=invoice('second','2027-02-01','200'),supplier=invoice('supplier','2027-02-01','50','Purchase Invoice');
 const pay=issueAllocatedPayment(db,a,{requestId:'p1',direction:'Receive',party:'C',account:'1105',date:'2027-03-01',amountMinor:5000,allocations:[{invoice:first.id,amountMinor:3000},{invoice:second.id,amountMinor:2000}]});
 const advance=issueAdvance(db,a,{requestId:'adv',direction:'Receive',party:'C',account:'1102',date:'2027-03-02',amountMinor:6000});
 issueCreditAllocation(db,a,{requestId:'alloc',direction:'Receive',party:'C',credit:advance.id,date:'2027-03-03',allocations:[{invoice:first.id,amountMinor:1000}]});
 issueCreditRefund(db,a,{requestId:'refund',direction:'Pay',party:'C',account:'1102',date:'2027-03-04',amountMinor:2000,allocations:[{credit:advance.id,amountMinor:2000}]});
 issueAllocatedPayment(db,a,{requestId:'supplierpay',direction:'Pay',party:'C',account:'1105',date:'2027-03-05',amountMinor:2500,allocations:[{invoice:supplier.id,amountMinor:2500}]});
 issueReceipt(db,a,{requestId:'receiptnext',invoice:first.id,date:'2027-04-01',amountMinor:1000});
 const v=(q={},actor=a)=>workspacePaymentView(db,actor,{from:'2027-01-01',to:'2027-12-31',asOf:'2027-03-25',...q}).payments;
 const history=v();assert.equal(history.history.count,6);assert.equal(history.summary.receivedMinor,12000);assert.equal(history.summary.paidMinor,4500);assert.equal(history.summary.allocatedMinor,1000);
 assert.equal(history.summary.customers.outstandingMinor,28500);assert.equal(history.summary.customers.creditMinor,3000);assert.equal(history.summary.suppliers.outstandingMinor,3250);
 const aged=v({tab:'aging',side:'Customer'});assert.equal(aged.aging.rows.find(r=>r.id===first.id).balanceMinor,7500);assert.equal(aged.aging.rows.find(r=>r.id===advance.id).balanceMinor,-3000);
 const compose=v({tab:'compose',side:'Supplier',party:'C'});assert.equal(compose.selectedParty.name,'Supplier');assert.equal(compose.compose.count,1);assert.equal(compose.compose.rows[0].id,supplier.id);
 assert.equal(v({tab:'compose',side:'Customer',party:'C'}).compose.rows.find(r=>r.id===first.id).balanceMinor,6500);
 for(const tab of ['history','aging','compose'])for(const asOf of ['2027-03-25','2027-12-31'])for(const side of ['All','Customer','Supplier'])for(const query of ['','قبض','missing']){if(tab==='compose'&&side==='All')continue;const q={tab,side,query,party:tab==='compose'?'C':'',from:'2027-01-01',to:'2027-12-31',asOf,page:1,status:'All'};assert.deepEqual(workspacePaymentView(db,a,q),workspacePaymentView(db,a,q,false,{legacy:true}),JSON.stringify(q));}
 const detail=workspacePaymentDetail(db,a,{id:pay.id});assert.equal(detail.refs.length,2);assert.equal(detail.ledger.length,2);assert.throws(()=>workspacePaymentDetail(db,a,{id:first.id}),/Permission denied/);
 assert.throws(()=>workspacePaymentView(db,{...a,role:'sales'},{}),/Permission denied/);
 assert.throws(()=>workspacePaymentDetail(db,b,{id:pay.id}),/setup|Permission/);
 const restricted={...a,entitlement:{managed:true,canWrite:false,modules:['sales']}};const filtered=v({},restricted);assert.equal(filtered.history.count,5);assert.equal(filtered.summary.suppliers.outstandingMinor,0);assert.equal(filtered.accounts.length,0);assert.throws(()=>v({side:'Supplier'},restricted),/Permission denied/);
 assert.match(paymentCSV(aged),/'=Customer/);assert.match(paymentPrint('A&B',aged),/A&amp;B/);
 const archive=workspaceExport(db,a);restoreWorkspace(db,b,archive);assert.deepEqual(v({},b).summary,history.summary);
 }finally{db.close();}
});
test('large ledger: paginated settlement history and historical age totals remain complete',()=>{
 const db=nodeStore();try{
 initializeWorkspace(db);saveCompany(db,a,{name:'Scale',legalName:'Scale',vat:'',city:'',openFrom:'2027-01-01',openTo:'2027-12-31',taxRateBps:0});saveParty(db,a,{code:'C',kind:'Customer',name:'Customer',vat:'',city:''});saveItem(db,a,{code:'I',name:'Service',stock:false,wholeUnit:true,warehouse:''});
 for(let i=0;i<1051;i++){const invoice=issueInvoice(db,a,{requestId:'sale'+i,date:'2027-01-01',party:'C',kind:'Sales Invoice',discount:'0',included:false,lines:[{item:'I',quantity:'1',unitPrice:'1'}]});if(i<1001)issueReceipt(db,a,{requestId:'receipt'+i,invoice:invoice.id,date:'2027-02-01',amountMinor:100});}
 const q={tab:'history',asOf:'2027-01-31',from:'2027-01-01',to:'2027-12-31',page:21};const start=performance.now(),v=workspacePaymentView(db,a,q).payments;
 assert.equal(v.history.count,1001);assert.equal(v.history.rows.length,1);assert.equal(v.summary.customers.outstandingMinor,105100);assert.equal(v.summary.receivedMinor,100100);
 const page=workspacePaymentView(db,a,{...q,page:1}).payments,all=workspacePaymentView(db,a,q,true).payments;assert.equal(page.history.rows.length,50);assert.equal(all.history.rows.length,1001);assert.equal(new Set(all.history.rows.map(r=>r.id)).size,1001);
 const current=workspacePaymentView(db,a,{tab:'aging',asOf:'2027-02-01'}).payments;assert.equal(current.summary.customers.outstandingMinor,5000);assert.equal(current.aging.count,50);assert.equal(current.summary.customers.aging[1].amountMinor,5000);
 const bytes=JSON.stringify(page).length;console.log(JSON.stringify({documents:2052,compactBytes:bytes,elapsedMs:Math.round(performance.now()-start)}));assert.ok(bytes<50000);
 }finally{db.close();}
});

test('large payment party directory is bounded, exact searchable across pages and module scopes',()=>{const db=nodeStore();try{
 initializeWorkspace(db);saveCompany(db,a,{name:'Lookup',legalName:'Lookup',vat:'',city:'',openFrom:'2027-01-01',openTo:'2027-12-31',taxRateBps:1500});
 for(let i=0;i<151;i++)for(const kind of ['Customer','Supplier'])saveParty(db,a,{code:kind[0]+String(i).padStart(3,'0'),kind,name:kind==='Customer'?'عميل '+i:'Supplier '+i,vat:'',city:''});
 const view=workspacePaymentView(db,a,{tab:'compose',side:'Customer',party:'C150',asOf:'2027-01-01'}).payments;assert.equal(view.partyLookup,true);assert.equal(view.parties.length,100);assert.equal(view.selectedParty.code,'C150');
 const last=workspacePaymentPartyLookup(db,a,{side:'Customer',query:'',page:99999});assert.equal(last.total,151);assert.equal(last.page,4);assert.equal(last.rows.length,1);
 assert.deepEqual(workspacePaymentPartyLookup(db,a,{side:'Customer',query:'عميل ١٥٠',page:1}).rows,[{code:'C150',kind:'Customer',name:'عميل 150'}]);
 assert.equal(workspacePaymentPartyLookup(db,b,{side:'Customer',query:'',page:1}).total,0);assert.throws(()=>workspacePaymentPartyLookup(db,{...a,role:'sales'},{side:'Customer',query:'',page:1}),/Permission/);
 assert.throws(()=>workspacePaymentPartyLookup(db,{...a,role:'accountant',entitlement:{managed:true,modules:['sales'],canWrite:true}},{side:'Supplier',query:'',page:1}),/Permission/);
 }finally{db.close();}});
