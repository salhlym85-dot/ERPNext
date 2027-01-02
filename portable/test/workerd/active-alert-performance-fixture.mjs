import {OperationalWorkspace as Workspace} from './fixture-worker.mjs';
export {default,WorkspaceDirectory,DemoGate,DemoSession} from './fixture-worker.mjs';
import {durableStore} from '../../src/do-store.mjs';
import {initializeWorkspace,saveCompany} from '../../app/workspace.mjs';
import {emitNotification,markNotification,nextNotificationId} from '../../app/notification-engine.mjs';
import {recordAlertEvent,activeAlertEpisodes} from '../../app/alert-engine.mjs';
const date='2026-12-31',time='2026-12-31T08:00:00.000Z';
export class OperationalWorkspace extends Workspace{
 async fetch(r){
  if(!['https://fixture/active-init','https://fixture/active-history','https://fixture/active-proof'].includes(r.url))return super.fetch(r);
  const {actor:a,start=0,count=0}=await r.json(),storage=this.ctx.storage,db=durableStore(storage);initializeWorkspace(db);
  const auth={...a,capabilities:['notice:emit','notice:read','settings:read']};
  if(r.url.endsWith('active-init')){saveCompany(db,a,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});return Response.json({ok:true});}
  const event=(i,quantity,actor=auth)=>recordAlertEvent(db,actor,{type:'StockLow',item:'SYN-'+i,warehouse:'MAIN'},{stockLow:true,stockThreshold:4},{stock:()=>({id:'STOCK-'+i,seq:i+1,balance_qty:quantity})},time);
  if(r.url.endsWith('active-history')){
   for(let i=start;i<start+count;i++){event(i,2);if(i>1)event(i,6);}
   return Response.json({count});
  }
  const measure=fn=>{let rowsRead=0;const meter={...db,rows(sql,...args){const c=storage.sql.exec(sql,...args),rs=c.toArray();rowsRead+=c.rowsRead;return rs;}};const result=fn(meter);return {rowsRead,result};};
  event(20000,2,{...auth,login:'another'});
  const before=measure(m=>activeAlertEpisodes(m,a,false)),after=measure(m=>activeAlertEpisodes(m,a,true));
  event(0,6);const resolved=activeAlertEpisodes(db,a,true);
  event(0,2);const reopened=activeAlertEpisodes(db,a,true);
  return Response.json({before,after,resolved,reopened});
 }
}
