import test from 'node:test';import assert from 'node:assert/strict';
import {WorkspaceReadCache,preservesWorkspaceReadCache} from '../app/workspace-read-cache.mjs';
test('bounded cache isolates identities, revisions, fiscal dates and mutation invalidation',()=>{
 const cache=new WorkspaceReadCache({limit:2,ttl:1000,maxBytes:1000});let seq=1,calls=0;const db={rows:()=>[{seq}]},a={tenant:'x',login:'owner',role:'owner'},t=Date.parse('2027-01-01T10:00:00+03:00'),read=(actor=a,now=t,v={scope:'all'})=>cache.get(db,actor,'/home',v,()=>({n:++calls}),now);
 assert.deepEqual(read(),{n:1});assert.deepEqual(read(),{n:1});assert.deepEqual(read({...a,login:'staff'}),{n:2});assert.deepEqual(read({...a,roleProfile:{branchCodes:['A']}}),{n:3});
 assert.equal(cache.entries.size,2);assert.deepEqual(read(),{n:4});seq++;assert.deepEqual(read(),{n:5});assert.deepEqual(read(a,t+1001),{n:6});cache.clear();assert.deepEqual(read(),{n:7});
 assert.equal(preservesWorkspaceReadCache('/sales-detail'),true);assert.equal(preservesWorkspaceReadCache('/invoice'),false);assert.equal(preservesWorkspaceReadCache('/restore'),false);assert.equal(preservesWorkspaceReadCache('/unknown'),false);
});
