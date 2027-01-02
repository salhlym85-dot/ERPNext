import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import * as w from '../app/workspace.mjs';
import {initializeActiveCartIndex,activeCartIndexReady,overdueCartCandidates} from '../app/pos-active-cart-index.mjs';
const a={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},b={...a,login:'cashier',role:'sales'},date='2026-12-01',q={includeMuted:false,includeDismissed:false};
function setup(db){
 w.initializeWorkspace(db);w.saveCompany(db,a,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
 w.saveParty(db,a,{code:'WALK',kind:'Customer',name:'Walk in',vat:'',city:''});w.saveItem(db,a,{code:'S',name:'Service',stock:false,wholeUnit:true,warehouse:''});
 const term=w.createWorkspacePOSTerminal(db,a,{requestId:'terminal',number:'T',name:'Till',warehouse:'MAIN',customer:'WALK',taxInclusive:true,operators:[b.login],methods:[{method:'CASH',kind:'Cash',account:'1102'}]});
 w.setWorkspacePOSPrice(db,a,{requestId:'price',terminal:term.id,item:'S',date,priceMinor:100});
 const shift=w.openWorkspacePOSShift(db,b,{requestId:'shift',terminal:term.id,date,openingCashMinor:0});
 const policy=w.readWorkspaceSettings(db,a).company;w.saveWorkspaceSettings(db,a,{requestId:'rules',scope:'company',expectedRevision:policy.revision,value:{...policy.value,alerts:{stockLow:false,stockThreshold:5,drawerVariance:false,staleDraft:true,staleDraftHours:1}}});
 return shift.id;
}
test('active cart read index backfills in bounded batches, keeps exact fallback and handles concurrent finalization, insert and restore',t=>{
 t.mock.timers.enable({apis:['Date'],now:new Date('2026-12-01T08:00:00Z')});
 const db=nodeStore();try{
  const shift=setup(db);
  // Recreate a pre-index tenant without changing its authoritative records.
  for(const trigger of ['ps_cart_active_add','ps_cart_active_remove','ps_cart_active_company'])db.run('DROP TRIGGER '+trigger);
  db.run('DELETE FROM ps_cart_active_sync WHERE tenant=?',a.tenant);
  const create=i=>w.createWorkspacePOSCart(db,b,{requestId:'cart-'+i,shift,table:null,customer:null,lines:[{item:'S',quantity:'1'}]});
  const cancel=(c,i)=>w.cancelWorkspacePOSCart(db,a,{requestId:'cancel-'+i,cart:c.id,expectedRevision:1,reason:'Canceled'});
  const carts=Array.from({length:6},(_,i)=>create(i));cancel(carts[0],0);cancel(carts[3],3);
  initializeActiveCartIndex(db);
  t.mock.timers.tick(3600000);
  const cutoff='2026-12-01T08:00:00.000Z';
  assert.equal(activeCartIndexReady(db,a.tenant,2),false);
  assert.deepEqual(overdueCartCandidates(db,a.tenant,cutoff,false).map(r=>r.id),[carts[1].id,carts[2].id,carts[4].id,carts[5].id]);
  cancel(carts[1],1);const fresh=create(6); // one finalized mid-migration, one newly inserted after checkpoint
  assert.equal(activeCartIndexReady(db,a.tenant,2),false);
  while(!activeCartIndexReady(db,a.tenant,2)){}
  assert.deepEqual(overdueCartCandidates(db,a.tenant,cutoff,true),overdueCartCandidates(db,a.tenant,cutoff,false));
  assert.deepEqual(overdueCartCandidates(db,a.tenant,cutoff,true).map(r=>r.id),[carts[2].id,carts[4].id,carts[5].id]);
  assert.equal(db.rows('SELECT id FROM ps_cart_active WHERE tenant=? AND id=?',a.tenant,fresh.id).length,1);
  const notices=w.readWorkspaceNotifications(db,a,q);assert.equal(notices.entries.length,3);
  cancel(carts[2],2);assert.equal(w.readWorkspaceNotifications(db,a,q).entries.length,2);
  t.mock.timers.tick(3600000);assert.equal(w.readWorkspaceNotifications(db,a,q).entries.length,3);
  const archive=w.workspaceExport(db,a),target={...a,tenant:'WS-00000002-0000-4000-8000-000000000000'};assert.ok(!Object.hasOwn(archive.data,'ps_cart_active'));
  const prior=w.readWorkspaceNotifications(db,a,q);w.restoreWorkspace(db,target,archive);
  assert.deepEqual(w.readWorkspaceNotifications(db,target,q),prior);
  assert.deepEqual(overdueCartCandidates(db,target.tenant,'2026-12-01T09:00:00.000Z',true),overdueCartCandidates(db,target.tenant,'2026-12-01T09:00:00.000Z',false));
  assert.deepEqual(overdueCartCandidates(db,'missing','2026-12-01T09:00:00.000Z',true),[]);
 }finally{db.close();t.mock.timers.reset();}
});
