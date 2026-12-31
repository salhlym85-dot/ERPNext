import nativePrintData from "../native-print-data.json";
import {renderReferencePrintPreview} from "../../src/reference-print-preview.mjs";
import nativePeople from "../native-hrms-reference.json";
import {openReferencePeopleRead} from "../../src/native-people-read.mjs";
import nativeFinancial from "../native-financial-reference.json";
import {openNativeFinancialRead} from "../../src/native-financial-read.mjs";
import catalogReference from "../native-catalog-reference.json";
import catalogManifest from "../native-catalog-manifest.json";
import {initializeCatalog,beginCatalog,appendCatalogChunk,activateCatalog,catalogPage} from "../../src/catalog-snapshot.mjs";
import nativeRead from "../native-read-reference.json";
import printManifest from "../print-fixtures/manifest-verified.json";
import salesPdf from "../print-fixtures/sales.pdf";
import purchasePdf from "../print-fixtures/purchase.pdf";
import quotationPdf from "../print-fixtures/quotation.pdf";
import {openReferenceReadModel} from "../../src/reference-read.mjs";
import {readVerifiedNativePrint} from "../../src/native-print-archive.mjs";
const knownPdf={"sales.pdf":salesPdf,"purchase.pdf":purchasePdf,"quotation.pdf":quotationPdf};
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==="object"?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
async function readProof(path){
  const {expected,...source}=nativeRead;
  const model=openReferenceReadModel(source,source.tenant);
  if(path==="/read-proof"){
    check(same(model.generalLedger(source.dateFrom,source.dateTo),expected.generalLedger),"GL parity failed");
    check(same(model.trialBalance(source.dateFrom,source.dateTo),expected.trialBalance),"Trial balance parity failed");
    for(const type of ["Receivable","Payable"])check(same(model.balances(type,source.dateTo),expected.balances[type]),"Balance parity failed");
    for(const doc of source.documents)check(same(model.document(doc.type,doc.id),doc),"Document parity failed");
    return Response.json({state:"PASS",reports:4,documents:3});
  }
  const slug=path.split("/").at(-1);
  const entry=printManifest.find(x=>x.file===slug+".pdf");
  if(!entry)return new Response("Not found",{status:404});
  const result=await readVerifiedNativePrint({authorizedTenant:source.tenant,model,type:entry.type,id:entry.id,manifest:printManifest,loadBytes:file=>new Uint8Array(knownPdf[file])});
  return new Response(result.bytes,{headers:{"content-type":result.contentType,"x-reference-sha256":result.sha256,"cache-control":"no-store"}});
}
import { DurableObject } from "cloudflare:workers";
import { durableStore } from "../../src/do-store.mjs";
import { initialize, postReferenceJournal, readReferenceJournal } from "../../src/ledger.mjs";

const testCases=[
  { type:"Sales Invoice",netMinor:100000,expected:{Receivable:[100000,0],Income:[0,100000]} },
  { type:"Purchase Invoice",netMinor:20000,expected:{"Cost of Goods Sold":[20000,0],Payable:[0,20000]} }
];
const check=(condition,message)=>{if(!condition)throw new Error(message);};
const command=(c,id)=>({id,type:c.type,currency:"SAR",netMinor:c.netMinor,totalMinor:c.netMinor,taxMinor:0,discountMinor:0,updateStock:false,isReturn:false});
export class ReferenceProof extends DurableObject {
  constructor(ctx,env){super(ctx,env);this.db=durableStore(ctx.storage);this.db.transaction(()=>{initialize(this.db);initializeCatalog(this.db);});}
  async fetch(request){
    const path=new URL(request.url).pathname;
    if(path.startsWith("/catalog/")){
      const tenant=catalogReference.tenant,version="native-catalog-v1";
      try{
        if(path==="/catalog/begin")return Response.json(beginCatalog(this.db,tenant,version,catalogManifest));
        if(path==="/catalog/activate")return Response.json(activateCatalog(this.db,tenant,version));
        if(path==="/catalog/page"){
          const q=new URL(request.url).searchParams;
          const cursor=q.has("after")?{version:q.get("version"),after:q.get("after")}:null;
          return Response.json(catalogPage(this.db,tenant,{limit:50,cursor}));
        }
        if(/^\/catalog\/chunk\/\d+$/.test(path)){
          const index=Number(path.split("/").at(-1));
          const rows=catalogReference.items.slice(index*100,(index+1)*100);
          return Response.json(await appendCatalogChunk(this.db,tenant,version,index,rows));
        }
      }catch(error){return Response.json({error:String(error.message)}, {status:409});}
      return new Response("Not found",{status:404});
    }
    if(path==="/proof"){
      for(const [i,c] of testCases.entries()){
        const id="native-"+i;
        postReferenceJournal(this.db,"reference-a",command(c,id));
        const lines=readReferenceJournal(this.db,"reference-a",id);
        check(lines.length===2,"Unexpected journal line count");
        for(const row of lines)check(JSON.stringify([row.debit,row.credit])===JSON.stringify(c.expected[row.accountType]),"Native parity failed");
        check(readReferenceJournal(this.db,"reference-b",id).length===0,"Tenant leakage");
        check(postReferenceJournal(this.db,"reference-a",command(c,id)).replayed,"Replay failed");
      }
      let rejected=false;
      try{postReferenceJournal(this.db,"reference-a",{...command(testCases[0],"native-0"),totalMinor:123,netMinor:123});}catch{rejected=true;}
      check(rejected,"Conflicting issuance accepted");
      rejected=false;
      try{this.db.run("UPDATE journal SET sealed=0 WHERE tenant='reference-a' AND id='native-0'");}catch{rejected=true;}
      check(rejected,"Sealed journal modified");
      rejected=false;
      try{this.db.transaction(()=>{
        this.db.run("INSERT INTO journal VALUES ('reference-a','unbalanced','{}',0)");
        this.db.run("INSERT INTO journal_line VALUES ('reference-a','unbalanced',1,'Receivable',100,0)");
        this.db.run("INSERT INTO journal_line VALUES ('reference-a','unbalanced',2,'Income',0,99)");
        this.db.run("UPDATE journal SET sealed=1 WHERE tenant='reference-a' AND id='unbalanced'");
      });}catch{rejected=true;}
      check(rejected && this.db.rows("SELECT id FROM journal WHERE tenant='reference-a' AND id='unbalanced'").length===0,"Atomic rollback failed");
      return Response.json({state:"PASS",nativeCases:2,tenantIsolation:true,immutable:true,atomicRollback:true,idempotent:true});
    }
    if(path==="/parallel"){
      const row=postReferenceJournal(this.db,"parallel-test",command(testCases[0],"same-id"));
      return Response.json({replayed:row.replayed});
    }
    if(path==="/parallel-summary"){
      const journals=this.db.rows("SELECT COUNT(*) AS n FROM journal WHERE tenant='parallel-test' AND id='same-id' AND sealed=1")[0].n;
      const lines=readReferenceJournal(this.db,"parallel-test","same-id");
      return Response.json({journals,lines:lines.length,balance:lines.reduce((n,r)=>n+r.debit-r.credit,0)});
    }
    return new Response("Not found",{status:404});
  }
}
export default {async fetch(request,env){
  const url=new URL(request.url);
  // Deliberately local-only test harness. Never publish this test worker.
  if(url.hostname!=="127.0.0.1" || env.LOCAL_PROOF!=="local-synthetic-only")return new Response("Not found",{status:404});
  if(url.pathname.startsWith("/preview-proof/")){
    const id=decodeURIComponent(url.pathname.slice("/preview-proof/".length));
    const d=nativePrintData.find(row=>row.id===id);
    if(!d)return new Response("Not found",{status:404});
    const body=renderReferencePrintPreview(d,{tenant:"reference-synthetic",capabilities:["print:preview"]});
    return new Response(body,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"}});
  }
  if(url.pathname==="/people-proof"){
    const {expected,...source}=nativePeople;
    const auth={tenant:source.tenant,employeeIds:[source.employee.id],projectIds:[source.project.id],capabilities:["payroll:read","attendance:read","expenses:read","timesheet:read","project:read"]};
    const m=openReferencePeopleRead(source,auth);
    for(const [method,report] of [["salary","salary"],["attendance","attendance"],["expenses","expense"],["timesheet","timesheet"],["project","project"]])check(same(m[method](),expected[report]),"Native people report parity failed");
    const restricted=openReferencePeopleRead(source,{...auth,capabilities:["project:read"]});
    check(same(restricted.project(),expected.project),"Project report parity failed");
    let blocked=0;
    for(const method of ["salary","attendance","expenses","timesheet"]){try{restricted[method]();}catch(error){if(error.message==="Access denied")blocked++;else throw error;}}
    check(blocked===4,"Protected HR data exposed");
    return Response.json({state:"PASS",reports:5,restrictedModulesDenied:blocked});
  }
  if(url.pathname==="/financial-proof"){
    const {expected,...source}=nativeFinancial;
    const m=openNativeFinancialRead(source,source.tenant);
    const sorted=rows=>[...rows].sort((a,b)=>a.id.localeCompare(b.id));
    check(same(m.generalLedger(),expected.generalLedger),"Native extended GL parity failed");
    check(same(m.trialBalance(),expected.trialBalance),"Native extended TB parity failed");
    for(const typ of ["Receivable","Payable"])check(same(sorted(m.balances(typ)),sorted(expected.balances[typ])),"Native extended outstanding parity failed");
    check(same(m.stockLedger(),expected.stockLedger),"Native stock ledger parity failed");
    check(same(m.stockBalance(),expected.stockBalance),"Native stock balance parity failed");
    return Response.json({state:"PASS",reports:6,documents:source.documents.length,gl:source.ledger.length,paymentLedger:source.paymentLedger.length,stockMoves:source.stock.length});
  }
  if(url.pathname.startsWith("/catalog/"))return env.REFERENCE.getByName("fixed-synthetic-catalog").fetch(request);
  if(url.pathname==="/read-proof"||/^\/print-proof\/(sales|purchase|quotation)$/.test(url.pathname))return readProof(url.pathname);
  if(!["/proof","/parallel","/parallel-summary"].includes(url.pathname))return new Response("Not found",{status:404});
  return env.REFERENCE.getByName("fixed-synthetic-proof").fetch(request);
}};
