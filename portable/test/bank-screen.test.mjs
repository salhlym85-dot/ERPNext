import test from 'node:test';import assert from 'node:assert/strict';import {nodeStore} from '../src/node-store.mjs';import {initializeWorkspace,saveCompany,postWorkspaceJournal,workspaceBankView,workspaceBankDetail,importWorkspaceBankBatch,allocateWorkspaceBank,releaseWorkspaceBank,workspaceExport,restoreWorkspace} from '../app/workspace.mjs';import {parseBankCSV,bankAllocationDraft} from '../app/web/bank-screen.mjs';
const a={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},b={...a,tenant:'WS-00000002-0000-4000-8000-000000000000'};
test('bank import is atomic, source-backed suggestions, partial/release parity and protected access',()=>{
 const db=nodeStore();try{
 initializeWorkspace(db);saveCompany(db,a,{name:'Bank',legalName:'Bank',vat:'',city:'',openFrom:'2027-01-01',openTo:'2027-12-31',taxRateBps:1500});
 const j=postWorkspaceJournal(db,a,{requestId:'opening',kind:'Opening Balance',date:'2027-01-01',memo:'Opening',lines:[{account:'1105',debit:50000,credit:0},{account:'3100',debit:0,credit:50000}],original:null});
 const transfer=postWorkspaceJournal(db,a,{requestId:'transfer',kind:'Cash Transfer',date:'2027-01-04',memo:'Bank deposit',lines:[{account:'1105',debit:10000,credit:0},{account:'1102',debit:0,credit:10000}],original:null});
 const importCmd={requestId:'batch',account:'1105',rows:[{date:'2027-01-04',direction:'Deposit',reference:transfer.id,description:'Deposit',amountMinor:10000},{date:'2027-01-01',direction:'Deposit',reference:j.id,description:'Opening amount',amountMinor:50000}]};
 const posted=importWorkspaceBankBatch(db,a,importCmd);assert.deepEqual(importWorkspaceBankBatch(db,a,importCmd),posted);assert.throws(()=>importWorkspaceBankBatch(db,a,{...importCmd,requestId:'failed-batch',rows:[{...importCmd.rows[0],reference:'new'},{...importCmd.rows[1],reference:j.id}]}),/Conflicting|duplicate/);
 const view=()=>workspaceBankView(db,a,{account:'1105',from:'2027-01-01',to:'2027-01-31'});
 assert.equal(view().statements.count,2);assert.equal(view().summary.remainingMinor,60000);assert.equal(view().summary.unmatchedLegMinor,60000);
 let d=workspaceBankDetail(db,a,{id:posted.ids[0],query:'',page:1});assert.equal(d.candidates.rows[0].reference,transfer.id);assert.equal(d.candidates.rows[0].suggestion,'ReferenceAndAmount');
 const leg=d.candidates.rows[0].leg,r=allocateWorkspaceBank(db,a,{requestId:'allocate',statement:posted.ids[0],allocations:[{leg,amountMinor:6000}]});
 assert.equal(view().summary.remainingMinor,54000);assert.equal(workspaceBankDetail(db,a,{id:posted.ids[0]}).statement.status,'Partial');
 assert.throws(()=>allocateWorkspaceBank(db,a,{requestId:'over',statement:posted.ids[0],allocations:[{leg,amountMinor:4001}]}),/exceeds/);
 releaseWorkspaceBank(db,a,{requestId:'release',original:r.id,reason:'Correction'});assert.equal(view().summary.remainingMinor,60000);
 allocateWorkspaceBank(db,a,{requestId:'full',statement:posted.ids[0],allocations:[{leg,amountMinor:10000}]});assert.equal(view().summary.reconciled,1);assert.equal(view().summary.unmatchedLegMinor,50000);
 assert.throws(()=>workspaceBankDetail(db,{...a,role:'sales'},{id:posted.ids[0]}),/Permission/);assert.throws(()=>workspaceBankView(db,{...a,roleProfile:{branchCodes:['MAIN'],costs:true,viewModules:['bank']}},{}),/Permission/);
 restoreWorkspace(db,b,workspaceExport(db,a));assert.deepEqual(workspaceBankView(db,b,{account:'1105',from:'2027-01-01',to:'2027-01-31'}).summary,view().summary);
 assert.deepEqual(parseBankCSV('date,direction,amount,reference,description\r\n2027-01-01,Deposit,10.25,R1,"A, B"\r\n'),[{date:'2027-01-01',direction:'Deposit',amountMinor:1025,reference:'R1',description:'A, B'}]);assert.throws(()=>parseBankCSV('date,direction,amount,reference,description\n2027-01-01,Deposit,10,R1,A\n2027-01-01,Deposit,10,R1,B'),/راجع/);
 }finally{db.close();}
});

test('bank selection across pages validates each available leg and statement total',()=>{const m=new Map([['G:JV-1:0',{value:'10.00',max:1000,reference:'JV-1'}],['G:JV-2:0',{value:'15.25',max:3000,reference:'JV-2'}]]);assert.deepEqual(bankAllocationDraft(m,3000),{total:2525,allocations:[{leg:'G:JV-1:0',amountMinor:1000},{leg:'G:JV-2:0',amountMinor:1525}]});assert.throws(()=>bankAllocationDraft(m,2500),/يتجاوز المتبقي/);m.get('G:JV-1:0').value='10.01';assert.throws(()=>bankAllocationDraft(m,4000),/يتجاوز المتاح/);m.get('G:JV-1:0').value='0';assert.throws(()=>bankAllocationDraft(m,4000),/يتجاوز المتاح/);});
