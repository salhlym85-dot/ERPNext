import {OperationalWorkspace as Workspace} from './fixture-worker.mjs';
export {default,WorkspaceDirectory,DemoGate,DemoSession} from './fixture-worker.mjs';
import {durableStore} from '../../src/do-store.mjs';
import {initializeWorkspace,saveCompany} from '../../app/workspace.mjs';
import {emitNotification,markNotification,nextNotificationId} from '../../app/notification-engine.mjs';
import {recordAlertEvent} from '../../app/alert-engine.mjs';
const date='2026-12-31',time='2026-12-31T08:00:00.000Z';
export class OperationalWorkspace extends Workspace{
 async fetch(r){
  if(!['https://fixture/sequence-init','https://fixture/sequence-history','https://fixture/sequence-proof'].includes(r.url))return super.fetch(r);
  const {actor:a,start=0,count=0}=await r.json(),storage=this.ctx.storage,db=durableStore(storage);initializeWorkspace(db);
  const auth={...a,capabilities:['notice:emit','notice:read','settings:read']};
  if(r.url.endsWith('sequence-init')){saveCompany(db,a,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});return Response.json({ok:true});}
  const emit=i=>emitNotification(db,auth,{recipient:a.login,category:'messages',sourceType:'Message',sourceId:'MSG-'+i,eventKey:'new',priority:'Info',titleAr:'رسالة اختبار',titleEn:'Test message'},time);
  if(r.url.endsWith('sequence-history')){
   for(let i=start;i<start+count;i++){const notice=emit(i);markNotification(db,auth,{requestId:'read-'+i,notice:notice.id,state:'Read'},time);}
   // Synthetic stock-source facts exercise the actual event engine, not a
   // live financial record. Each episode is opened and resolved once.
   for(let i=start;i<start+count;i++){const target={type:'StockLow',item:'SYN-'+i,warehouse:'MAIN'},policy={stockLow:true,stockThreshold:4};for(const quantity of [2,6])recordAlertEvent(db,auth,target,policy,{stock:()=>({id:'STOCK-'+i,seq:i+1,balance_qty:quantity})},time);}
   return Response.json({count});
  }
  const measure=fn=>{let rowsRead=0;const meter={...db,rows(sql,...args){const c=storage.sql.exec(sql,...args),rs=c.toArray();rowsRead+=c.rowsRead;return rs;}};const result=fn(meter);return {rowsRead,result};};
  const comparisons={};for(const [table,prefix] of [['z_notice','NT-'],['z_notice_state','NS-'],['z_alert','AL-']]){
   const before=measure(m=>prefix+String(m.rows('SELECT COUNT(*) n FROM '+table+' WHERE tenant=?',a.tenant)[0].n+1).padStart(8,'0'));
   const after=measure(m=>nextNotificationId(m,a.tenant,table));comparisons[table]={before,after};
  }
  const emitted=emit(100000),replayed=emit(100000);
  const marked=markNotification(db,auth,{requestId:'read-final',notice:emitted.id,state:'Read'},time),markReplay=markNotification(db,auth,{requestId:'read-final',notice:emitted.id,state:'Read'},time);
  return Response.json({comparisons,emitted:emitted.id,mark:marked.id,replayed:replayed.replayed,markReplay:markReplay.replayed});
 }
}
