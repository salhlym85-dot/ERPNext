import {OperationalWorkspace as Workspace} from './fixture-worker.mjs';
export {default,WorkspaceDirectory,DemoGate,DemoSession} from './fixture-worker.mjs';
import {durableStore} from '../../src/do-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,createWorkspacePOSTerminal,openWorkspacePOSShift,closeWorkspacePOSShift,readWorkspaceNotifications,readWorkspaceSettings,saveWorkspaceSettings} from '../../app/workspace.mjs';
const date='2026-12-31',q={includeMuted:false,includeDismissed:false,limit:1};
export class OperationalWorkspace extends Workspace{
 async fetch(r){
  if(!['https://fixture/variance-init','https://fixture/variance-shifts','https://fixture/variance-proof'].includes(r.url))return super.fetch(r);
  const {actor:a,start=0,count=0}=await r.json(),storage=this.ctx.storage,db=durableStore(storage);initializeWorkspace(db);
  const cashier={...a,role:'sales',login:'cashier'};
  if(r.url.endsWith('variance-init')){
   saveCompany(db,a,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});
   saveParty(db,a,{code:'WALK',kind:'Customer',name:'Walk in',vat:'',city:''});
   createWorkspacePOSTerminal(db,a,{requestId:'terminal',number:'T',name:'Till',warehouse:'MAIN',customer:'WALK',taxInclusive:true,operators:['cashier'],methods:[{method:'CASH',kind:'Cash',account:'1102'}]});
   const policy=readWorkspaceSettings(db,a).company;saveWorkspaceSettings(db,a,{requestId:'alerts',scope:'company',expectedRevision:policy.revision,value:{...policy.value,alerts:{stockLow:false,stockThreshold:4,drawerVariance:true,staleDraft:false,staleDraftHours:1}}});return Response.json({ok:true});
  }
  if(r.url.endsWith('variance-shifts')){
   const terminal=db.rows('SELECT id FROM ps_terminal WHERE tenant=?',a.tenant)[0].id;
   for(let i=start;i<start+count;i++){const shift=openWorkspacePOSShift(db,cashier,{requestId:'open-'+i,terminal,date,openingCashMinor:10000});closeWorkspacePOSShift(db,cashier,{requestId:'close-'+i,shift:shift.id,countedCashMinor:i===0?9900:10000,reason:i===0?'Cash count variance':''});}
   return Response.json({count});
  }
  const run=()=>{let rowsRead=0;const meter={...db,rows(sql,...args){const c=storage.sql.exec(sql,...args),rs=c.toArray();rowsRead+=c.rowsRead;return rs;}};const result=readWorkspaceNotifications(meter,a,q);return {rowsRead,result};};
  readWorkspaceNotifications(db,a,q);
  db.run('DROP INDEX IF EXISTS ps_close_variance_read');
  const before=run();
  initializeWorkspace(db); // additive upgrade of an existing populated workspace
  const after=run();
  const terminal=db.rows('SELECT id FROM ps_terminal WHERE tenant=?',a.tenant)[0].id;
  const shift=openWorkspacePOSShift(db,cashier,{requestId:'open-new',terminal,date,openingCashMinor:10000});
  closeWorkspacePOSShift(db,cashier,{requestId:'close-new',shift:shift.id,countedCashMinor:10100,reason:'Cash count variance'});
  const updated=readWorkspaceNotifications(db,a,{...q,limit:100});
  return Response.json({before,after,updated});
 }
}
