import test from 'node:test';import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueInvoice,workspaceState,workspaceSettingsSource} from '../app/workspace.mjs';
const a={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},b={...a,tenant:'WS-00000002-0000-4000-8000-000000000000'},date='2026-12-31';
test('settings source is independent of operational documents, keeps authorized chart labels and isolates company',()=>{
 const db=nodeStore();try{initializeWorkspace(db);for(const [actor,name] of [[a,'Tenant A'],[b,'Tenant B']])saveCompany(db,actor,{name,legalName:name,vat:'',city:'Khobar',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});saveParty(db,a,{code:'C',kind:'Customer',name:'Private Customer',vat:'',city:''});saveItem(db,a,{code:'S',name:'Service',stock:false,wholeUnit:false,warehouse:''});
 for(let i=0;i<100;i++)issueInvoice(db,a,{requestId:'settings-doc-'+i,date,party:'C',kind:'Sales Invoice',discount:'0',included:false,lines:[{item:'S',quantity:'1',unitPrice:'100'}]});
 const inspect=source=>{let calls=0,rows=0;const meter={...db,rows(sql,...args){calls++;const out=db.rows(sql,...args);rows+=out.length;return out;}};return {value:source(meter,a),calls,rows}};
 const full=inspect(workspaceState),light=inspect(workspaceSettingsSource);assert.equal(full.value.documents.length,100);assert.deepEqual(light.value.company,full.value.company);assert.deepEqual(light.value.chart,full.value.chart);
 for(const key of ['documents','commercial','items','parties','stocks','ledger','journals','reservations','inventoryCounts'])assert.deepEqual(light.value[key],[],key);
 assert.ok(light.calls<=3&&light.rows<full.rows/3,{full:full.rows,light:light.rows});
 assert.equal(workspaceSettingsSource(db,b).company.legal_name,'Tenant B');const staff=workspaceSettingsSource(db,{...a,role:'sales',login:'staff'});assert.deepEqual(staff.chart,[]);assert.doesNotMatch(JSON.stringify(staff),/Private Customer/);
 }finally{db.close();}
});
