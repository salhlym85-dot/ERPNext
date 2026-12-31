import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const base="http://127.0.0.1:8796";
const response=await fetch(base+"/read-proof");
assert.equal(response.status,200);
assert.deepEqual(await response.json(),{state:"PASS",reports:4,documents:3});
const folder=new URL('../print-fixtures/',import.meta.url);
const rows=JSON.parse(readFileSync(new URL('manifest-verified.json',folder)));
for(const entry of rows){
 const r=await fetch(base+"/print-proof/"+entry.file.replace(/\.pdf$/,""));
 assert.equal(r.status,200);assert.equal(r.headers.get("content-type"),"application/pdf");
 const data=Buffer.from(await r.arrayBuffer());
 assert.equal(createHash("sha256").update(data).digest("hex"),entry.sha256);
 assert.deepEqual(data,readFileSync(new URL(entry.file,folder)));
}
console.log(JSON.stringify({state:"PASS",reports:4,documents:3,nativePDFByteParity:3}));
