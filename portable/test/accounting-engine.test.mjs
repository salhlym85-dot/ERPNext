import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeAccounting,seedAccountingChart,addAccountingAccount,postGeneralJournal} from '../app/accounting-engine.mjs';
const a={tenant:'workspace-test',login:'owner',capabilities:['chart:admin','journal:post'],currency:'SAR',openFrom:'2026-01-01',openTo:'2026-12-31',hasSourcePostings:()=>false};
const open={requestId:'opening',kind:'Opening Balance',date:a.openFrom,memo:'Capital',original:null,lines:[{account:'1102',debit:100000,credit:0},{account:'3100',debit:0,credit:100000}]};
const transfer={requestId:'transfer',kind:'Cash Transfer',date:'2026-01-02',memo:'Deposit',original:null,lines:[{account:'1105',debit:50000,credit:0},{account:'1102',debit:0,credit:50000}]};
test('balanced opening, cash transfer, reversal and exact idempotency',()=>{const db=nodeStore();try{
 initializeAccounting(db);seedAccountingChart(db,a);seedAccountingChart(db,a);addAccountingAccount(db,a,{code:'5200',name:'Rent',root:'Expense',control:'ordinary'});
 assert.equal(postGeneralJournal(db,a,open).id,'OB-2026-000001');assert.equal(postGeneralJournal(db,a,open).replayed,true);
 assert.throws(()=>postGeneralJournal(db,a,{...open,requestId:'second'}),/opening balance/);
 const j=postGeneralJournal(db,a,transfer);assert.equal(j.id,'TR-2026-000001');
 const r={requestId:'reverse',kind:'Reversal',date:'2026-01-03',memo:'Correction',lines:[],original:j.id};
 const reversal=postGeneralJournal(db,a,r);assert.deepEqual(reversal.lines,[{account:'1105',debit:0,credit:50000},{account:'1102',debit:50000,credit:0}]);
 assert.throws(()=>postGeneralJournal(db,a,{...r,requestId:'duplicate'}),/already reversed/);
 assert.equal(db.rows('SELECT SUM(debit-credit) AS n FROM g_line')[0].n,0);
 assert.throws(()=>db.run('UPDATE g_line SET credit=1 WHERE tenant=? AND id=?',a.tenant,j.id),/Immutable/);
 }finally{db.close();}});
test('protected subledgers, tenant, invalid amount, closed period and source-backed opening prohibited',()=>{const db=nodeStore();try{
 initializeAccounting(db);seedAccountingChart(db,a);
 const bad={...transfer,kind:'Manual Journal',lines:[{account:'1101',debit:100,credit:0},{account:'3100',debit:0,credit:100}]};
 assert.throws(()=>postGeneralJournal(db,a,bad),/Protected subledger/);
 assert.throws(()=>postGeneralJournal(db,a,{...transfer,lines:[...transfer.lines.slice(0,1),{account:'1102',debit:0,credit:1}]}),/not balanced/);
 assert.throws(()=>postGeneralJournal(db,a,{...transfer,date:'2027-01-01'}),/Invalid journal input/);
 assert.throws(()=>postGeneralJournal(db,{...a,tenant:'other'},transfer),/Unknown or inactive account/);
 assert.throws(()=>postGeneralJournal(db,{...a,hasSourcePostings:()=>true},open),/empty ledgers/);
 assert.equal(db.rows('SELECT COUNT(*) n FROM g_journal')[0].n,0);
 }finally{db.close();}});

test('balanced but altered line amounts fail database seal atomically, and account label remains immutable',()=>{
 const db=nodeStore();try{
  initializeAccounting(db);seedAccountingChart(db,a);
  const tampered={...db,run(sql,...args){if(sql.startsWith('INSERT INTO g_line VALUES')){if(args[4]>0)args[4]++;if(args[5]>0)args[5]++;}return db.run(sql,...args);}};
  assert.throws(()=>postGeneralJournal(tampered,a,open),/Invalid journal seal/);
  assert.equal(db.rows('SELECT COUNT(*) n FROM g_journal')[0].n,0);
  assert.equal(db.rows('SELECT COUNT(*) n FROM g_line')[0].n,0);
  assert.equal(db.rows('SELECT COUNT(*) n FROM g_sequence')[0].n,0);
  assert.equal(postGeneralJournal(db,a,open).id,'OB-2026-000001');
  assert.throws(()=>db.run("UPDATE g_account SET name='Changed' WHERE tenant=? AND code='1102'",a.tenant),/Immutable account classification/);
 }finally{db.close();}
});
