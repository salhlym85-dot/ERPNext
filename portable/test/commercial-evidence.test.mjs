import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueTrade,invoiceTrade,issueServiceProgress,issueFulfillment,issueInvoice,validateCustomerEvidence,attachCommercialEvidence,readCommercialEvidence,workspaceSalesTradeDetailSource,workspaceSalesDetailSource,workspaceExport,restoreWorkspace} from '../app/workspace.mjs';
import {verifyExpenseArchiveAttachments} from '../app/expense-attachments.mjs';
import {BUSINESS_BUDGET} from '../app/archive-capacity.mjs';
const d='2027-01-02',a={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},b={...a,tenant:'WS-00000002-0000-4000-8000-000000000000'};
function setup(db){
 initializeWorkspace(db);saveCompany(db,a,{name:'Test',legalName:'Test legal',vat:'',city:'',openFrom:'2027-01-01',openTo:'2027-12-31',taxRateBps:1500});saveParty(db,a,{code:'C',kind:'Customer',name:'Customer',vat:'',city:''});saveItem(db,a,{code:'S',name:'Service',stock:false,wholeUnit:false,warehouse:''});
 return (id)=>issueTrade(db,a,{requestId:id,kind:'Sales Order',date:d,party:'C',lines:[{item:'S',quantity:'1',unitPrice:'100'}],discount:'0',included:false,original:null}).id;
}
test('opaque customer PO: all original file types, exact bytes, immutable, replay, role and tenant checks, linked invoice and archive',async()=>{
 const db=nodeStore();try{
 const orderFor=setup(db),order=orderFor('order'),other=orderFor('other'),files=[['PO.pdf',Buffer.from('%PDF-1.4\nexample')],['order.docx',Buffer.from('PK\x03\x04word')],['order.xlsx',Buffer.from('PK\x03\x04excel')],['archive.zip',Buffer.from('PK\x03\x04zip')],['unknown.abc',Buffer.from([0,1,255,127])],['بدون امتداد',Buffer.from('original no ext')],['active.html',Buffer.from('<script>alert(1)</script>')],['large.bin',Buffer.alloc(2*1024*1024+17,121)]];
 const uploaded=[];
 for(const [i,[name,bytes]] of files.entries()){
  const v={requestId:'upload-'+i,order,name,data:bytes.toString('base64')};const first=await attachCommercialEvidence(db,a,v);const retry=await attachCommercialEvidence(db,a,v);
  assert.equal(first.id,retry.id);assert.equal(retry.replayed,true);assert.deepEqual(Buffer.from((await readCommercialEvidence(db,a,first.id)).bytes),bytes);
  const alias=await attachCommercialEvidence(db,a,{...v,requestId:'alias-'+i});assert.equal(alias.id,first.id);assert.equal(alias.replayed,true);await assert.rejects(attachCommercialEvidence(db,a,{...v,requestId:'alias-'+i,data:Buffer.from('different').toString('base64')}),/request conflict/);
  uploaded.push(first);
 }
 const count=db.rows('SELECT COUNT(*) n FROM w_commercial_evidence_chunk WHERE tenant=?',a.tenant)[0].n;assert.ok(count>files.length);
 await assert.rejects(readCommercialEvidence(db,b,uploaded[0].id),/Unknown commercial evidence/);
 await assert.rejects(readCommercialEvidence(db,{...a,role:'purchasing'},uploaded[0].id),/Permission denied/);
 await assert.rejects(attachCommercialEvidence(db,{...a,role:'viewer'},{requestId:'no-role',order,name:'foo',data:'YQ=='}),/Permission denied/);
 await assert.rejects(attachCommercialEvidence(db,a,{requestId:'unsafe-name',order,name:'../bad.txt',data:'YQ=='}),/filename/);
 await assert.rejects(attachCommercialEvidence(db,a,{requestId:'bad-b64',order,name:'bad',data:'not base64'}),/encoding/);
 assert.throws(()=>db.run('UPDATE w_commercial_evidence SET name=? WHERE tenant=?','oops',a.tenant),/Immutable commercial evidence/);
 assert.throws(()=>db.run('DELETE FROM w_commercial_evidence_chunk WHERE tenant=?',a.tenant),/Immutable commercial evidence/);
 assert.throws(()=>invoiceTrade(db,a,{requestId:'bad-invoice',date:d,order:other,evidenceId:uploaded[0].id}),/Invalid customer PO evidence/);
 assert.equal(db.rows('SELECT COUNT(*) n FROM p_doc WHERE tenant=?',a.tenant)[0].n,0);
 const result=invoiceTrade(db,a,{requestId:'invoice',date:d,order,evidenceId:uploaded[0].id});assert.equal(result.calculation.totalMinor,11500);assert.equal(invoiceTrade(db,a,{requestId:'invoice',date:d,order,evidenceId:uploaded[0].id}).id,result.id);
 await assert.rejects(attachCommercialEvidence(db,a,{requestId:'late',order,name:'late',data:'eA=='}),/locked/);
 assert.equal(workspaceSalesTradeDetailSource(db,a,{id:order,kind:'Sales Order'}).commercial[0].customerPOEvidence.length,files.length);
 assert.equal(workspaceSalesDetailSource(db,a,{id:result.id}).documents[0].customerPOEvidence.length,files.length);
 const archive=workspaceExport(db,a);assert.equal(archive.schemaVersion,80);assert.throws(()=>restoreWorkspace(db,b,archive),/unverified commercial evidence/);
 const corrupt=structuredClone(archive);corrupt.data.w_commercial_evidence_chunk[0].data='eA==';await assert.rejects(verifyExpenseArchiveAttachments(corrupt),/chunks|integrity/);
 await verifyExpenseArchiveAttachments(archive);restoreWorkspace(db,b,archive);
 assert.deepEqual(Buffer.from((await readCommercialEvidence(db,b,uploaded.at(-1).id)).bytes),files.at(-1)[1]);assert.equal(workspaceSalesDetailSource(db,b,{id:result.id}).documents[0].customerPOEvidence.length,files.length);
 assert.equal(db.rows('SELECT COUNT(*) n FROM p_doc WHERE tenant=?',a.tenant)[0].n,db.rows('SELECT COUNT(*) n FROM p_doc WHERE tenant=?',b.tenant)[0].n);
 }finally{db.close();}
});

test('evidence is reusable for actual service progress and delivered stock billing and enforces the same order',async()=>{
 const db=nodeStore();try{const orderFor=setup(db),service=orderFor('progress-order'),first=await attachCommercialEvidence(db,a,{requestId:'progress-evidence',order:service,flow:'service-progress',name:'PO.docx',data:'YQ=='});
 await assert.rejects(attachCommercialEvidence(db,{...a,roleProfile:{branchCodes:['OTHER'],viewModules:['sales'],costs:true,operations:['service-progress','state']}},{requestId:'restricted',order:service,flow:'service-progress',name:'PO.pdf',data:'YQ=='}),/Permission denied/);
 const p=issueServiceProgress(db,a,{requestId:'progress-bill',order:service,date:d,reference:'HOURS-1',lines:[{lineIndex:0,netMinor:2500}],evidenceId:first.id});assert.equal(p.calculation.totalMinor,2875);assert.equal(workspaceSalesDetailSource(db,a,{id:p.id}).documents[0].customerPOEvidence[0].id,first.id);
 saveParty(db,a,{code:'SUP',kind:'Supplier',name:'Supplier',vat:'',city:''});saveItem(db,a,{code:'A',name:'Stock',stock:true,wholeUnit:true,warehouse:'MAIN'});
 issueInvoice(db,a,{requestId:'in-stock',kind:'Purchase Invoice',date:d,party:'SUP',lines:[{item:'A',quantity:'5',unitPrice:'10',warehouse:'MAIN'}],discount:'0',included:false});
 const stock=issueTrade(db,a,{requestId:'stock-order',kind:'Sales Order',date:d,party:'C',lines:[{item:'A',quantity:'2',unitPrice:'100',warehouse:'MAIN'}],discount:'0',included:false,original:null}).id;
 const e=await attachCommercialEvidence(db,a,{requestId:'stock-evidence',order:stock,flow:'fulfillment',name:'PO.xlsx',data:'Yg=='});
 assert.throws(()=>issueFulfillment(db,a,{requestId:'bad-physical',order:stock,date:d,event:'Deliver',lines:[{lineIndex:0,quantity:1}],evidenceId:e.id}),/Invalid fulfillment input/);
 issueFulfillment(db,a,{requestId:'deliver',order:stock,date:d,event:'Deliver',lines:[{lineIndex:0,quantity:1}]});
 assert.throws(()=>issueFulfillment(db,a,{requestId:'wrong-bill',order:stock,date:d,event:'Bill',lines:[{lineIndex:0,quantity:1}],evidenceId:first.id}),/Invalid customer PO evidence/);
 const sale=issueFulfillment(db,a,{requestId:'bill',order:stock,date:d,event:'Bill',lines:[{lineIndex:0,quantity:1}],evidenceId:e.id});assert.equal(sale.calculation.totalMinor,11500);assert.equal(workspaceSalesDetailSource(db,a,{id:sale.id}).documents[0].customerPOEvidence[0].id,e.id);
 const arc=workspaceExport(db,a);await verifyExpenseArchiveAttachments(arc);restoreWorkspace(db,b,arc);assert.equal(workspaceSalesDetailSource(db,b,{id:sale.id}).documents[0].customerPOEvidence[0].id,e.id);
 const used=db.rows('SELECT stream_used FROM w_archive_capacity WHERE tenant=?',a.tenant)[0].stream_used;db.run('UPDATE w_archive_capacity SET stream_used=? WHERE tenant=?',BUSINESS_BUDGET-100,a.tenant);
 await assert.rejects(attachCommercialEvidence(db,a,{requestId:'capacity-reject',order:stock,flow:'fulfillment',name:'another',data:'Yw=='}),/capacity/);db.run('UPDATE w_archive_capacity SET stream_used=? WHERE tenant=?',used,a.tenant);
 }finally{db.close();}
});

test('customer-issued timesheet is a separate purpose; original PO cannot satisfy the hours evidence requirement',async()=>{
 const db=nodeStore();try{const orderFor=setup(db),order=orderFor('timesheet-order'),other=orderFor('another-order'),base={order,flow:'service-progress',name:'customer-hours.xlsx',data:Buffer.from('customer-issued original hours').toString('base64')};
 const po=await attachCommercialEvidence(db,a,{...base,requestId:'po-original'}),sheet=await attachCommercialEvidence(db,a,{...base,requestId:'customer-sheet',purpose:'CustomerTimesheet'});
 assert.notEqual(po.id,sheet.id);const row={id:order,kind:'Sales Order'};
 assert.equal(validateCustomerEvidence(db,a,row,sheet.id,'CustomerTimesheet').purpose,'CustomerTimesheet');
 assert.throws(()=>validateCustomerEvidence(db,a,row,po.id,'CustomerTimesheet'),/Invalid customer timesheet evidence/);
 assert.throws(()=>validateCustomerEvidence(db,a,{id:other,kind:'Sales Order'},sheet.id,'CustomerTimesheet'),/Invalid customer timesheet evidence/);
 await assert.rejects(attachCommercialEvidence(db,a,{...base,requestId:'po-original',purpose:'CustomerTimesheet'}),/request conflict/);
 const d0=workspaceSalesTradeDetailSource(db,a,{id:order,kind:'Sales Order'}).commercial[0];assert.equal(d0.customerPOEvidence[0].id,po.id);assert.equal(d0.customerTimesheetEvidence[0].id,sheet.id);
 const archive=workspaceExport(db,a);await verifyExpenseArchiveAttachments(archive);restoreWorkspace(db,b,archive);assert.deepEqual(Buffer.from((await readCommercialEvidence(db,b,sheet.id)).bytes),Buffer.from(base.data,'base64'));assert.equal(workspaceSalesTradeDetailSource(db,b,{id:order,kind:'Sales Order'}).commercial[0].customerTimesheetEvidence[0].purpose,'CustomerTimesheet');
 }finally{db.close();}
});
