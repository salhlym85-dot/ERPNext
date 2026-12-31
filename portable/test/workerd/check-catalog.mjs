import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const reference=JSON.parse(readFileSync(new URL('../native-catalog-reference.json',import.meta.url)));
const manifest=JSON.parse(readFileSync(new URL('../native-catalog-manifest.json',import.meta.url)));
const base="http://127.0.0.1:8796";
async function get(path,status=200){const r=await fetch(base+path);const data=await r.json();assert.equal(r.status,status,JSON.stringify(data));return data}
if(!process.argv.includes('--after-restart')){
 assert.equal((await get("/catalog/begin")).replayed,false);
 await get("/catalog/page",409);
 await get("/catalog/chunk/0");
 await get("/catalog/activate",409);
 for(const c of manifest.chunks.slice(1))assert.equal((await get("/catalog/chunk/"+c.index)).replayed,false);
 assert.equal((await get("/catalog/chunk/0")).replayed,true);
 assert.deepEqual(await get("/catalog/activate"),{version:"native-catalog-v1",count:2501});
}else{
 assert.deepEqual(await get("/catalog/activate"),{version:"native-catalog-v1",count:2501});
 assert.equal((await get("/catalog/chunk/0")).replayed,true);
}
let cursor=null,items=[],pages=0;
do{const path="/catalog/page"+(cursor?"?"+new URLSearchParams({after:cursor.after,version:cursor.version}):"");const p=await get(path);assert.equal(p.total,2501);items.push(...p.items);cursor=p.cursor;pages++;}while(cursor);
assert.deepEqual(items,reference.items);assert.equal(pages,51);
console.log(JSON.stringify({state:"PASS",items:items.length,pages,restart:process.argv.includes('--after-restart')}));
