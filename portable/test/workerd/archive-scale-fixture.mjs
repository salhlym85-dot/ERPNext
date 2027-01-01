import {DurableObject} from 'cloudflare:workers';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueInvoice,issueReceipt,issueReturn,createWorkspaceAccount,issueWorkspaceExpense,addWorkspaceExpenseAttachment,workspaceStreamExport,workspaceArchiveSchema,restoreWorkspace} from '../../app/workspace.mjs';
import {beginCapacityImport,endCapacityImport,archiveCapacity} from '../../app/archive-capacity.mjs';
import {streamSnapshotRange,removeStreamSnapshot} from '../../app/archive-stream-snapshot.mjs';
import {beginStreamRestore,putStreamRestoreChunk,inspectStreamRestore,validateStreamRestore,commitStreamRestore,cancelStreamRestore} from '../../app/archive-stream-stage.mjs';
import {durableStore} from '../../src/do-store.mjs';
const actors={source:{tenant:'WS-00000000-0000-4000-8000-000000000001',login:'synthetic',role:'owner'},target:{tenant:'WS-00000000-0000-4000-8000-000000000002',login:'synthetic',role:'owner'}},date='2026-12-31';
const hash=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(v)))),b=>b.toString(16).padStart(2,'0')).join('');
export class ScaleFixture extends DurableObject {
 async fetch(req){const u=new URL(req.url),db=durableStore(this.ctx.storage),a=actors[u.searchParams.get('workspace')];if(!a)return Response.json({error:'fixture scope'},{status:400});
 try{
  initializeWorkspace(db);const v=req.method==='POST'?await req.json():null;
  if(u.pathname==='/seed'){saveCompany(db,a,{name:'Test',legalName:'شركة الاختبار',vat:'',city:'',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});saveParty(db,a,{code:'C',name:'Customer',kind:'Customer',vat:'',city:''});saveParty(db,a,{code:'V',name:'Vendor',kind:'Supplier',vat:'',city:''});saveItem(db,a,{code:'S',name:'Service',stock:false,wholeUnit:false,warehouse:''});saveItem(db,a,{code:'G',name:'Stock',stock:true,wholeUnit:true,warehouse:'MAIN'});issueInvoice(db,a,{requestId:'buy',kind:'Purchase Invoice',date,party:'V',discount:'0',included:false,lines:[{item:'G',warehouse:'MAIN',quantity:'2000',unitPrice:'10'}]});createWorkspaceAccount(db,a,{code:'5201',name:'Office',root:'Expense',control:'ordinary'});const e=issueWorkspaceExpense(db,a,{requestId:'expense',date,payee:'Office',reference:'REF1',memo:'Office',account:'1105',taxTreatment:'gross-no-input-vat',lines:[{account:'5201',amountMinor:2000}]});await addWorkspaceExpenseAttachment(db,a,{requestId:'pdf',kind:'direct',source:e.id,name:'evidence.pdf',mime:'application/pdf',data:btoa('%PDF-1.4\n'+ 'X'.repeat(500000))});return Response.json({ok:true});}
  if(u.pathname==='/seed-batch'){if(a!==actors.source)throw Error('fixture source only');const t=Date.now();beginCapacityImport(db,a);try{for(let i=v.start;i<v.start+v.count;i++)issueInvoice(db,a,{requestId:'sale-'+i,kind:'Sales Invoice',date,party:'C',discount:'0',included:false,lines:[{item:i%5===0?'G':'S',...(i%5===0?{warehouse:'MAIN'}:{}),quantity:'1',unitPrice:'18'}]});}finally{endCapacityImport(db,a);}return Response.json({elapsed:Date.now()-t,capacity:archiveCapacity(db,a)});}
  if(u.pathname==='/finish-seed'){beginCapacityImport(db,a);try{issueReceipt(db,a,{requestId:'receipt',invoice:'SI-2026-000001',date,amountMinor:500});issueReturn(db,a,{requestId:'credit',original:'SI-2026-000002',date,lines:[{originalLineIndex:0,quantity:'1'}]});}finally{endCapacityImport(db,a);}return Response.json({ok:true});}
  if(u.pathname==='/capture'){const t=Date.now(),s=workspaceStreamExport(db,a);return Response.json({...s,elapsed:Date.now()-t});}
  if(u.pathname==='/range'){const r=streamSnapshotRange(db,a,u.searchParams.get('id'),Number(u.searchParams.get('offset')));return new Response(r.bytes,{headers:{'x-next':r.next===null?'end':String(r.next)}});}
  if(u.pathname==='/remove'){removeStreamSnapshot(db,a,v.id);return Response.json({ok:true});}
  if(u.pathname==='/begin')return Response.json(beginStreamRestore(db,a,v,workspaceArchiveSchema(db,v.manifest.schemaVersion)));
  if(u.pathname==='/put')return Response.json(putStreamRestoreChunk(db,a,v));
  if(u.pathname==='/status')return Response.json(inspectStreamRestore(db,a,v.job));
  if(u.pathname==='/validate'){const t=Date.now();return Response.json({...await validateStreamRestore(db,a,v.job,workspaceArchiveSchema(db,v.version)),elapsed:Date.now()-t});}
  if(u.pathname==='/commit'){const t=Date.now();return Response.json({...await commitStreamRestore(db,a,v.job,workspaceArchiveSchema(db,v.version),restoreWorkspace),elapsed:Date.now()-t});}
  if(u.pathname==='/cancel')return Response.json(cancelStreamRestore(db,a,v.job));
  if(u.pathname==='/proof'){const state={};for(const table of ['p_gl','p_ple','p_stock','p_fifo','g_account','g_journal','g_line','e_attachment','w_seq']){const rows=db.rows('SELECT * FROM '+table+' WHERE tenant=?',a.tenant).map(({tenant,...r})=>({...r}));rows.sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));state[table]={count:rows.length,hash:await hash(rows)};}const counts=db.rows('SELECT COUNT(*) docs FROM p_doc WHERE tenant=?',a.tenant)[0];const balance=db.rows('SELECT COALESCE(SUM(debit-credit),0) balance FROM p_gl WHERE tenant=?',a.tenant)[0].balance;const qty=db.rows("SELECT COALESCE(SUM(quantity),0) qty FROM p_stock WHERE tenant=? AND item='G'",a.tenant)[0].qty;return Response.json({state,...counts,balance,qty,company:db.rows('SELECT COUNT(*) n FROM w_company WHERE tenant=?',a.tenant)[0].n,capacity:archiveCapacity(db,a)});}
  return new Response(null,{status:404});
 }catch(e){return Response.json({error:e.message},{status:409});}
 }
}
export default {fetch(req,env){const a=new URL(req.url).searchParams.get('workspace');return env.SCALE.get(env.SCALE.idFromName(a??'invalid')).fetch(req);}};
