import {uploadRecoveryArchive} from '../../app/web/restore-client.mjs';import {encryptWorkspaceArchive,decryptWorkspaceArchive} from '../../app/web/archive-crypto.mjs';
import assert from 'node:assert/strict';import {join,dirname} from 'node:path';import {fileURLToPath} from 'node:url';import {mkdtempSync,rmSync,readFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {execFileSync,execFile} from 'node:child_process';import {promisify} from 'node:util';import {Miniflare,convertV4MiniflareOptions} from 'miniflare';import {build} from 'esbuild';import {seedOwner} from './fixture-owner.mjs';
const here=dirname(fileURLToPath(import.meta.url)),repo=join(here,'../../..'),app=join(repo,'portable/app'),root=mkdtempSync(join(tmpdir(),'next-expense-lifecycle-'));let mf;
try{execFileSync(process.execPath,[join(app,'build.mjs')],{cwd:repo});const script=join(root,'worker.mjs');await build({entryPoints:[join(here,'fixture-worker.mjs')],bundle:true,format:'esm',platform:'browser',external:['cloudflare:workers'],outfile:script});mf=new Miniflare({...convertV4MiniflareOptions({name:'next-expense-lifecycle-test',modules:true,script:readFileSync(script,'utf8'),compatibilityDate:'2026-12-31',durableObjects:{DEMO:{className:'DemoSession',useSQLite:true},GATE:{className:'DemoGate',useSQLite:true},DIRECTORY:{className:'WorkspaceDirectory',useSQLite:true},WORKSPACE:{className:'OperationalWorkspace',useSQLite:true}},bindings:{NEXT_APP_MODE:'workspace-development-v1'},assets:{directory:join(app,'dist'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}},cf:false}),resourcePersistencePath:join(root,'data')});
const base='https://next-expenses.local',cookie=r=>r.headers.get('set-cookie').split(';')[0],account=await seedOwner(mf,'expenseowner'),owner=cookie(account),key=(await account.json()).key,foreign=cookie(await seedOwner(mf,'expenseforeign'));const req=(p,v,c=owner)=>mf.dispatchFetch(base+'/api/'+p,{method:v===undefined?'GET':'POST',headers:{...(c?{Cookie:c}:{}),...(v===undefined?{}:{Origin:base,'Content-Type':'application/json'})},...(v===undefined?{}:{body:JSON.stringify(v)})});const data=async(p,v,c=owner)=>{const r=await req(p,v,c);assert.equal(r.status,200,await r.clone().text());return r.json();};const year=String(new Date(Date.now()+10800000).getUTCFullYear()-1),from=year+'-01-01',to=year+'-12-31';

await data('company',{name:'Expenses',legalName:'شركة اختبار المصروفات',vat:'',city:'Khobar',openFrom:from,openTo:to,taxRateBps:1500});
for(const [code,name,root] of [['5201','Rent','Expense'],['5202','Insurance','Expense'],['2204','Accrued expense','Liability'],['1401','Prepaid asset','Asset']])await data('account',{code,name,root,control:'ordinary'});
if(process.env.NEXT_BROWSER_PROOF==='1'){const r=await promisify(execFile)('python3',[join(here,'expense-lifecycle-browser.py'),String(await mf.ready).replace('0.0.0.0','127.0.0.1')],{env:{...process.env,NEXT_EXPENSE_KEY:key,NEXT_EXPENSE_YEAR:year},timeout:90000});console.log(r.stdout);}
const cmd={requestId:'concurrent-accrual',date:year+'-02-01',payee:'Vendor',reference:'CONCURRENCE',memo:'Cost',category:'Operating',taxTreatment:'gross-no-input-vat',mode:'Accrued',account:'2204',lines:[{account:'5201',amountMinor:1000}]};
const created=await data('expense',cmd),expense=created.result.id,pay={requestId:'same-pay',expense,kind:'Pay',date:year+'-02-01',reason:'Settlement',account:'1105',amountMinor:100};
const same=await Promise.all(Array.from({length:100},()=>data('expense-lifecycle',pay)));assert.equal(new Set(same.map(x=>x.result.id)).size,1);assert.equal(same.filter(x=>!x.result.replayed).length,1);
const attempts=await Promise.all(Array.from({length:20},(_,i)=>req('expense-lifecycle',{...pay,requestId:'pay-'+i})));assert.equal(attempts.filter(r=>r.status===200).length,9);
const record=await data('expense-detail',{kind:'direct',id:expense});assert.equal(record.lifecycle.remainingMinor,0);assert.equal(record.lifecycle.events.length,10);
assert.equal((await req('expense-lifecycle',{...pay,requestId:'foreign'},foreign)).status!==200,true);
const staffKey=await data('member/create',{login:'expense-lifecycle-staff',role:'sales'}),staff=cookie(await req('login',{login:staffKey.login,key:staffKey.key},''));assert.equal((await req('expense-lifecycle',{...pay,requestId:'forged'},staff)).status,403);
const documents=await data('documents-view',{family:'expenses',query:'CONCURRENCE',from,to,page:1});assert.ok(documents.documentRegister.rows.some(r=>r.id===expense));
const archive=await data('export',undefined);assert.equal(archive.payload.schemaVersion,82);
const encrypted=await encryptWorkspaceArchive(JSON.stringify(archive),'synthetic-test-passphrase-123'),decoded=await decryptWorkspaceArchive(encrypted,'synthetic-test-passphrase-123');const recovered=await uploadRecoveryArchive(decoded,(p,v)=>data(p,v,foreign));assert.ok(recovered.result);
const after=await data('expense-detail',{kind:'direct',id:expense},foreign);assert.deepEqual(after.lifecycle,record.lifecycle);
// Added real owner-configured expense types, source controls and v85 recovery.
const category={requestId:'type-config',account:'5201',expectedRevision:0,category:'Operating',enabled:true};
assert.equal((await data('expense-type-save',category)).result.replayed,false);
assert.equal((await data('expense-type-save',category)).result.replayed,true);
assert.equal((await req('expense-type-save',{...category,requestId:'stale'},owner)).status===200,false);
assert.equal((await req('expense-type-save',{...category,requestId:'staff-type'},staff)).status,403);
assert.equal((await req('expense-view',{tab:'costs',from,to})).status,403);
assert.equal((await req('expense',{...cmd,requestId:'wrong-category',reference:'WRONG-TYPE',category:'Government'})).status===200,false);
assert.equal((await req('expense',{...cmd,requestId:'forbidden-cost',reference:'WRONG-COST',lines:[{account:'5101',amountMinor:1000}]})).status===200,false);
const types=(await data('expense-view',{tab:'types',from,to})).expenses.types;assert.equal(types.find(x=>x.code==='5201').category,'Operating');assert.ok(!types.some(x=>x.code==='5101'));
const report=(await data('reports-view',{}));assert.ok(report.reportDirectory.items.some(x=>x.id==='employee-costs'));
const archive85=await data('export',undefined);assert.equal(archive85.payload.schemaVersion,85);
const foreign85=cookie(await seedOwner(mf,'expenseforeign85'));const encrypted85=await encryptWorkspaceArchive(JSON.stringify(archive85),'synthetic-test-passphrase-123'),decoded85=await decryptWorkspaceArchive(encrypted85,'synthetic-test-passphrase-123');assert.ok((await uploadRecoveryArchive(decoded85,(p,v)=>data(p,v,foreign85))).result);
assert.equal((await data('expense-view',{tab:'types',from,to},foreign85)).expenses.types.find(x=>x.code==='5201').category,'Operating');
console.log('PASS: real v85 expense type policy, idempotency, stale revision, unauthorized change, costs only in reports, encrypted restore');
console.log('PASS: protected accrued lifecycle, 100 retries exactly once, 20 competing settlements without overpayment, v82 encrypted recovery parity');
}finally{await mf?.dispose();rmSync(root,{recursive:true,force:true});}
