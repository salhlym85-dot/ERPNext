// Differential proof in the actual local Worker runtime; no hosted service.
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
const here=dirname(fileURLToPath(import.meta.url)),repo=join(here,'../../..');
const oracle=JSON.parse(execFileSync('python3',[join(here,'../valuation-oracle.py'),join(repo,'erpnext/stock/valuation.py')],{encoding:'utf8',maxBuffer:4*1024*1024}));
const root=mkdtempSync(join(tmpdir(),'next-native-fifo-'));
let mf;
try{
 const out=join(root,'worker.mjs');
 await build({stdin:{contents:`import {stepFifo} from "../../src/fifo-valuation.mjs";
 export default {async fetch(request){let layers=[];const rows=[];
 for(const e of await request.json()){
  const incoming=e.kind==="receipt"||e.kind==="saleReturn";
  const args=incoming?{quantity:e.qty,receiptRateMinor:e.rate}:e.kind==="purchaseReturn"?{quantity:-e.qty,purchaseReturnRateMinor:e.rate}:{quantity:-e.qty};
  const a=stepFifo(layers,args);layers=a.layers;rows.push({id:e.id,qty:a.balanceQty,value:a.balanceValueMinor,delta:a.valueDiffMinor,layers});
 }
 return Response.json(rows);
 }};`,resolveDir:here,sourcefile:'fifo-proof.mjs'},bundle:true,format:'esm',platform:'browser',outfile:out});
 mf=new Miniflare({...convertV4MiniflareOptions({modules:true,script:readFileSync(out,'utf8'),compatibilityDate:'2026-12-31',cf:false}),resourcePersistencePath:root});
 let movements=0;
 for(const c of oracle){
  const r=await mf.dispatchFetch('http://localhost/verify',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(c.events)});
  assert.equal(r.status,200);const actual=await r.json();assert.deepEqual(actual,c.expected.rows);movements+=actual.length;
 }
 assert.equal(movements,2000);console.log('PASS local workerd: '+oracle.length+' streams, '+movements+' movements, exact layers, quantity and value deltas');
}finally{await mf?.dispose();rmSync(root,{recursive:true,force:true});}
