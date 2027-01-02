import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {enforceBranchScope,tradeBranches} from '../app/branch-scope.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,createWorkspaceBranch,createWorkspaceBranchWarehouse,issueTrade,issueAttributedWorkspaceDocument,workspaceSalesTradeDetailSource,workspaceSalesTradeSource,workspaceExport,restoreWorkspace,workspacePrint} from '../app/workspace.mjs';
const day='2026-12-31',a={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},b={tenant:'WS-00000002-0000-4000-8000-000000000000',login:'newowner',role:'owner'};
const company={name:'Test',legalName:'Test legal',vat:'',city:'',openFrom:'2026-01-01',openTo:day,taxRateBps:1500};
const quote={requestId:'q',kind:'Quotation',date:day,party:'C',lines:[{item:'A',quantity:'2',unitPrice:'11'}],discount:'0',included:false,original:null};
const detail=(db,u,id)=>workspaceSalesTradeDetailSource(db,u,{id,kind:'Quotation'}).commercial[0];
function setup(db){initializeWorkspace(db);saveCompany(db,a,company);for(const c of ['C','D'])saveParty(db,a,{code:c,kind:'Customer',name:'Customer '+c,vat:'',city:''});saveItem(db,a,{code:'A',name:'Service',stock:false,wholeUnit:false,warehouse:''});}
function edit(id,v=0,attrs={}){return {...quote,requestId:'edit-'+v,revisionOf:id,expectedVersion:v,revisionNo:'',...attrs};}
test('same quotation identity, optional revise number, stale version protection, print, exact conversion, locked after conversion, verified recovery',()=>{
 const db=nodeStore();try{setup(db);const q=issueTrade(db,a,quote),id=q.id;assert.equal(detail(db,a,id).quoteVersion,0);
 const v=edit(id,0,{revisionNo:'01',party:'D',lines:[{item:'A',quantity:'3',unitPrice:'20'}]});
 const r=issueAttributedWorkspaceDocument(db,a,'trade',v);assert.equal(r.id,id);assert.equal(r.calculation.totalMinor,6900);
 assert.equal(issueAttributedWorkspaceDocument(db,a,'trade',v).replayed,true);assert.equal(issueTrade(db,a,quote).replayed,true);
 assert.throws(()=>issueAttributedWorkspaceDocument(db,a,'trade',{...v,requestId:'stale'}),/changed/);
 assert.throws(()=>issueAttributedWorkspaceDocument(db,{...a,role:'purchasing'},'trade',edit(id,1)),/Permission denied/);
 assert.throws(()=>db.run('UPDATE w_trade SET date=? WHERE tenant=? AND id=?','2026-12-30',a.tenant,id),/Immutable/);
 const d=detail(db,a,id);assert.equal(d.party.code,'D');assert.equal(d.quoteVersion,1);assert.equal(d.revisionNo,'01');assert.equal(d.revisionHistory.length,1);assert.match(workspacePrint(db,a,id),/Revise no/);assert.match(workspacePrint(db,a,id),/Customer D/);
 assert.equal(workspaceSalesTradeSource(db,a,'Quotation').commercial.length,1);assert.equal(workspaceSalesTradeSource(db,a,'Quotation').commercial[0].calculation.totalMinor,6900);
 assert.equal(db.rows('SELECT n FROM w_trade_seq WHERE tenant=?',a.tenant)[0].n,1);
 assert.equal(db.rows('SELECT n FROM w_contact_history_count WHERE tenant=? AND party_code=? AND category=?',a.tenant,'C','Orders')[0].n,0);assert.equal(db.rows('SELECT n FROM w_contact_history_count WHERE tenant=? AND party_code=? AND category=?',a.tenant,'D','Orders')[0].n,1);
 const v2=edit(id,1,{party:'D',lines:[{item:'A',quantity:'3',unitPrice:'25'}]});issueAttributedWorkspaceDocument(db,a,'trade',v2);assert.equal(detail(db,a,id).revisionNo,'');assert.doesNotMatch(workspacePrint(db,a,id),/Revise no/);
 const order={...quote,requestId:'so',kind:'Sales Order',original:id,party:'D',lines:v2.lines};assert.throws(()=>issueTrade(db,a,order),/changed/);const o=issueTrade(db,a,{...order,quoteVersion:2});assert.equal(o.calculation.totalMinor,8625);assert.throws(()=>issueAttributedWorkspaceDocument(db,a,'trade',edit(id,2)),/converted/);
 assert.equal(detail(db,a,id).linkedOrder,o.id);assert.equal(db.rows('SELECT * FROM p_doc WHERE tenant=?',a.tenant).length,0);assert.equal(db.rows('SELECT * FROM p_gl WHERE tenant=?',a.tenant).length,0);assert.equal(db.rows('SELECT * FROM p_stock WHERE tenant=?',a.tenant).length,0);
 const archive=workspaceExport(db,a);assert.equal(archive.schemaVersion,75);const bad=structuredClone(archive);bad.data.w_quote_revision[0].after_json=bad.data.w_quote_revision[0].before_json;assert.throws(()=>restoreWorkspace(db,b,bad));assert.equal(db.rows('SELECT * FROM w_company WHERE tenant=?',b.tenant).length,0);
 restoreWorkspace(db,b,archive);assert.equal(detail(db,b,id).quoteVersion,2);assert.equal(detail(db,b,id).linkedOrder,o.id);assert.equal(workspacePrint(db,b,id),workspacePrint(db,a,id));assert.throws(()=>issueAttributedWorkspaceDocument(db,b,'trade',edit(id,2)),/converted/);
 }finally{db.close();}
});
test('migrate the original immutable trigger without rewriting existing quotations',()=>{const db=nodeStore();try{setup(db);const id=issueTrade(db,a,quote).id,old=db.rows('SELECT * FROM w_trade WHERE tenant=?',a.tenant);db.run('DROP TRIGGER w_trade_update');db.run("CREATE TRIGGER w_trade_update BEFORE UPDATE ON w_trade BEGIN SELECT RAISE(ABORT,'Immutable workspace record'); END");initializeWorkspace(db);assert.deepEqual(db.rows('SELECT * FROM w_trade WHERE tenant=?',a.tenant),old);assert.equal(issueAttributedWorkspaceDocument(db,a,'trade',edit(id)).id,id);initializeWorkspace(db);assert.equal(detail(db,a,id).quoteVersion,1);}finally{db.close();}});

test('non-fiscal edits retain the quote number across years, and preserve branch scope and source attribution',()=>{const db=nodeStore();try{setup(db);createWorkspaceBranch(db,a,{requestId:'east',code:'EAST',nameAr:'الشرق',nameEn:'East',city:''});createWorkspaceBranchWarehouse(db,a,{requestId:'east-w',branch:'EAST',warehouse:'EAST-W',name:'East warehouse'});saveItem(db,a,{code:'STOCK',name:'Material',stock:true,wholeUnit:true,warehouse:'MAIN'});const id=issueAttributedWorkspaceDocument(db,a,'trade',{...quote,branch:'EAST'}).id;const scoped={...a,roleProfile:{branchCodes:['EAST'],viewModules:['sales'],operations:['trade'],discounts:true}};const input=edit(id,0,{date:'2027-01-01',revisionNo:'01'});enforceBranchScope(db,scoped,'trade',input);issueAttributedWorkspaceDocument(db,scoped,'trade',input);assert.deepEqual(tradeBranches(db,a,id),['EAST']);assert.equal(detail(db,a,id).date,'2027-01-01');assert.match(id,/QT-2026/);const wrong=edit(id,1,{lines:[{item:'STOCK',quantity:'1',unitPrice:'11',warehouse:'MAIN'}]});assert.throws(()=>enforceBranchScope(db,scoped,'trade',wrong),/Permission denied/);assert.throws(()=>issueAttributedWorkspaceDocument(db,scoped,'trade',wrong),/Permission denied/);restoreWorkspace(db,b,workspaceExport(db,a));assert.deepEqual(tradeBranches(db,b,id),['EAST']);assert.equal(detail(db,b,id).date,'2027-01-01');}finally{db.close();}});

test('unconverted quotation cancellation then removal releases only the visible number; old links, revisions and replays cannot touch the replacement; archive parity',()=>{
 const db=nodeStore();try{setup(db);const x=issueTrade(db,a,{...quote,requestId:'q1'}),y=issueTrade(db,a,{...quote,requestId:'q2'}),z=issueTrade(db,a,{...quote,requestId:'q3'});
 const change=(id,lifecycle,requestId,expectedVersion=0,user=a)=>issueAttributedWorkspaceDocument(db,user,'trade',{kind:'Quotation',id,lifecycle,requestId,expectedVersion});
 issueAttributedWorkspaceDocument(db,a,'trade',edit(y.id,0,{requestId:'q2edit'}));
 assert.throws(()=>change(y.id,'Delete','early',1),/Invalid quotation lifecycle/);
 assert.throws(()=>change(y.id,'Cancel','stale',0),/changed/);
 assert.throws(()=>change(y.id,'Cancel','foreign',1,{...a,role:'purchasing'}),/Permission denied/);
 change(y.id,'Cancel','cancel-q2',1);assert.equal(change(y.id,'Cancel','cancel-q2',1).replayed,true);
 assert.equal(detail(db,a,y.id).quoteState,'Cancelled');assert.equal(workspacePrint(db,a,y.id),null);
 assert.throws(()=>issueAttributedWorkspaceDocument(db,a,'trade',edit(y.id,1,{requestId:'invalid-edit'})),/cancelled/);
 assert.throws(()=>issueTrade(db,a,{...quote,requestId:'invalid-convert',kind:'Sales Order',original:y.id,quoteVersion:1}),/cancelled/);
 change(y.id,'Delete','delete-q2',1);assert.equal(change(y.id,'Delete','delete-q2',1).replayed,true);
 assert.throws(()=>detail(db,a,y.id),/Unknown commercial/);assert.equal(workspacePrint(db,a,y.id),null);
 const fresh=issueTrade(db,a,{...quote,requestId:'q4'});assert.notEqual(fresh.id,y.id);assert.equal(fresh.number,y.id);assert.equal(detail(db,a,fresh.id).number,y.id);
 const fifth=issueTrade(db,a,{...quote,requestId:'q5'});assert.equal(fifth.number,'QT-2026-000004');
 assert.equal(issueTrade(db,a,{...quote,requestId:'q2'}).replayed,true);assert.equal(workspaceSalesTradeSource(db,a,'Quotation').commercial.length,4);
 assert.throws(()=>change(y.id,'Cancel','old-link',1),/Invalid quotation lifecycle/);
 const order=issueTrade(db,a,{...quote,requestId:'so',kind:'Sales Order',original:x.id});assert.ok(order.id);
 assert.throws(()=>change(x.id,'Cancel','locked'),/converted/);assert.throws(()=>change(x.id,'Delete','locked2'),/converted/);
 assert.equal(db.rows('SELECT COUNT(*) n FROM p_gl WHERE tenant=?',a.tenant)[0].n,0);
 assert.match(workspacePrint(db,a,fresh.id),new RegExp(y.id));
 const archive=workspaceExport(db,a);assert.equal(archive.schemaVersion,79);assert.equal(archive.data.w_quote_event.length,4);
 const bad=structuredClone(archive);bad.data.w_quote_event.find(e=>e.event==='Number').number=x.id;assert.throws(()=>restoreWorkspace(db,b,bad));restoreWorkspace(db,b,archive);
 assert.equal(detail(db,b,fresh.id).number,y.id);assert.equal(detail(db,b,fifth.id).number,fifth.number);assert.throws(()=>detail(db,b,y.id),/Unknown commercial/);assert.equal(workspacePrint(db,b,fresh.id),workspacePrint(db,a,fresh.id));
 const next=issueTrade(db,b,{...quote,requestId:'q6'});assert.equal(next.number,'QT-2026-000005');
 assert.equal(db.rows('SELECT n FROM w_contact_history_count WHERE tenant=? AND party_code=? AND category=?',a.tenant,'C','Orders')[0].n,5);
 }finally{db.close();}
});
