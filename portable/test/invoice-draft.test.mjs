import test from 'node:test';import assert from 'node:assert/strict';
import * as w from '../app/workspace.mjs';import {nodeStore} from '../src/node-store.mjs';
import {commercialSalesPage,salesListInput} from '../app/sales-query.mjs';
import {withInvoiceFacts} from '../app/invoice-due.mjs';
import {salesDeliveryPage} from '../app/sales-cycle.mjs';
import {verifyExpenseArchiveAttachments} from '../app/expense-attachments.mjs';
import {blankPrintDetails} from '../app/web/commercial-roles.mjs';
import {blankSalesActivity} from '../app/web/sales-activity.mjs';
const a={tenant:'WS-11111111-2222-4333-8444-555555555555',login:'owner',role:'owner'},b={...a,tenant:'WS-22222222-3333-4444-8555-666666666666'},start='2026-11-01';
const file=text=>Buffer.from(text).toString('base64');
function setup(){
 const db=nodeStore();w.initializeWorkspace(db);w.saveCompany(db,a,{name:'Test',legalName:'Test',vat:'',city:'Khobar',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
 w.saveParty(db,a,{code:'C',kind:'Customer',name:'Customer',vat:'',city:''});w.saveParty(db,a,{code:'V',kind:'Supplier',name:'Supplier',vat:'',city:''});
 for(const [code,stock] of [['G',true],['S',false],['RENT',false],['MEAL',false]])w.saveItem(db,a,{code,name:code,stock,wholeUnit:stock,warehouse:stock?'MAIN':''});
 w.issueStockEntry(db,a,{requestId:'stock',date:start,purpose:'Material Receipt',differenceAccount:'5101',memo:'Synthetic',lines:[{item:'G',warehouse:'MAIN',quantity:'10',rateMinor:5000}]});
 const unit=w.registerWorkspaceRentalUnit(db,a,{requestId:'equip',number:'CR1',name:'Crane',asset:null,serviceItem:'RENT',identity:{plate:'ABC-0123',unplatedReason:null,type:'Crane',ownership:'Owned',supplier:null,sourceFrom:null,sourceTo:null,sourceDocument:null}});
 const order=(id,lines,extra={})=>w.issueTrade(db,a,{kind:'Sales Order',requestId:'o-'+id,date:start,party:'C',discount:'0',included:false,original:null,lines,...extra}).id;
 const rentLayout=[{kind:'line',index:0,equipment:{id:unit.id,number:'CR1',name:'Crane',serviceItem:'RENT'}}],rentLines=[{item:'RENT',quantity:'1',unitPrice:'35000',billingUnit:'monthly-hours'}],activity={...blankSalesActivity('EquipmentRental'),plannedFrom:start,plannedTo:''};
 return {db,order,rental:()=>order('rent',rentLines,{activity,layout:rentLayout}),buy:()=>w.issueTrade(db,a,{kind:'Purchase Order',requestId:'po',date:start,party:'V',discount:'0',included:false,original:null,lines:[{item:'G',warehouse:'MAIN',quantity:'4',unitPrice:'30'}]}).id};
}
const save=(requestId,path,command,draft=null,expectedRevision=0)=>({requestId,action:'Save',draft,expectedRevision,path,command});
const act=(requestId,action,draft,expectedRevision)=>({requestId,action,draft,expectedRevision});
const counts=db=>['p_doc','p_gl','p_ple','w_request','w_seq','w_service_progress','w_trade_link'].map(t=>db.rows('SELECT COUNT(*) n FROM '+t)[0].n);
test('an order prepares a draft that touches no ledger, and only the draft is posted',async()=>{
 const {db,rental}=setup();try{
  const id=rental(),evidence=(name,text)=>w.attachCommercialEvidence(db,a,{requestId:name,order:id,flow:'service-progress',purpose:'CustomerTimesheet',name:name+'.pdf',data:file(text)});
  const bill=(hours,proof,charges)=>({order:id,date:'2026-11-30',reference:'Sheet',lines:[{lineIndex:0,measurement:{from:start,to:'2026-11-30',hours,evidenceId:proof}}],...(charges?{charges}:{})});
  const proof=(await evidence('sheet','Hours')).id,run=v=>w.workspaceInvoiceDraft(db,a,v);
  assert.throws(()=>run(save('early','service-progress',bill('271.50',proof))),/documented handover/,'the draft is refused for the reason posting would be');
  w.changeServiceOrderLifecycle(db,a,{kind:'Sales Order',order:id,requestId:'h',serviceEvent:'Handover',date:start,reference:'Ref',equipmentReference:'CR1'});
  const before=counts(db),first=save('d1','service-progress',bill('270',proof)),made=run(first);assert.deepEqual([made.draft,made.status,made.replayed],['DRAFT-000001','Save',false]);
  assert.equal(run(first).replayed,true);assert.throws(()=>run({...first,command:bill('1',proof)}),/conflict/);
  assert.throws(()=>run(save('d2','service-progress',bill('10',proof))),/open invoice draft/);
  // 35,000 / 260 x 271.50 = 36,548.08 plus 450 for the driver's meals
  const edited=run(save('d3','service-progress',bill('271.50',proof,[{item:'MEAL',netMinor:45000,reference:'Meals'}]),made.draft,1));assert.equal(edited.revision,2);assert.throws(()=>run(act('p0','Post',made.draft,1)),/reload/);
  assert.deepEqual(counts(db),before,'no entry, number or receivable');
  const shown=w.workspaceInvoiceDraftDetail(db,a,made.draft).draft;assert.equal(shown.calculation.netMinor,3654808+45000);assert.deepEqual([shown.status,shown.kind,shown.invoiceKind,shown.order],['Draft','Invoice Draft','Sales Invoice',id]);
  const order=()=>w.workspaceSalesTradeDetailSource(db,a,{id,kind:'Sales Order'}).commercial[0];assert.equal(order().invoiceDraft.id,made.draft);
  const post=act('p1','Post',made.draft,2),posted=run(post);assert.match(posted.invoice,/^SI-2026-/);assert.deepEqual(run(post),{...posted,replayed:true});assert.equal(order().invoiceDraft,null);
  const doc=w.workspaceSalesDetailSource(db,a,{id:posted.invoice}).documents[0];assert.deepEqual(doc.calculation,shown.calculation);assert.equal(w.workspaceInvoiceDraftDetail(db,a,made.draft).draft.invoice,posted.invoice);
  assert.throws(()=>run(act('c','Cancel',made.draft,3)),/reload/);assert.throws(()=>db.run('DELETE FROM w_invoice_draft'),/Immutable/);
  const archive=w.workspaceExport(db,a);assert.equal(archive.schemaVersion,92);await verifyExpenseArchiveAttachments(archive);
  for(const harm of [d=>{d[1].summary=d[1].summary.replace('36998','1');d[1].actor='x';},d=>{d[2].invoice='SI-2026-000099';},d=>{d.pop();}]){const bad=structuredClone(archive);harm(bad.data.w_invoice_draft);await verifyExpenseArchiveAttachments(bad);assert.throws(()=>w.restoreWorkspace(db,b,bad),/invoice draft/i);}
  w.restoreWorkspace(db,b,archive);assert.equal(w.workspaceInvoiceDraftDetail(db,b,made.draft).draft.status,'Posted');
 }finally{db.close();}
});
test('a cancelled draft frees its order, and a stale draft cannot be posted',()=>{
 const {db,order}=setup();try{
  const run=v=>w.workspaceInvoiceDraft(db,a,v),id=order('svc',[{item:'S',quantity:'2',unitPrice:'50'}]),full=requestId=>save(requestId,'trade-invoice',{order:id,date:start});
  const one=run(full('a'));run(act('b','Cancel',one.draft,1));const two=run(full('c'));assert.equal(two.draft,'DRAFT-000002');
  w.issueAttributedWorkspaceDocument(db,a,'trade-invoice',{requestId:'direct',order:id,date:start});assert.throws(()=>run(act('d','Post',two.draft,1)),/already invoiced/);assert.equal(w.workspaceInvoiceDraftDetail(db,a,two.draft).draft.status,'Draft');
  for(const bad of [{...full('e'),path:'invoice'},save('f','fulfillment',{order:id,date:start,event:'Deliver',lines:[]}),{...full('g'),command:{order:id,date:start,requestId:'x'}}])assert.throws(()=>run(bad),/Invalid invoice draft/);
  assert.throws(()=>w.workspaceInvoiceDraft(db,{...a,role:'viewer'},full('h')),/Permission/);assert.throws(()=>w.workspaceInvoiceDraftDetail(db,{...a,role:'purchasing'},two.draft),/Permission/);
 }finally{db.close();}
});
test('invoice register: status, due date, amount and drafts',()=>{
 const {db,order}=setup();try{
  const make=(id,price,days)=>{const o=order(id,[{item:'S',quantity:'1',unitPrice:price}],days===undefined?{}:{printDetails:{...blankPrintDetails(),paymentDays:days}});return w.issueAttributedWorkspaceDocument(db,a,'trade-invoice',{requestId:'i-'+id,order:o,date:start}).id;};
  const open=make('open','100',3000),late=make('late','200',10),part=make('part','300'),paid=make('paid','400',0);
  w.issueReceipt(db,a,{requestId:'r1',invoice:part,date:start,amountMinor:100});w.issueReceipt(db,a,{requestId:'r2',invoice:paid,date:start,amountMinor:46000});
  w.workspaceInvoiceDraft(db,a,save('dr','trade-invoice',{order:order('draft',[{item:'S',quantity:'1',unitPrice:'9'}]),date:start}));
  const list=(over={})=>{const v=salesListInput({kind:'Sales Invoice',status:'All',query:'',from:'',to:'',page:1,...over}),paged=w.workspaceSalesPagedSource(db,a,v).salesPage.rows.map(x=>x.id).sort();assert.deepEqual(commercialSalesPage(w.workspaceSalesSource(db,a,false,v),v).salesPage.rows.map(x=>x.id).sort(),paged,JSON.stringify(over));const nav=w.workspaceSalesNavigationIds(db,a,v);if(nav)assert.deepEqual([...nav].sort(),paged);return paged;};
  assert.deepEqual(list(),[open,late,part,paid].sort());assert.deepEqual(list({status:'Unpaid'}),[open,late].sort());assert.deepEqual(list({status:'Partial'}),[part]);assert.deepEqual(list({status:'Settled'}),[paid]);assert.deepEqual(list({status:'Overdue'}),[late]);
  assert.deepEqual(list({min:20000,max:25000}),[late]);assert.deepEqual(list({min:23000}),[late,part,paid].sort());assert.throws(()=>salesListInput({kind:'All',status:'Late',query:'',from:'',to:'',page:1}),/Invalid/);assert.throws(()=>list({min:-1}),/Invalid/);
  const facts=Object.fromEntries(withInvoiceFacts(db,a.tenant,w.workspaceSalesPagedSource(db,a,salesListInput({kind:'Sales Invoice',status:'All',query:'',from:'',to:'',page:1}))).salesPage.rows.map(r=>[r.id,[r.netMinor,r.dueDate]]));assert.deepEqual(facts[late],[20000,'2026-11-11']);assert.deepEqual(facts[part],[30000,null]);
  assert.deepEqual(w.workspaceOpenInvoiceDrafts(db,a).map(d=>[d.id,d.totalMinor]),[['DRAFT-000001',1035]]);assert.deepEqual(w.workspaceOpenInvoiceDrafts(db,a,true),[]);
 }finally{db.close();}
});
test('purchase receipts are followed per order and returned from their own document',()=>{
 const {db,buy}=setup();try{
  const id=buy(),row=()=>salesDeliveryPage(w.workspaceSalesDeliverySource(db,a,true),{activity:'All',stage:'All',query:'',page:1}).deliveryPage.rows[0];assert.deepEqual([row().id,row().kind,row().status,row().remaining],[id,'Purchase Order','AwaitingDelivery',4]);
  const receipt=w.issueFulfillment(db,a,{requestId:'rc',order:id,date:start,event:'Receive',lines:[{lineIndex:0,quantity:3}]});w.issuePhysicalReturn(db,a,{requestId:'rt',original:receipt.id,date:start,reason:'Damaged',lines:[{lineIndex:0,quantity:1}]});
  assert.deepEqual([row().delivered,row().returnedQuantity,row().remaining],[3,1,2]);const back=w.workspaceSalesTradeDetailSource(db,a,{id,kind:'Purchase Order'},true).commercial[0].fulfillment.find(f=>f.event==='Return');assert.equal(back.original,receipt.id);
  const draft=w.workspaceInvoiceDraft(db,a,save('pd','fulfillment',{order:id,date:start,event:'Bill',lines:[{lineIndex:0,quantity:2}]}));assert.equal(w.workspaceOpenInvoiceDrafts(db,a,true)[0].totalMinor,6900);assert.match(w.workspaceInvoiceDraft(db,a,act('pp','Post',draft.draft,1)).invoice,/^PI-/);
 }finally{db.close();}
});
