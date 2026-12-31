import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,createWorkspacePOSTerminal,openWorkspacePOSShift,postWorkspacePOSDrawer,closeWorkspacePOSShift,readWorkspacePOS,workspaceState,postWorkspaceJournal,workspaceExport,restoreWorkspace,workspacePrint} from '../app/workspace.mjs';
const owner={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},cashier={...owner,login:'cashier',role:'sales'};
test('supervisor drawer paid-in/out posts balanced cash transfers exactly once and fixes physical shift expectation',()=>{
 const db=nodeStore();try{
 const date='2026-12-01';initializeWorkspace(db);saveCompany(db,owner,{name:'Store',legalName:'Store',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
 saveParty(db,owner,{code:'C',kind:'Customer',name:'Walk-in',vat:'',city:''});
 const t=createWorkspacePOSTerminal(db,owner,{requestId:'t',number:'T',name:'Till',warehouse:'MAIN',customer:'C',taxInclusive:true,operators:['cashier'],methods:[{method:'CASH',kind:'Cash',account:'1102'}]});
 const shift=openWorkspacePOSShift(db,cashier,{requestId:'o',terminal:t.id,date,openingCashMinor:10000}),cmd={requestId:'in',shift:shift.id,direction:'In',otherAccount:'1105',amountMinor:5000,reason:'Float from bank',original:null};
 assert.throws(()=>postWorkspacePOSDrawer(db,cashier,cmd),/Permission/);
 const before=workspaceState(db,owner);
 assert.throws(()=>postWorkspacePOSDrawer(db,owner,{...cmd,requestId:'out-too-much',direction:'Out',amountMinor:11000}),/Insufficient/);assert.deepEqual(workspaceState(db,owner),before);
 const incoming=postWorkspacePOSDrawer(db,owner,cmd);assert.equal(postWorkspacePOSDrawer(db,owner,cmd).replayed,true);
 const out=postWorkspacePOSDrawer(db,owner,{...cmd,requestId:'out',direction:'Out',amountMinor:3000,reason:'Deposit at bank'});
 assert.equal(readWorkspacePOS(db,owner).shifts[0].summary.expectedCashMinor,12000);
 assert.throws(()=>postWorkspaceJournal(db,owner,{requestId:'bypass',kind:'Reversal',date,original:out.journal,memo:'Bypass shift',lines:[]}),/POS drawer correction/);
 const correction=postWorkspacePOSDrawer(db,owner,{...cmd,requestId:'reverse-out',direction:'In',amountMinor:3000,reason:'Returned transfer',original:out.id});assert.ok(correction.original===out.id);
 assert.throws(()=>postWorkspacePOSDrawer(db,owner,{...cmd,requestId:'reverse-twice',direction:'In',amountMinor:3000,reason:'Duplicate reversal',original:out.id}),/already reversed/);
 const st=readWorkspacePOS(db,owner).shifts[0].summary;assert.equal(st.expectedCashMinor,15000);assert.equal(st.cashInMinor,8000);assert.equal(st.cashOutMinor,3000);assert.equal(st.netSalesMinor,0);
 const after=workspaceState(db,owner);assert.equal(after.journals.length,3);assert.equal(after.ledger.find(r=>r.account.startsWith('1102')).debit-after.ledger.find(r=>r.account.startsWith('1102')).credit,5000);
 const close=closeWorkspacePOSShift(db,cashier,{requestId:'close',shift:shift.id,countedCashMinor:15000,reason:''});assert.equal(JSON.parse(close.result).differenceMinor,0);assert.deepEqual(workspaceState(db,owner),after);
 assert.match(workspacePrint(db,cashier,incoming.id),/50.00/);assert.match(workspacePrint(db,cashier,close.id),/80.00/);
 assert.throws(()=>postWorkspacePOSDrawer(db,owner,{...cmd,requestId:'closed'}),/closed/);
 const b={...owner,tenant:'WS-00000002-0000-4000-8000-000000000000'},archive=workspaceExport(db,owner);assert.equal(archive.schemaVersion,31);
 const bad=structuredClone(archive);bad.data.ps_drawer[0].result='{}';assert.throws(()=>restoreWorkspace(db,b,bad),/POS archive event parity/);assert.equal(workspaceState(db,b).company,null);
 restoreWorkspace(db,b,archive);assert.deepEqual(workspaceState(db,b).ledger,after.ledger);assert.equal(readWorkspacePOS(db,b).shifts[0].summary.expectedCashMinor,15000);
 }finally{db.close();}
});
