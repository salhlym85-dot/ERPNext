import test from 'node:test';import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import * as w from '../app/workspace.mjs';
import {activeAlertEpisodes} from '../app/alert-engine.mjs';
import {initializeActiveAlertIndex,activeAlertIndexReady} from '../app/active-alert-index.mjs';
const a={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},date='2026-12-01',q={includeMuted:false,includeDismissed:false};
test('active alert projection retains exact source episodes through bounded migration, resolution, reopen and archive recovery',t=>{
 t.mock.timers.enable({apis:['Date'],now:new Date('2026-12-01T08:00:00Z')});
 const db=nodeStore();try{
  w.initializeWorkspace(db);w.saveCompany(db,a,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
  for(const item of ['A','B'])w.saveItem(db,a,{code:item,name:item,stock:true,wholeUnit:true,warehouse:'MAIN'});
  const move=(id,item,quantity,purpose='Material Receipt')=>w.issueStockEntry(db,a,{requestId:id,date,purpose,differenceAccount:'5101',memo:'Movement',lines:[{item,warehouse:'MAIN',quantity:String(quantity),...(purpose==='Material Receipt'?{rateMinor:100}:{})}]});
  move('init-a','A',2);move('init-b','B',2);
  const p=w.readWorkspaceSettings(db,a).company;w.saveWorkspaceSettings(db,a,{requestId:'rules',scope:'company',expectedRevision:p.revision,value:{...p.value,alerts:{stockLow:true,stockThreshold:4,drawerVariance:false,staleDraft:false,staleDraftHours:1}}});
  assert.equal(w.readWorkspaceNotifications(db,a,q).entries.length,2);
  for(let i=0;i<4;i++){move('fill-'+i,'A',5);assert.equal(w.readWorkspaceNotifications(db,a,q).entries.length,1);move('issue-'+i,'A',5,'Material Issue');assert.equal(w.readWorkspaceNotifications(db,a,q).entries.length,2);}
  const prior=activeAlertEpisodes(db,a,false);assert.equal(prior.length,2);
  // Simulate rows from a release without the derived index, not a change
  // to fiscal source or audit evidence.
  db.run('DELETE FROM z_alert_active WHERE tenant=?',a.tenant);db.run('DELETE FROM z_alert_active_sync WHERE tenant=?',a.tenant);
  initializeActiveAlertIndex(db);assert.equal(activeAlertIndexReady(db,a.tenant,2),false);
  assert.deepEqual(activeAlertEpisodes(db,a,false),prior);
  move('fill-b','B',5);assert.equal(w.readWorkspaceNotifications(db,a,q).entries.length,1); // resolve while migration is running
  while(!activeAlertIndexReady(db,a.tenant,2)){}
  assert.deepEqual(activeAlertEpisodes(db,a,true),activeAlertEpisodes(db,a,false));
  move('reopen-b','B',5,'Material Issue');const inbox=w.readWorkspaceNotifications(db,a,q);assert.equal(inbox.entries.length,2);
  assert.deepEqual(activeAlertEpisodes(db,a,true),activeAlertEpisodes(db,a,false));
  assert.deepEqual(activeAlertEpisodes(db,{...a,login:'other'},true),[]);
  const archive=w.workspaceExport(db,a),target={...a,tenant:'WS-00000002-0000-4000-8000-000000000000'};
  assert.ok(!Object.hasOwn(archive.data,'z_alert_active'));w.restoreWorkspace(db,target,archive);
  assert.deepEqual(w.readWorkspaceNotifications(db,target,q),inbox);
  assert.deepEqual(activeAlertEpisodes(db,target,true),activeAlertEpisodes(db,target,false));
 }finally{db.close();t.mock.timers.reset();}
});
