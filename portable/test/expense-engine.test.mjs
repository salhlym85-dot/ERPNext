import test from 'node:test';
import assert from 'node:assert/strict';
import {planDirectExpense} from '../app/expense-engine.mjs';
const chart={
 '1105':{active:1,root:'Asset',control:'bank'},'1102':{active:1,root:'Asset',control:'cash'},'1104':{active:1,root:'Asset',control:'tax'},'1101':{active:1,root:'Asset',control:'receivable'},
 '5201':{active:1,root:'Expense',control:'ordinary'},'5202':{active:1,root:'Expense',control:'ordinary'},'5101':{active:1,root:'Expense',control:'ordinary'},'4101':{active:1,root:'Income',control:'ordinary'}
};
const v={requestId:'ex-1',date:'2026-12-31',payee:'Office Store',reference:'Receipt 1001',memo:'Office supplies',account:'1105',taxTreatment:'gross-no-input-vat',lines:[{account:'5202',amountMinor:2250},{account:'5201',amountMinor:3350}]};
test('direct paid expenses produce balanced integer journal with authorized gross classifications',()=>{
 const p=planDirectExpense(v,id=>chart[id]);assert.equal(p.total,5600);assert.deepEqual(p.lines,[{account:'5201',debit:3350,credit:0},{account:'5202',debit:2250,credit:0},{account:'1105',debit:0,credit:5600}]);assert.equal(planDirectExpense({...v,payee:'OFFICE STORE',reference:'receipt  1001'},id=>chart[id]).receiptKey,p.receiptKey);
});
test('reject VAT claim, control/COGS expense account, wrong payment, duplicate line or invalid amount',()=>{
 for(const account of ['1104','1101','5101','4101'])assert.throws(()=>planDirectExpense({...v,lines:[{account,amountMinor:1}]},id=>chart[id]),/expense account/);
 assert.throws(()=>planDirectExpense({...v,account:'1104'},id=>chart[id]),/payment account/);
 assert.throws(()=>planDirectExpense({...v,taxTreatment:'reclaim'},id=>chart[id]),/Invalid direct expense/);
 assert.throws(()=>planDirectExpense({...v,lines:[v.lines[0],v.lines[0]]},id=>chart[id]),/Invalid expense line/);
 for(const amountMinor of [0,-1,0.5,Infinity])assert.throws(()=>planDirectExpense({...v,lines:[{account:'5201',amountMinor}]},id=>chart[id]),/Invalid expense line/);
});

import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,createWorkspaceAccount,issueWorkspaceExpense,reverseWorkspaceExpense,readWorkspaceExpenses,postWorkspaceJournal,workspaceState,workspaceExport,restoreWorkspace,workspacePrint} from '../app/workspace.mjs';
const owner={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},target={...owner,tenant:'WS-00000002-0000-4000-8000-000000000000'};
test('paid expense and explicit reversal use sealed journal and restore without duplicate postings',()=>{
 const db=nodeStore();try{initializeWorkspace(db);saveCompany(db,owner,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
 for(const [code,name] of [['5201','Office'],['5202','Utilities']])createWorkspaceAccount(db,owner,{code,name,root:'Expense',control:'ordinary'});
 assert.throws(()=>issueWorkspaceExpense(db,{...owner,role:'sales'},v),/Permission denied/);
 const exp=issueWorkspaceExpense(db,owner,v);assert.equal(issueWorkspaceExpense(db,owner,v).replayed,true);
 assert.throws(()=>issueWorkspaceExpense(db,owner,{...v,requestId:'duplicate',payee:'OFFICE STORE'}),/Duplicate expense receipt/);
 assert.throws(()=>postWorkspaceJournal(db,owner,{requestId:'wrong-reversal',kind:'Reversal',date:v.date,original:exp.id,memo:'Wrong route',lines:[]}),/original document/);
 const html=workspacePrint(db,owner,exp.id);assert.match(html,/Paid Expense Voucher/);assert.match(html,/SAR 56.00/);assert.match(html,/Gross expense, no input VAT reclaimed/);assert.equal(workspacePrint(db,{...owner,role:'sales'},exp.id),null);
 const paid=workspaceState(db,owner);assert.equal(paid.ledger.find(r=>r.account.startsWith('1105')).credit,5600);assert.equal(readWorkspaceExpenses(db,owner).length,1);
 const rev={requestId:'reverse',original:exp.id,date:v.date,reason:'Receipt cancellation'},reversal=reverseWorkspaceExpense(db,owner,rev);assert.equal(reverseWorkspaceExpense(db,owner,rev).replayed,true);
 assert.throws(()=>reverseWorkspaceExpense(db,owner,{...rev,requestId:'again'}),/already reversed/);
 const ledger=workspaceState(db,owner).ledger;assert.ok(ledger.every(l=>l.debit===l.credit));assert.equal(readWorkspaceExpenses(db,owner)[0].reversal.id,reversal.id);assert.match(workspacePrint(db,owner,reversal.id),/Expense Reversal/);
 const marked=workspacePrint(db,owner,exp.id);assert.match(marked,/REVERSED/);assert.equal(marked.replace(' · معكوس / REVERSED',''),html);
 const archive=workspaceExport(db,owner);assert.equal(archive.schemaVersion,32);
 const bad=structuredClone(archive);bad.data.e_expense[0].receipt_key+='x';assert.throws(()=>restoreWorkspace(db,target,bad),/Invalid expense parity/);assert.equal(workspaceState(db,target).company,null);
 assert.equal(restoreWorkspace(db,target,archive).restored,0);assert.deepEqual(workspaceState(db,target).ledger,ledger);assert.equal(readWorkspaceExpenses(db,target)[0].reversal.id,reversal.id);assert.equal(workspacePrint(db,target,exp.id),marked);
 }finally{db.close();}
});
