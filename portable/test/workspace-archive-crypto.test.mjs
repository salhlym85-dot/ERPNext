import assert from 'node:assert/strict';
import {test} from 'node:test';
import {encryptWorkspaceArchive,decryptWorkspaceArchive,verifyArchivePayload} from '../app/web/archive-crypto.mjs';
const phrase='local-test-recovery-passphrase-only';
const payload={format:'NEXT-workspace-export-v1',schemaVersion:3,tenant:'WS-isolated-synthetic',data:{p_doc:[{id:'SI-2026-000001',result:'عربي 100.00'}]}};
const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(payload)))),v=>v.toString(16).padStart(2,'0')).join('');
const raw=JSON.stringify({sha256,payload});
test('authenticated encrypted archive exact byte recovery, independent salts, wrong passphrase and tamper rejection',async()=>{
 const a=await encryptWorkspaceArchive(raw,phrase),b=await encryptWorkspaceArchive(raw,phrase);
 assert.notEqual(a,b);assert.ok(!a.includes('SI-2026'));assert.equal(await decryptWorkspaceArchive(a,phrase),raw);
 await assert.rejects(decryptWorkspaceArchive(a,'invalid-passphrase-different'),/integrity invalid/);
 const v=JSON.parse(a);v.data=(v.data[0]==='A'?'B':'A')+v.data.slice(1);
 await assert.rejects(decryptWorkspaceArchive(JSON.stringify(v),phrase),/integrity invalid/);
 await assert.rejects(encryptWorkspaceArchive(raw,'short'),/16–256/);
 await assert.rejects(verifyArchivePayload(raw.replace('100.00','999.00')),/integrity mismatch/);
});
