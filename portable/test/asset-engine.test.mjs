import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,createWorkspaceAccount,postWorkspaceJournal,workspaceState,issueWorkspaceExpense} from '../app/workspace.mjs';
import {initializeAssets,registerAsset,postAssetDepreciation,disposeAsset,fixedAssets} from '../app/asset-engine.mjs';
const owner={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},a={...owner,capabilities:['asset:post','journal:post'],currency:'SAR',openFrom:'2026-01-01',openTo:'2026-12-31',hasSourcePostings:()=>false};
function setup(db){
 initializeWorkspace(db);initializeAssets(db);saveCompany(db,owner,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
 for(const [code,name,root] of [['1501','Equipment','Asset'],['1502','Accumulated Depreciation','Asset'],['5301','Depreciation','Expense'],['4301','Disposal Gain','Income'],['5302','Disposal Loss','Expense']])createWorkspaceAccount(db,owner,{code,name,root,control:'ordinary'});
 return {requestId:'asset',number:'A1',name:'Machine',date:'2026-01-01',startMonth:'2026-01',months:72,costMinor:1200000,residualMinor:0,openingAccumulatedMinor:0,costAccount:'1501',accumulatedAccount:'1502',expenseAccount:'5301',source:'Paid Acquisition',paymentAccount:'1105',payee:'Equipment supplier',reference:'ASSET-REC-1',taxTreatment:'gross-no-input-vat'};
}
test('paid asset, next monthly depreciation, disposal and protected existing book value',()=>{
 const db=nodeStore();try{const v=setup(db),asset=registerAsset(db,a,v);assert.equal(registerAsset(db,a,v).replayed,true);
  assert.throws(()=>registerAsset(db,a,{...v,requestId:'duplicate',number:'A2'}),/Duplicate expense or asset receipt/);
  // Source-specific depreciation accounts are now rejected before posting. A valid ordinary
  // expense account must additionally still reject a receipt already used by an asset.
  assert.throws(()=>issueWorkspaceExpense(db,owner,{requestId:'wrong',date:v.date,payee:v.payee,reference:'NEW-RECEIPT',memo:'Wrong account',account:'1105',taxTreatment:'gross-no-input-vat',lines:[{account:'5301',amountMinor:1200000}]}),/not eligible/);
  createWorkspaceAccount(db,owner,{code:'5201',name:'Operating expense',root:'Expense',control:'ordinary'});
  assert.throws(()=>issueWorkspaceExpense(db,owner,{requestId:'wrong-receipt',date:v.date,payee:v.payee,reference:v.reference,memo:'Duplicate',account:'1105',taxTreatment:'gross-no-input-vat',lines:[{account:'5201',amountMinor:1200000}]}),/Duplicate asset or expense receipt/);
  assert.throws(()=>postWorkspaceJournal(db,owner,{requestId:'bypass',kind:'Manual Journal',date:'2026-01-01',memo:'Wrong',lines:[{account:'1501',debit:1,credit:0},{account:'1105',debit:0,credit:1}],original:null}),/Protected fixed asset/);
  assert.throws(()=>postAssetDepreciation(db,a,{requestId:'skip',asset:asset.id,period:2,date:'2026-02-28'}),/not next due/);
  const p1={requestId:'dep1',asset:asset.id,period:1,date:'2026-01-31'};postAssetDepreciation(db,a,p1);assert.equal(postAssetDepreciation(db,a,p1).replayed,true);
  assert.throws(()=>disposeAsset(db,a,{requestId:'early',asset:asset.id,date:'2026-02-28',proceedsMinor:1000000,paymentAccount:'1105',gainAccount:'4301',lossAccount:'5302',reason:'Sale',taxTreatment:'internal-book-only'}),/Post due/);
  postAssetDepreciation(db,a,{requestId:'dep2',asset:asset.id,period:2,date:'2026-02-28'});assert.equal(fixedAssets(db,a)[0].accumulated,33334);
  const disp=disposeAsset(db,a,{requestId:'dispose',asset:asset.id,date:'2026-02-28',proceedsMinor:1000000,paymentAccount:'1105',gainAccount:'4301',lossAccount:'5302',reason:'Sale',taxTreatment:'internal-book-only'});assert.equal(JSON.parse(disp.result).lossMinor,166666);
  assert.equal(fixedAssets(db,a)[0].disposed,true);assert.throws(()=>postAssetDepreciation(db,a,{requestId:'after',asset:asset.id,period:3,date:'2026-03-31'}),/not next due/);
  const gl=workspaceState(db,owner).ledger;for(const code of ['1501','1502']){const r=gl.find(x=>x.account.startsWith(code));assert.equal(r.debit,r.credit);}assert.equal(gl.find(x=>x.account.startsWith('5302')).debit,166666);
 }finally{db.close();}
});
test('verified opening asset adopts existing book value without duplicate acquisition GL',()=>{
 const db=nodeStore();try{const v=setup(db),opening=postWorkspaceJournal(db,owner,{requestId:'opening',kind:'Opening Balance',date:'2026-01-01',memo:'Opening',original:null,lines:[{account:'1501',debit:1200000,credit:0},{account:'1502',debit:0,credit:200000},{account:'3100',debit:0,credit:1000000}]});
 const {paymentAccount,payee,reference,taxTreatment,...rest}=v;
 const asset=registerAsset(db,a,{...rest,source:'Existing Opening',sourceJournal:opening.id,openingAccumulatedMinor:200000,months:50});
 assert.equal(workspaceState(db,owner).journals.length,1);assert.equal(fixedAssets(db,a)[0].bookMinor,1000000);
 postAssetDepreciation(db,a,{requestId:'first',asset:asset.id,period:1,date:'2026-01-31'});assert.equal(fixedAssets(db,a)[0].accumulated,220000);
 }finally{db.close();}
});

import {registerWorkspaceAsset,depreciateWorkspaceAsset,disposeWorkspaceAsset,readWorkspaceAssets,workspaceExport,restoreWorkspace,workspacePrint} from '../app/workspace.mjs';
test('fixed asset API authorization and chronological archive exact journal/receipt replay',()=>{
 const db=nodeStore(),target={...owner,tenant:'WS-00000002-0000-4000-8000-000000000000'};
 try{const v=setup(db);assert.throws(()=>registerWorkspaceAsset(db,{...owner,role:'sales'},v),/Permission denied/);
  const asset=registerWorkspaceAsset(db,owner,v);const registration=workspacePrint(db,owner,asset.id);assert.match(registration,/Fixed Asset Registration/);assert.match(registration,/SAR 12,000.00/);assert.equal(workspacePrint(db,{...owner,role:'sales'},asset.id),null);
  const dep=depreciateWorkspaceAsset(db,owner,{requestId:'dep1',asset:asset.id,period:1,date:'2026-01-31'});assert.match(workspacePrint(db,owner,dep.id),/SAR 166.67/);
  const disposal=disposeWorkspaceAsset(db,owner,{requestId:'dispose',asset:asset.id,date:'2026-01-31',proceedsMinor:1300000,paymentAccount:'1105',gainAccount:'4301',lossAccount:'5302',reason:'Sale',taxTreatment:'internal-book-only'});assert.match(workspacePrint(db,owner,disposal.id),/SAR 1,166.67/);
  assert.equal(readWorkspaceAssets(db,owner)[0].bookMinor,0);assert.equal(readWorkspaceAssets(db,owner)[0].bookBeforeDisposalMinor,1183333);
  const archive=workspaceExport(db,owner);assert.equal(archive.schemaVersion,32);
  const bad=structuredClone(archive);bad.data.a_asset_event[0].result='{}';assert.throws(()=>restoreWorkspace(db,target,bad),/Invalid asset archive event parity/);assert.equal(workspaceState(db,target).company,null);
  assert.equal(restoreWorkspace(db,target,archive).restored,0);assert.deepEqual(workspaceState(db,target).ledger,workspaceState(db,owner).ledger);assert.equal(readWorkspaceAssets(db,target)[0].bookMinor,0);assert.equal(workspacePrint(db,target,asset.id),registration);
 }finally{db.close();}
});

test('opening journal adoption archives exactly and cannot be generically reversed',()=>{
 const db=nodeStore(),target={...owner,tenant:'WS-00000002-0000-4000-8000-000000000000'};
 try{const v=setup(db),j=postWorkspaceJournal(db,owner,{requestId:'opening',kind:'Opening Balance',date:'2026-01-01',memo:'Opening',original:null,lines:[{account:'1501',debit:1200000,credit:0},{account:'1502',debit:0,credit:200000},{account:'3100',debit:0,credit:1000000}]});
  const {paymentAccount,payee,reference,taxTreatment,...rest}=v,a0=registerWorkspaceAsset(db,owner,{...rest,source:'Existing Opening',sourceJournal:j.id,openingAccumulatedMinor:200000,months:50});
  assert.equal(workspaceState(db,owner).journals.length,1);
  depreciateWorkspaceAsset(db,owner,{requestId:'dep',asset:a0.id,period:1,date:'2026-01-31'});
  assert.equal(restoreWorkspace(db,target,workspaceExport(db,owner)).restored,0);
  assert.deepEqual(workspaceState(db,target).ledger,workspaceState(db,owner).ledger);
  assert.equal(readWorkspaceAssets(db,target)[0].accumulated,220000);
 }finally{db.close();}
});

import {saveParty,saveItem,registerWorkspaceRentalUnit,bookWorkspaceRental,operateWorkspaceRental,readWorkspaceRentals} from '../app/workspace.mjs';
test('owned equipment rental blocks premature disposal and restores completed historical operation',()=>{
 const db=nodeStore(),target={...owner,tenant:'WS-00000002-0000-4000-8000-000000000000'};
 try{
 const v=setup(db),asset=registerWorkspaceAsset(db,owner,v);
 saveParty(db,owner,{code:'C',name:'Customer',kind:'Customer',vat:'',city:''});
 saveItem(db,owner,{code:'RENT',name:'Rental',stock:false,wholeUnit:true,warehouse:''});
 const u=registerWorkspaceRentalUnit(db,owner,{requestId:'unit',number:'U1',name:'Owned machine',asset:asset.id,serviceItem:'RENT'});
 const base={requestId:'b',unit:u.id,customer:'C',project:null,from:'2026-01-02',to:'2026-01-10',rateMinor:1000};
 assert.throws(()=>bookWorkspaceRental(db,owner,{...base,requestId:'before-acquisition',from:'2025-12-31'}),/asset unavailable/);
 const b=bookWorkspaceRental(db,owner,base);
 const d={requestId:'dispose',asset:asset.id,date:'2026-01-09',proceedsMinor:1300000,paymentAccount:'1105',gainAccount:'4301',lossAccount:'5302',reason:'Sale',taxTreatment:'internal-book-only'};
 assert.throws(()=>disposeWorkspaceAsset(db,owner,d),/active rental/);
 operateWorkspaceRental(db,owner,{requestId:'d',contract:b.id,kind:'Dispatch',date:'2026-01-02',reason:'Delivered'});
 operateWorkspaceRental(db,owner,{requestId:'r',contract:b.id,kind:'Return',date:'2026-01-10',reason:'Returned'});
 assert.throws(()=>disposeWorkspaceAsset(db,owner,d),/later actual return/);
 disposeWorkspaceAsset(db,owner,{...d,date:'2026-01-10'});
 assert.throws(()=>bookWorkspaceRental(db,owner,{...base,requestId:'after',from:'2026-01-11',to:'2026-01-12'}),/asset unavailable/);
 assert.equal(restoreWorkspace(db,target,workspaceExport(db,owner)).restored,0);
 assert.equal(readWorkspaceRentals(db,target).contracts[0].status,'Returned');
 assert.equal(readWorkspaceAssets(db,target)[0].disposed,true);
 }finally{db.close();}
});
