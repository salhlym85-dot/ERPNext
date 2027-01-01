import test from 'node:test';import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';import {initializeWorkspace,saveCompany,saveParty,saveItem,issueInvoice,issueReceipt,issueReturn,workspaceSalesSource,workspaceExport,restoreWorkspace,postWorkspaceJournal,workspaceHomeSource} from '../app/workspace.mjs';import {commercialReadIndexReady,commercialLedgerAccounts} from '../app/commercial-read-index.mjs';
const a={tenant:'WS-00000001-0000-4000-8000-000000000000',role:'owner',login:'owner'},b={...a,tenant:'WS-00000002-0000-4000-8000-000000000000'},date='2026-12-31';
test('derived read index resumes migration, tracks exact balances and restores from authoritative evidence only',()=>{
 const db=nodeStore(),target=nodeStore();try{
 initializeWorkspace(db);initializeWorkspace(target);saveCompany(db,a,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});saveParty(db,a,{code:'C',kind:'Customer',name:'Customer',vat:'',city:''});saveItem(db,a,{code:'S',name:'Service',stock:false,wholeUnit:false,warehouse:''});
 const issue=i=>issueInvoice(db,a,{requestId:'sale-'+i,kind:'Sales Invoice',date,party:'C',discount:'0',included:false,lines:[{item:'S',quantity:'1',unitPrice:'100'}]});
 for(let i=0;i<5;i++)issue(i);
 assert.equal(db.rows('SELECT COUNT(*) n FROM w_commercial_read')[0].n,5);
 // Simulate a pre-index tenant; only the rebuildable projection is emptied.
 db.run('DELETE FROM w_commercial_read WHERE tenant=?',a.tenant);db.run('DELETE FROM w_commercial_read_sync WHERE tenant=?',a.tenant);
 assert.equal(commercialReadIndexReady(db,a.tenant,2),false);
 issueReceipt(db,a,{requestId:'receipt-before-index',invoice:'SI-2026-000005',date,amountMinor:500});
 issue(5);assert.equal(commercialReadIndexReady(db,a.tenant,2),false);assert.equal(commercialReadIndexReady(db,a.tenant,2),false);
 while(!commercialReadIndexReady(db,a.tenant,2)){}
 issueReturn(db,a,{requestId:'return-after-index',original:'SI-2026-000002',date,lines:[{originalLineIndex:0,quantity:'1'}]});
 issueReceipt(db,a,{requestId:'receipt-after-index',invoice:'SI-2026-000003',date,amountMinor:500});
 postWorkspaceJournal(db,a,{requestId:'manual',kind:'Manual Journal',date,memo:'Capital',lines:[{account:'1105',debit:10000,credit:0},{account:'3100',debit:0,credit:10000}],original:null});
 const legacyLedger=workspaceHomeSource(db,a,{},Date.parse(date+'T10:00:00Z')).ledger;assert.deepEqual(commercialLedgerAccounts(db,a.tenant),legacyLedger);
 db.run('DELETE FROM w_ledger_read_account WHERE tenant=?',a.tenant);db.run('DELETE FROM w_ledger_read_sync WHERE tenant=?',a.tenant);assert.deepEqual(commercialLedgerAccounts(db,a.tenant),legacyLedger);
 const source=workspaceSalesSource(db,a),legacy=workspaceSalesSource(db,a,false,{},{legacy:true});assert.deepEqual(source,legacy);assert.equal(source.documents.length,7);
 const snapshot=workspaceExport(db,a);assert.ok(!Object.hasOwn(snapshot.data,'w_commercial_read'));restoreWorkspace(target,b,snapshot);
 assert.deepEqual(workspaceSalesSource(target,b).documents,legacy.documents);assert.equal(target.rows('SELECT COUNT(*) n FROM w_commercial_read WHERE tenant=?',b.tenant)[0].n,7);assert.deepEqual(commercialLedgerAccounts(target,b.tenant),legacyLedger);
 }finally{db.close();target.close();}
});
