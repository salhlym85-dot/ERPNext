import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,workspaceExport,restoreWorkspace,sendWorkspaceMessage,markWorkspaceMessage,readWorkspaceMessages,createWorkspaceNote,reviseWorkspaceNote,readWorkspaceNotes,readWorkspaceNotifications,saveWorkspaceSettings,readWorkspaceSettings,markWorkspaceNotification} from '../app/workspace.mjs';
const a={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},b={...a,login:'staff1',role:'sales'},c={...a,login:'staff2',role:'viewer'};
test('tenant participant-only messages and notification read state; no cross-user note leakage',()=>{
 const db=nodeStore();try{
 initializeWorkspace(db);saveCompany(db,a,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});const hint={login:b.login,tenant:b.tenant,active:true},cmd={requestId:'send',recipient:b.login,parent:null,subject:'طلب',body:'Internal <b>text</b>'};
 assert.throws(()=>sendWorkspaceMessage(db,a,cmd,{...hint,tenant:'WS-00000002-0000-4000-8000-000000000000'}),/Permission/);
 const sent=sendWorkspaceMessage(db,a,cmd,hint);assert.equal(sendWorkspaceMessage(db,a,cmd,hint).replayed,true);
 assert.equal(readWorkspaceMessages(db,b,{includeArchived:false}).unread,1);assert.equal(readWorkspaceMessages(db,c,{includeArchived:false}).messages.length,0);
 assert.equal(readWorkspaceMessages(db,b,{includeArchived:false}).messages[0].body,'Internal <b>text</b>');
 const inbox=readWorkspaceNotifications(db,b,{includeMuted:false,includeDismissed:false});assert.equal(inbox.unread,1);assert.equal(inbox.entries[0].sourceId,sent.id);
 assert.throws(()=>markWorkspaceNotification(db,c,{requestId:'steal',notice:inbox.entries[0].id,state:'Read'}),/Permission/);
 assert.throws(()=>markWorkspaceMessage(db,c,{requestId:'steal',message:sent.id,state:'Read'}),/Permission/);
 markWorkspaceMessage(db,b,{requestId:'read',message:sent.id,state:'Read'});assert.equal(readWorkspaceNotifications(db,b,{includeMuted:false,includeDismissed:false}).unread,0);
 assert.throws(()=>sendWorkspaceMessage(db,c,{...cmd,requestId:'badreply',parent:sent.id,recipient:b.login},hint),/Permission/);
 const reply=sendWorkspaceMessage(db,b,{requestId:'reply',parent:sent.id,recipient:a.login,subject:'Re',body:'Yes'},{login:a.login,tenant:a.tenant,active:true});assert.equal(reply.parent,sent.id);
 const own={requestId:'note',visibility:'Private',referenceType:'Workspace',referenceId:null,title:'My note',body:'Private'};
 const note=createWorkspaceNote(db,b,own);assert.equal(readWorkspaceNotes(db,a,{includeArchived:false}).length,0);assert.equal(readWorkspaceNotes(db,b,{includeArchived:false})[0].title,'My note');
 assert.throws(()=>reviseWorkspaceNote(db,a,{requestId:'edit',note:note.id,expectedRevision:1,title:'Other',body:'No',archived:false}),/Permission/);
 const shared=createWorkspaceNote(db,a,{...own,requestId:'team',visibility:'Team',title:'Team note'});assert.equal(readWorkspaceNotes(db,c,{includeArchived:false})[0].id,shared.id);
 assert.throws(()=>createWorkspaceNote(db,b,{...own,requestId:'no-team',visibility:'Team'}),/Permission/);
 assert.throws(()=>createWorkspaceNote(db,b,{...own,requestId:'fake-ref',referenceType:'Document',referenceId:'SI-FAKE'}),/Permission/);
 reviseWorkspaceNote(db,b,{requestId:'rev',note:note.id,expectedRevision:1,title:'Updated',body:'Private',archived:true});assert.equal(readWorkspaceNotes(db,b,{includeArchived:false}).length,1);
 const prefs=readWorkspaceSettings(db,a).user.value;saveWorkspaceSettings(db,a,{requestId:'mute',scope:'user',expectedRevision:0,value:{...prefs,mutedCategories:['messages']}});
 assert.equal(readWorkspaceNotifications(db,a,{includeMuted:false,includeDismissed:false}).unread,0);assert.equal(readWorkspaceNotifications(db,a,{includeMuted:true,includeDismissed:false}).unread,1);
 const target={...a,tenant:'WS-00000002-0000-4000-8000-000000000000'},archive=workspaceExport(db,a);assert.equal(archive.schemaVersion,31);
 const bad=structuredClone(archive);bad.data.z_notice[0].input='{}';assert.throws(()=>restoreWorkspace(db,target,bad),/collaboration archive parity/);
 assert.equal(restoreWorkspace(db,target,archive).restored,0);
 assert.equal(readWorkspaceMessages(db,{...b,tenant:target.tenant},{includeArchived:false}).messages.length,2);
 assert.equal(readWorkspaceNotifications(db,target,{includeMuted:false,includeDismissed:false}).unread,0);
 }finally{db.close();}
});
