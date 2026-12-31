import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveItem,issueStockEntry,workspaceState,createWorkspaceBranch,reviseWorkspaceBranch,createWorkspaceBranchWarehouse,readWorkspaceBranches,reportWorkspaceBranchStock,workspaceExport,restoreWorkspace} from '../app/workspace.mjs';
const a={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner',entitlement:{managed:false,maxBranches:2}},date='2026-12-31';
test('branch registration, explicit warehouse ownership and true FIFO transfer totals preserve company ledger',()=>{
 const db=nodeStore();try{
 initializeWorkspace(db);saveCompany(db,a,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
 assert.deepEqual(readWorkspaceBranches(db,a,{}).warehouses,[{code:'MAIN',name:'المستودع الرئيسي',branch:'MAIN'}]);
 const b={requestId:'create',code:'EAST',nameAr:'الشرق',nameEn:'East',city:'Khobar'};
 assert.throws(()=>createWorkspaceBranch(db,{...a,role:'sales'},b),/Permission/);
 assert.equal(createWorkspaceBranch(db,a,b).code,'EAST');assert.equal(createWorkspaceBranch(db,a,b).replayed,true);
 assert.throws(()=>createWorkspaceBranch(db,a,{...b,requestId:'limit',code:'WEST'}),/Branch limit/);
 const w={requestId:'warehouse',branch:'EAST',warehouse:'EAST-W',name:'East warehouse'};
 assert.throws(()=>createWorkspaceBranchWarehouse(db,a,{...w,warehouse:'MAIN'}),/Invalid branch warehouse/);
 assert.equal(createWorkspaceBranchWarehouse(db,a,w).warehouse,'EAST-W');assert.equal(createWorkspaceBranchWarehouse(db,a,w).replayed,true);
 assert.throws(()=>createWorkspaceBranchWarehouse(db,a,{...w,requestId:'duplicate'}),/Warehouse already exists/);
 assert.throws(()=>reviseWorkspaceBranch(db,a,{requestId:'archive',branch:'EAST',expectedRevision:1,nameAr:b.nameAr,nameEn:b.nameEn,city:b.city,active:false}),/warehouse history/);
 reviseWorkspaceBranch(db,a,{requestId:'rename',branch:'EAST',expectedRevision:1,nameAr:'الشرقية',nameEn:'Eastern',city:b.city,active:true});
 saveItem(db,a,{code:'A',name:'Goods',stock:true,wholeUnit:true,warehouse:'MAIN'});
 issueStockEntry(db,a,{requestId:'initial',date,purpose:'Material Receipt',differenceAccount:'5101',memo:'Opening stock',lines:[{item:'A',warehouse:'MAIN',quantity:'10',rateMinor:4321}]});
 const ledger=workspaceState(db,a).ledger;
 issueStockEntry(db,a,{requestId:'transfer',date,purpose:'Material Transfer',differenceAccount:null,memo:'Branch transfer',lines:[{item:'A',fromWarehouse:'MAIN',toWarehouse:'EAST-W',quantity:'4'}]});
 const r=reportWorkspaceBranchStock(db,a,{});assert.equal(r.branches.find(x=>x.code==='MAIN').valueMinor,25926);assert.equal(r.branches.find(x=>x.code==='EAST').valueMinor,17284);
 assert.equal(r.rows.find(r=>r.branch==='EAST').quantity,4);assert.deepEqual(workspaceState(db,a).ledger,ledger);
 const limited={...a,role:'accountant',roleProfile:{costs:false,viewModules:['inventory']}};assert.equal(reportWorkspaceBranchStock(db,limited,{}).rows[0].valueMinor,null);
 assert.throws(()=>reportWorkspaceBranchStock(db,{...a,role:'sales'},{}),/Permission/);
 const archive=workspaceExport(db,a),target={...a,tenant:'WS-00000003-0000-4000-8000-000000000000',entitlement:{managed:true,maxBranches:1,modules:['inventory']}};assert.equal(archive.schemaVersion,31);
 const bad=structuredClone(archive);bad.data.w_branch_warehouse[0].branch='OTHER';assert.throws(()=>restoreWorkspace(db,target,bad),/branch archive parity/);assert.equal(workspaceState(db,target).company,null);
 restoreWorkspace(db,target,archive);assert.deepEqual(reportWorkspaceBranchStock(db,target,{}),r);assert.equal(readWorkspaceBranches(db,target,{}).activeCount,2);
 assert.throws(()=>createWorkspaceBranch(db,target,{...b,requestId:'downgraded',code:'WEST'}),/Branch limit/);
 assert.equal(readWorkspaceBranches(db,{...a,tenant:'WS-00000002-0000-4000-8000-000000000000'},{}).branches.length,0);
 }finally{db.close();}
});
