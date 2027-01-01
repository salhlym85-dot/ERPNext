import test from 'node:test';import assert from 'node:assert/strict';import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueInvoice,issueReceipt,postWorkspaceJournal,workspaceAccountingView,workspaceReportingEvent,createWorkspaceAccount,activateWorkspaceFiscalPeriod,previewWorkspaceFiscalClose,closeWorkspaceFiscalPeriod,workspaceExport,restoreWorkspace,workspaceState} from '../app/workspace.mjs';
import {accountingCSV,accountingPrint} from '../app/accounting-print.mjs';
const a={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},b={...a,tenant:'WS-00000002-0000-4000-8000-000000000000'},c={...a,tenant:'WS-00000003-0000-4000-8000-000000000000'};
test('versioned presentation, true closed comparative period profit, exact reviewed gross cash movement, VAT sources, archive and roles',()=>{
 const db=nodeStore();try{
 initializeWorkspace(db);saveCompany(db,a,{name:'Reports',legalName:'Reports',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});saveParty(db,a,{code:'C',kind:'Customer',name:'Customer',vat:'',city:''});saveItem(db,a,{code:'I',name:'Service',stock:false,wholeUnit:true,warehouse:''});
 createWorkspaceAccount(db,a,{code:'5200',name:'Rent',root:'Expense',control:'ordinary'});
 postWorkspaceJournal(db,a,{requestId:'open',kind:'Opening Balance',date:'2026-01-01',memo:'Opening',lines:[{account:'1105',debit:100000,credit:0},{account:'3100',debit:0,credit:100000}],original:null});
 const invoice=(requestId,date,unitPrice)=>issueInvoice(db,a,{requestId,date,party:'C',kind:'Sales Invoice',discount:'0',included:false,lines:[{item:'I',quantity:'1',unitPrice}]});
 const prior=invoice('prior','2026-12-15','100');issueReceipt(db,a,{requestId:'prior-pay',invoice:prior.id,date:'2026-12-16',amountMinor:11500});
 activateWorkspaceFiscalPeriod(db,a,{requestId:'year',expectedRevision:0,from:'2027-01-01',to:'2027-12-31'});
 const preview=previewWorkspaceFiscalClose(db,a,{period:'FY-2026-01-01'});assert.equal(preview.blockers,0);closeWorkspaceFiscalPeriod(db,a,{requestId:'close',expectedRevision:preview.revision,period:preview.period,expectedPlan:preview.expectedPlan,reviewMode:'manual',reportingFramework:'SA_IFRS_SME',expectedChecks:preview.expectedChecks,acknowledgements:preview.review.checks.filter(x=>x.status==='REVIEW').map(x=>({id:x.id,reason:'isolated test',evidence:'FIXTURE-'+x.id}))});
 const sale=invoice('current','2027-01-05','200');const pay=issueReceipt(db,a,{requestId:'pay',invoice:sale.id,date:'2027-01-06',amountMinor:23000});
 const mixed=postWorkspaceJournal(db,a,{requestId:'mixed',kind:'Manual Journal',date:'2027-01-07',memo:'Mixed cash',lines:[{account:'1102',debit:5000,credit:0},{account:'1105',debit:0,credit:3000},{account:'5200',debit:2000,credit:0},{account:'3100',debit:0,credit:4000}],original:null});
 const transfer=postWorkspaceJournal(db,a,{requestId:'transfer',kind:'Cash Transfer',date:'2027-01-08',memo:'Bank transfer',lines:[{account:'1105',debit:1000,credit:0},{account:'1102',debit:0,credit:1000}],original:null});
 const from='2027-01-01',to='2027-12-31',view=(report,extra={})=>workspaceAccountingView(db,a,{from,to,tab:'reports',report,...extra}).accounting;
 const base={from,to,expectedRevision:0,note:'Management review'},policy={...base,requestId:'policy',kind:'Policy',basis:'IFRS-SME-2025',compareFrom:'2026-01-01',compareTo:'2026-12-31'};
 assert.throws(()=>workspaceReportingEvent(db,a,{...policy,basis:'IAS1'}),/Prior reporting/);
 assert.throws(()=>workspaceReportingEvent(db,{...a,role:'sales'},policy),/Permission/);
 const event=workspaceReportingEvent(db,a,policy);assert.equal(workspaceReportingEvent(db,a,policy).replayed,true);assert.throws(()=>workspaceReportingEvent(db,a,{...policy,requestId:'policy-old'}),/revision/);
 // Root mismatch must fail; never assume user-approved classification.
 assert.throws(()=>workspaceReportingEvent(db,a,{...base,requestId:'badmap',kind:'Mapping',account:'1102',classification:'Operating'}),/classification/);
 const map=(account,classification)=>workspaceReportingEvent(db,a,{...base,requestId:'map-'+account,kind:'Mapping',account,classification});
 for(const [ac,cl] of [['1102','Current'],['1105','Current'],['1101','Current'],['2102','Current'],['3100','Equity'],['3200','Equity'],['4101','Operating'],['5200','Operating']])map(ac,cl);
 const inc=view('income').data;assert.equal(inc.profit,18000);assert.equal(inc.comparativeMetrics.profit,10000);assert.equal(inc.classified.groups.find(x=>x.category==='Operating').amountMinor,18000);assert.equal(inc.classified.groups.find(x=>x.category==='Operating').comparativeMinor,10000);assert.equal(inc.classified.unclassified.length,0);
 const position=view('position').data;assert.equal(position.assets-position.liabilities-position.equity,0);assert.equal(position.comparativeMetrics.unclosedProfit,0);assert.equal(position.comparativeMetrics.profit,10000);
 const cashReq=(requestId,source,id,splits,internalTransfer)=>({...base,requestId,kind:'Cash',source,id,splits,internalTransfer});
 assert.equal(view('cash').data.unclassifiedCount,2);
 assert.throws(()=>workspaceReportingEvent(db,a,cashReq('wrong','G',mixed.id,[{category:'Operating',receipts:2000,payments:0}],0)),/gross ledger/);
 assert.throws(()=>workspaceReportingEvent(db,a,cashReq('wrong-transfer','G',transfer.id,[],1000)),/automatic/);
 workspaceReportingEvent(db,a,cashReq('receipt','P',pay.id,[{category:'Operating',receipts:23000,payments:0}],0));
 workspaceReportingEvent(db,a,cashReq('mixed-c','G',mixed.id,[{category:'Financing',receipts:4000,payments:0},{category:'Operating',receipts:0,payments:2000}],1000));
 const flows=view('cash').data;assert.equal(flows.unclassifiedCount,0);assert.equal(flows.netMinor,25000);assert.equal(flows.categories.find(x=>x.category==='Operating').netMinor,21000);assert.equal(flows.categories.find(x=>x.category==='Financing').netMinor,4000);assert.equal(flows.transfers,2000);assert.equal(flows.priorCash.openingAdjustment,100000);assert.equal(flows.priorCash.unclassifiedCount,1);
 assert.equal(view('cash',{cashScope:'comparative'}).data.movements.rows[0].status,'Opening');assert.equal(view('vat').data.outputMinor,3000);assert.equal(view('vat').data.details.rows[0].id,sale.id);
 assert.match(accountingCSV(view('income')),/100\.00/);assert.match(accountingPrint('Reports',view('cash')),/غير مصنفة/);
 const archive=workspaceExport(db,a);assert.equal(archive.schemaVersion,47);const altered=structuredClone(archive);const row=altered.data.g_report_event.find(x=>x.request==='receipt');row.input=row.input.replace('23000','22999');assert.throws(()=>restoreWorkspace(db,c,altered),/gross ledger/);restoreWorkspace(db,b,archive);assert.deepEqual(workspaceAccountingView(db,b,{from,to,tab:'reports',report:'cash'}).accounting.data,flows);assert.deepEqual(workspaceState(db,b).ledger,workspaceState(db,a).ledger);
 }finally{db.close();}
});
