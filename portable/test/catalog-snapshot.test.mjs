import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {nodeStore} from '../src/node-store.mjs';
import {initializeCatalog,manifestFor,beginCatalog,appendCatalogChunk,activateCatalog,catalogPage} from '../src/catalog-snapshot.mjs';
const reference=JSON.parse(readFileSync(new URL('./native-catalog-reference.json',import.meta.url)));
const items=reference.items,tenant=reference.tenant;
const db=nodeStore();initializeCatalog(db);
const manifest=await manifestFor(items,100);
test('staging is invisible, premature activation prohibited, altered chunk refused',async()=>{
 beginCatalog(db,tenant,'v1',manifest);
 assert.throws(()=>catalogPage(db,tenant),/No active/);
 await appendCatalogChunk(db,tenant,'v1',0,manifest.chunks[0].items);
 assert.throws(()=>activateCatalog(db,tenant,'v1'),/incomplete/);
 const bad=structuredClone(manifest.chunks[1].items);bad[0].label+=' altered';
 await assert.rejects(appendCatalogChunk(db,tenant,'v1',1,bad),/integrity/);
 assert.deepEqual(await appendCatalogChunk(db,tenant,'v1',0,manifest.chunks[0].items),{replayed:true});
});
test('2,501 actual native items exactly imported and paged using keyset',async()=>{
 for(const c of manifest.chunks.slice(1))await appendCatalogChunk(db,tenant,'v1',c.index,c.items);
 assert.deepEqual(activateCatalog(db,tenant,'v1'),{version:'v1',count:2501});
 let cursor=null,actual=[],pages=0;
 do{const page=catalogPage(db,tenant,{cursor,limit:50});assert.equal(page.total,2501);actual.push(...page.items);cursor=page.cursor;pages++;}while(cursor);
 assert.equal(pages,51);assert.deepEqual(actual,items);
 assert.throws(()=>catalogPage(db,'other-tenant'),/No active/);
 assert.throws(()=>catalogPage(db,tenant,{limit:101}),/limit/);
});
test('new version activates atomically; old cursor rejected; previous rows retained',async()=>{
 const old=catalogPage(db,tenant,{limit:1}).cursor;
 const m=await manifestFor(items.slice(0,2),1);
 beginCatalog(db,tenant,'v2',m);
 assert.equal(catalogPage(db,tenant).version,'v1');
 await appendCatalogChunk(db,tenant,'v2',0,m.chunks[0].items);
 assert.throws(()=>activateCatalog(db,tenant,'v2'),/incomplete/);
 await appendCatalogChunk(db,tenant,'v2',1,m.chunks[1].items);
 activateCatalog(db,tenant,'v2');assert.equal(catalogPage(db,tenant).version,'v2');
 assert.throws(()=>catalogPage(db,tenant,{cursor:old}),/Stale/);
 assert.equal(db.rows("SELECT COUNT(*) AS n FROM catalog_item WHERE tenant=? AND version='v1'",tenant)[0].n,2501);
});
test('sealed records and invalid direct activation are prohibited',()=>{
 assert.throws(()=>db.run("DELETE FROM catalog_item WHERE tenant=? AND version='v1'",tenant));
 assert.throws(()=>db.run("INSERT INTO catalog_item VALUES(?,?,?,?,?,0)",tenant,'v1','new','new','new'));
 assert.throws(()=>db.run("INSERT OR REPLACE INTO catalog_snapshot VALUES(?,?,?,1,0)",tenant,'v1','{}'));
 assert.throws(()=>db.run("UPDATE catalog_active SET version='missing' WHERE tenant=?",tenant));
});
test('duplicate across chunks rolls back receipt and partial data',async()=>{
 const input=[items[0],items[1],items[2],items[0]];
 const m=await manifestFor(input,2);
 beginCatalog(db,tenant,'bad',m);
 await appendCatalogChunk(db,tenant,'bad',0,m.chunks[0].items);
 await assert.rejects(appendCatalogChunk(db,tenant,'bad',1,m.chunks[1].items));
 assert.equal(db.rows("SELECT COUNT(*) AS n FROM catalog_item WHERE tenant=? AND version='bad'",tenant)[0].n,2);
 assert.equal(db.rows("SELECT COUNT(*) AS n FROM catalog_chunk WHERE tenant=? AND version='bad'",tenant)[0].n,1);
 assert.throws(()=>activateCatalog(db,tenant,'bad'),/incomplete/);
});
