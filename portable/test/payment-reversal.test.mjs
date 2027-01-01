import test from 'node:test';import assert from 'node:assert/strict';import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueInvoice,issueReceipt,issueSupplierPayment,issueAllocatedPayment,issueAdvance,issueCreditAllocation,issueCreditRefund,issuePaymentReversal,workspacePaymentView,workspacePaymentDetail,workspacePrint,workspaceExport,restoreWorkspace,activateWorkspaceFiscalPeriod,previewWorkspaceFiscalClose,closeWorkspaceFiscalPeriod,workspacePartyStatement} from '../app/workspace.mjs';
const a={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},b={...a,tenant:'WS-00000002-0000-4000-8000-000000000000'},c={...a,tenant:'WS-00000003-0000-4000-8000-000000000000'};
const date='2027-01-01',later='2027-02-01';
function fixture(db,year=2027){const date=year+"-01-01";
 initializeWorkspace(db);saveCompany(db,a,{name:'Payments',legalName:'Payments',vat:'',city:'',openFrom:year+'-01-01',openTo:year+'-12-31',taxRateBps:1500});saveParty(db,a,{code:'C',kind:'Customer',name:'Customer',vat:'',city:''});saveParty(db,a,{code:'S',kind:'Supplier',name:'Supplier',vat:'',city:''});saveItem(db,a,{code:'I',name:'Service',stock:false,wholeUnit:true,warehouse:''});
 const invoice=(requestId,kind='Sales Invoice')=>issueInvoice(db,a,{requestId,date,party:kind==='Sales Invoice'?'C':'S',kind,discount:'0',included:false,lines:[{item:'I',quantity:'1',unitPrice:'100'}]});
 const i=invoice('first'),j=invoice('second'),k=invoice('supplier','Purchase Invoice');return {i,j,k};
}
const rev=(db,original,requestId='rev-'+original,date=later,actor=a)=>issuePaymentReversal(db,actor,{requestId,original,date,reason:'Correction <verified>'});
test('linked correction reverses receipts, disbursements, credits/refunds/advances, never original source; archive v49 exact and tamper denial',()=>{
 const db=nodeStore();try{const {i,j,k}=fixture(db);
 const p=issueAllocatedPayment(db,a,{requestId:'p1',direction:'Receive',party:'C',account:'1105',date,amountMinor:5000,allocations:[{invoice:i.id,amountMinor:3000},{invoice:j.id,amountMinor:2000}]});
 const adv=issueAdvance(db,a,{requestId:'adv',direction:'Receive',party:'C',account:'1102',date,amountMinor:6000});
 const alloc=issueCreditAllocation(db,a,{requestId:'alloc',direction:'Receive',party:'C',credit:adv.id,date,allocations:[{invoice:i.id,amountMinor:1000}]});
 const refund=issueCreditRefund(db,a,{requestId:'refund',direction:'Pay',party:'C',account:'1102',date,amountMinor:2000,allocations:[{credit:adv.id,amountMinor:2000}]});
 const receipt=issueReceipt(db,a,{requestId:'receipt',invoice:j.id,date,amountMinor:1000}),supplier=issueSupplierPayment(db,a,{requestId:'supplierpay',invoice:k.id,date,amountMinor:2000});
 const explicit=issueAllocatedPayment(db,a,{requestId:'supplier-explicit',direction:'Pay',party:'S',account:'1105',date,amountMinor:1500,allocations:[{invoice:k.id,amountMinor:1500}]});
 const originals=db.rows('SELECT * FROM p_doc WHERE tenant=? ORDER BY id',a.tenant);
 assert.throws(()=>rev(db,adv.id),/dependent/);assert.throws(()=>rev(db,p.id,'closed','2026-12-31'),/closed/);assert.throws(()=>rev(db,p.id,'viewer',later,{...a,role:'viewer'}),/Permission/);assert.throws(()=>rev(db,i.id),/Permission/);
 const r=rev(db,p.id);assert.equal(r.direction,'Pay');assert.deepEqual(r.pleRows.map(x=>x.amountMinor),[3000,2000]);assert.deepEqual(r.gl.map(x=>[x.debit,x.credit]),[[0,5000],[5000,0]]);
 assert.equal(rev(db,p.id).replayed,true);assert.throws(()=>rev(db,p.id,'other'),/already reversed/);assert.throws(()=>issuePaymentReversal(db,a,{requestId:'rev-'+p.id,original:p.id,date:later,reason:'different'}),/conflict/);
 assert.equal(workspacePaymentDetail(db,a,{id:p.id}).reversedBy,r.id);assert.equal(workspacePaymentDetail(db,a,{id:r.id}).original,p.id);assert.equal(workspacePaymentDetail(db,a,{id:r.id}).canReverse,false);
 assert.match(workspacePrint(db,a,r.id),/Payment Reversal/);assert.match(workspacePrint(db,a,r.id),/Correction &lt;verified&gt;/);
 const ar=rev(db,alloc.id);assert.equal(ar.gl.length,0);assert.equal(ar.pleRows.reduce((n,x)=>n+x.amountMinor,0),0);assert.throws(()=>rev(db,adv.id),/dependent/);
 assert.equal(rev(db,refund.id).direction,'Receive');assert.equal(rev(db,adv.id).direction,'Pay');rev(db,receipt.id);assert.equal(rev(db,supplier.id).direction,'Receive');rev(db,explicit.id);
 const v=(actor=a,asOf=later)=>workspacePaymentView(db,actor,{from:date,to:later,asOf}).payments;
 assert.equal(v().summary.customers.outstandingMinor,23000);assert.equal(v().summary.suppliers.outstandingMinor,11500);assert.equal(v().summary.customers.creditMinor,0);assert.equal(v().summary.allocatedMinor,0);assert.equal(v().summary.receivedMinor,v().summary.paidMinor);assert.equal(v().summary.reversalCount,7);assert.equal(workspacePaymentView(db,a,{from:date,to:later,asOf:later,query:'تصحيح'}).payments.history.count,7);assert.equal(v(a,date).summary.customers.outstandingMinor,16000);
 const recovered=db.rows('SELECT * FROM p_doc WHERE tenant=? AND kind<>? ORDER BY id',a.tenant,'Payment Reversal');assert.deepEqual(recovered,originals);assert.equal(db.rows('SELECT SUM(debit-credit) n FROM p_gl WHERE tenant=?',a.tenant)[0].n,0);
 const archive=workspaceExport(db,a);assert.equal(archive.schemaVersion,49);restoreWorkspace(db,b,archive);assert.deepEqual(v(b),v(a));const corrupt=structuredClone(archive);corrupt.data.p_gl.find(x=>x.id===r.id).credit+=1;assert.throws(()=>restoreWorkspace(db,c,corrupt),/Invalid|mismatch|archive/i);
 }finally{db.close();}
});
test('reversal may not predate later settlement of affected invoice; duplicate request and failed write atomic',()=>{const db=nodeStore();try{const {i}=fixture(db);const p=issueReceipt(db,a,{requestId:'p',invoice:i.id,date,amountMinor:1000});issueReceipt(db,a,{requestId:'p2',invoice:i.id,date:later,amountMinor:1000});assert.throws(()=>rev(db,p.id,'bad',date),/later settlement/);assert.equal(db.rows("SELECT COUNT(*) n FROM p_doc WHERE kind='Payment Reversal'")[0].n,0);assert.match(rev(db,p.id).id,/PRV-2027-000001/);}finally{db.close();}});

test('DB posting seal rejects altered GL, PLE and link, rolls back every row and sequence; GL/ARAP close checks pass',()=>{const db=nodeStore();try{
 const {i}=fixture(db,2026),past='2026-01-01',correction='2026-02-01';const p=issueReceipt(db,a,{requestId:'p',invoice:i.id,date:past,amountMinor:1000});
 const before=workspaceExport(db,a);
 for(const tamper of ['gl','ple','link']){
  const wrapped={...db,run(sql,...args){if(sql.startsWith('INSERT INTO p_gl')&&args[1].startsWith('PRV-')&&tamper==='gl')args[3]='Invalid account';if(sql.startsWith('INSERT INTO p_ple')&&args[1].startsWith('PRV-')&&tamper==='ple')args[4]+=1;if(sql.startsWith('INSERT INTO p_doc')&&args[2]==='Payment Reversal'&&tamper==='link'){const r=JSON.parse(args[5]);r.original='other';args[5]=JSON.stringify(r);}return db.run(sql,...args);}};
  assert.throws(()=>rev(wrapped,p.id,'bad-'+tamper,correction),/Invalid journal seal|constraint/);assert.deepEqual(workspaceExport(db,a).data,before.data);
 }
 const valid=rev(db,p.id,'rev-valid',correction);assert.match(valid.id,/PRV-2026-000001/);const statement=workspacePartyStatement(db,a,{code:'C',kind:'Customer',from:past,to:correction});assert.equal(statement.closing,23000);assert.ok(statement.rows.some(r=>r.id===valid.id));
 const old=workspaceExport(db,a);activateWorkspaceFiscalPeriod(db,a,{requestId:'newyear',from:'2027-01-01',to:'2027-12-31',expectedRevision:0});const preview=previewWorkspaceFiscalClose(db,a,{period:'FY-2026-01-01'});assert.equal(preview.review.checks.find(x=>x.id==='GL').status,'PASS');assert.equal(preview.review.checks.find(x=>x.id==='ARAP').status,'PASS');assert.equal(preview.blockers,0);const closed=closeWorkspaceFiscalPeriod(db,a,{requestId:'close-reversals',expectedRevision:preview.revision,period:preview.period,expectedPlan:preview.expectedPlan,reviewMode:'manual',reportingFramework:'SA_IFRS_SME',expectedChecks:preview.expectedChecks,acknowledgements:preview.review.checks.filter(x=>x.status==='REVIEW').map(x=>({id:x.id,reason:'Reviewed synthetic fixture',evidence:'Test evidence'}))});assert.ok(closed);
 const closedArchive=workspaceExport(db,a);assert.equal(closedArchive.schemaVersion,49);restoreWorkspace(db,b,closedArchive);assert.equal(workspaceExport(db,b).schemaVersion,49);assert.equal(workspaceExport(db,b).data.p_doc.length,old.data.p_doc.length);
 }finally{db.close();}});

test('current-year reversal of prior closed-year receipt preserves the prior balance and archived fiscal closure',()=>{const db=nodeStore();try{
 const {i}=fixture(db,2026),oldDate='2026-12-31';const r=issueReceipt(db,a,{requestId:'old-receipt',invoice:i.id,date:oldDate,amountMinor:2000});
 activateWorkspaceFiscalPeriod(db,a,{requestId:'newyear',from:'2027-01-01',to:'2027-12-31',expectedRevision:0});const p=previewWorkspaceFiscalClose(db,a,{period:'FY-2026-01-01'});assert.equal(p.blockers,0);closeWorkspaceFiscalPeriod(db,a,{requestId:'close-old',expectedRevision:p.revision,period:p.period,expectedPlan:p.expectedPlan,reviewMode:'manual',reportingFramework:'SA_IFRS_SME',expectedChecks:p.expectedChecks,acknowledgements:p.review.checks.filter(x=>x.status==='REVIEW').map(x=>({id:x.id,reason:'Reviewed synthetic fixture',evidence:'Test evidence'}))});
 const prior=workspacePartyStatement(db,a,{code:'C',kind:'Customer',from:'2026-01-01',to:oldDate});assert.equal(prior.closing,21000);const reversal=rev(db,r.id,'current-reversal',date);assert.match(reversal.id,/PRV-2027-/);assert.deepEqual(workspacePartyStatement(db,a,{code:'C',kind:'Customer',from:'2026-01-01',to:oldDate}),prior);
 assert.equal(workspacePartyStatement(db,a,{code:'C',kind:'Customer',from:'2026-01-01',to:date}).closing,23000);const archive=workspaceExport(db,a);restoreWorkspace(db,b,archive);assert.equal(workspacePartyStatement(db,b,{code:'C',kind:'Customer',from:'2026-01-01',to:date}).closing,23000);
 }finally{db.close();}});
