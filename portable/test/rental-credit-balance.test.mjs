import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,registerWorkspaceRentalUnit,bookWorkspaceRental,operateWorkspaceRental,invoiceWorkspaceRental,workspaceRentalDetail,issueReturn,workspaceExport,restoreWorkspace} from '../app/workspace.mjs';
const owner={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},owner2={...owner,tenant:'WS-00000002-0000-4000-8000-000000000000'};
// Interim bill of four hours, then an actual return of ten hours.
function contract(db){
 initializeWorkspace(db);saveCompany(db,owner,{name:'Rental',legalName:'Rental',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});saveParty(db,owner,{code:'C',kind:'Customer',name:'Customer',vat:'',city:''});saveItem(db,owner,{code:'RENT',name:'Equipment rental',stock:false,wholeUnit:true,warehouse:''});
 const u=registerWorkspaceRentalUnit(db,owner,{requestId:'unit',number:'EQ-1',name:'Equipment',asset:null,serviceItem:'RENT'}),b=bookWorkspaceRental(db,owner,{requestId:'book',unit:u.id,customer:'C',project:null,from:'2026-12-01',to:'2026-12-10',rateMinor:10000,billingUnit:'hour',plannedQuantity:'10'});
 operateWorkspaceRental(db,owner,{requestId:'dispatch',contract:b.id,kind:'Dispatch',date:'2026-12-03',reason:'Delivered'});
 const interim=invoiceWorkspaceRental(db,owner,{requestId:'interim',contract:b.id,date:'2026-12-05',through:'2026-12-05',actualQuantity:'4',usageReference:'Reading'});
 operateWorkspaceRental(db,owner,{requestId:'return',contract:b.id,kind:'Return',date:'2026-12-08',reason:'Returned',actualQuantity:'10',usageReference:'Final reading'});
 return {b,interim,credit:()=>issueReturn(db,owner,{requestId:'credit',original:interim.id,date:'2026-12-08',lines:[{originalLineIndex:0,quantity:'4'}]}),final:{requestId:'final',contract:b.id,date:'2026-12-09'},state:()=>workspaceRentalDetail(db,owner,{kind:'contract',id:b.id,page:1}).contract};
}
test('a credited interim rental quantity blocks the final invoice instead of being reported as fully billed',()=>{
 const db=nodeStore();try{const r=contract(db);r.credit();
  assert.equal(r.state().billingStatus,'CorrectionRequired');assert.equal(r.state().remaining.unbilledQuantity,'10');
  const count=()=>db.rows('SELECT (SELECT COUNT(*) FROM p_doc)+(SELECT COUNT(*) FROM r_progress)+(SELECT COUNT(*) FROM w_request)+(SELECT COUNT(*) FROM p_gl) n')[0].n,before=count();
  assert.throws(()=>invoiceWorkspaceRental(db,owner,r.final),/authorized correction/);
  assert.equal(count(),before);assert.equal(r.state().billingStatus,'CorrectionRequired');
 }finally{db.close();}
});
test('a credit issued after the final rental invoice keeps replay and archive restore working',()=>{
 const db=nodeStore(),target=nodeStore();try{const r=contract(db),final=invoiceWorkspaceRental(db,owner,r.final);assert.equal(JSON.parse(final.result).quantity,'6');assert.equal(r.state().billingStatus,'Billed');
  r.credit();assert.equal(invoiceWorkspaceRental(db,owner,r.final).replayed,true);
  initializeWorkspace(target);restoreWorkspace(target,owner2,workspaceExport(db,owner));
  assert.equal(target.rows('SELECT COUNT(*) n FROM r_progress')[0].n,2);
 }finally{db.close();target.close();}
});