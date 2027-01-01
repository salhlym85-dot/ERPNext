import {OperationalWorkspace as Workspace} from './fixture-worker.mjs';
export {default,WorkspaceDirectory,DemoGate,DemoSession} from './fixture-worker.mjs';
import {WorkspaceReadCache} from '../../app/workspace-read-cache.mjs';
import {durableStore} from '../../src/do-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,createWorkspacePOSTerminal,setWorkspacePOSPrice,openWorkspacePOSShift,createWorkspacePOSTable,saveWorkspacePOSCatalog,workspacePOSViewSource,workspacePOSProductPage} from '../../app/workspace.mjs';
const date='2027-01-02';
export class OperationalWorkspace extends Workspace{
 async fetch(r){if(!['https://fixture/pos-product-init','https://fixture/pos-product-items','https://fixture/pos-product-prices','https://fixture/pos-product-finish','https://fixture/pos-product-proof'].includes(r.url))return super.fetch(r);
 const {actor:a,start=0,count=0,terminal,shift}=await r.json(),storage=this.ctx.storage,db=durableStore(storage);initializeWorkspace(db);
 if(r.url.endsWith('init')){saveCompany(db,a,{name:'POS',legalName:'POS test',vat:'',city:'',openFrom:'2027-01-01',openTo:'2027-12-31',taxRateBps:1500});saveParty(db,a,{code:'WALK',kind:'Customer',name:'Walk-in',vat:'',city:''});const term=createWorkspacePOSTerminal(db,a,{requestId:'term',number:'T',name:'Till',warehouse:'MAIN',customer:'WALK',taxInclusive:true,operators:[a.login],methods:[{method:'CASH',kind:'Cash',account:'1102'}]});return Response.json({terminal:term.id});}
 if(r.url.endsWith('items')){for(let i=start;i<start+count;i++){const code=String(i).padStart(5,'0');saveItem(db,a,{code:'P-'+code,name:'صنف '+i,stock:false,wholeUnit:true,warehouse:''});saveParty(db,a,{code:'C-'+code,kind:'Customer',name:'عميل '+i,vat:'',city:''});}return Response.json({count});}
 if(r.url.endsWith('prices')){for(let i=start;i<start+count;i++)setWorkspacePOSPrice(db,a,{requestId:'price-'+i,terminal,item:'P-'+String(i).padStart(5,'0'),date,priceMinor:i===1999?2300:1150});return Response.json({count});}
 if(r.url.endsWith('finish')){const item='P-01999';saveWorkspacePOSCatalog(db,a,{requestId:'cat',item,expectedRevision:0,category:'مواد',barcode:'BAR-1999'});setWorkspacePOSPrice(db,a,{requestId:'future',terminal,item,date:'2027-01-03',priceMinor:9999});const s=openWorkspacePOSShift(db,a,{requestId:'shift',terminal,date,openingCashMinor:0});createWorkspacePOSTable(db,a,{requestId:'table',terminal,number:'01',name:'Table',kitchenRequired:false});return Response.json({shift:s.id});}
 const meter=fn=>{let read=0,returned=0;const d={...db,rows(sql,...args){const c=storage.sql.exec(sql,...args),rs=c.toArray();read+=c.rowsRead;returned+=rs.length;return rs;}},t=performance.now(),value=fn(d);return {read,returned,ms:performance.now()-t,value};};
 const compact=meter(d=>workspacePOSViewSource(d,a,{page:1,mode:'till'})),full=meter(d=>workspacePOSViewSource(d,a,{page:1})),query={shift,query:'',category:'',page:1,exact:false},first=meter(d=>workspacePOSProductPage(d,a,query)),last=meter(d=>workspacePOSProductPage(d,a,{...query,page:99999})),search=meter(d=>workspacePOSProductPage(d,a,{...query,query:'صنف ١٩٩٩'})),exact=meter(d=>workspacePOSProductPage(d,a,{...query,query:'bar-1999',exact:true}));
 const cache=new WorkspaceReadCache({maxBytes:1024*1024});workspacePOSProductPage(db,a,query,{readCache:cache});const warm=meter(d=>workspacePOSProductPage(d,a,{...query,query:'صنف ١٩٩٩'},{readCache:cache}));return Response.json({compact,full,first,last,search,exact,warm});
 }
}
