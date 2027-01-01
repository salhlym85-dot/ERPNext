import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,createWorkspaceAccount,postWorkspaceJournal,registerWorkspaceAsset,depreciateWorkspaceAsset,depreciateWorkspaceAssetBatch,disposeWorkspaceAsset,workspaceAssetView,workspaceAssetDetail,workspaceAssetLookups,workspaceExport,restoreWorkspace,workspaceState,workspaceHomeSource,workspacePrint} from '../app/workspace.mjs';
import {assetCSV,assetPrint} from '../app/asset-print.mjs';
const owner={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},target={...owner,tenant:'WS-00000002-0000-4000-8000-000000000000'};
const list={query:'',status:'All',page:1},detail=(asset,tab='overview',page=1)=>({asset,tab,page});
const date='2026-01-01';
function setup(db,a=owner){initializeWorkspace(db);saveCompany(db,a,{name:'Assets',legalName:'شركة اختبار الأصول',vat:'',city:'',openFrom:date,openTo:'2026-12-31',taxRateBps:1500});for(const [code,name,root] of [['1501','Equipment','Asset'],['1502','Accumulated','Asset'],['1531','Opening equipment','Asset'],['1532','Opening accumulated','Asset'],['5301','Depreciation','Expense'],['4301','Disposal gain','Income'],['5302','Disposal loss','Expense']])createWorkspaceAccount(db,a,{code,name,root,control:'ordinary'});}
const acquisition=(n='A1')=>({requestId:'asset-'+n,number:n,name:'أصل '+n,date,startMonth:'2026-01',months:72,costMinor:1200000,residualMinor:0,openingAccumulatedMinor:0,costAccount:'1501',accumulatedAccount:'1502',expenseAccount:'5301',source:'Paid Acquisition',paymentAccount:'1105',payee:'Vendor',reference:n,taxTreatment:'gross-no-input-vat'});
test('asset screen register, true event chronology, actual journal/disposal and archive parity',()=>{
 const db=nodeStore();try{setup(db);const asset=registerWorkspaceAsset(db,owner,acquisition()),id=asset.id;let v=workspaceAssetView(db,owner,list).assets;assert.equal(v.count,1);assert.equal(v.summary.bookMinor,1200000);assert.equal(v.rows[0].next.period,1);assert.equal(v.rows[0].next.depreciationMinor,16667);assert.equal(v.rows[0].schedule,undefined);assert.equal(workspaceAssetDetail(db,owner,detail(id,'schedule')).rows.count,72);
 const dep={requestId:'one',asset:id,period:1,date:'2026-01-31'};depreciateWorkspaceAsset(db,owner,dep);assert.equal(depreciateWorkspaceAsset(db,owner,dep).replayed,true);
 assert.equal(workspaceAssetDetail(db,owner,detail(id,'schedule')).rows.rows[0].status,'Posted');
 assert.throws(()=>disposeWorkspaceAsset(db,owner,{requestId:'d',asset:id,date:'2026-02-28',proceedsMinor:1000000,paymentAccount:'1105',gainAccount:'4301',lossAccount:'5302',reason:'Sale',taxTreatment:'internal-book-only'}),/Post due/);
 depreciateWorkspaceAsset(db,owner,{...dep,requestId:'two',period:2,date:'2026-02-28'});
 const disp=disposeWorkspaceAsset(db,owner,{requestId:'d',asset:id,date:'2026-02-28',proceedsMinor:1000000,paymentAccount:'1105',gainAccount:'4301',lossAccount:'5302',reason:'Sale',taxTreatment:'internal-book-only'});
 const d=workspaceAssetDetail(db,owner,detail(id));assert.equal(d.asset.status,'Disposed');assert.equal(d.asset.accumulatedMinor,33334);assert.equal(d.asset.bookMinor,0);assert.equal(d.asset.disposal.result.lossMinor,166666);assert.equal(workspaceAssetDetail(db,owner,detail(id,'schedule')).rows.rows[2].status,'Cancelled');let j=workspaceAssetDetail(db,owner,detail(id,'journals')).rows.rows;assert.equal(j.reduce((n,r)=>n+r.debit-r.credit,0),0);assert.equal(j.filter(r=>r.event===disp.id).length,4);
 v=workspaceAssetView(db,owner,{...list,status:'Disposed'}).assets;assert.equal(v.summary.bookMinor,0);assert.equal(v.summary.disposed,1);assert.ok(assetCSV(v,'list').includes('أصل A1'));assert.ok(assetPrint('شركة الاختبار',d,'detail').includes('1666.66'));assert.match(workspacePrint(db,owner,disp.id),/1,666.66/);
 assert.equal(restoreWorkspace(db,target,workspaceExport(db,owner)).restored,0);assert.deepEqual(workspaceAssetView(db,target,list).assets.summary,workspaceAssetView(db,owner,list).assets.summary);assert.deepEqual(workspaceState(db,target).ledger,workspaceState(db,owner).ledger);
 }finally{db.close();}
});
test('asset read access and opening adoption, no foreign tenant or unentitled printing',()=>{
 const db=nodeStore();try{setup(db);const j=postWorkspaceJournal(db,owner,{requestId:'open',kind:'Opening Balance',date,memo:'Asset opening',original:null,lines:[{account:'1531',debit:500000,credit:0},{account:'1532',debit:0,credit:100000},{account:'3100',debit:0,credit:400000}]});
 const {paymentAccount,payee,reference,taxTreatment,...v}=acquisition('OPEN');const cmd={...v,costMinor:500000,openingAccumulatedMinor:100000,months:40,costAccount:'1531',accumulatedAccount:'1532',source:'Existing Opening',sourceJournal:j.id};
 assert.ok(workspaceAssetLookups(db,owner,{query:'Asset opening',page:1}).openings.rows.some(r=>r.id===j.id));const id=registerWorkspaceAsset(db,owner,cmd).id;assert.equal(workspaceState(db,owner).journals.length,1);assert.equal(workspaceAssetDetail(db,owner,detail(id)).asset.bookMinor,400000);assert.equal(workspaceAssetLookups(db,owner,{query:'Asset opening',page:1}).openings.rows[0].directAvailable,false);
 assert.throws(()=>workspaceAssetDetail(db,target,detail(id)));const restricted={...owner,role:'accountant',roleProfile:{viewModules:['assets'],operations:['assets','print'],costs:true,profits:false}};
 assert.throws(()=>workspaceAssetView(db,restricted,list),/Permission denied/);assert.equal(workspacePrint(db,restricted,id),null);
 const viewer={...owner,role:'viewer'};assert.equal(workspaceAssetView(db,viewer,list).assets.capabilities.register,false);assert.throws(()=>registerWorkspaceAsset(db,viewer,acquisition('X')),/Permission denied/);
 assert.ok(workspaceHomeSource(db,owner,{query:'OPEN'}).assetSearch.some(r=>r.id===id));
 }finally{db.close();}
});

import {closingPreflight} from '../app/close-preflight.mjs';
test('multiple assets allocate one actual aggregate opening journal through balanced reclassification without duplicated opening values',()=>{
 const db=nodeStore();try{setup(db);for(const [code,name] of [['1541','Opening cost clearing'],['1542','Opening accumulated clearing']])createWorkspaceAccount(db,owner,{code,name,root:'Asset',control:'ordinary'});
 const j=postWorkspaceJournal(db,owner,{requestId:'opening-group',kind:'Opening Balance',date,memo:'Aggregate opening assets',original:null,lines:[{account:'1541',debit:1500000,credit:0},{account:'1542',debit:0,credit:300000},{account:'3100',debit:0,credit:1200000}]});
 const {paymentAccount,payee,reference,taxTreatment,...v}=acquisition('ALLOC1');const cmd={...v,costMinor:1000000,openingAccumulatedMinor:200000,months:40,source:'Allocated Opening',sourceJournal:j.id,openingCostAccount:'1541',openingAccumulatedAccount:'1542'};
 const x=registerWorkspaceAsset(db,owner,cmd);assert.equal(registerWorkspaceAsset(db,owner,cmd).replayed,true);assert.equal(workspaceAssetDetail(db,owner,detail(x.id)).asset.bookMinor,800000);
 const close=()=>closingPreflight(db,owner,{open_from:date,open_to:'2026-12-31'}).checks.find(x=>x.id==='ASSET_CONTROL');assert.equal(close().status,'BLOCK');assert.equal(close().metrics.openingAllocations.find(r=>r.account==='1541').remainingMinor,500000);
 assert.throws(()=>registerWorkspaceAsset(db,owner,{...cmd,number:'EXCESS',requestId:'excess',costMinor:500001,openingAccumulatedMinor:100000}),/exceeds remaining/);
 const second=registerWorkspaceAsset(db,owner,{...cmd,number:'ALLOC2',requestId:'allocated2',costMinor:500000,openingAccumulatedMinor:100000});assert.equal(workspaceAssetDetail(db,owner,detail(second.id)).asset.bookMinor,400000);assert.equal(close().status,'PASS');
 assert.equal(workspaceState(db,owner).journals.length,3);const gl=db.rows('SELECT account,SUM(debit-credit) n FROM g_line GROUP BY account');assert.equal(gl.find(r=>r.account==='1541').n,0);assert.equal(gl.find(r=>r.account==='1542').n,0);assert.equal(gl.find(r=>r.account==='1501').n,1500000);assert.equal(gl.find(r=>r.account==='1502').n,-300000);assert.equal(gl.reduce((n,r)=>n+r.n,0),0);assert.ok(workspacePrint(db,owner,x.id).includes(j.id));
 const batch={requestId:'batch-test',entries:[{asset:x.id,period:1,date:'2026-01-31'},{asset:second.id,period:1,date:'2026-01-31'}]};
 assert.throws(()=>depreciateWorkspaceAssetBatch(db,owner,{...batch,entries:[batch.entries[0],{...batch.entries[1],period:2,date:'2026-02-28'}]}),/not next due/);assert.equal(db.rows('SELECT COUNT(*) n FROM a_asset_event')[0].n,0);
 const posted=depreciateWorkspaceAssetBatch(db,owner,batch);assert.equal(posted.replayed,false);assert.equal(depreciateWorkspaceAssetBatch(db,owner,batch).replayed,true);assert.throws(()=>depreciateWorkspaceAssetBatch(db,owner,{...batch,entries:[batch.entries[0]]}),/batch conflict/);assert.equal(db.rows('SELECT COUNT(*) n FROM a_asset_event')[0].n,2);assert.equal(workspaceAssetView(db,owner,list).assets.summary.bookMinor,1170000);
 const archive=workspaceExport(db,owner);assert.equal(restoreWorkspace(db,target,archive).restored,0);assert.deepEqual(workspaceState(db,target).ledger,workspaceState(db,owner).ledger);assert.deepEqual(workspaceAssetView(db,target,list).assets.summary,workspaceAssetView(db,owner,list).assets.summary);
 }finally{db.close();}
});

import {workspaceAssetDepreciationCandidates,activateWorkspaceFiscalPeriod} from '../app/workspace.mjs';
test('global depreciation review pages every eligible asset, preserves cutoff and closed-period conflicts',()=>{
 const db=nodeStore();try{setup(db);for(let i=0;i<27;i++)registerWorkspaceAsset(db,owner,{...acquisition('D-'+String(i).padStart(2,'0')),months:1,costMinor:10000});
 const q={cutoff:'2026-01-31',query:'D-',page:1},first=workspaceAssetDepreciationCandidates(db,owner,q),last=workspaceAssetDepreciationCandidates(db,owner,{...q,page:99999});assert.equal(first.count,27);assert.equal(first.eligibleMinor,270000);assert.equal(first.rows.length,25);assert.equal(last.page,2);assert.equal(last.rows.length,2);assert.equal(first.blocked,0);
 assert.throws(()=>workspaceAssetDepreciationCandidates(db,{...owner,role:'viewer'},q),/Permission denied/);assert.throws(()=>workspaceAssetDepreciationCandidates(db,owner,{...q,cutoff:'2025-12-31'}),/Invalid asset depreciation/);
 const entries=[first.rows[0],last.rows[0]].map(r=>({asset:r.id,period:r.next.period,date:r.next.date})),batch={requestId:'cross-page',entries};assert.equal(depreciateWorkspaceAssetBatch(db,owner,batch).replayed,false);assert.equal(depreciateWorkspaceAssetBatch(db,owner,batch).replayed,true);assert.equal(workspaceAssetDepreciationCandidates(db,owner,q).count,25);
 activateWorkspaceFiscalPeriod(db,owner,{requestId:'next-year',expectedRevision:0,from:'2027-01-01',to:'2027-12-31'});const blocked=workspaceAssetDepreciationCandidates(db,owner,{...q,cutoff:'2027-01-01'});assert.equal(blocked.count,0);assert.equal(blocked.blocked,25);assert.equal(blocked.eligibleMinor,0);assert.equal(blocked.rows.length,0);
 }finally{db.close();}
});
