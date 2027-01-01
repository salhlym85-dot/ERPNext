import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveItem,saveParty,issueStockEntry,readWorkspaceNotifications,markWorkspaceNotification,saveWorkspaceSettings,readWorkspaceSettings,createWorkspacePOSTerminal,setWorkspacePOSPrice,openWorkspacePOSShift,createWorkspacePOSCart,cancelWorkspacePOSCart,workspaceExport,restoreWorkspace,workspaceState} from '../app/workspace.mjs';
const a={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},b={...a,login:'cashier',role:'sales'},date='2026-12-01',q={includeMuted:false,includeDismissed:false};
test('business alerts use real stock and elapsed draft age, resolve and reopen, restore historical evidence without fabricated events',t=>{
 t.mock.timers.enable({apis:['Date'],now:new Date('2026-12-01T08:00:00Z')});
 const db=nodeStore();try{
 initializeWorkspace(db);saveCompany(db,a,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
 saveParty(db,a,{code:'WALK',kind:'Customer',name:'Walk in',vat:'',city:''});saveItem(db,a,{code:'A',name:'Goods',stock:true,wholeUnit:true,warehouse:'MAIN'});
 const move=(requestId,qty,purpose='Material Receipt')=>issueStockEntry(db,a,{requestId,date,purpose,differenceAccount:'5101',memo:'Movement',lines:[{item:'A',warehouse:'MAIN',quantity:String(qty),...(purpose==='Material Receipt'?{rateMinor:4000}:{})}]});
 move('initial',4);
 const p=readWorkspaceSettings(db,a).company;saveWorkspaceSettings(db,a,{requestId:'rules',scope:'company',expectedRevision:0,value:{...p.value,alerts:{stockLow:true,stockThreshold:4,drawerVariance:false,staleDraft:true,staleDraftHours:1}}});
 const first=readWorkspaceNotifications(db,a,q);assert.equal(first.entries.length,1);assert.equal(first.entries[0].business.fact.quantity,4);
 assert.deepEqual(readWorkspaceNotifications(db,a,q),first);assert.equal(readWorkspaceNotifications(db,b,q).entries.length,0);
 const personal=readWorkspaceSettings(db,a).user;saveWorkspaceSettings(db,a,{requestId:'mute-routine',scope:'user',expectedRevision:0,value:{...personal.value,mutedCategories:['inventory','pos']}});assert.equal(first.entries[0].priority,'Warning');assert.deepEqual(readWorkspaceNotifications(db,a,q),first);
 markWorkspaceNotification(db,a,{requestId:'dismiss',notice:first.entries[0].id,state:'Dismissed'});
 move('replenish',2);assert.equal(readWorkspaceNotifications(db,a,q).entries.length,0);
 const old=readWorkspaceNotifications(db,a,{...q,includeDismissed:true,includeResolved:true});assert.equal(old.entries[0].resolved,true);
 move('issue',3,'Material Issue');const second=readWorkspaceNotifications(db,a,q);assert.equal(second.entries[0].business.fact.quantity,3);assert.notEqual(second.entries[0].id,first.entries[0].id);
 const terminal=createWorkspacePOSTerminal(db,a,{requestId:'terminal',number:'T',name:'Till',warehouse:'MAIN',customer:'WALK',taxInclusive:true,operators:['cashier'],methods:[{method:'CASH',kind:'Cash',account:'1102'}]});
 setWorkspacePOSPrice(db,a,{requestId:'price',terminal:terminal.id,item:'A',date,priceMinor:11500});
 const shift=openWorkspacePOSShift(db,b,{requestId:'shift',terminal:terminal.id,date,openingCashMinor:0});
 const cart=createWorkspacePOSCart(db,b,{requestId:'cart',shift:shift.id,table:null,customer:null,lines:[{item:'A',quantity:'1'}]});
 t.mock.timers.tick(3599999);assert.equal(readWorkspaceNotifications(db,a,q).entries.length,1);
 t.mock.timers.tick(1);const overdue=readWorkspaceNotifications(db,a,q);assert.equal(overdue.entries.length,2);assert.equal(overdue.entries[0].sourceId,cart.id);
 const page=readWorkspaceNotifications(db,a,{...q,limit:1});assert.equal(page.entries.length,1);assert.equal(readWorkspaceNotifications(db,a,{...q,before:page.nextBefore,limit:1}).entries[0].id,second.entries[0].id);
 cancelWorkspacePOSCart(db,a,{requestId:'cancel',cart:cart.id,expectedRevision:1,reason:'Canceled'});assert.equal(readWorkspaceNotifications(db,a,q).entries.length,1);
 const p2=readWorkspaceSettings(db,a).company;saveWorkspaceSettings(db,a,{requestId:'disable',scope:'company',expectedRevision:1,value:{...p2.value,alerts:{...p2.value.alerts,stockLow:false}}});
 assert.equal(readWorkspaceNotifications(db,a,q).entries.length,0);
 const all={...q,includeResolved:true,includeDismissed:true},history=readWorkspaceNotifications(db,a,all);assert.equal(history.entries.length,3);assert.ok(history.entries.every(r=>r.resolved));
 const archive=workspaceExport(db,a),target={...a,tenant:'WS-00000002-0000-4000-8000-000000000000'};assert.equal(archive.data.z_alert.length,6);
 const bad=structuredClone(archive);const evidence=JSON.parse(bad.data.z_alert[0].input);evidence.fact.quantity=0;bad.data.z_alert[0].input=JSON.stringify(evidence);
 assert.throws(()=>restoreWorkspace(db,target,bad),/collaboration archive parity/);assert.equal(workspaceState(db,target).company,null);
 restoreWorkspace(db,target,archive);assert.deepEqual(readWorkspaceNotifications(db,target,all),history);
 }finally{db.close();t.mock.timers.reset();}
});
