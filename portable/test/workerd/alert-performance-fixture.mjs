import {OperationalWorkspace as Workspace} from './fixture-worker.mjs';
export {default,WorkspaceDirectory,DemoGate,DemoSession} from './fixture-worker.mjs';
import {durableStore} from '../../src/do-store.mjs';
import {initializeWorkspace,saveCompany,saveItem,issueStockEntry,readWorkspaceNotifications,readWorkspaceSettings,saveWorkspaceSettings} from '../../app/workspace.mjs';
const date='2026-12-31',q={includeMuted:false,includeDismissed:false,limit:1};
export class OperationalWorkspace extends Workspace{
 async fetch(r){
  if(!['https://fixture/alert-init','https://fixture/alert-moves','https://fixture/alert-proof'].includes(r.url))return super.fetch(r);
  const {actor:a,start=0,count=0}=await r.json(),storage=this.ctx.storage,db=durableStore(storage);initializeWorkspace(db);
  const move=(id,item,qty,purpose='Material Receipt')=>issueStockEntry(db,a,{requestId:id,date,purpose,differenceAccount:'5101',memo:'Synthetic stock',lines:[{item,warehouse:'MAIN',quantity:String(qty),...(purpose==='Material Receipt'?{rateMinor:100}:{})}]});
  if(r.url.endsWith('alert-init')){
   saveCompany(db,a,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});
   for(let i=0;i<16;i++)saveItem(db,a,{code:'S'+i,name:'Stock '+i,stock:true,wholeUnit:true,warehouse:'MAIN'});saveItem(db,a,{code:'LOW',name:'Low',stock:true,wholeUnit:true,warehouse:'MAIN'});move('LOW-INITIAL','LOW',2);
   const policy=readWorkspaceSettings(db,a).company;saveWorkspaceSettings(db,a,{requestId:'alerts',scope:'company',expectedRevision:policy.revision,value:{...policy.value,alerts:{stockLow:true,stockThreshold:4,drawerVariance:false,staleDraft:false,staleDraftHours:1}}});return Response.json({ok:true});
  }
  if(r.url.endsWith('alert-moves')){for(let i=start;i<start+count;i++)move('STOCK-'+i,'S'+i%16,1);return Response.json({count});}
  const run=()=>{let rowsRead=0;const meter={...db,rows(sql,...args){const c=storage.sql.exec(sql,...args),rs=c.toArray();rowsRead+=c.rowsRead;return rs;}};const result=readWorkspaceNotifications(meter,a,q);return {rowsRead,result};};
  // Observe initial real event exactly once, then compare warm inbox refresh
  // with the safe fallback versus complete transactional stock projection.
  readWorkspaceNotifications(db,a,q);db.run('UPDATE w_stock_latest_sync SET complete=0 WHERE tenant=?',a.tenant);const before=run();db.run('UPDATE w_stock_latest_sync SET complete=1 WHERE tenant=?',a.tenant);const after=run();
  move('LOW-RESOLVE','LOW',5);const resolved=run().result;move('LOW-REOPEN','LOW',4,'Material Issue');const reopened=run().result;
  return Response.json({before,after,resolved,reopened});
 }
}
