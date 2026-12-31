import assert from 'node:assert/strict';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {execFile,execFileSync} from 'node:child_process';
import {promisify} from 'node:util';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {build} from 'esbuild';
const here=dirname(fileURLToPath(import.meta.url)),repo=join(here,'../../..'),preview=join(repo,'portable/preview');
const root=mkdtempSync(join(tmpdir(),'next-preview-'));
let mf;
try{
 execFileSync(process.execPath,[join(preview,'build.mjs')],{cwd:repo});
 const script=join(root,'worker.mjs');await build({entryPoints:[join(preview,'worker.mjs')],bundle:true,format:'esm',platform:'browser',external:['cloudflare:workers'],outfile:script});
 function start(){return new Miniflare({...convertV4MiniflareOptions({name:'next-test-preview',modules:true,script:readFileSync(script,'utf8'),compatibilityDate:'2026-12-31',durableObjects:{DEMO:{className:'DemoSession',useSQLite:true},GATE:{className:'DemoGate',useSQLite:true}},bindings:{NEXT_TEST_MODE:'synthetic-branch-preview-v1'},assets:{directory:join(preview,'dist'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}},cf:false}),resourcePersistencePath:join(root,'data')});}
 mf=start();let cookie='';
 const request=async(path,method='GET',payload,customCookie=cookie,origin='https://next-test.local')=>mf.dispatchFetch('https://next-test.local'+path,{method,redirect:'manual',headers:{...(customCookie?{Cookie:customCookie}:{}),...(method==='POST'?{Origin:origin,'Content-Type':'application/json'}:{})},...(payload===undefined?{}:{body:JSON.stringify(payload)})});
 const login=await request('/login');assert.equal(login.status,200,await login.clone().text());assert.match(await login.text(),/دخول البيئة التجريبية/);
 assert.equal((await request('/desk')).status,302);assert.equal((await request('/desk.html')).status,404);assert.equal((await request('/api/state')).status,401);
 const version=await (await request('/api/version')).json();assert.equal(version.production,false);
 const css=await request('/assets/erpnext/css/next_login.css');assert.match(await css.text(),/clip-path:polygon/);
 assert.equal((await request('/api/session','POST',{},'','https://outside.invalid')).status,403);
 const session=await request('/api/session','POST',{});assert.equal(session.status,200);cookie=session.headers.get('set-cookie').split(';')[0];assert.match(cookie,/^__Host-next-preview=[a-f0-9]{64}$/);
 const desk=await request('/desk');assert.equal(desk.status,200);assert.match(await desk.text(),/فاتورة|المبيعات/);
 assert.equal((await (await request('/api/state')).json()).documents.length,0);
 const seed=await request('/api/seed','POST',{});assert.equal(seed.status,200,await seed.clone().text());const seeded=await seed.json();assert.equal(seeded.documents.length,7);assert.equal(seeded.stocks.length,3);
 const buy={id:'test-buy',kind:'Purchase Invoice',lines:[{item:'STOCK-A',quantity:'3',unitPrice:'70',warehouse:'Stores'},{item:'SERVICE',quantity:'1.5',unitPrice:'20'}],discount:'0',included:false};
 const posted=await request('/api/invoice','POST',buy);assert.equal(posted.status,200,await posted.clone().text());assert.equal((await posted.json()).result.calculation.totalMinor,27600);
 const sale={id:'test-sale',kind:'Sales Invoice',lines:[{item:'STOCK-A',quantity:'1',unitPrice:'100',warehouse:'Stores'},{item:'SERVICE',quantity:'1.25',unitPrice:'40'}],discount:'0',included:false};
 const s=await request('/api/invoice','POST',sale);assert.equal(s.status,200,await s.clone().text());assert.equal((await s.json()).result.calculation.totalMinor,17250);
 const repeat=await request('/api/invoice','POST',sale);assert.equal((await repeat.json()).result.replayed,true);
 assert.equal((await request('/api/invoice','POST',{...sale,id:'excess-qty',lines:[{item:'STOCK-A',quantity:'999',unitPrice:'100',warehouse:'Stores'}]})).status,409);
 const p=await request('/api/payment','POST',{id:'test-pay',invoice:sale.id,amountMinor:5000});assert.equal(p.status,200,await p.clone().text());
 const st=await (await request('/api/state')).json();assert.equal(st.documents.length,10);assert.equal(st.documents.find(d=>d.id===sale.id).outstanding,12250);assert.equal(st.ledger.reduce((n,r)=>n+r.debit-r.credit,0),0);
 assert.equal(st.stocks.find(x=>x.item==='STOCK-A'&&x.warehouse==='Stores').qty,2);
 const print=await request('/api/print/'+sale.id);assert.equal(print.status,200);assert.match(await print.text(),/TEST PREVIEW — NOT A TAX INVOICE/);
 const incl=await request('/api/print/ACC-PINV-2026-00001');assert.equal(incl.status,200,await incl.clone().text());assert.match(await incl.text(),/Subtotal incl\. VAT/);
 const session2=await request('/api/session','POST',{},'');const other=session2.headers.get('set-cookie').split(';')[0];assert.notEqual(other,cookie);
 assert.equal((await (await request('/api/state','GET',undefined,other)).json()).documents.length,0);
 assert.equal((await request('/api/print/'+sale.id,'GET',undefined,other)).status,404);
 assert.equal((await request('/api/state','GET',undefined,'__Host-next-preview='+ 'a'.repeat(64))).status,401);
 await mf.dispose();mf=start();const after=await (await request('/api/state')).json();assert.deepEqual(after,st);
 // Real browser UX on the same Workerd instance, separate session.
 if(process.env.NEXT_BROWSER_PROOF==='1'){
  const url=String(await mf.ready).replace('0.0.0.0','127.0.0.1');
  const r=await promisify(execFile)('python3',[join(here,'preview-browser.py'),url],{cwd:repo,maxBuffer:1024*1024,timeout:90000});console.log(r.stdout);
 }
 console.log('PASS: branch preview auth boundary, real posting/stock/GL/receipt, authoritative print, session isolation, restart');
}finally{await mf?.dispose();rmSync(root,{recursive:true,force:true});}
