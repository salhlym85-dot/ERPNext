import test from 'node:test';
import assert from 'node:assert/strict';
import {planPaymentAllocation,planCreditAllocation} from '../src/payment-allocation-engine.mjs';
const date='2026-12-31',docs={
 A:{kind:'Sales Invoice',party:'C',date,outstanding:10000},
 B:{kind:'Sales Invoice',party:'C',date,outstanding:20000},
 C:{kind:'Sales Invoice',party:'OTHER',date,outstanding:10000},
 P:{kind:'Purchase Invoice',party:'S',date,outstanding:10000},
 CN:{kind:'Sales Return',party:'C',date,outstanding:-8000},
 DN:{kind:'Purchase Return',party:'S',date,outstanding:-5000}
};
const get=id=>docs[id],r=(invoice,amountMinor)=>({invoice,amountMinor});
test('multi-invoice allocation exact with stable order, rejects overpayment, duplicate and cross-party',()=>{
 assert.deepEqual(planPaymentAllocation('Receive','C',date,15000,[r('B',9000),r('A',6000)],get),{total:15000,allocations:[r('A',6000),r('B',9000)]});
 assert.throws(()=>planPaymentAllocation('Receive','C',date,15001,[r('B',9000),r('A',6000)],get),/total differs/);
 assert.throws(()=>planPaymentAllocation('Receive','C',date,11000,[r('A',11000)],get),/exceeds/);
 assert.throws(()=>planPaymentAllocation('Receive','C',date,100,[r('C',100)],get),/party/);
 assert.throws(()=>planPaymentAllocation('Pay','S',date,100,[r('A',100)],get),/party/);
 assert.throws(()=>planPaymentAllocation('Receive','C',date,200,[r('A',100),r('A',100)],get),/Invalid payment allocation/);
});
test('credit allocates only compatible same-party outstanding invoice(s), never exceeds credit, no auto netting',()=>{
 assert.deepEqual(planCreditAllocation('Receive','C',date,'CN',[r('B',5000),r('A',3000)],get),{credit:'CN',total:8000,allocations:[r('A',3000),r('B',5000)]});
 assert.throws(()=>planCreditAllocation('Receive','C',date,'CN',[r('A',8001)],get),/available credit/);
 assert.throws(()=>planCreditAllocation('Pay','S',date,'CN',[r('P',100)],get),/Invalid credit/);
 assert.throws(()=>planCreditAllocation('Receive','C','2026-12-30','CN',[r('A',100)],get),/date/);
});

import {nodeStore} from '../src/node-store.mjs';
import {initializePosting,postReferenceInvoice,postReferenceReturn,postReferenceAllocatedPayment,postReferenceCreditAllocation,invoiceOutstanding,referenceReturnBalance} from '../src/reference-posting.mjs';
const a={tenant:'allocation',capabilities:['invoice:post','return:post','invoice:read','payment:allocate','credit:allocate'],openFrom:'2026-01-01',openTo:'2026-12-31',currency:'SAR',taxRateBps:1500,accounts:{receivable:'AR',payable:'AP',cash:'Cash',revenue:'Revenue',expense:'Expense',outputTax:'VAT Out',inputTax:'VAT In',inventory:'Inventory',paymentAccount:'Bank'},items:{S:{stock:false,wholeUnit:true}},partyOf:doc=>doc.startsWith('PI')||doc.startsWith('DN')?'Supplier':doc==='SI-OTHER'?'Other':'Customer'};
function invoice(db,id,kind,quantity){
 return postReferenceInvoice(db,a,{id,kind,date,lines:[{item:'S',quantity:String(quantity),unitPrice:'100'}],discount:'0',included:false});
}
test('one bank receipt or supplier payment allocates multiple invoices exactly, no duplicate GL and party caps',()=>{
 const db=nodeStore();try{
  initializePosting(db);invoice(db,'SI-1','Sales Invoice',2);invoice(db,'SI-2','Sales Invoice',3);invoice(db,'SI-OTHER','Sales Invoice',1);
  const pay={id:'pay',date,direction:'Receive',party:'Customer',amountMinor:30000,allocations:[r('SI-2',20000),r('SI-1',10000)]};
  const result=postReferenceAllocatedPayment(db,a,pay);assert.deepEqual(result.gl,[{account:'Bank',debit:30000,credit:0},{account:'AR',debit:0,credit:30000}]);assert.equal(result.pleRows.length,2);assert.equal(invoiceOutstanding(db,a,'SI-1'),13000);assert.equal(invoiceOutstanding(db,a,'SI-2'),14500);
  assert.equal(postReferenceAllocatedPayment(db,a,pay).replayed,true);
  assert.throws(()=>postReferenceAllocatedPayment(db,a,{...pay,id:'bad',amountMinor:100,allocations:[r('SI-OTHER',100)]}),/party/);
  const broken={...db,run(sql,...args){if(sql.startsWith('INSERT INTO p_ple')&&args[2]==='SI-2')return;return db.run(sql,...args);}};
  assert.throws(()=>postReferenceAllocatedPayment(broken,a,{...pay,id:'partial',amountMinor:500,allocations:[r('SI-1',200),r('SI-2',300)]}),/Invalid journal seal/);
  assert.equal(invoiceOutstanding(db,a,'SI-1'),13000);assert.equal(db.rows("SELECT COUNT(*) n FROM p_doc WHERE id='partial'")[0].n,0);
  invoice(db,'PI-1','Purchase Invoice',2);invoice(db,'PI-2','Purchase Invoice',1);
  const supplier=postReferenceAllocatedPayment(db,a,{id:'supplier',date,direction:'Pay',party:'Supplier',amountMinor:20000,allocations:[r('PI-1',15000),r('PI-2',5000)]});
  assert.deepEqual(supplier.gl,[{account:'AP',debit:20000,credit:0},{account:'Bank',debit:0,credit:20000}]);assert.equal(invoiceOutstanding(db,a,'PI-1'),8000);assert.equal(invoiceOutstanding(db,a,'PI-2'),6500);
 }finally{db.close();}
});
test('explicit credit allocation changes only PLE balances, leaves GL and stock byte-identical; full credit becomes zero',()=>{
 const db=nodeStore();try{
  initializePosting(db);invoice(db,'SI-1','Sales Invoice',2);invoice(db,'SI-2','Sales Invoice',1);
  postReferenceReturn(db,a,{id:'CN-1',date,original:'SI-1',lines:[{originalLineIndex:0,quantity:'1'}]});
  const before=db.rows('SELECT * FROM p_gl ORDER BY rowid'),stock=db.rows('SELECT * FROM p_stock');
  const c={id:'settle',date,direction:'Receive',party:'Customer',credit:'CN-1',allocations:[r('SI-1',4000),r('SI-2',7500)]};
  const result=postReferenceCreditAllocation(db,a,c);assert.deepEqual(result.gl,[]);assert.equal(result.pleRows.length,3);assert.equal(referenceReturnBalance(db,a,'CN-1'),0);assert.equal(invoiceOutstanding(db,a,'SI-1'),19000);assert.equal(invoiceOutstanding(db,a,'SI-2'),4000);
  assert.equal(postReferenceCreditAllocation(db,a,c).replayed,true);assert.deepEqual(db.rows('SELECT * FROM p_gl ORDER BY rowid'),before);assert.deepEqual(db.rows('SELECT * FROM p_stock'),stock);
  assert.throws(()=>postReferenceCreditAllocation(db,a,{...c,id:'again',allocations:[r('SI-1',1)]}),/Invalid credit/);
 }finally{db.close();}
});

import {initializeWorkspace,saveCompany,saveParty,saveItem,issueInvoice,issueReturn,issueAllocatedPayment,issueCreditAllocation,workspaceState,workspaceExport,restoreWorkspace,createWorkspaceAccount} from '../app/workspace.mjs';
const owner={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},recovery={...owner,tenant:'WS-00000002-0000-4000-8000-000000000000'};
function workspace(db){
 initializeWorkspace(db);saveCompany(db,owner,{name:'Test',legalName:'Test legal',vat:'',city:'',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});
 for(const party of [{code:'C',kind:'Customer',name:'Customer'},{code:'O',kind:'Customer',name:'Other'},{code:'S',kind:'Supplier',name:'Supplier'}])saveParty(db,owner,{...party,vat:'',city:''});
 saveItem(db,owner,{code:'SVC',name:'Service',stock:false,wholeUnit:true,warehouse:''});
 createWorkspaceAccount(db,owner,{code:'1106',name:'Second bank',root:'Asset',control:'bank'});
}
const inv=(requestId,kind,party,quantity)=>({requestId,kind,party,date,lines:[{item:'SVC',quantity:String(quantity),unitPrice:'100'}],discount:'0',included:false});
test('workspace allocations use protected actual bank account and same party, credit settlement restores exact PLE after reissue',()=>{
 const db=nodeStore();try{workspace(db);
  const s1=issueInvoice(db,owner,inv('s1','Sales Invoice','C',3)),s2=issueInvoice(db,owner,inv('s2','Sales Invoice','C',2)),other=issueInvoice(db,owner,inv('other','Sales Invoice','O',1));
  const pay={requestId:'pay',date,direction:'Receive',party:'C',account:'1106',amountMinor:20000,allocations:[r(s1.id,12000),r(s2.id,8000)]};
  assert.throws(()=>issueAllocatedPayment(db,owner,{...pay,requestId:'wrong-account',account:'1101'}),/Invalid authorized payment/);
  assert.throws(()=>issueAllocatedPayment(db,owner,{...pay,requestId:'other-party',amountMinor:100,allocations:[r(other.id,100)]}),/party/);
  assert.throws(()=>issueAllocatedPayment(db,{...owner,role:'sales'},pay),/Permission denied/);
  const p=issueAllocatedPayment(db,owner,pay);assert.equal(p.id,'RC-2026-000001');assert.equal(p.gl[0].account,'1106 - Second bank');assert.equal(issueAllocatedPayment(db,owner,pay).replayed,true);
  const note=issueReturn(db,owner,{requestId:'cn',original:s1.id,date,lines:[{originalLineIndex:0,quantity:'1'}]});
  const credit={requestId:'credit',date,direction:'Receive',party:'C',credit:note.id,allocations:[r(s1.id,6500),r(s2.id,5000)]};
  const before=workspaceState(db,owner).ledger;
  const allocation=issueCreditAllocation(db,owner,credit);assert.equal(allocation.id,'CA-2026-000001');assert.deepEqual(workspaceState(db,owner).ledger,before);
  const state=workspaceState(db,owner);
  assert.equal(state.documents.find(d=>d.id===note.id).outstanding,0);assert.equal(state.documents.find(d=>d.id===s1.id).outstanding,16000);assert.equal(state.documents.find(d=>d.id===s2.id).outstanding,10000);
  const pi1=issueInvoice(db,owner,inv('p1','Purchase Invoice','S',2)),pi2=issueInvoice(db,owner,inv('p2','Purchase Invoice','S',1));
  const pp=issueAllocatedPayment(db,owner,{requestId:'supplier-batch',date,direction:'Pay',party:'S',account:'1102',amountMinor:20000,allocations:[r(pi1.id,15000),r(pi2.id,5000)]});assert.equal(pp.id,'PV-2026-000001');
  const archive=workspaceExport(db,owner);assert.equal(archive.schemaVersion,23);
  const tamper=structuredClone(archive);tamper.data.p_ple.find(r=>r.id===allocation.id&&r.invoice===note.id).amount++;
  assert.throws(()=>restoreWorkspace(db,recovery,tamper),/Invalid archive financial parity/);assert.equal(workspaceState(db,recovery).company,null);
  assert.equal(restoreWorkspace(db,recovery,archive).restored,workspaceState(db,owner).documents.length);
  assert.deepEqual(workspaceState(db,recovery).ledger,workspaceState(db,owner).ledger);
  assert.equal(workspaceState(db,recovery).documents.find(d=>d.id===note.id).outstanding,0);
 }finally{db.close();}
});

import {planCreditRefund} from '../src/payment-allocation-engine.mjs';
test('explicit cash refund consumes only same-party available note credit in opposite cash direction',()=>{
 const rr=(credit,amountMinor)=>({credit,amountMinor}),note2={kind:'Sales Return',party:'C',date,outstanding:-3000},lookup=id=>id==='CN2'?note2:get(id);
 assert.deepEqual(planCreditRefund('Pay','C',date,10000,[rr('CN2',3000),rr('CN',7000)],lookup),{total:10000,allocations:[rr('CN',7000),rr('CN2',3000)]});
 assert.deepEqual(planCreditRefund('Receive','S',date,5000,[rr('DN',5000)],lookup),{total:5000,allocations:[rr('DN',5000)]});
 for(const vals of [['Receive','C',date,5000,[rr('CN',5000)]],['Pay','O',date,5000,[rr('CN',5000)]],['Pay','C','2026-12-30',5000,[rr('CN',5000)]],['Pay','C',date,8001,[rr('CN',8001)]],['Pay','C',date,5000,[rr('CN',2500),rr('CN',2500)]],['Pay','C',date,5100,[rr('CN',5000)]]])assert.throws(()=>planCreditRefund(...vals,lookup));
});

import {postReferenceCreditRefund} from '../src/reference-posting.mjs';
test('actual cash refund posts opposite GL and positive credit-note PLE; rollback and exact caps',()=>{
 const db=nodeStore(),auth={...a,capabilities:[...a.capabilities,'credit:refund']};
 try{initializePosting(db);invoice(db,'SI-1','Sales Invoice',3);invoice(db,'SI-2','Sales Invoice',2);
  postReferenceReturn(db,auth,{id:'CN-1',date,original:'SI-1',lines:[{originalLineIndex:0,quantity:'1'}]});
  postReferenceReturn(db,auth,{id:'CN-2',date,original:'SI-2',lines:[{originalLineIndex:0,quantity:'1'}]});
  const cmd={id:'refund',date,direction:'Pay',party:'Customer',amountMinor:15000,allocations:[{credit:'CN-1',amountMinor:10000},{credit:'CN-2',amountMinor:5000}]};
  const broken={...db,run(sql,...args){if(sql.startsWith('INSERT INTO p_ple')&&args[2]==='CN-2')return;return db.run(sql,...args);}};
  assert.throws(()=>postReferenceCreditRefund(broken,auth,cmd),/Invalid journal seal/);assert.equal(referenceReturnBalance(db,auth,'CN-1'),-11500);
  const refund=postReferenceCreditRefund(db,auth,cmd);assert.deepEqual(refund.gl,[{account:'AR',debit:15000,credit:0},{account:'Bank',debit:0,credit:15000}]);assert.equal(referenceReturnBalance(db,auth,'CN-1'),-1500);assert.equal(referenceReturnBalance(db,auth,'CN-2'),-6500);
  assert.equal(postReferenceCreditRefund(db,auth,cmd).replayed,true);assert.equal(invoiceOutstanding(db,auth,'SI-1'),34500);
  assert.throws(()=>postReferenceCreditRefund(db,auth,{...cmd,id:'extra',amountMinor:1501,allocations:[{credit:'CN-1',amountMinor:1501}]}),/exceeds available credit/);
  invoice(db,'PI-1','Purchase Invoice',2);postReferenceReturn(db,auth,{id:'DN-1',date,original:'PI-1',lines:[{originalLineIndex:0,quantity:'1'}]});
  const vendor=postReferenceCreditRefund(db,auth,{id:'vendor',date,direction:'Receive',party:'Supplier',amountMinor:11500,allocations:[{credit:'DN-1',amountMinor:11500}]});
  assert.deepEqual(vendor.gl,[{account:'Bank',debit:11500,credit:0},{account:'AP',debit:0,credit:11500}]);assert.equal(referenceReturnBalance(db,auth,'DN-1'),0);
  assert.equal(db.rows('SELECT COUNT(*) n FROM p_stock')[0].n,0);
 }finally{db.close();}
});

import {issueCreditRefund,workspacePrint} from '../app/workspace.mjs';
test('workspace customer and supplier credit refunds: authorization, historical voucher, archive recovery',()=>{
 const db=nodeStore();try{workspace(db);
  const customer=issueInvoice(db,owner,inv('si','Sales Invoice','C',2)),supplier=issueInvoice(db,owner,inv('pi','Purchase Invoice','S',2));
  const cn=issueReturn(db,owner,{requestId:'cn',original:customer.id,date,lines:[{originalLineIndex:0,quantity:'1'}]}),dn=issueReturn(db,owner,{requestId:'dn',original:supplier.id,date,lines:[{originalLineIndex:0,quantity:'1'}]});
  const cmd={requestId:'refund',date,direction:'Pay',party:'C',account:'1106',amountMinor:9000,allocations:[{credit:cn.id,amountMinor:9000}]};
  assert.throws(()=>issueCreditRefund(db,{...owner,role:'sales'},cmd),/Permission denied/);
  assert.throws(()=>issueCreditRefund(db,owner,{...cmd,account:'1101'}),/Invalid authorized payment/);
  const refund=issueCreditRefund(db,owner,cmd);assert.equal(refund.id,'RF-2026-000001');assert.equal(issueCreditRefund(db,owner,cmd).replayed,true);
  const html=workspacePrint(db,owner,refund.id);assert.match(html,/Customer Refund Voucher/);assert.match(html,/Credit note reference/);assert.ok(html.includes(cn.id)&&html.includes('SAR 90.00'));
  const vr=issueCreditRefund(db,owner,{requestId:'vendor-refund',date,direction:'Receive',party:'S',account:'1102',amountMinor:11500,allocations:[{credit:dn.id,amountMinor:11500}]});
  assert.match(workspacePrint(db,owner,vr.id),/Supplier Refund Receipt/);
  const before=workspaceState(db,owner),archive=workspaceExport(db,owner);assert.equal(archive.schemaVersion,23);assert.equal(before.documents.find(d=>d.id===cn.id).outstanding,-2500);assert.equal(before.documents.find(d=>d.id===dn.id).outstanding,0);
  const tampered=structuredClone(archive);tampered.data.p_ple.find(r=>r.id===refund.id).amount++;
  assert.throws(()=>restoreWorkspace(db,recovery,tampered),/Invalid archive financial parity/);assert.equal(workspaceState(db,recovery).company,null);
  assert.equal(restoreWorkspace(db,recovery,archive).restored,before.documents.length);assert.deepEqual(workspaceState(db,recovery).ledger,before.ledger);assert.equal(workspacePrint(db,recovery,refund.id),html);
 }finally{db.close();}
});

import {postReferenceAdvance,referenceAdvanceBalance} from '../src/reference-posting.mjs';
test('accounting-only customer/supplier advances, exact partial allocation and refund, no double GL or stock',()=>{
 const db=nodeStore(),auth={...a,capabilities:[...a.capabilities,'advance:post','credit:refund'],partyOf:d=>d.startsWith('PI')||d.startsWith('ADV-S')?'Supplier':'Customer'};
 try{initializePosting(db);
  const adv={id:'ADV-C',date,direction:'Receive',party:'Customer',amountMinor:20000};
  const r=postReferenceAdvance(db,auth,adv);assert.equal(r.kind,'Customer Advance');assert.deepEqual(r.gl,[{account:'Bank',debit:20000,credit:0},{account:'AR',debit:0,credit:20000}]);assert.equal(referenceAdvanceBalance(db,auth,adv.id),-20000);assert.equal(postReferenceAdvance(db,auth,adv).replayed,true);
  invoice(db,'SI-1','Sales Invoice',2);
  const glBefore=db.rows('SELECT * FROM p_gl ORDER BY rowid');
  postReferenceCreditAllocation(db,auth,{id:'apply-adv',date,direction:'Receive',party:'Customer',credit:adv.id,allocations:[{invoice:'SI-1',amountMinor:10000}]});
  assert.deepEqual(db.rows('SELECT * FROM p_gl ORDER BY rowid'),glBefore);assert.equal(referenceAdvanceBalance(db,auth,adv.id),-10000);assert.equal(invoiceOutstanding(db,auth,'SI-1'),13000);
  postReferenceCreditRefund(db,auth,{id:'refund-adv',date,direction:'Pay',party:'Customer',amountMinor:10000,allocations:[{credit:adv.id,amountMinor:10000}]});
  assert.equal(referenceAdvanceBalance(db,auth,adv.id),0);
  assert.throws(()=>postReferenceCreditAllocation(db,auth,{id:'over',date,direction:'Receive',party:'Customer',credit:adv.id,allocations:[{invoice:'SI-1',amountMinor:1}]}),/Invalid credit/);
  const s=postReferenceAdvance(db,auth,{id:'ADV-S',date,direction:'Pay',party:'Supplier',amountMinor:12000});assert.deepEqual(s.gl,[{account:'AP',debit:12000,credit:0},{account:'Bank',debit:0,credit:12000}]);
  invoice(db,'PI-1','Purchase Invoice',2);postReferenceCreditAllocation(db,auth,{id:'apply-s',date,direction:'Pay',party:'Supplier',credit:s.id,allocations:[{invoice:'PI-1',amountMinor:5000}]});
  postReferenceCreditRefund(db,auth,{id:'refund-s',date,direction:'Receive',party:'Supplier',amountMinor:7000,allocations:[{credit:s.id,amountMinor:7000}]});assert.equal(referenceAdvanceBalance(db,auth,s.id),0);assert.equal(invoiceOutstanding(db,auth,'PI-1'),18000);
  assert.equal(db.rows('SELECT COUNT(*) n FROM p_stock')[0].n,0);
 }finally{db.close();}
});

import {issueAdvance} from '../app/workspace.mjs';
test('workspace advance receipt, invoice allocation, supplier advance and refund, exact archive replay',()=>{
 const db=nodeStore();try{workspace(db);
  const advCmd={requestId:'adv',date,direction:'Receive',party:'C',account:'1106',amountMinor:20000};
  assert.throws(()=>issueAdvance(db,{...owner,role:'sales'},advCmd),/Permission denied/);
  const adv=issueAdvance(db,owner,advCmd);assert.equal(adv.id,'ADV-2026-000001');assert.equal(issueAdvance(db,owner,advCmd).replayed,true);
  assert.match(workspacePrint(db,owner,adv.id),/Customer Advance Receipt/);
  assert.match(workspacePrint(db,owner,adv.id),/ACCOUNTING ONLY/);
  const si=issueInvoice(db,owner,inv('si','Sales Invoice','C',2));
  const c=issueCreditAllocation(db,owner,{requestId:'apply',date,direction:'Receive',party:'C',credit:adv.id,allocations:[r(si.id,15000)]});
  assert.match(workspacePrint(db,owner,c.id),/Advance Allocation Statement/);
  const refund=issueCreditRefund(db,owner,{requestId:'ret',date,direction:'Pay',party:'C',account:'1106',amountMinor:5000,allocations:[{credit:adv.id,amountMinor:5000}]});
  assert.match(workspacePrint(db,owner,refund.id),/Credit or advance reference/);
  const s=issueAdvance(db,owner,{requestId:'sadv',date,direction:'Pay',party:'S',account:'1102',amountMinor:20000});
  assert.match(workspacePrint(db,owner,s.id),/Supplier Advance Payment/);
  const before=workspaceState(db,owner),archive=workspaceExport(db,owner);
  assert.equal(before.documents.find(x=>x.id===adv.id).outstanding,0);assert.equal(before.documents.find(x=>x.id===s.id).outstanding,-20000);assert.equal(archive.schemaVersion,23);
  assert.equal(restoreWorkspace(db,recovery,archive).restored,before.documents.length);assert.deepEqual(workspaceState(db,recovery).ledger,before.ledger);assert.equal(workspacePrint(db,recovery,c.id),workspacePrint(db,owner,c.id));
 }finally{db.close();}
});
