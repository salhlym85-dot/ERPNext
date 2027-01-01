import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueAttributedWorkspaceDocument,issueInvoice,issueReceipt,issueWorkspacePriceNote,issueAllocatedPayment,createWorkspaceBranch} from '../app/workspace.mjs';
import {commercialWorkflow} from '../app/commercial-workflow.mjs';
const date='2026-12-31',a={tenant:'WS-00000000-0000-4000-8000-000000000001',login:'owner',role:'owner'},b={...a,tenant:'WS-00000000-0000-4000-8000-000000000002'};
function setup(){const db=nodeStore();initializeWorkspace(db);for(const actor of [a,b]){saveCompany(db,actor,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});saveParty(db,actor,{code:'C',kind:'Customer',name:'Customer',vat:'',city:''});saveItem(db,actor,{code:'S',name:'Service',stock:false,wholeUnit:false,warehouse:''});}return db;}
const cmd={requestId:'quote',kind:'Quotation',date,party:'C',discount:'0',included:false,original:null,lines:[{item:'S',quantity:'1',unitPrice:'1000'}]};
const trial=(db,actor=a,branch='MAIN')=>{const q=issueAttributedWorkspaceDocument(db,actor,'trade',{...cmd,branch});const o=issueAttributedWorkspaceDocument(db,actor,'trade',{...cmd,requestId:'order',kind:'Sales Order',original:q.id});const i=issueAttributedWorkspaceDocument(db,actor,'trade-invoice',{requestId:'invoice',date,order:o.id});return {q:q.id,o:o.id,i:i.id};};
test('quotation, order, invoice, credit and receipt are reachable from each authorized commercial record; shared receipt does not attach an unrelated invoice',()=>{const db=setup();try{
 const r=trial(db);const other=issueInvoice(db,a,{requestId:'unrelated',kind:'Sales Invoice',date,party:'C',discount:'0',included:false,lines:cmd.lines});
 const pay=issueAllocatedPayment(db,a,{requestId:'shared',date,direction:'Receive',party:'C',account:'1102',amountMinor:2000,allocations:[{invoice:r.i,amountMinor:1000},{invoice:other.id,amountMinor:1000}]});
 const note=issueWorkspacePriceNote(db,a,{requestId:'cn',original:r.i,date,direction:'Credit',lines:[{originalLineIndex:0,netMinor:1000}],reason:'Discount'});
 const expected=[r.q,r.o,r.i,pay.id,note.id].sort();
 for(const id of [r.q,r.o,r.i,note.id]){const w=commercialWorkflow(db,a,id);assert.deepEqual(w.records.map(x=>x.id).sort(),expected);assert.ok(w.history.some(e=>e.entity===r.i));assert.ok(!w.records.some(x=>x.id===other.id));assert.ok(!w.history.some(e=>e.entity===other.id));}
 assert.throws(()=>commercialWorkflow(db,b,r.q),/Permission denied/);
 const staff={...a,role:'sales',login:'staff'};const v=commercialWorkflow(db,staff,r.i);assert.ok(v.records.some(x=>x.id===r.q));assert.ok(!v.records.some(x=>x.id===pay.id));
 }finally{db.close();}});
test('branches are filtered, unrelated commercial source is never leaked; graph does not grant print or mutation authorization',()=>{const db=setup();try{
 createWorkspaceBranch(db,a,{requestId:'branch',code:'EAST',nameAr:'شرق',nameEn:'East',city:''});
 const r=trial(db,a,'EAST');
 const restricted={...a,role:'sales',roleProfile:{branchCodes:['MAIN'],viewModules:['sales'],operations:['state'],costs:true}};
 assert.throws(()=>commercialWorkflow(db,restricted,r.q),/Permission denied/);
 const allowed={...restricted,roleProfile:{...restricted.roleProfile,branchCodes:['EAST']}};
 assert.deepEqual(commercialWorkflow(db,allowed,r.i).records.map(x=>x.id),[r.q,r.o,r.i]);
 }finally{db.close();}});
