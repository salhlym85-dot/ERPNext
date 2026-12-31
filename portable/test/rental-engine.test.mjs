import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem} from '../app/workspace.mjs';
import {initializeRentals,registerRentalUnit,bookRental,operateRental,rentalBillEvidence,rentalState} from '../app/rental-engine.mjs';
const owner={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},a={...owner,capabilities:['rental:post']};
test('actual daily rental state machine releases equipment and computes earned service without GL',()=>{
 const db=nodeStore();try{initializeWorkspace(db);initializeRentals(db);saveCompany(db,owner,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});saveParty(db,owner,{code:'C',kind:'Customer',name:'Customer',vat:'',city:''});saveItem(db,owner,{code:'RENT',name:'Equipment rental',stock:false,wholeUnit:true,warehouse:''});
 const cmd={requestId:'unit',number:'EQ-1',name:'Equipment',asset:null,serviceItem:'RENT'},u=registerRentalUnit(db,a,cmd);assert.equal(registerRentalUnit(db,a,cmd).replayed,true);
 const booking={requestId:'booking',unit:u.id,customer:'C',project:null,from:'2026-12-01',to:'2026-12-10',rateMinor:25000},b=bookRental(db,a,booking);assert.throws(()=>bookRental(db,a,{...booking,requestId:'overlap'}),/reserved/);
 const b2=bookRental(db,a,{...booking,requestId:'next',from:'2026-12-11',to:'2026-12-20'});assert.throws(()=>rentalBillEvidence(db,a,b.id),/returned/);
 operateRental(db,a,{requestId:'dispatch',contract:b.id,kind:'Dispatch',date:'2026-12-03',reason:'Delivered'});assert.throws(()=>operateRental(db,a,{requestId:'conflict',contract:b2.id,kind:'Dispatch',date:'2026-12-11',reason:'Delivered'}),/remains dispatched/);
 operateRental(db,a,{requestId:'return',contract:b.id,kind:'Return',date:'2026-12-12',reason:'Returned'});assert.equal(rentalBillEvidence(db,a,b.id).netMinor,250000);
 assert.throws(()=>operateRental(db,a,{requestId:'same-day',contract:b2.id,kind:'Dispatch',date:'2026-12-12',reason:'Delivered'}),/occupied/);operateRental(db,a,{requestId:'dispatch2',contract:b2.id,kind:'Dispatch',date:'2026-12-13',reason:'Delivered'});
 assert.equal(rentalState(db,a).contracts[1].status,'Dispatched');assert.equal(db.rows('SELECT COUNT(*) n FROM p_doc')[0].n,0);
 }finally{db.close();}
});

import {registerWorkspaceRentalUnit,bookWorkspaceRental,operateWorkspaceRental,invoiceWorkspaceRental,readWorkspaceRentals,workspaceExport,restoreWorkspace,issueInvoice,issueReturn,createWorkspaceProject,setWorkspaceProjectStatus,reportWorkspaceProjects} from '../app/workspace.mjs';
const setup=db=>{initializeWorkspace(db);saveCompany(db,owner,{name:'Rental',legalName:'Rental',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});saveParty(db,owner,{code:'C',kind:'Customer',name:'Customer',vat:'',city:''});saveItem(db,owner,{code:'RENT',name:'Equipment rental',stock:false,wholeUnit:true,warehouse:''});};
test('rental invoice posts actual service once, exact VAT and project revenue; archive replays historical closed project',()=>{
 const db=nodeStore(),target=nodeStore(),bad=nodeStore();try{
 setup(db);initializeWorkspace(target);initializeWorkspace(bad);
 const owner2={...owner,tenant:'WS-00000002-0000-4000-8000-000000000000'};
 const p=createWorkspaceProject(db,owner,{requestId:'p',number:'P1',name:'Project',customer:'C',start:'2026-01-01',end:'2026-12-31',budgetMinor:500000});
 const u=registerWorkspaceRentalUnit(db,owner,{requestId:'unit',number:'EQ-1',name:'Equipment',asset:null,serviceItem:'RENT'});
 const b=bookWorkspaceRental(db,owner,{requestId:'b',unit:u.id,customer:'C',project:p.id,from:'2026-12-01',to:'2026-12-10',rateMinor:12345});
 const cmd={requestId:'i',contract:b.id,date:'2026-12-10'};
 assert.throws(()=>invoiceWorkspaceRental(db,owner,cmd),/returned/);
 operateWorkspaceRental(db,owner,{requestId:'d',contract:b.id,kind:'Dispatch',date:'2026-12-03',reason:'Delivered'});
 operateWorkspaceRental(db,owner,{requestId:'r',contract:b.id,kind:'Return',date:'2026-12-08',reason:'Returned'});
 assert.throws(()=>invoiceWorkspaceRental(db,{...owner,role:'sales'},cmd),/Permission/);
 assert.throws(()=>invoiceWorkspaceRental(db,owner,{...cmd,date:'2026-12-07'}),/precedes/);
 assert.throws(()=>issueInvoice(db,owner,{requestId:'rental:'+b.id,kind:'Sales Invoice',date:cmd.date,party:'C',lines:[{item:'RENT',quantity:'6',unitPrice:'123.45'}],discount:'0',included:false}),/Reserved/);
 const inv=invoiceWorkspaceRental(db,owner,cmd),res=JSON.parse(inv.result);assert.equal(res.days,6);assert.equal(res.netMinor,74070);assert.equal(res.taxMinor,11111);assert.equal(res.totalMinor,85181);
 assert.equal(invoiceWorkspaceRental(db,owner,cmd).replayed,true);assert.throws(()=>invoiceWorkspaceRental(db,owner,{...cmd,requestId:'duplicate'}),/already billed/);
 assert.equal(db.rows('SELECT COUNT(*) n FROM p_doc')[0].n,1);assert.equal(db.rows('SELECT COUNT(*) n FROM p_stock')[0].n,0);
 assert.equal(reportWorkspaceProjects(db,owner,{from:'2026-01-01',to:'2026-12-31'}).projects[0].revenueMinor,74070);
 const credit=issueReturn(db,owner,{requestId:'credit',original:inv.id,date:'2026-12-10',lines:[{originalLineIndex:0,quantity:'2'}]});
 assert.equal(credit.calculation.netMinor,-24690);assert.equal(reportWorkspaceProjects(db,owner,{from:'2026-01-01',to:'2026-12-31'}).projects[0].revenueMinor,49380);
 assert.equal(issueReturn(db,owner,{requestId:'credit',original:inv.id,date:'2026-12-10',lines:[{originalLineIndex:0,quantity:'2'}]}).replayed,true);
 setWorkspaceProjectStatus(db,owner,{requestId:'close',project:p.id,status:'Closed',reason:'Completed'});
 assert.throws(()=>issueReturn(db,owner,{requestId:'closed-credit',original:inv.id,date:'2026-12-10',lines:[{originalLineIndex:0,quantity:'1'}]}),/Invalid project/);assert.equal(db.rows('SELECT COUNT(*) n FROM p_doc')[0].n,2);
 assert.equal(readWorkspaceRentals(db,owner).contracts[0].invoice,inv.id);assert.equal(readWorkspaceRentals(db,owner2).contracts.length,0);
 const archive=workspaceExport(db,owner);assert.equal(archive.schemaVersion,25);restoreWorkspace(target,owner2,archive);
 assert.equal(readWorkspaceRentals(target,owner2).contracts[0].invoice,inv.id);
 const tamper=structuredClone(archive);tamper.data.r_invoice[0].result=JSON.stringify({...res,totalMinor:1});
 assert.throws(()=>restoreWorkspace(bad,owner2,tamper),/rental archive event parity/);assert.equal(bad.rows('SELECT COUNT(*) n FROM p_doc')[0].n,0);
 assert.throws(()=>db.run('DELETE FROM r_invoice WHERE tenant=?',owner.tenant),/Immutable/);
 }finally{db.close();target.close();bad.close();}
});
