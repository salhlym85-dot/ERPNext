import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,readWorkspaceSettings,saveWorkspaceSettings,readWorkspaceSettingsHistory,workspaceState} from '../app/workspace.mjs';
const owner={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},sales={...owner,login:'sales1',role:'sales'},viewer={...owner,login:'viewer',role:'viewer'};
test('typed company preferences and private user overrides are versioned, scoped and not fiscal edits',()=>{
 const db=nodeStore();try{
 initializeWorkspace(db);saveCompany(db,owner,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
 const initial=readWorkspaceSettings(db,owner),pre=workspaceState(db,owner);assert.equal(initial.effective.language,'ar');
 const cmd={requestId:'company',scope:'company',expectedRevision:0,value:{...initial.company.value,language:'en',pageSize:50,alerts:{...initial.company.value.alerts,stockLow:true,stockThreshold:3}}};
 assert.throws(()=>saveWorkspaceSettings(db,sales,cmd),/Permission/);
 const saved=saveWorkspaceSettings(db,owner,cmd);assert.equal(saved.revision,1);assert.equal(saveWorkspaceSettings(db,owner,cmd).replayed,true);
 assert.throws(()=>saveWorkspaceSettings(db,owner,{...cmd,requestId:'stale'}),/revision conflict/);
 assert.throws(()=>saveWorkspaceSettings(db,owner,{...cmd,requestId:'bad',expectedRevision:1,value:{...cmd.value,displayTimezone:'Moon/Base'}}),/timezone/);
 assert.throws(()=>saveWorkspaceSettings(db,owner,{...cmd,requestId:'secret',expectedRevision:1,value:{...cmd.value,apiToken:'fake'}}),/Invalid company/);
 const personal={requestId:'personal',scope:'user',expectedRevision:0,value:{language:'ar',density:'compact',pageSize:null,mutedCategories:['inventory']}};
 assert.equal(saveWorkspaceSettings(db,sales,personal).revision,1);assert.throws(()=>saveWorkspaceSettings(db,viewer,personal),/request conflict/);
 assert.equal(readWorkspaceSettings(db,sales).effective.language,'ar');assert.equal(readWorkspaceSettings(db,sales).effective.pageSize,50);assert.equal(readWorkspaceSettings(db,viewer).effective.language,'en');assert.equal(readWorkspaceSettings(db,viewer).user.revision,0);
 assert.equal(readWorkspaceSettingsHistory(db,sales,{scope:'user'}).length,1);assert.equal(readWorkspaceSettingsHistory(db,viewer,{scope:'user'}).length,0);assert.throws(()=>readWorkspaceSettingsHistory(db,sales,{scope:'company'}),/Permission/);
 assert.equal(readWorkspaceSettings(db,{...owner,tenant:'WS-00000002-0000-4000-8000-000000000000'}).company.revision,0);
 assert.deepEqual(workspaceState(db,owner),pre);assert.equal(readWorkspaceSettings(db,owner).fiscal.tax_bps,1500);
 }finally{db.close();}
});
