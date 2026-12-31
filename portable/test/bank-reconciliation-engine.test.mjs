import test from 'node:test';
import assert from 'node:assert/strict';
import {planBankReconciliation,bankLegClearance} from '../src/bank-reconciliation-engine.mjs';
const statement={id:'BT-1',account:'1105',date:'2026-12-31',direction:'Deposit',amountMinor:15000,allocatedMinor:1000};
const legs={A:{account:'1105',date:'2026-12-29',direction:'Deposit',amountMinor:12000,allocatedMinor:4000},B:{account:'1105',date:'2026-12-30',direction:'Deposit',amountMinor:10000,allocatedMinor:2000},W:{account:'1105',date:'2026-12-30',direction:'Withdrawal',amountMinor:10000,allocatedMinor:0},X:{account:'1106',date:'2026-12-30',direction:'Deposit',amountMinor:10000,allocatedMinor:0}};
const lookup=id=>legs[id],r=(leg,amountMinor)=>({leg,amountMinor});
test('split statement across existing bank GL legs, exact independent capacities',()=>{
 const result=planBankReconciliation(statement,[r('B',6000),r('A',8000)],lookup);
 assert.deepEqual(result,{statement:'BT-1',allocatedMinor:14000,statementRemainingMinor:0,allocations:[{leg:'A',amountMinor:8000,legRemainingMinor:0},{leg:'B',amountMinor:6000,legRemainingMinor:2000}]});
 assert.equal(planBankReconciliation(statement,[r('B',2000)],lookup).statementRemainingMinor,12000);
});
test('reject wrong account, direction, duplicate leg, absent GL, invalid amounts and over-allocation',()=>{
 assert.throws(()=>planBankReconciliation(statement,[r('A',8001)],lookup),/exceeds unreconciled/);
 assert.throws(()=>planBankReconciliation(statement,[r('A',8000),r('B',6001)],lookup),/statement balance/);
 for(const id of ['W','X','absent'])assert.throws(()=>planBankReconciliation(statement,[r(id,1)],lookup),/mismatch/);
 assert.throws(()=>planBankReconciliation(statement,[r('A',1),r('A',1)],lookup),/duplicate/);
 for(const amount of [0,-1,0.5,NaN,Infinity])assert.throws(()=>planBankReconciliation(statement,[r('A',amount)],lookup),/Invalid/);
});
test('cleared only when all active allocations reach exact GL amount; release removes clearance',()=>{
 const list=[{date:'2026-12-31',amountMinor:6000},{date:'2026-12-30',amountMinor:4000}];
 assert.deepEqual(bankLegClearance(10000,list),{allocatedMinor:10000,remainingMinor:0,clearanceDate:'2026-12-31'});
 assert.deepEqual(bankLegClearance(10000,list.slice(1)),{allocatedMinor:4000,remainingMinor:6000,clearanceDate:null});
 assert.throws(()=>bankLegClearance(9999,list),/Invalid active/);
});

import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,postWorkspaceJournal} from '../app/workspace.mjs';
import {initializeBank,importBankStatement,postBankAllocation,releaseBankAllocation,bankState} from '../app/bank-engine.mjs';
const owner={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner',capabilities:['bank:reconcile']};
test('persistent statement and reconciliation of actual bank GL; partial/full clear, release and replay without new journals',()=>{
 const db=nodeStore();try{
  initializeWorkspace(db);initializeBank(db);
  saveCompany(db,owner,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
  const journal=postWorkspaceJournal(db,owner,{requestId:'transfer',kind:'Cash Transfer',date:'2026-12-29',memo:'Deposit to bank',original:null,lines:[{account:'1105',debit:15000,credit:0},{account:'1102',debit:0,credit:15000}]});
  const leg='G:'+journal.id+':0';
  const first={requestId:'s1',account:'1105',date:'2026-12-30',direction:'Deposit',amountMinor:10000,reference:'BANK-A',description:'First instalment'};
  const s=importBankStatement(db,owner,first);
  assert.equal(importBankStatement(db,owner,first).replayed,true);
  assert.throws(()=>importBankStatement(db,owner,{...first,requestId:'different'}),/duplicate bank reference/);
  assert.throws(()=>importBankStatement(db,owner,{...first,requestId:'other-bank',account:'1102'}),/Invalid bank account/);
  const allocation={requestId:'a1',statement:s.id,allocations:[{leg,amountMinor:10000}]};
  const failed={...db,run(sql,...args){if(sql.startsWith('INSERT INTO b_line'))return;return db.run(sql,...args);}};
  assert.throws(()=>postBankAllocation(failed,owner,allocation),/Missing bank allocation rows/);
  assert.equal(db.rows('SELECT COUNT(*) n FROM b_event')[0].n,0);
  const a=postBankAllocation(db,owner,allocation);
  assert.equal(postBankAllocation(db,owner,allocation).replayed,true);
  assert.equal(bankState(db,owner).legs[0].remainingMinor,5000);
  assert.equal(bankState(db,owner).legs[0].clearanceDate,null);
  const second=importBankStatement(db,owner,{...first,requestId:'s2',date:'2026-12-31',reference:'BANK-B',amountMinor:5000});
  assert.throws(()=>postBankAllocation(db,owner,{requestId:'bad',statement:second.id,allocations:[{leg,amountMinor:5001}]}),/exceeds/);
  postBankAllocation(db,owner,{requestId:'a2',statement:second.id,allocations:[{leg,amountMinor:5000}]});
  assert.equal(bankState(db,owner).legs[0].clearanceDate,'2026-12-31');
  const rel={requestId:'r1',original:a.id,reason:'Bank correction'};
  releaseBankAllocation(db,owner,rel);assert.equal(releaseBankAllocation(db,owner,rel).replayed,true);
  assert.equal(bankState(db,owner).legs[0].clearanceDate,null);
  assert.equal(bankState(db,owner).statements[0].remainingMinor,10000);
  assert.equal(db.rows('SELECT COUNT(*) n FROM g_journal')[0].n,1);
  assert.throws(()=>db.run('DELETE FROM b_event WHERE id=?',a.id),/Immutable/);
  assert.throws(()=>bankState(db,{...owner,capabilities:[]}),/Permission denied/);
 }finally{db.close();}
});

import {importWorkspaceBank,allocateWorkspaceBank,releaseWorkspaceBank,readWorkspaceBank,workspaceExport,restoreWorkspace,workspaceState} from '../app/workspace.mjs';
test('workspace bank history replays chronologically, rejects tampered evidence, isolates roles and preserves GL',()=>{
 const db=nodeStore();try{
  initializeWorkspace(db);
  saveCompany(db,owner,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
  const j=postWorkspaceJournal(db,owner,{requestId:'transfer',kind:'Cash Transfer',date:'2026-12-29',memo:'Deposit to bank',original:null,lines:[{account:'1105',debit:15000,credit:0},{account:'1102',debit:0,credit:15000}]});
  const leg='G:'+j.id+':0',first={requestId:'s1',account:'1105',date:'2026-12-30',direction:'Deposit',amountMinor:10000,reference:'BANK-A',description:'First'};
  assert.throws(()=>importWorkspaceBank(db,{...owner,role:'sales'},first),/Permission denied/);
  const s=importWorkspaceBank(db,owner,first),a=allocateWorkspaceBank(db,owner,{requestId:'a1',statement:s.id,allocations:[{leg,amountMinor:10000}]});
  releaseWorkspaceBank(db,owner,{requestId:'r1',original:a.id,reason:'Correction'});
  allocateWorkspaceBank(db,owner,{requestId:'a2',statement:s.id,allocations:[{leg,amountMinor:9000}]});
  const bank=readWorkspaceBank(db,owner),archive=workspaceExport(db,owner),target={...owner,tenant:'WS-00000002-0000-4000-8000-000000000000'};
  const bad=structuredClone(archive);bad.data.b_line[0].amount++;
  assert.throws(()=>restoreWorkspace(db,target,bad),/Invalid bank archive parity/);assert.equal(workspaceState(db,target).company,null);
  assert.equal(restoreWorkspace(db,target,archive).restored,0);
  assert.deepEqual(readWorkspaceBank(db,target).legs,bank.legs);
  assert.deepEqual(readWorkspaceBank(db,target).statements.map(({tenant,...r})=>r),bank.statements.map(({tenant,...r})=>r));
  assert.deepEqual(workspaceState(db,target).ledger,workspaceState(db,owner).ledger);
  assert.throws(()=>readWorkspaceBank(db,{...owner,role:'sales'}),/Permission denied/);
 }finally{db.close();}
});
