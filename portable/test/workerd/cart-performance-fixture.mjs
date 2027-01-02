import {OperationalWorkspace as Workspace} from './fixture-worker.mjs';
export {default,WorkspaceDirectory,DemoGate,DemoSession} from './fixture-worker.mjs';
import {durableStore} from '../../src/do-store.mjs';
import * as w from '../../app/workspace.mjs';
import {overdueCartCandidates} from '../../app/pos-active-cart-index.mjs';
const date='2026-12-01',q={includeMuted:false,includeDismissed:false,limit:100};
export class OperationalWorkspace extends Workspace{
 async fetch(r){
  if(!['https://fixture/cart-init','https://fixture/cart-history','https://fixture/cart-proof'].includes(r.url))return super.fetch(r);
  const {actor:a,start=0,count=0}=await r.json(),storage=this.ctx.storage,db=durableStore(storage);w.initializeWorkspace(db);
  const cashier={...a,role:'sales',login:'cashier'};
  // Fixture-only historical clock for genuine cart creation/cancellation.
  // No production clock or source row is overwritten.
  const historical=fn=>{const Original=globalThis.Date,millis=Original.parse(date+'T08:00:00Z');globalThis.Date=class extends Original{constructor(...args){super(...(args.length?args:[millis]));}static now(){return millis;}};try{return fn();}finally{globalThis.Date=Original;}};
  if(r.url.endsWith('cart-init'))return historical(()=>{
   w.saveCompany(db,a,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
   w.saveParty(db,a,{code:'WALK',kind:'Customer',name:'Walk in',vat:'',city:''});w.saveItem(db,a,{code:'S',name:'Service',stock:false,wholeUnit:true,warehouse:''});
   const terminal=w.createWorkspacePOSTerminal(db,a,{requestId:'terminal',number:'T',name:'Till',warehouse:'MAIN',customer:'WALK',taxInclusive:true,operators:[cashier.login],methods:[{method:'CASH',kind:'Cash',account:'1102'}]});
   w.setWorkspacePOSPrice(db,a,{requestId:'price',terminal:terminal.id,item:'S',date,priceMinor:100});
   w.openWorkspacePOSShift(db,cashier,{requestId:'shift',terminal:terminal.id,date,openingCashMinor:0});
   const policy=w.readWorkspaceSettings(db,a).company;w.saveWorkspaceSettings(db,a,{requestId:'alerts',scope:'company',expectedRevision:policy.revision,value:{...policy.value,alerts:{stockLow:false,stockThreshold:4,drawerVariance:false,staleDraft:true,staleDraftHours:1}}});return Response.json({ok:true});
  });
  if(r.url.endsWith('cart-history'))return historical(()=>{
   const shift=db.rows('SELECT id FROM ps_shift WHERE tenant=?',a.tenant)[0].id;
   for(let i=start;i<start+count;i++){const cart=w.createWorkspacePOSCart(db,cashier,{requestId:'cart-'+i,shift,table:null,customer:null,lines:[{item:'S',quantity:'1'}]});if(i>1)w.cancelWorkspacePOSCart(db,a,{requestId:'cancel-'+i,cart:cart.id,expectedRevision:1,reason:'Canceled'});}
   return Response.json({count});
  });
  const cutoff=new Date(Date.now()-3600000).toISOString();
  const measure=fn=>{let rowsRead=0;const meter={...db,rows(sql,...args){const c=storage.sql.exec(sql,...args),rs=c.toArray();rowsRead+=c.rowsRead;return rs;}};const result=fn(meter);return {rowsRead,result};};
  const before=measure(m=>overdueCartCandidates(m,a.tenant,cutoff,false)),after=measure(m=>overdueCartCandidates(m,a.tenant,cutoff,true));
  const inbox=w.readWorkspaceNotifications(db,a,q);
  const warm=measure(m=>w.readWorkspaceNotifications(m,a,q));
  w.cancelWorkspacePOSCart(db,a,{requestId:'cancel-final',cart:before.result[0].id,expectedRevision:1,reason:'Canceled'});
  const resolved=w.readWorkspaceNotifications(db,a,q);
  return Response.json({before,after,inbox,warm,resolved});
 }
}
