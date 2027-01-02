import assert from 'node:assert/strict';import {join,dirname} from 'node:path';import {fileURLToPath} from 'node:url';import {mkdtempSync,rmSync,readFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {execFileSync} from 'node:child_process';import {Miniflare,convertV4MiniflareOptions} from 'miniflare';import {build} from 'esbuild';
import {BUSINESS_ACTIVITIES} from '../../app/web/business-activity.mjs';import {blankSalesActivity} from '../../app/web/sales-activity.mjs';
const here=dirname(fileURLToPath(import.meta.url)),repo=join(here,'../../..'),app=join(repo,'portable/app'),root=mkdtempSync(join(tmpdir(),'next-activity-'));let mf;
try{
 execFileSync(process.execPath,[join(app,'build.mjs')],{cwd:repo});const script=join(root,'worker.mjs');
 await build({entryPoints:[join(app,'worker.mjs')],bundle:true,format:'esm',platform:'browser',external:['cloudflare:workers'],outfile:script});
 const key='d'.repeat(64),base='https://next-activity.local';
 mf=new Miniflare(convertV4MiniflareOptions({name:'next-activity',https:true,modules:true,script:readFileSync(script,'utf8'),compatibilityDate:'2026-12-31',durableObjects:{DEMO:{className:'DemoSession',useSQLite:true},GATE:{className:'DemoGate',useSQLite:true},DIRECTORY:{className:'WorkspaceDirectory',useSQLite:true},WORKSPACE:{className:'OperationalWorkspace',useSQLite:true}},bindings:{NEXT_APP_MODE:'workspace-development-v1',NEXT_DEVELOPER_KEY:key},assets:{directory:join(app,'dist'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}},cf:false}));
 const req=(p,v,c='')=>mf.dispatchFetch(base+'/api/'+p,{method:v===undefined?'GET':'POST',headers:{...(c?{Cookie:c}:{}),...(v===undefined?{}:{Origin:base,'Content-Type':'application/json'})},...(v===undefined?{}:{body:JSON.stringify(v)})});
 const data=async(p,v,c)=>{const r=await req(p,v,c);assert.equal(r.status,200,p+': '+await r.clone().text());return r.json();};
 const cookie=r=>r.headers.get('set-cookie').split(';')[0],roster={query:'',status:'All',plan:'',page:1,planQuery:'',planPage:1};
 assert.equal((await mf.dispatchFetch(base+'/business-activity.mjs')).status,200);
 const dc=cookie(await req('developer/login',{key})),day=new Date(Date.now()+10800000).toISOString().slice(0,10),year=day.slice(0,4);
 const activity=(tenant,expectedRevision,name,c=dc)=>req('platform/activity',{requestId:crypto.randomUUID(),tenant,expectedRevision,activity:name,reason:'Check'},c);
 // The developer's lab: every activity in turn, without touching a customer.
 const lab=dc+'; '+cookie(await req('platform/private-lab',{},dc));const list=(kind,c)=>data('sales-trade-list',{kind,query:'',from:'',to:'',page:1,activity:'All'},c);
 const samples=(await list('Quotation',lab)).tradePage.total;assert.ok(samples>0);let revision=0;
 const routes={EquipmentRental:['sales-trade-list','rental-view'],MaterialSupply:['sales-trade-list'],Services:['sales-trade-list'],Projects:['sales-trade-list','project-view'],Restaurant:['pos-screen'],Grocery:['pos-screen'],Laundry:['pos-screen'],Retail:['pos-screen']};
 const query={'sales-trade-list':{kind:'Quotation',query:'',from:'',to:'',page:1},'rental-view':{tab:'units',status:'All',query:'',from:year+'-01-01',to:year+'-12-31',page:1},'project-view':{tab:'projects',status:'All',query:'',from:year+'-01-01',to:year+'-12-31',page:1},'pos-screen':{page:1,query:'',terminal:'',from:'',to:'',mode:'till'}};
 for(const name of Object.keys(BUSINESS_ACTIVITIES)){
  assert.equal((await activity('private-lab',revision++,name)).status,200,name);const home=await data('home',{launcher:true},lab);assert.equal(home.entitlement.activity,name);assert.equal(home.entitlement.status,'PrivateLab');
  for(const [path,v] of Object.entries(query)){const status=(await req(path,v,lab)).status;routes[name].includes(path)?assert.notEqual(status,403,name+' '+path):assert.equal(status,403,name+' '+path);}
  if(BUSINESS_ACTIVITIES[name].sales){assert.equal((await list('Quotation',lab)).tradePage.total,0,'unclassified samples are outside '+name);assert.equal((await req('invoice',{requestId:'x',kind:'Sales Invoice',date:day,party:'X',lines:[{item:'X',quantity:'1',unitPrice:'1'}],discount:'0',included:false},lab)).status,409);}
 }
 assert.equal((await activity('private-lab',revision,'All')).status,200);assert.equal((await list('Quotation',lab)).tradePage.total,samples,'nothing was lost');
 // A customer: the owner sees only what the platform set, at once.
 const owner=await data('platform/owner',{login:'serviceco'},dc);
 await data('platform/plan',{requestId:'plan',code:'FULL',expectedRevision:0,nameAr:'كاملة',nameEn:'Full',modules:['sales','purchasing','pos','rental','projects','accounting'],maxUsers:2,maxBranches:1,annualPriceMinor:0,enabled:true},dc);
 assert.equal((await activity(owner.tenant,0,'Services')).status,200);assert.equal((await activity(owner.tenant,0,'Retail')).status,409,'stale revision');
 await data('platform/subscription',{requestId:'sub',tenant:owner.tenant,expectedRevision:0,plan:'FULL',planRevision:1,starts:day,ends:day,status:'Active',reason:'Check'},dc);
 const oc=cookie(await req('login',{login:owner.login,key:owner.key}));
 for(const c of [oc,'']){assert.ok([401,403].includes((await activity(owner.tenant,1,'Retail',c)).status));}
 await data('company',{name:'Service Co',legalName:'Service Co',vat:'',city:'Khobar',openFrom:year+'-01-01',openTo:year+'-12-31',taxRateBps:1500},oc);
 await data('party',{code:'C',kind:'Customer',name:'Customer',vat:'',city:''},oc);await data('item',{code:'S',name:'Service',stock:false,wholeUnit:false,warehouse:''},oc);
 const quote={kind:'Quotation',requestId:'q1',date:day,party:'C',discount:'0',included:false,original:null,activity:{...blankSalesActivity('Services'),scope:'Scope'},lines:[{item:'S',quantity:'1',unitPrice:'100'}]};
 const q=(await data('trade',quote,oc)).result;assert.equal((await req('trade',{...quote,requestId:'q2',activity:blankSalesActivity('MaterialSupply')},oc)).status,409);assert.equal((await list('Quotation',oc)).tradePage.total,1);
 assert.equal((await req('pos-screen',query['pos-screen'],oc)).status,403);
 // An order saves a draft; the draft is listed, refused to others and posted once.
 const so=(await data('trade',{...quote,kind:'Sales Order',requestId:'o1',original:q.id},oc)).result,command={order:so.id,date:day,reference:'Done',lines:[{lineIndex:0,netMinor:10000}]},draft={requestId:'d1',action:'Save',draft:null,expectedRevision:0,path:'service-progress',command},bills=()=>data('sales-list',{kind:'Sales Invoice',status:'All',query:'',from:'',to:'',page:1},oc);
 assert.match((await (await req('invoice-draft',{...draft,requestId:'d3',path:'purchase-progress'},oc)).json()).error,/Permission/);
 const made=(await data('invoice-draft',draft,oc)).result;assert.equal(made.draft,'DRAFT-000001');let register=await bills();assert.equal(register.salesPage.total,0);assert.deepEqual(register.invoiceDrafts.map(d=>[d.id,d.totalMinor]),[[made.draft,11500]]);
 assert.equal((await req('invoice-draft',{...draft,requestId:'d2'},oc)).status,409);
 assert.equal((await data('sales-detail',{id:made.draft},oc)).documents[0].status,'Draft');const post={requestId:'p1',action:'Post',draft:made.draft,expectedRevision:1},posted=(await data('invoice-draft',post,oc)).result;assert.equal((await data('invoice-draft',post,oc)).result.invoice,posted.invoice);
 register=await bills();assert.deepEqual([register.invoiceDrafts.length,register.salesPage.rows[0].id,register.salesPage.rows[0].netMinor],[0,posted.invoice,10000]);assert.equal((await data('purchase-delivery',{activity:'All',stage:'All',query:'',page:1},oc)).deliveryPage.total,0);
 // A change applies to the open session; the earlier documents stay readable.
 assert.equal((await activity(owner.tenant,1,'MaterialSupply')).status,200);const after=await list('Quotation',oc);assert.equal(after.tradePage.total,0);assert.equal(after.otherActivityDocuments,true);
 const other=await data('sales-trade-list',{kind:'Quotation',query:'',from:'',to:'',page:1,activity:'Other'},oc);assert.deepEqual(other.tradePage.rows.map(r=>r.id),[q.id]);
 const view=await data('platform/management',roster,dc);assert.equal(view.tenants.rows[0].activity,'MaterialSupply');assert.equal(view.lab.activity,null);assert.equal(view.tenants.count,1);
 console.log('PASS: platform-only activity, eight isolated lab activities, owner session follows it at once, stale and foreign writes refused, earlier documents kept');
}finally{await mf?.dispose();rmSync(root,{recursive:true,force:true});}
