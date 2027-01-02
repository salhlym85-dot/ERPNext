import test from 'node:test';
import assert from 'node:assert/strict';
import {planPriceAdjustment} from '../src/price-adjustment-note.mjs';
const policy={taxRate:1500,currency:'SAR',accounts:{receivable:'AR',payable:'AP',revenue:'REV',expense:'EXP',outputTax:'OVAT',inputTax:'IVAT'},items:[{stock:true},{stock:false}]};
const original={id:'SI-1',kind:'Sales Invoice',sealed:1,date:'2026-12-31',policy,calculation:{netMinor:100000,taxMinor:15000,totalMinor:115000,lines:[{netMinor:85000},{netMinor:15000}]}};
const args={original,date:'2027-01-01',reason:'Price correction',lines:[{originalLineIndex:0,netMinor:10000}]};
test('financial-only credit and debit correct revenue, VAT and AR without stock movements',()=>{
 const credit=planPriceAdjustment({...args,direction:'Credit'});
 assert.equal(credit.totalMinor,-11500);assert.equal(credit.stock,null);
 assert.deepEqual(credit.gl,[{account:'AR',debit:0,credit:11500},{account:'REV',debit:10000,credit:0},{account:'OVAT',debit:1500,credit:0}]);
 const debit=planPriceAdjustment({...args,direction:'Debit'});
 assert.equal(debit.totalMinor,11500);assert.equal(debit.stock,null);
 assert.deepEqual(debit.gl,[{account:'AR',debit:11500,credit:0},{account:'REV',debit:0,credit:10000},{account:'OVAT',debit:0,credit:1500}]);
});
test('price credit uses cumulative original net, including earlier return and debit; no overcredit',()=>{
 const prior=planPriceAdjustment({...args,direction:'Credit'});
 const debit=planPriceAdjustment({...args,direction:'Debit',previous:[prior]});
 const p={original:original.id,date:args.date,lines:[{originalLineIndex:0,netMinor:-25000}],taxMinor:-3750};
 assert.throws(()=>planPriceAdjustment({...args,direction:'Credit',previous:[prior,debit,p],lines:[{originalLineIndex:0,netMinor:60001}]}),/exceeds/);
 const full=planPriceAdjustment({...args,direction:'Credit',previous:[prior,debit,p],lines:[{originalLineIndex:0,netMinor:60000},{originalLineIndex:1,netMinor:15000}]});
 assert.equal(full.totalMinor,-86250);
 assert.equal(prior.totalMinor+debit.totalMinor+p.lines[0].netMinor+p.taxMinor+full.totalMinor,-original.calculation.totalMinor);
});
test('supplier service notes reverse AP, expense and input VAT; stock revaluation fail closed',()=>{
 const p={...original,kind:'Purchase Invoice'};
 assert.throws(()=>planPriceAdjustment({...args,original:p,direction:'Debit'}),/inventory valuation/);
 const r=planPriceAdjustment({...args,original:p,direction:'Credit',lines:[{originalLineIndex:1,netMinor:10000}]});
 assert.deepEqual(r.gl,[{account:'AP',debit:11500,credit:0},{account:'EXP',debit:0,credit:10000},{account:'IVAT',debit:0,credit:1500}]);
});
test('zero tax, duplicate lines, missing reason, invalid date, non-integers and cancelled lines',()=>{
 const p={...original,policy:{...policy,taxRate:0},calculation:{...original.calculation,taxMinor:0,totalMinor:100000}};
 assert.equal(planPriceAdjustment({...args,original:p,direction:'Debit'}).totalMinor,10000);
 for(const bad of [{reason:''},{date:'2025-01-01'},{lines:[args.lines[0],args.lines[0]]},{lines:[{originalLineIndex:0,netMinor:1.2}]}])
  assert.throws(()=>planPriceAdjustment({...args,direction:'Credit',...bad}));
 const prior={original:original.id,date:args.date,lines:[{originalLineIndex:0,netMinor:-85000}],taxMinor:-12750};
 assert.throws(()=>planPriceAdjustment({...args,direction:'Debit',previous:[prior]}),/cancelled/);
});
test('small repeated credits share the VAT and close the invoice exactly',()=>{
 const p={...original,policy:{...policy,items:[{stock:false}]},calculation:{netMinor:10,taxMinor:2,totalMinor:12,lines:[{netMinor:10}]}};
 const previous=[];
 for(let i=0;i<9;i++)previous.push(planPriceAdjustment({...args,original:p,direction:'Credit',lines:[{originalLineIndex:0,netMinor:1}],previous}));
 const last={...args,original:p,direction:'Credit',lines:[{originalLineIndex:0,netMinor:1}],previous},notes=[...previous,planPriceAdjustment(last)];
 assert.equal(notes.reduce((n,x)=>n+x.totalMinor,0),-12);assert.ok(notes.every(x=>x.taxMinor<=0&&x.taxMinor>=-1));assert.throws(()=>planPriceAdjustment({...last,previous:notes}),/exceeds/);
 // Archives of the former release are still read by its own rule.
 assert.throws(()=>planPriceAdjustment({...last,previous:previous.map(x=>({...x,taxMinor:0})),legacyRounding:true}),/rounding/);
 assert.equal(planPriceAdjustment({...args,original:p,direction:'Credit',lines:[{originalLineIndex:0,netMinor:10}]}).totalMinor,-12);
});

import {nodeStore} from '../src/node-store.mjs';
import {initializePosting,postReferenceInvoice,postReferenceReturn,postReferencePriceNote} from '../src/reference-posting.mjs';
function fixture(){
 const db=nodeStore();initializePosting(db);
 const auth={tenant:'price-notes',capabilities:['invoice:post','invoice:read','price-note:post','return:post'],currency:'SAR',openFrom:'2026-01-01',openTo:'2027-12-31',taxRateBps:1500,accounts:{...policy.accounts,cash:'Cash',inventory:'Stock'},items:{S:{stock:false,wholeUnit:false},G:{stock:true,wholeUnit:true,warehouse:'MAIN',valuationMethod:'FIFO'}}};
 const original={id:'SI-1',date:'2026-12-31',kind:'Sales Invoice',lines:[{item:'S',quantity:'10',unitPrice:'100'}],discount:'0',included:false};
 postReferenceInvoice(db,auth,original);return {db,auth,original};
}
const cmd={id:'CN-1',original:'SI-1',date:'2027-01-01',direction:'Credit',lines:[{originalLineIndex:0,netMinor:10000}],reason:'Price reduction'};
test('real posted notes are immutable, balanced, linked, idempotent, and not stock movements',()=>{
 const {db,auth}=fixture();
 try{
  const credit=postReferencePriceNote(db,auth,cmd);assert.equal(credit.calculation.totalMinor,-11500);
  assert.equal(postReferencePriceNote(db,auth,cmd).replayed,true);
  assert.throws(()=>postReferencePriceNote(db,auth,{...cmd,reason:'Changed'}),/conflict/);
  const debit=postReferencePriceNote(db,auth,{...cmd,id:'DN-1',direction:'Debit',lines:[{originalLineIndex:0,netMinor:5000}]});
  assert.equal(debit.calculation.totalMinor,5750);
  assert.equal(db.rows('SELECT SUM(debit-credit) n FROM p_gl')[0].n,0);assert.equal(db.rows('SELECT SUM(amount) n FROM p_ple')[0].n,109250);
  assert.equal(db.rows('SELECT COUNT(*) n FROM p_stock')[0].n,0);
  assert.throws(()=>db.run("UPDATE p_doc SET result='{}' WHERE id='CN-1'"),/seal/);
  assert.throws(()=>db.run("DELETE FROM p_gl WHERE id='CN-1'"));
  assert.equal(initializePosting(db),15);
 }finally{db.close();}
});
test('subsequent physical or service return cannot overcredit a prior financial note',()=>{
 const {db,auth}=fixture();
 try{
  postReferencePriceNote(db,auth,cmd);
  assert.throws(()=>postReferenceReturn(db,auth,{id:'RT-1',original:'SI-1',date:cmd.date,lines:[{originalLineIndex:0,quantity:'10'}]}),/adjusted consideration/);
  const r=postReferenceReturn(db,auth,{id:'RT-2',original:'SI-1',date:cmd.date,lines:[{originalLineIndex:0,quantity:'9'}]});
  assert.equal(r.calculation.totalMinor,-103500);
  assert.equal(db.rows('SELECT SUM(amount) n FROM p_ple')[0].n,0);
  assert.throws(()=>postReferencePriceNote(db,auth,{...cmd,id:'CN-2'}),/exceeds/);
 }finally{db.close();}
});
test('posting only uses trusted tenant, original tax policy and transaction rollback',()=>{
 const {db,auth}=fixture();
 try{
  assert.throws(()=>postReferencePriceNote(db,{...auth,capabilities:[]},cmd),/Permission/);
  assert.throws(()=>postReferencePriceNote(db,{...auth,tenant:'another'},cmd),/Unknown/);
  assert.throws(()=>postReferencePriceNote(db,{...auth,openTo:'2026-12-31'},cmd),/closed/);
  const wrapper={...db,run(sql,...args){if(sql.startsWith('INSERT INTO p_ple'))throw Error('Injected PLE failure');return db.run(sql,...args);}};
  assert.throws(()=>postReferencePriceNote(wrapper,auth,cmd),/Injected/);
  assert.equal(db.rows('SELECT COUNT(*) n FROM p_doc')[0].n,1);
  assert.equal(postReferencePriceNote(db,{...auth,taxRateBps:0},cmd).calculation.taxMinor,-1500);
 }finally{db.close();}
});
import {postReferenceAllocatedPayment,postReferenceCreditAllocation,postReferenceCreditRefund,invoiceOutstanding,referenceReturnBalance} from '../src/reference-posting.mjs';
test('actual debit note settlement and credit allocation/refund use the shared party ledger',()=>{
 const {db,auth}=fixture();
 try{
  const a={...auth,capabilities:[...auth.capabilities,'payment:allocate','credit:allocate','credit:refund'],partyOf:()=> 'C',accounts:{...auth.accounts,paymentAccount:'Cash'}};
  postReferencePriceNote(db,auth,cmd);
  postReferencePriceNote(db,auth,{...cmd,id:'DN-1',direction:'Debit',lines:[{originalLineIndex:0,netMinor:5000}]});
  postReferenceAllocatedPayment(db,a,{id:'PAY-1',date:cmd.date,direction:'Receive',party:'C',amountMinor:2750,allocations:[{invoice:'DN-1',amountMinor:2750}]});
  assert.equal(invoiceOutstanding(db,a,'DN-1'),3000);
  postReferenceCreditAllocation(db,a,{id:'ALLOC-1',date:cmd.date,direction:'Receive',party:'C',credit:'CN-1',allocations:[{invoice:'DN-1',amountMinor:3000},{invoice:'SI-1',amountMinor:5000}]});
  assert.equal(invoiceOutstanding(db,a,'DN-1'),0);assert.equal(referenceReturnBalance(db,a,'CN-1'),-3500);
  postReferenceCreditRefund(db,a,{id:'RF-1',date:cmd.date,direction:'Pay',party:'C',amountMinor:3500,allocations:[{credit:'CN-1',amountMinor:3500}]});
  assert.equal(referenceReturnBalance(db,a,'CN-1'),0);
  assert.equal(invoiceOutstanding(db,a,'SI-1'),110000);
  assert.equal(db.rows('SELECT SUM(debit-credit) n FROM p_gl')[0].n,0);
  assert.throws(()=>postReferenceCreditRefund(db,a,{id:'RF-2',date:cmd.date,direction:'Pay',party:'C',amountMinor:1,allocations:[{credit:'CN-1',amountMinor:1}]}),/credit/);
 }finally{db.close();}
});
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueInvoice,issueWorkspacePriceNote,workspaceExport,restoreWorkspace,workspaceState,workspacePrint,workspacePartyStatement,issueReceipt} from '../app/workspace.mjs';
const wa={tenant:'WS-00000100-0000-4000-8000-000000000000',login:'owner',role:'owner'};
const wb={...wa,tenant:'WS-00000101-0000-4000-8000-000000000000'};
function workspaceFixture(){
 const db=nodeStore();initializeWorkspace(db);
 saveCompany(db,wa,{name:'Test',legalName:'شركة اختبار',vat:'312345678901233',city:'Khobar',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
 saveParty(db,wa,{code:'C',kind:'Customer',name:'Customer',vat:'',city:''});
 saveParty(db,wa,{code:'S',kind:'Supplier',name:'Supplier',vat:'',city:''});
 saveItem(db,wa,{code:'SERV',name:'Service',stock:false,wholeUnit:false,warehouse:''});
 const sale=issueInvoice(db,wa,{requestId:'sale',kind:'Sales Invoice',date:'2026-12-31',party:'C',discount:'0',included:false,lines:[{item:'SERV',quantity:'10',unitPrice:'100'}]});
 return {db,sale};
}
test('workspace price notes restore v36 archive, retain source party snapshot and exact balance, print safely',()=>{
 const {db,sale}=workspaceFixture();
 try{
  const request={requestId:'credit',original:sale.id,date:'2026-12-31',direction:'Credit',lines:[{originalLineIndex:0,netMinor:10000}],reason:'<Price reduction>'};
  const cn=issueWorkspacePriceNote(db,wa,request);
  assert.equal(cn.id,'SCN-2026-000001');assert.equal(issueWorkspacePriceNote(db,wa,request).replayed,true);
  const dn=issueWorkspacePriceNote(db,wa,{...request,requestId:'debit',direction:'Debit'});
  assert.equal(dn.id,'SDN-2026-000001');assert.equal(dn.calculation.totalMinor,11500);
  issueReceipt(db,wa,{requestId:'receipt',invoice:dn.id,date:request.date,amountMinor:1000});
  const s=workspaceState(db,wa);
  assert.equal(s.documents.find(x=>x.id===dn.id).outstanding,10500);
  assert.equal(s.documents.find(x=>x.id===cn.id).outstanding,-11500);
  assert.match(workspacePrint(db,wa,cn.id),/&lt;Price reduction&gt;/);
  assert.match(workspacePrint(db,wa,dn.id),/NOT A TAX INVOICE/);
  assert.match(workspacePrint(db,wa,dn.id),/SI-2026-000001/);
  const archive=workspaceExport(db,wa);assert.equal(archive.schemaVersion,36);
  assert.equal(restoreWorkspace(db,wb,archive).restored,4);
  const after=workspaceState(db,wb);assert.deepEqual(after.ledger,s.ledger);assert.deepEqual(after.documents,s.documents.map(x=>({...x,party:{...x.party,tenant:wb.tenant}})));
 }finally{db.close();}
});
