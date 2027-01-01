import test from 'node:test';import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';import {initializeWorkspace,saveCompany,saveParty,workspaceContactSource,workspaceContactsPagedSource,workspaceExport,restoreWorkspace,workspaceContactPagedDetail,workspaceContactHistory,workspacePartyStatement,saveItem,issueInvoice,issueReceipt,issueReturn,issueTrade} from '../app/workspace.mjs';import {contactDirectory,contactDetail} from '../app/contact-query.mjs';import {projectEntitledState} from '../app/entitlement-policy.mjs';import {contactReadIndexReady} from '../app/contact-read-index.mjs';
const a={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},b={...a,tenant:'WS-00000002-0000-4000-8000-000000000000'};
test('large contact directory has exact normalized filters, role totals, nearest page and recovery parity',()=>{
 const db=nodeStore(),target=nodeStore();try{
 initializeWorkspace(db);initializeWorkspace(target);saveCompany(db,a,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
 for(let i=0;i<1000;i++)saveParty(db,a,{code:'P'+String(i).padStart(4,'0'),kind:i%2?'Customer':'Supplier',name:i===101?'ＡＢＣ شركة':i===102?'Élodie':i%2?'أحمد '+i:'Supplier '+i,vat:'',city:'Khobar'});
 const roles=[a,{...a,role:'sales'},{...a,role:'purchasing'},{...a,entitlement:{managed:true,modules:['sales','inventory'],canWrite:true},roleProfile:null}];
 for(const actor of roles)for(const [kind,query,page] of [['All','',1],['All','',99999],['Customer','احمد',1],['Supplier','supplier',99999],['All','abc',1],['All','Élodie',1],['All','١٢٣',1],['All','not-found',1]]){const v={kind,query,page};assert.deepEqual(projectEntitledState(db,actor,workspaceContactsPagedSource(db,actor,v,25)),contactDirectory(projectEntitledState(db,actor,workspaceContactSource(db,actor)),v,25),JSON.stringify([actor.role,v]));}
 const v={kind:'All',query:'',page:1},measure=fn=>{let n=0;const meter={...db,rows(sql,...args){const rs=db.rows(sql,...args);n+=rs.length;return rs}};const t=performance.now(),value=fn(meter);return {n,ms:performance.now()-t,value};};
 const old=measure(d=>contactDirectory(workspaceContactSource(d,a),v)),next=measure(d=>workspaceContactsPagedSource(d,a,v));assert.deepEqual(next.value,old.value);assert.ok(next.n<old.n/10);console.log(JSON.stringify({contacts:1000,sourceRowsBefore:old.n,sourceRowsAfter:next.n,beforeMs:old.ms,afterMs:next.ms}));
 db.run('DELETE FROM w_contact_read WHERE tenant=?',a.tenant);db.run('DELETE FROM w_contact_read_sync WHERE tenant=?',a.tenant);assert.equal(contactReadIndexReady(db,a.tenant,20),false);
 saveParty(db,a,{code:'NEW',kind:'Customer',name:'Recently Created',vat:'',city:''});while(!contactReadIndexReady(db,a.tenant,200)){}
 assert.deepEqual(workspaceContactsPagedSource(db,a,v),contactDirectory(workspaceContactSource(db,a),v));
 const archive=workspaceExport(db,a);assert.ok(!Object.hasOwn(archive.data,'w_contact_read'));restoreWorkspace(target,b,archive);assert.deepEqual(workspaceContactsPagedSource(target,b,v).parties,workspaceContactsPagedSource(db,a,v).parties);
 }finally{db.close();target.close();}
});

test('large contact history pages exact categories, search and last page without hydrating all invoices',()=>{
 const db=nodeStore();try{initializeWorkspace(db);saveCompany(db,a,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});saveParty(db,a,{code:'C',kind:'Customer',name:'Customer',vat:'',city:''});saveItem(db,a,{code:'I',name:'Service',stock:false,wholeUnit:false,warehouse:''});
 const date='2026-12-31',cmd={date,party:'C',discount:'0',included:false,lines:[{item:'I',quantity:'1',unitPrice:'100'}]};
 for(let i=0;i<200;i++)issueInvoice(db,a,{...cmd,requestId:'history-'+i,kind:'Sales Invoice'});
 issueReceipt(db,a,{requestId:'receipt',invoice:'SI-2026-000001',date,amountMinor:500});issueReturn(db,a,{requestId:'return',original:'SI-2026-000002',date,lines:[{originalLineIndex:0,quantity:'1'}]});issueTrade(db,a,{...cmd,requestId:'quote',kind:'Quotation',original:null});
 for(const from of ['2026-01-01','2026-12-31','2027-01-01']){const v={code:'C',kind:'Customer',from,to:'2027-01-01'};assert.deepEqual(workspacePartyStatement(db,a,v),workspacePartyStatement(db,a,v,null,{legacy:true}));}
 for(const category of ['All','Invoices','Payments','Orders','Stock','POS','Other'])for(const query of ['','SI-2026-000001','١٢٣','Payment'])for(const page of [1,99999]){const v={code:'C',kind:'Customer',category,query,page};const expected=contactDetail(workspaceContactSource(db,a,v),v,workspaceContactHistory(db,a,v),a);assert.deepEqual(workspaceContactPagedDetail(db,a,v),expected,JSON.stringify(v));}
 }finally{db.close();}
});
