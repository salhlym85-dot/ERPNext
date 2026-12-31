import assert from 'node:assert/strict';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {execFileSync,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {build} from 'esbuild';
const here=dirname(fileURLToPath(import.meta.url)),repo=join(here,'../../..'),app=join(repo,'portable/app');
const root=mkdtempSync(join(tmpdir(),'next-workspace-'));let mf;
try{
 execFileSync(process.execPath,[join(app,'build.mjs')],{cwd:repo});
 const script=join(root,'worker.mjs');await build({entryPoints:[join(app,'worker.mjs')],bundle:true,format:'esm',platform:'browser',external:['cloudflare:workers'],outfile:script});
 function start(){return new Miniflare({...convertV4MiniflareOptions({name:'next-workspace-test',modules:true,script:readFileSync(script,'utf8'),compatibilityDate:'2026-12-31',durableObjects:{DEMO:{className:'DemoSession',useSQLite:true},GATE:{className:'DemoGate',useSQLite:true},DIRECTORY:{className:'WorkspaceDirectory',useSQLite:true},WORKSPACE:{className:'OperationalWorkspace',useSQLite:true}},bindings:{NEXT_APP_MODE:'workspace-development-v1'},assets:{directory:join(app,'dist'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}},cf:false}),resourcePersistencePath:join(root,'data')});}
 mf=start();let cookie='';
 const req=async(path,method='GET',payload,customCookie=cookie,origin='https://next-test.local')=>mf.dispatchFetch('https://next-test.local'+path,{method,redirect:'manual',headers:{...(customCookie?{Cookie:customCookie}:{}),...(method==='POST'?{Origin:origin,'Content-Type':'application/json'}:{})},...(payload===undefined?{}:{body:JSON.stringify(payload)})});
 const post=async(path,v,c)=>{const r=await req('/api/'+path,'POST',v,c);assert.equal(r.status,200,await r.clone().text());return r;};
 const data=async(path,v,c)=>await (await post(path,v,c)).json();
 const state=async(c)=>{const r=await req('/api/state','GET',undefined,c);assert.equal(r.status,200,await r.clone().text());return r.json();};
 assert.equal((await req('/api/state')).status,401);assert.equal((await req('/desk')).status,302);assert.equal((await req('/api/register','POST',{login:'owner'},'','https://wrong.invalid')).status,403);
 const reg=await post('register',{login:'owner'});cookie=reg.headers.get('set-cookie').split(';')[0];const account=await reg.json();assert.match(account.key,/^nxk_[a-f0-9]{64}$/);assert.equal(account.session,undefined);
 assert.equal((await state()).company,null);assert.equal((await state()).documents.length,0);assert.match(await (await req('/desk')).text(),/المبيعات/);
 await data('company',{name:'Test company',legalName:'Test Co',vat:'312345678901233',city:'Khobar',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
 await data('party',{code:'C1',kind:'Customer',name:'Customer',vat:'',city:''});await data('party',{code:'S1',kind:'Supplier',name:'Supplier',vat:'',city:''});
 await data('item',{code:'A',name:'Inventory A',stock:true,wholeUnit:true,warehouse:'MAIN'});await data('item',{code:'B',name:'Service B',stock:false,wholeUnit:false,warehouse:''});
 const date='2026-12-31',buy={requestId:'buy-1',kind:'Purchase Invoice',date,party:'S1',lines:[{item:'A',quantity:'10',unitPrice:'40',warehouse:'MAIN'}],discount:'0',included:false};
 const b=await data('invoice',buy);assert.equal(b.result.calculation.totalMinor,46000);
 const sale={requestId:'sale-1',kind:'Sales Invoice',date,party:'C1',lines:[{item:'A',quantity:'2',unitPrice:'60',warehouse:'MAIN'},{item:'B',quantity:'1.5',unitPrice:'20'}],discount:'0',included:false};
 const s=await data('invoice',sale);assert.equal(s.result.calculation.totalMinor,17250);assert.equal((await data('invoice',sale)).result.replayed,true);
 let st=await state();const doc=st.documents.find(d=>d.kind==='Sales Invoice');assert.equal(doc.outstanding,17250);assert.equal(st.stocks[0].qty,8);assert.equal(st.ledger.reduce((n,r)=>n+r.debit-r.credit,0),0);
 assert.equal((await req('/api/invoice','POST',{...sale,requestId:'too-much',lines:[{item:'A',quantity:'999',unitPrice:'60',warehouse:'MAIN'}]})).status,409);
 assert.deepEqual(await state(),st);
 await data('receipt',{requestId:'pay-1',invoice:doc.id,date,amountMinor:5000});
 await data('return',{requestId:'return-1',original:doc.id,date,lines:[{originalLineIndex:0,quantity:'1'}]});
 st=await state();assert.equal(st.documents.length,4);assert.equal(st.stocks[0].qty,9);assert.equal(st.ledger.reduce((n,r)=>n+r.debit-r.credit,0),0);
 const print=await req('/api/print/'+doc.id);assert.equal(print.status,200,await print.clone().text());assert.match(await print.text(),/INTERNAL DOCUMENT/);
 const note=st.documents.find(d=>d.kind==='Sales Return');const np=await req('/api/print/'+note.id);assert.equal(np.status,200,await np.clone().text());
 await data('company',{name:'Renamed company',legalName:'Renamed legal name',vat:'312345678901233',city:'Khobar',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
 await data('party',{code:'C1',kind:'Customer',name:'Renamed customer',vat:'',city:''});
 await data('item',{code:'A',name:'Renamed inventory',stock:true,wholeUnit:true,warehouse:'MAIN'});
 st=await state();
 assert.equal(st.documents.find(d=>d.id===doc.id).party.name,'Customer');
 assert.equal(st.documents.find(d=>d.id===doc.id).lines[0].name,'Inventory A');
 const exp=await (await req('/api/export')).json();assert.equal(exp.payload.data.p_doc.length,4);assert.match(exp.sha256,/^[a-f0-9]{64}$/);
 const reg2=await post('register',{login:'owner2'},'');const other=reg2.headers.get('set-cookie').split(';')[0];assert.equal((await state(other)).documents.length,0);assert.equal((await req('/api/print/'+doc.id,'GET',undefined,other)).status,404);

 // Exact archive restore into a newly registered empty workspace, never overwrite.
 const tamper=structuredClone(exp);tamper.payload.data.p_gl[0].debit+=1;
 tamper.sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(tamper.payload)))),n=>n.toString(16).padStart(2,'0')).join('');
 assert.equal((await req('/api/restore','POST',tamper,other)).status,409);
 assert.equal((await state(other)).company,null);
 const recover=await data('restore',exp,other);assert.equal(recover.result.restored,4);
 let restored=await state(other);assert.equal(restored.documents.length,st.documents.length);assert.deepEqual(restored.ledger,st.ledger);assert.deepEqual(restored.stocks,st.stocks);assert.equal(restored.company.name,'Renamed company');assert.equal(restored.documents.find(d=>d.id===doc.id).party.name,'Customer');assert.equal(restored.documents.find(d=>d.id===doc.id).lines[0].name,'Inventory A');
 assert.equal((await req('/api/restore','POST',exp,other)).status,409);
 assert.equal((await req('/api/restore','POST',exp,cookie)).status,409);
 assert.deepEqual(await state(),st);
 const newDoc=await data('invoice',{...sale,requestId:'recovered-sale',lines:[{item:'A',quantity:'1',unitPrice:'60',warehouse:'MAIN'}]},other);
 assert.equal(newDoc.result.id,'SI-2026-000002');
 assert.equal((await state(other)).stocks[0].qty,8);
 const reexport=await (await req('/api/export','GET',undefined,other)).json();
 const reg3=await post('register',{login:'owner3'},'');const third=reg3.headers.get('set-cookie').split(';')[0];
 assert.equal((await data('restore',reexport,third)).result.restored,5);
 assert.deepEqual((await state(third)).ledger,(await state(other)).ledger);
 assert.equal((await state(third)).stocks[0].qty,8);

 const member=await data('member/create',{login:'salesperson',role:'sales'});const memberLogin=await post('login',{login:'salesperson',key:member.key},'');const m=memberLogin.headers.get('set-cookie').split(';')[0];const ms=await state(m);assert.equal(ms.ledger.length,0);assert.equal(ms.documents.length,2);assert.equal((await req('/api/export','GET',undefined,m)).status,403);assert.equal((await req('/api/restore','POST',exp,m)).status,403);
 assert.equal((await req('/api/company','POST',{name:'tamper'},m)).status,403);
 await data('member/deactivate',{login:'salesperson'});assert.equal((await req('/api/state','GET',undefined,m)).status,401);
 await post('logout',{},cookie);assert.equal((await req('/api/state')).status,401);
 const login=await post('login',{login:'owner',key:account.key},'');cookie=login.headers.get('set-cookie').split(';')[0];assert.deepEqual(await state(),st);
 await mf.dispose();mf=start();assert.deepEqual(await state(),st);assert.equal((await state(other)).documents.length,5);
 if(process.env.NEXT_BROWSER_PROOF==='1'){const url=String(await mf.ready).replace('0.0.0.0','127.0.0.1');const r=await promisify(execFile)('python3',[join(here,'workspace-browser.py'),url],{cwd:repo,maxBuffer:1024*1024,timeout:90000});console.log(r.stdout);}
 console.log('PASS: persistent workspace signup, invoice, return, printing, immutable historical names, encrypted archive restore replay, tamper rejection/empty-only/role/tenant isolation, re-export/recovery, post-recovery sequence, logout and restart');
}finally{await mf?.dispose();rmSync(root,{recursive:true,force:true});}
