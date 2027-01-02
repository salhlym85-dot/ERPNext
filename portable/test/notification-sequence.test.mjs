import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeNotifications,emitNotification,markNotification,nextNotificationId} from '../app/notification-engine.mjs';
import {initializeAlerts} from '../app/alert-engine.mjs';
test('immutable notification sequences preserve legacy numbering, replay and independent tenants without counting history',()=>{
 const db=nodeStore();try{
  initializeNotifications(db);initializeAlerts(db);
  const a={tenant:'t1',login:'owner',capabilities:['notice:emit','notice:read']};
  const emit=i=>({recipient:a.login,category:'messages',sourceType:'Message',sourceId:'M-'+i,eventKey:'new',priority:'Info',titleAr:'رسالة',titleEn:'Message'});
  for(let i=0;i<100;i++){const r=emitNotification(db,a,emit(i));assert.equal(r.id,'NT-'+String(i+1).padStart(8,'0'));const state=markNotification(db,a,{requestId:'R-'+i,notice:r.id,state:'Read'});assert.equal(state.id,'NS-'+String(i+1).padStart(8,'0'));}
  assert.equal(nextNotificationId(db,'t1','z_notice'),'NT-00000101');assert.equal(nextNotificationId(db,'t1','z_notice_state'),'NS-00000101');
  assert.equal(nextNotificationId(db,'t2','z_notice'),'NT-00000001');assert.equal(nextNotificationId(db,'t1','z_alert'),'AL-00000001');
  assert.equal(emitNotification(db,a,emit(99)).replayed,true);assert.equal(markNotification(db,a,{requestId:'R-99',notice:'NT-00000100',state:'Read'}).replayed,true);
  assert.throws(()=>markNotification(db,a,{requestId:'R-99',notice:'NT-00000100',state:'Unread'}),/conflict/);
  assert.equal(nextNotificationId(db,'t1','z_notice_state'),'NS-00000101');
  assert.throws(()=>nextNotificationId(db,'t1','constructor'),/Invalid notification sequence/);
  for(const [table,prefix] of [['z_notice','NT-'],['z_notice_state','NS-'],['z_alert','AL-']]){
   const source=id=>({rows:()=>[{id}]});
   assert.equal(nextNotificationId(source(prefix+'00019999'),'t1',table),prefix+'00020000');
   assert.throws(()=>nextNotificationId(source(prefix+'00020000'),'t1',table),/capacity reached/);
   assert.throws(()=>nextNotificationId(source('invalid'),'t1',table),/sequence history/);
  }
 }finally{db.close();}
});
