import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,createWorkspaceAccount,postWorkspaceJournal,registerWorkspaceAsset,depreciateWorkspaceAsset,workspaceAssetView,workspaceState} from '../app/workspace.mjs';
test('417 funded assets complete 5004 actual monthly postings beyond the old event ceiling',()=>{
const db=nodeStore(),a={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'};try{
 initializeWorkspace(db);saveCompany(db,a,{name:'Assets',legalName:'Assets',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
 for(const [code,name,root] of [['1501','Equipment','Asset'],['1502','Accumulated','Asset'],['5301','Depreciation','Expense']])createWorkspaceAccount(db,a,{code,name,root,control:'ordinary'});
 postWorkspaceJournal(db,a,{requestId:'fund',kind:'Opening Balance',date:'2026-01-01',memo:'Fund',original:null,lines:[{account:'1105',debit:6000000,credit:0},{account:'3100',debit:0,credit:6000000}]});
 const assets=[];for(let i=0;i<417;i++){const k='A'+i;assets.push(registerWorkspaceAsset(db,a,{requestId:'reg'+k,number:k,name:'Asset '+k,date:'2026-01-01',startMonth:'2026-01',months:12,costMinor:12000,residualMinor:0,openingAccumulatedMinor:0,costAccount:'1501',accumulatedAccount:'1502',expenseAccount:'5301',source:'Paid Acquisition',paymentAccount:'1105',payee:'Vendor',reference:k,taxTreatment:'gross-no-input-vat'}).id);}
 for(let m=1;m<=12;m++){const date=new Date(Date.UTC(2026,m,0)).toISOString().slice(0,10);for(const asset of assets)depreciateWorkspaceAsset(db,a,{requestId:'dep-'+asset+'-'+m,asset,period:m,date});}
 assert.equal(db.rows('SELECT COUNT(*) n FROM a_asset_event')[0].n,5004);const v=workspaceAssetView(db,a,{query:'',status:'All',page:1}).assets;assert.equal(v.summary.complete,417);assert.equal(v.summary.bookMinor,0);assert.equal(v.summary.costMinor,5004000);assert.equal(v.summary.accumulatedMinor,5004000);const sum=db.rows('SELECT SUM(debit) debit,SUM(credit) credit FROM g_line')[0];assert.equal(sum.debit,sum.credit);console.log(JSON.stringify({assets:417,depreciationEvents:5004,costMinor:v.summary.costMinor,accumulatedMinor:v.summary.accumulatedMinor,bookMinor:v.summary.bookMinor,balanced:sum.debit===sum.credit}));
 }finally{db.close();}

});
