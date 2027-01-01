import test from 'node:test';import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,saveWorkspacePOSCatalog,workspacePOSViewSource,workspaceExport,restoreWorkspace,workspaceArchiveSchema,workspaceStreamExport} from '../app/workspace.mjs';
import {POSCatalog} from '../app/pos-catalog.mjs';
import {streamSnapshotRange} from '../app/archive-stream-snapshot.mjs';
import {beginStreamRestore,putStreamRestoreChunk,validateStreamRestore,commitStreamRestore} from '../app/archive-stream-stage.mjs';
const a={tenant:'WS-00000000-0000-4000-8000-000000000001',login:'owner',role:'owner'},b={...a,tenant:'WS-00000000-0000-4000-8000-000000000002'},c={...a,tenant:'WS-00000000-0000-4000-8000-000000000003'};
const item=(db,actor,code)=>saveItem(db,actor,{code,name:code,stock:false,wholeUnit:false,warehouse:'',expected:null});
function setup(){const db=nodeStore();initializeWorkspace(db);saveCompany(db,a,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});item(db,a,'MEAL');item(db,a,'DRINK');return db;}
const v={requestId:'cat1',item:'MEAL',expectedRevision:0,category:'المأكولات',barcode:'6291234567890'};
test('POS categories and barcode persist, revise with exact-once and reject duplicate/unauthorized mappings; v63 semantic recovery',()=>{const db=setup();try{
 const original=workspaceExport(db,a);assert.ok(original.schemaVersion<=62);assert.equal(workspaceArchiveSchema(db,62).some(x=>x.table==='ps_catalog_event'),false);
 const first=saveWorkspacePOSCatalog(db,a,v);assert.equal(first.revision,1);assert.equal(saveWorkspacePOSCatalog(db,a,v).replayed,true);
 assert.throws(()=>saveWorkspacePOSCatalog(db,a,{...v,requestId:'dup',item:'DRINK'}),/barcode already used/);
 assert.throws(()=>saveWorkspacePOSCatalog(db,a,{...v,requestId:'wrong',barcode:'DRINK'}),/revision conflict/);
 assert.throws(()=>saveWorkspacePOSCatalog(db,a,{...v,requestId:'wrong2',expectedRevision:1,barcode:'DRINK'}),/conflicts with item code/);
 assert.throws(()=>saveWorkspacePOSCatalog(db,{...a,role:'sales'},v),/Permission denied/);
 assert.throws(()=>item(db,a,v.barcode),/conflicts with POS barcode/);
 const revised=saveWorkspacePOSCatalog(db,a,{...v,requestId:'cat2',expectedRevision:1,category:'الوجبات'});assert.equal(revised.revision,2);
 assert.deepEqual(POSCatalog(db,{...a,capabilities:['pos:operate']}),[{item:'MEAL',category:'الوجبات',barcode:v.barcode,revision:2}]);
 const view=workspacePOSViewSource(db,a,{page:1,mode:'settings'});assert.equal(view.items.find(i=>i.code==='MEAL').category,'الوجبات');
 assert.throws(()=>db.run('DELETE FROM ps_catalog_event WHERE tenant=?',a.tenant),/Immutable POS catalog history/);
 const archive=workspaceExport(db,a);assert.equal(archive.schemaVersion,63);assert.equal(archive.data.ps_catalog_event.length,2);assert.equal(workspaceArchiveSchema(db,63).some(x=>x.table==='ps_catalog_event'),true);
 const changed=structuredClone(archive);changed.data.ps_catalog_event[0].category='Tampered';assert.throws(()=>restoreWorkspace(db,b,changed),/POS catalog archive parity/);assert.equal(db.rows('SELECT COUNT(*) n FROM w_company WHERE tenant=?',b.tenant)[0].n,0);
 restoreWorkspace(db,b,archive);assert.deepEqual(POSCatalog(db,{...b,capabilities:['pos:operate']}),POSCatalog(db,{...a,capabilities:['pos:operate']}));
 restoreWorkspace(db,c,original);assert.deepEqual(POSCatalog(db,{...c,capabilities:['pos:operate']}),[]);
 }finally{db.close();}});
test('retired barcode cannot be reused as a new SKU, may be reassigned as alternate barcode to existing item',()=>{const db=setup();try{
 saveWorkspacePOSCatalog(db,a,v);
 saveWorkspacePOSCatalog(db,a,{...v,requestId:'clear',expectedRevision:1,category:'',barcode:''});
 assert.throws(()=>item(db,a,v.barcode),/conflicts with POS barcode/);
 saveWorkspacePOSCatalog(db,a,{...v,requestId:'assign-drink',item:'DRINK',category:'مشروبات'});
 const archive=workspaceExport(db,a);restoreWorkspace(db,b,archive);
 assert.equal(POSCatalog(db,{...b,capabilities:['pos:operate']}).find(x=>x.item==='DRINK').barcode,v.barcode);
 }finally{db.close();}});

test('streamed v63 archive restores merchandising data through isolated semantic replay',async()=>{const db=setup();try{
 saveWorkspacePOSCatalog(db,a,v);const snapshot=workspaceStreamExport(db,a),job=crypto.randomUUID(),schema=workspaceArchiveSchema(db,63);assert.equal(snapshot.manifest.schemaVersion,63);assert.equal(snapshot.manifest.counts.ps_catalog_event,1);
 beginStreamRestore(db,b,{job,manifest:snapshot.manifest},schema);let offset=0,part=0;while(offset!==null){const r=streamSnapshotRange(db,a,snapshot.id,offset);putStreamRestoreChunk(db,b,{job,part:part++,data:Buffer.from(r.bytes).toString('base64')});offset=r.next;}
 await validateStreamRestore(db,b,job,schema);await commitStreamRestore(db,b,job,schema,restoreWorkspace);assert.deepEqual(POSCatalog(db,{...b,capabilities:['pos:operate']}),POSCatalog(db,{...a,capabilities:['pos:operate']}));
 }finally{db.close();}});
