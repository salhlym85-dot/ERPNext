import assert from 'node:assert/strict';import {join,dirname} from 'node:path';import {fileURLToPath} from 'node:url';import {mkdtempSync,rmSync,readFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {execFileSync,execFile} from 'node:child_process';import {promisify} from 'node:util';import {Miniflare,convertV4MiniflareOptions} from 'miniflare';import {build} from 'esbuild';import {seedOwner} from './fixture-owner.mjs';import {createHash} from 'node:crypto';
import {workspaceArchiveFrames,restoreArchiveFile} from '../../app/web/archive-stream-file.mjs';import {retryArchiveCall} from '../../app/web/archive-stream-client.mjs';
const here=dirname(fileURLToPath(import.meta.url)),repo=join(here,'../../..'),app=join(repo,'portable/app'),root=mkdtempSync(join(tmpdir(),'next-commercial-evidence-'));let mf;
try{
 execFileSync(process.execPath,[join(app,'build.mjs')],{cwd:repo});const script=join(root,'worker.mjs');await build({entryPoints:[join(here,'fixture-worker.mjs')],bundle:true,format:'esm',platform:'browser',external:['cloudflare:workers'],outfile:script});
 mf=new Miniflare({...convertV4MiniflareOptions({name:'next-commercial-evidence',modules:true,script:readFileSync(script,'utf8'),compatibilityDate:'2026-12-31',durableObjects:{DEMO:{className:'DemoSession',useSQLite:true},GATE:{className:'DemoGate',useSQLite:true},DIRECTORY:{className:'WorkspaceDirectory',useSQLite:true},WORKSPACE:{className:'OperationalWorkspace',useSQLite:true}},bindings:{NEXT_APP_MODE:'workspace-development-v1'},assets:{directory:join(app,'dist'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}},cf:false}),resourcePersistencePath:join(root,'data')});
 const base='https://next-evidence.local',cookie=r=>r.headers.get('set-cookie').split(';')[0],o=await seedOwner(mf,'evidenceowner'),owner=cookie(o),key=(await o.json()).key,foreign=cookie(await seedOwner(mf,'evidenceforeign')),recovery=cookie(await seedOwner(mf,'evidencerecover'));
 const req=(p,v,c=owner)=>mf.dispatchFetch(base+'/api/'+p,{method:v===undefined?'GET':'POST',headers:{...(c?{Cookie:c}:{}),...(v===undefined?{}:{Origin:base,'Content-Type':'application/json'})},...(v===undefined?{}:{body:JSON.stringify(v)})});
 const data=async(p,v,c=owner)=>{const r=await req(p,v,c);if(!r.ok){const e=Error(p+' '+r.status+' '+await r.text());e.definitive=r.status<500;throw e;}return r.json();};
 const date=new Date(Date.now()+10800000).toISOString().slice(0,10),year=date.slice(0,4);
 await data('company',{name:'Evidence',legalName:'Evidence Ltd',vat:'',city:'Khobar',openFrom:year+'-01-01',openTo:year+'-12-31',taxRateBps:1500});
 await data('party',{code:'C',kind:'Customer',name:'Synthetic Buyer',vat:'',city:'Khobar'});await data('item',{code:'S',name:'Service',stock:false,wholeUnit:false,warehouse:''});
 const make=async requestId=>(await data('trade',{requestId,kind:'Sales Order',date,party:'C',lines:[{item:'S',quantity:'1',unitPrice:'100'}],discount:'0',included:false,original:null})).result.id;
 const order=await make('api-order'),browserOrder=await make('browser-order');
 // Create actual minimal OOXML/ZIP files, keeping all bytes opaque to app.
 const fixture=JSON.parse(execFileSync('python3',['-c',`
import zipfile,io,json,base64
def z(files):
 b=io.BytesIO()
 with zipfile.ZipFile(b,'w') as f:
  for k,v in files.items():f.writestr(k,v)
 return base64.b64encode(b.getvalue()).decode()
word='<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Customer PO</w:t></w:r></w:p></w:body></w:document>'
root='http://schemas.openxmlformats.org/package/2006/relationships'
office='http://schemas.openxmlformats.org/officeDocument/2006/relationships/'
types='http://schemas.openxmlformats.org/package/2006/content-types'
def pkg(main,mime,content,extra):
 return z({'[Content_Types].xml':f'<Types xmlns="{types}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/{main}" ContentType="{mime}"/></Types>','_rels/.rels':f'<Relationships xmlns="{root}"><Relationship Id="rId1" Type="{office}officeDocument" Target="{main}"/></Relationships>',main:content,**extra})
sheet='<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="PO" sheetId="1" r:id="rId1"/></sheets></workbook>'
print(json.dumps({'PO.docx':pkg('word/document.xml','application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml',word,{}),'PO.xlsx':pkg('xl/workbook.xml','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml',sheet,{'xl/_rels/workbook.xml.rels':f'<Relationships xmlns="{root}"><Relationship Id="rId1" Type="{office}worksheet" Target="worksheets/sheet1.xml"/></Relationships>','xl/worksheets/sheet1.xml':'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Customer PO</t></is></c></row></sheetData></worksheet>'}),'PO.zip':z({'PO.txt':'Customer PO'})}))
 `],{encoding:'utf8'}));
 const files=[...Object.entries(fixture).map(([n,x])=>[n,Buffer.from(x,'base64')]),['PO.pdf',Buffer.from('%PDF-1.4\n% synthetic PO\n%%EOF')],['PO.xyz',Buffer.from([0,1,255,127])],['PO.html',Buffer.from('<script>alert(1)</script>')],['بدون امتداد',Buffer.from('Opaque evidence')],['large-po.bin',Buffer.alloc(5*1024*1024,93)]];
 const uploaded=[];
 for(const [i,[name,bytes]] of files.entries()){
  const v={requestId:'po-'+i,order,name,data:bytes.toString('base64')};const r=await data('commercial-evidence-upload',v);assert.ok(r.result.id.startsWith('CE-'));const id=r.result.id;uploaded.push({id,name,bytes});
  const file=await req('commercial-evidence-download?id='+id);assert.equal(file.status,200);assert.equal(file.headers.get('Content-Type'),'application/octet-stream');assert.match(file.headers.get('Content-Disposition'),/^attachment;/);assert.equal(file.headers.get('X-Content-Type-Options'),'nosniff');assert.match(file.headers.get('Content-Security-Policy'),/sandbox/);assert.equal(file.headers.get('X-Content-SHA256'),createHash('sha256').update(bytes).digest('hex'));assert.deepEqual(Buffer.from(await file.arrayBuffer()),bytes);
 }
 const v={requestId:'same-repeat',order,name:'PO.xyz',data:files[4][1].toString('base64')};
 const repeats=await Promise.all(Array.from({length:100},()=>data('commercial-evidence-upload',v)));assert.equal(new Set(repeats.map(r=>r.result.id)).size,1);assert.ok(repeats.every(r=>r.result.replayed));
 const staffKey=await data('member/create',{login:'evidencepurchasing',role:'purchasing'}),staff=cookie(await req('login',{login:staffKey.login,key:staffKey.key},''));
 for(const c of [foreign,staff,'']){const rejected=await req('commercial-evidence-download?id='+uploaded[0].id,undefined,c);assert.ok([400,401,403,404,409].includes(rejected.status));}
 assert.notEqual((await req('commercial-evidence-upload',{...v,requestId:'denied'},staff)).status,200);
 assert.notEqual((await req('trade-invoice',{requestId:'wrong-order',order:browserOrder,date,evidenceId:uploaded[0].id})).status,200);
 assert.equal((await data('sales-trade-detail',{kind:'Sales Order',id:browserOrder})).commercial[0].linkedInvoice,null);
 const timesheetBytes=files.find(([n])=>n==='PO.xlsx')[1],timesheet=(await data('commercial-evidence-upload',{requestId:'customer-timesheet',order,flow:'service-progress',purpose:'CustomerTimesheet',name:'actual-hours.xlsx',data:timesheetBytes.toString('base64')})).result.id;
 assert.notEqual(timesheet,uploaded.find(r=>r.name==='PO.xlsx').id);
 assert.notEqual((await req('trade-invoice',{requestId:'wrong-purpose',order,date,evidenceId:timesheet})).status,200);
 const sheetResponse=await req('commercial-evidence-download?id='+timesheet);assert.equal(sheetResponse.status,200);assert.deepEqual(Buffer.from(await sheetResponse.arrayBuffer()),timesheetBytes);
 const bill=await data('trade-invoice',{requestId:'bill-api',order,date,evidenceId:uploaded[0].id});assert.equal(bill.result.calculation.totalMinor,11500);assert.equal((await data('sales-detail',{id:bill.result.id})).documents[0].customerPOEvidence.length,files.length);assert.equal((await data('sales-detail',{id:bill.result.id})).documents[0].customerTimesheetEvidence[0].id,timesheet);
 console.log('WORKER PASS: all original file types including 5 MiB, exact SHA and bytes, 100 same-file retries, tenant and role permissions, validated linked invoice');
 if(process.env.NEXT_BROWSER_PROOF==='1'){const run=await promisify(execFile)('python3',[join(here,'commercial-evidence-browser.py'),String(await mf.ready).replace('0.0.0.0','127.0.0.1')],{env:{...process.env,NEXT_EVIDENCE_KEY:key,NEXT_EVIDENCE_ORDER:browserOrder},timeout:100000});console.log(run.stdout);}
 const snapshot=await data('stream-export-begin',{});assert.equal(snapshot.manifest.schemaVersion,80);assert.equal(snapshot.manifest.counts.w_commercial_evidence,files.length+1+(process.env.NEXT_BROWSER_PROOF==='1'?1:0));
 async function* source(){let offset=0;while(offset!==null){const r=await req('stream-export-range',{id:snapshot.id,offset});assert.equal(r.status,200);yield new Uint8Array(await r.arrayBuffer());const next=r.headers.get('X-NEXT-Snapshot-Next');offset=next==='end'?null:Number(next);}}
 const call=(p,v)=>retryArchiveCall((p,v)=>data(p,v,recovery),p,v),pass='synthetic-commercial-evidence-recovery';
 const recovered=await restoreArchiveFile(workspaceArchiveFrames(snapshot.manifest,source(),pass),{pass},{begin:v=>call('stream-restore-begin',v),stage:v=>call('stream-restore-chunk',{job:v.job,part:v.part,data:Buffer.from(v.bytes).toString('base64')}),complete:async v=>{await call('stream-restore-validate',{job:v.job});return call('stream-restore-commit',{job:v.job});},abort:async()=>{}});
 assert.ok(recovered.result);await data('stream-export-abort',{id:snapshot.id});
 for(const r of uploaded){const file=await req('commercial-evidence-download?id='+r.id,undefined,recovery);assert.equal(file.status,200);assert.deepEqual(Buffer.from(await file.arrayBuffer()),r.bytes);}
 assert.equal((await data('sales-detail',{id:bill.result.id},recovery)).documents[0].customerPOEvidence.length,files.length);const sheet=await req('commercial-evidence-download?id='+timesheet,undefined,recovery);assert.equal(sheet.status,200);assert.deepEqual(Buffer.from(await sheet.arrayBuffer()),timesheetBytes);assert.equal((await data('sales-detail',{id:bill.result.id},recovery)).documents[0].customerTimesheetEvidence[0].id,timesheet);
 console.log('WORKER PASS: v80 encrypted stream export and replay, byte-identical evidence from all original files, linked invoice preserved');
}finally{await mf?.dispose();rmSync(root,{recursive:true,force:true});}
