import test from 'node:test';import assert from 'node:assert/strict';import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueInvoice,issueAllocatedPayment,createWorkspaceAccount,postWorkspaceJournal,workspaceAccountingView,workspaceAccountingDetail,issueWorkspaceExpense,workspaceExport,restoreWorkspace} from '../app/workspace.mjs';
import {WorkspaceReadCache} from '../app/workspace-read-cache.mjs';
import {accountingPage} from '../app/accounting-view.mjs';
import {accountingCSV,accountingPrint,accountingDetailPrint} from '../app/accounting-print.mjs';
const a={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},b={...a,tenant:'WS-00000002-0000-4000-8000-000000000000'};
test('unified accounting views: opening, exact GL, source links, trial, income, position, VAT, cash and protected journals',()=>{
 const db=nodeStore();try{
 initializeWorkspace(db);saveCompany(db,a,{name:'Ledger',legalName:'Ledger',vat:'',city:'',openFrom:'2027-01-01',openTo:'2027-12-31',taxRateBps:1500});saveParty(db,a,{code:'C',kind:'Customer',name:'Customer',vat:'',city:''});saveParty(db,a,{code:'S',kind:'Supplier',name:'Supplier',vat:'',city:''});saveItem(db,a,{code:'I',name:'Service',stock:false,wholeUnit:true,warehouse:''});
 createWorkspaceAccount(db,a,{code:'5200',name:'Rent',root:'Expense',control:'ordinary'});
 const opening=postWorkspaceJournal(db,a,{requestId:'open',kind:'Opening Balance',date:'2027-01-01',memo:'Opening',lines:[{account:'1105',debit:50000,credit:0},{account:'3100',debit:0,credit:50000}],original:null});
 const base={date:'2027-01-05',discount:'0',included:false,lines:[{item:'I',quantity:'1',unitPrice:'100'}]},sale=issueInvoice(db,a,{...base,requestId:'sale',kind:'Sales Invoice',party:'C'}),buy=issueInvoice(db,a,{...base,requestId:'buy',kind:'Purchase Invoice',party:'S'});
 const pay=issueAllocatedPayment(db,a,{requestId:'pay',date:'2027-01-08',direction:'Receive',party:'C',account:'1105',amountMinor:6000,allocations:[{invoice:sale.id,amountMinor:6000}]});
 const journal=postWorkspaceJournal(db,a,{requestId:'rent',kind:'Manual Journal',date:'2027-01-12',memo:'Rent',lines:[{account:'5200',debit:2500,credit:0},{account:'1105',debit:0,credit:2500}],original:null});
 const v=(tab,report)=>workspaceAccountingView(db,a,{tab,report,from:'2027-01-02',to:'2027-01-31'}).accounting;
 const trial=v('reports','trial'),m=trial.metrics;assert.equal(m.balanced,true);assert.equal(m.positionDifference,0);assert.equal(m.income,10000);assert.equal(m.expenses,12500);assert.equal(m.profit,-2500);assert.equal(m.cashMinor,53500);assert.equal(trial.data.rows.find(r=>r.code==='1105').openingDebit,50000);
 const income=v('reports','income').data;assert.equal(income.profit,-2500);const pos=v('reports','position').data;assert.equal(pos.assets,pos.liabilities+pos.equity);assert.equal(pos.unclosedProfit,-2500);
 const vat=v('reports','vat').data;assert.equal(vat.inputMinor,1500);assert.equal(vat.outputMinor,1500);assert.equal(vat.netMinor,0);assert.equal(vat.filingVerified,false);
 const cash=v('reports','cash').data;assert.equal(cash.opening,50000);assert.equal(cash.net,3500);assert.equal(cash.closing,53500);assert.equal(cash.receipts,6000);assert.equal(cash.payments,2500);
 const ledger=workspaceAccountingView(db,a,{tab:'ledger',account:'1105',from:'2027-01-02',to:'2027-01-31',query:journal.id}).accounting.data;assert.equal(ledger.count,1);assert.equal(ledger.rows[0].balanceMinor,53500);assert.equal(ledger.account.openingMinor,50000);
 const detail=workspaceAccountingDetail(db,a,{source:'G',id:journal.id});assert.equal(detail.canReverse,true);assert.equal(detail.totals.debit,2500);assert.equal(workspaceAccountingDetail(db,a,{source:'P',id:sale.id}).canReverse,false);assert.equal(workspaceAccountingDetail(db,a,{source:'G',id:opening.id}).canReverse,false);
 assert.match(accountingCSV(trial),/500\.00/);assert.match(accountingPrint('Ledger',trial),/ميزان المراجعة/);assert.match(accountingDetailPrint('Ledger',detail),/25\.00/);
 const reversed=postWorkspaceJournal(db,a,{requestId:'rev',kind:'Reversal',date:'2027-01-13',memo:'Correction',lines:[],original:journal.id});assert.equal(workspaceAccountingDetail(db,a,{source:'G',id:journal.id}).canReverse,false);assert.equal(v('reports','income').data.profit,0);
 const journals=v('journals').data;assert.ok(journals.rows.some(r=>r.id===sale.id&&r.source==='P'));assert.ok(journals.rows.some(r=>r.id===reversed.id&&r.source==='G'));
 for(const actor of [{...a,role:'sales'},{...a,roleProfile:{branchCodes:['MAIN'],viewModules:['accounting'],costs:true,profits:true}},{...a,entitlement:{managed:true,modules:['pos'],canWrite:true}}])assert.throws(()=>workspaceAccountingView(db,actor,{}),/Permission/);
 assert.throws(()=>workspaceAccountingDetail(db,b,{source:'G',id:journal.id}),/Complete company|Unknown/);
 const cfg=workspaceAccountingView(db,a,{}).company;
 for(const tab of ['overview','chart','journals','ledger','reports','presentation','budgets'])for(const report of tab==='reports'?['trial','income','position','equity','cash','vat']:['trial'])for(const query of ['',journal.id,'missing'])for(const page of [1,99999]){const q={tab,report,account:'1105',from:'2027-01-02',to:'2027-01-31',query,page};assert.deepEqual(accountingPage(db,a,cfg,q),accountingPage(db,a,cfg,q,false,{legacy:true}),JSON.stringify(q));}
 for(const page of [1,99999]){const q={tab:'reports',report:'vat',from:'2027-01-02',to:'2027-01-31',page};assert.deepEqual(accountingPage(db,a,cfg,q,true),accountingPage(db,a,cfg,q,true,{legacy:true}));}
 const cache=new WorkspaceReadCache(),calls={summary:0};const meter={...db,rows(sql,...args){if(sql.includes('GROUP BY l.account')&&sql.includes('operatingDebit'))calls.summary++;return db.rows(sql,...args);}};
 const baseQuery={tab:'journals',from:'2027-01-02',to:'2027-01-31'};for(const query of ['',journal.id,'missing']){const q={...baseQuery,query};assert.deepEqual(accountingPage(meter,a,cfg,q,false,{readCache:cache}),accountingPage(db,a,cfg,q));}assert.equal(calls.summary,1);
 postWorkspaceJournal(db,a,{requestId:'cache-new-journal',kind:'Manual Journal',date:'2027-01-20',memo:'Cache invalidation',lines:[{account:'5200',debit:99,credit:0},{account:'1105',debit:0,credit:99}],original:null});
 assert.deepEqual(accountingPage(meter,a,cfg,baseQuery,false,{readCache:cache}),accountingPage(db,a,cfg,baseQuery));assert.equal(calls.summary,2);
 const archive=workspaceExport(db,a);restoreWorkspace(db,b,archive);assert.deepEqual(workspaceAccountingView(db,b,{tab:'reports',report:'trial',from:'2027-01-02',to:'2027-01-31'}).accounting.metrics,v('reports','trial').metrics);
 }finally{db.close();}
});
