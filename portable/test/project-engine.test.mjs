import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueInvoice,postWorkspaceJournal,createWorkspaceAccount,workspaceState} from '../app/workspace.mjs';
import {initializeProjects,createProject,setProjectStatus,assignProjectGL,releaseProjectGL,projectReport} from '../app/project-engine.mjs';
const owner={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},a={...owner,capabilities:['project:post','project:read']};
const date='2026-12-31';
function setup(db){
 initializeWorkspace(db);initializeProjects(db);saveCompany(db,owner,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});
 saveParty(db,owner,{code:'C',kind:'Customer',name:'Customer',vat:'',city:''});saveItem(db,owner,{code:'SVC',name:'Service',stock:false,wholeUnit:true,warehouse:''});
 createWorkspaceAccount(db,owner,{code:'5201',name:'Expense',root:'Expense',control:'ordinary'});
 return {requestId:'project',number:'P1',name:'Project',customer:'C',start:'2026-01-01',end:date,budgetMinor:100000};
}
test('actual GL partial allocation and generic reversal attributable exactly with no duplicate accounting',()=>{
 const db=nodeStore();try{const v=setup(db),p=createProject(db,a,v),q=createProject(db,a,{...v,requestId:'project2',number:'P2'});
  const si=issueInvoice(db,owner,{requestId:'sales',kind:'Sales Invoice',party:'C',date,lines:[{item:'SVC',quantity:'1',unitPrice:'1000'}],discount:'0',included:false});
  const revenueIndex=si.gl.findIndex(l=>l.account.startsWith('4101')),leg='P:'+si.id+':'+revenueIndex;
  const allocation={requestId:'assign1',project:p.id,leg,amountMinor:60000,reason:'Contract revenue'};const al=assignProjectGL(db,a,allocation);assert.equal(assignProjectGL(db,a,allocation).replayed,true);
  assignProjectGL(db,a,{...allocation,project:q.id,requestId:'assign2',amountMinor:20000});assert.throws(()=>assignProjectGL(db,a,{...allocation,requestId:'over',amountMinor:20001}),/exceeds source GL/);
  const j=postWorkspaceJournal(db,owner,{requestId:'expense',kind:'Manual Journal',date,memo:'Expense',original:null,lines:[{account:'5201',debit:30000,credit:0},{account:'1105',debit:0,credit:30000}]});
  assignProjectGL(db,a,{requestId:'cost',project:p.id,leg:'G:'+j.id+':0',amountMinor:30000,reason:'Project expense'});
  let report=projectReport(db,a,{from:date,to:date});assert.equal(report.projects[0].marginMinor,30000);assert.equal(report.unallocated.revenueMinor,20000);
  const reverse=postWorkspaceJournal(db,owner,{requestId:'reverse',kind:'Reversal',date,memo:'Correction',original:j.id,lines:[]});
  report=projectReport(db,a,{from:date,to:date});assert.equal(report.projects[0].costMinor,0);assert.equal(report.projects[0].marginMinor,60000);assert.equal(report.total.costMinor,0);
  assert.throws(()=>assignProjectGL(db,a,{requestId:'reverse-manual',project:q.id,leg:'G:'+reverse.id+':0',amountMinor:1,reason:'Wrong'}),/Invalid project or source/);
  const close={requestId:'close',project:p.id,status:'Closed',reason:'Finished'};setProjectStatus(db,a,close);assert.throws(()=>releaseProjectGL(db,a,{requestId:'release',original:al.id,reason:'Correction'}),/Reopen/);
  setProjectStatus(db,a,{...close,requestId:'reopen',status:'Open'});releaseProjectGL(db,a,{requestId:'release',original:al.id,reason:'Correction'});
  assert.equal(projectReport(db,a,{from:date,to:date}).unallocated.revenueMinor,80000);assert.equal(workspaceState(db,owner).journals.length,2);assert.equal(workspaceState(db,owner).documents.length,1);
 }finally{db.close();}
});

import {createWorkspaceProject,assignWorkspaceProject,reportWorkspaceProjects,workspaceExport,restoreWorkspace} from '../app/workspace.mjs';
test('project analytic assignment is permission-scoped and restores source linkage exactly',()=>{
 const db=nodeStore(),target={...owner,tenant:'WS-00000002-0000-4000-8000-000000000000'};try{const v=setup(db),p=createWorkspaceProject(db,owner,v);
 const si=issueInvoice(db,owner,{requestId:'sales',kind:'Sales Invoice',party:'C',date,lines:[{item:'SVC',quantity:'1',unitPrice:'1000'}],discount:'0',included:false}),idx=si.gl.findIndex(l=>l.account.startsWith('4101'));
 const allocation={requestId:'assignment',project:p.id,leg:'P:'+si.id+':'+idx,amountMinor:40000,reason:'Project revenue'};
 assert.throws(()=>assignWorkspaceProject(db,{...owner,role:'sales'},allocation),/Permission denied/);assignWorkspaceProject(db,owner,allocation);
 const q={from:date,to:date};assert.equal(reportWorkspaceProjects(db,{...owner,role:'viewer'},q).projects[0].revenueMinor,40000);assert.throws(()=>reportWorkspaceProjects(db,{...owner,role:'sales'},q),/Permission denied/);
 const archive=workspaceExport(db,owner);assert.equal(archive.schemaVersion,25);
 const bad=structuredClone(archive);bad.data.x_project_alloc[0].amount++;assert.throws(()=>restoreWorkspace(db,target,bad),/Invalid project archive event parity/);assert.equal(workspaceState(db,target).company,null);
 assert.equal(restoreWorkspace(db,target,archive).restored,1);assert.deepEqual(reportWorkspaceProjects(db,target,q).total,reportWorkspaceProjects(db,owner,q).total);assert.deepEqual(workspaceState(db,target).ledger,workspaceState(db,owner).ledger);
 }finally{db.close();}
});

test('large analytical report reads GL and allocations in a constant number of queries',()=>{
 const db=nodeStore();try{const v=setup(db),p=createProject(db,a,v);
  for(let i=0;i<200;i++){
   const doc=issueInvoice(db,owner,{requestId:'si-'+i,kind:'Sales Invoice',party:'C',date,lines:[{item:'SVC',quantity:'1',unitPrice:'100'}],discount:'0',included:false});
   const idx=doc.gl.findIndex(l=>l.account.startsWith('4101'));
   assignProjectGL(db,a,{requestId:'alloc-'+i,project:p.id,leg:'P:'+doc.id+':'+idx,amountMinor:5000,reason:'Half assigned'});
   postWorkspaceJournal(db,owner,{requestId:'j-'+i,kind:'Manual Journal',date,memo:'Expense',original:null,lines:[{account:'5201',debit:100,credit:0},{account:'1105',debit:0,credit:100}]});
  }
  let queries=0;const wrapped={...db,rows(sql,...args){queries++;return db.rows(sql,...args);}};
  const r=projectReport(wrapped,a,{from:date,to:date});assert.equal(r.rows.length,400);assert.equal(r.total.revenueMinor,2000000);assert.equal(r.total.costMinor,20000);assert.equal(r.projects[0].revenueMinor,1000000);assert.equal(r.unallocated.revenueMinor,1000000);assert.ok(queries<=4);
 }finally{db.close();}
});
