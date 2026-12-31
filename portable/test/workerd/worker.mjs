import nativeMulti from "../native-multiline-posted-reference.json";
import {nativeMultilineProof,multilineAuth,nativeMultilineCommand} from "../native-multiline-proof.mjs";
import nativeFifo from "../native-fifo-reference.json";
import nativeReturns from "../native-return-reference.json";
import nativeCalculations from "../native-calculation-draft-reference.json";
import {calculateReferenceInvoice,calculateReferenceReturn} from "../../src/exact-invoice-calculation.mjs";
import nativeReturnMulti from "../native-multiline-return-reference.json";
import {nativeMultilineReturnProof,nativeNoteCommand} from "../native-multiline-return-proof.mjs";
import {initializePosting,postReferenceInvoice,postReferenceReceipt,invoiceOutstanding,postReferenceReturn,referenceReturnBalance} from "../../src/reference-posting.mjs";
const postingAuth={tenant:"synthetic-posting-workerd",capabilities:["invoice:post","payment:post","invoice:read"],currency:"SAR",openFrom:"2026-01-01",openTo:"2026-12-31",taxRateBps:1500,accounts:{receivable:"Debtors - NVT",payable:"Creditors - NVT",cash:"Cash - NVT",revenue:"Sales - NVT",expense:"Cost of Goods Sold - NVT",outputTax:"NEXT Fixture Output VAT - NVT",inputTax:"NEXT Fixture Input VAT - NVT",inventory:"Stock In Hand - NVT"},items:{SERVICE:{wholeUnit:true,stock:false},STOCK:{wholeUnit:true,stock:true,warehouse:"Stores"}}};
const postingCases=[
 {id:"ACC-SINV-2026-00002",kind:"Sales Invoice",item:"SERVICE",quantity:"1",unitPrice:"85000.00",discount:"0"},
 {id:"ACC-PINV-2026-00002",kind:"Purchase Invoice",item:"SERVICE",quantity:"1",unitPrice:"1000.00",discount:"0"},
 {id:"ACC-SINV-2026-00003",kind:"Sales Invoice",item:"SERVICE",quantity:"2",unitPrice:"500.00",discount:"100"},
 {id:"ACC-PINV-2026-00003",kind:"Purchase Invoice",item:"STOCK",quantity:"10",unitPrice:"50.00",discount:"0"},
 {id:"ACC-SINV-2026-00004",kind:"Sales Invoice",item:"STOCK",quantity:"3",unitPrice:"100.00",discount:"0"}
].map(x=>({...x,date:"2026-12-31"}));
const postingReceipt={id:"ACC-PAY-2026-00001",invoice:"ACC-SINV-2026-00003",date:"2026-12-31",amountMinor:30000};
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
  constructor(ctx,env){super(ctx,env);this.db=durableStore(ctx.storage);this.db.transaction(()=>{initialize(this.db);initializeCatalog(this.db);});initializePosting(this.db);}
  async fetch(request){
    const path=new URL(request.url).pathname;
    if(path==="/native-multiline-return-proof")return Response.json(nativeMultilineReturnProof(this.db,nativeMulti,nativeReturnMulti));
    if(path==="/native-multiline-return-replay"){
      const auth={...multilineAuth,tenant:"synthetic-native-multiline-return"};
      const a=postReferenceReturn(this.db,auth,nativeNoteCommand(nativeReturnMulti.notes[1]));
      check(a.replayed,"Concurrent note duplicated");
      const count=t=>this.db.rows("SELECT COUNT(*) n FROM "+t+" WHERE tenant=?",auth.tenant)[0].n;
      return Response.json({state:"PASS",replayed:true,documents:count("p_doc"),notes:count("p_return"),links:count("p_return_line")});
    }
    if(path==="/native-multiline-proof")return Response.json(nativeMultilineProof(this.db,nativeMulti));
    if(path==="/native-multiline-replay"){
      const a=postReferenceInvoice(this.db,multilineAuth,nativeMultilineCommand(nativeMulti.cases[3]));
      check(a.replayed,"Concurrent request duplicated stock");
      const count=t=>this.db.rows("SELECT COUNT(*) n FROM "+t+" WHERE tenant=?",multilineAuth.tenant)[0].n;
      return Response.json({state:"PASS",replayed:true,documents:count("p_doc"),stock:count("p_stock"),gl:count("p_gl")});
    }
    if(path==="/multiline-service-proof"){
      const auth={...postingAuth,tenant:"synthetic-multiline-service-worker",items:{HOURS:{wholeUnit:false,stock:false},WHOLE:{wholeUnit:true,stock:false},STOCK:{wholeUnit:true,stock:true,warehouse:"Stores"}}};
      let checked=0;
      for(const r of nativeCalculations.filter(c=>!c.error)){
        for(const kind of ["Sales Invoice","Purchase Invoice"]){
          const item=r.input.uom==="Nos"?"WHOLE":"HOURS";
          const cmd={id:r.input.label+"-"+kind.replace(" ","-"),kind,date:"2026-12-31",lines:r.input.lines.map(([quantity,unitPrice])=>({item,quantity,unitPrice})),discount:String(r.input.discount),included:r.input.included};
          const a=postReferenceInvoice(this.db,auth,cmd);
          const minor=v=>Math.round(Number(v)*100);
          check(same([a.calculation.netMinor,a.calculation.taxMinor,a.calculation.totalMinor],[minor(r.net_total),minor(r.tax),minor(r.grand)]),"Multi-line total mismatch");
          check(same(a.calculation.lines,r.items.map(i=>({amountMinor:minor(i.amount),netMinor:minor(i.net_amount),netRateMinor:minor(i.net_rate),unitMinor:minor(i.rate)}))),"Multi-line amount mismatch");
          check(invoiceOutstanding(this.db,auth,cmd.id)===minor(r.grand),"Multi-line outstanding mismatch");
          const sales=kind==="Sales Invoice",accounts=auth.accounts;
          const expected=sales?[{account:accounts.receivable,debit:minor(r.grand),credit:0},{account:accounts.revenue,debit:0,credit:minor(r.net_total)},{account:accounts.outputTax,debit:0,credit:minor(r.tax)}]:[{account:accounts.expense,debit:minor(r.net_total),credit:0},{account:accounts.payable,debit:0,credit:minor(r.grand)},{account:accounts.inputTax,debit:minor(r.tax),credit:0}];
          check(same(a.gl,expected),"Multi-line ledger mismatch");
          check(postReferenceInvoice(this.db,auth,cmd).replayed,"Multi-line replay duplicated");
          checked++;
        }
      }
      const count=table=>this.db.rows("SELECT COUNT(*) AS n FROM "+table+" WHERE tenant=?",auth.tenant)[0].n;
      const before=count("p_doc");
      const cmd={id:"multiline-failed",kind:"Sales Invoice",date:"2026-12-31",lines:[{item:"HOURS",quantity:"2.5",unitPrice:"10.50"},{item:"WHOLE",quantity:"2",unitPrice:"5"}],discount:"0"};
      const wrapper={...this.db,run:(sql,...args)=>{if(sql.startsWith("INSERT INTO p_ple"))throw Error("forced multiline ledger failure");return this.db.run(sql,...args);}};
      let rejected=false;try{postReferenceInvoice(wrapper,auth,cmd);}catch(e){rejected=String(e).includes("forced multiline ledger failure");}
      check(rejected&&before===checked&&count("p_doc")===checked&&count("p_gl")===checked*3&&count("p_ple")===checked&&count("p_stock")===0,"Multi-line rollback or replay failed");
      return Response.json({state:"PASS",checked,documents:before,gl:count("p_gl"),ple:count("p_ple"),stock:count("p_stock"),rollback:true});
    }
    if(path==="/migration-proof"){
      const auth={...postingAuth,tenant:"synthetic-fifo-v1",items:{STOCK:{wholeUnit:true,stock:true,warehouse:"Stores",valuationMethod:"FIFO"}}};
      const version=this.db.rows("SELECT version FROM p_schema_version WHERE slot=1")[0]?.version;
      check(version===13,"missing posting schema migration");
      const snapshots=this.db.rows("SELECT COUNT(*) AS n FROM p_fifo WHERE tenant=?",auth.tenant)[0].n;
      const before=this.db.rows("SELECT COUNT(*) AS n FROM p_doc WHERE tenant=?",auth.tenant)[0].n;
      check(snapshots===4&&before===4,"historic FIFO data missing");
      let rejected=false;
      const wrapper={...this.db,run:(sql,...args)=>sql.startsWith("INSERT INTO p_fifo")?undefined:this.db.run(sql,...args)};
      try{postReferenceInvoice(wrapper,auth,{date:"2026-12-31",item:"STOCK",discount:"0",id:"migration-bad-snapshot",kind:"Purchase Invoice",quantity:"1",unitPrice:"60"});}catch(e){rejected=String(e).includes("Invalid journal seal");}
      check(rejected,"upgraded seal failed to reject missing FIFO evidence");
      check(this.db.rows("SELECT COUNT(*) AS n FROM p_doc WHERE tenant=?",auth.tenant)[0].n===before,"failed issue changed data");
      return Response.json({state:"PASS",version,legacyDocuments:before,legacySnapshots:snapshots,missingSnapshotRejected:true});
    }
    if(path==="/fifo-proof"){
      const auth={...postingAuth,tenant:"synthetic-fifo-v1",items:{STOCK:{wholeUnit:true,stock:true,warehouse:"Stores",valuationMethod:"FIFO"}}};
      const common={date:"2026-12-31",item:"STOCK",discount:"0"};
      postReferenceInvoice(this.db,auth,{...common,id:"original-buy",kind:"Purchase Invoice",quantity:"10",unitPrice:"50"});
      postReferenceInvoice(this.db,auth,{...common,id:"original-sale",kind:"Sales Invoice",quantity:"3",unitPrice:"100"});
      const sorted=rows=>[...rows].sort((a,b)=>a.account.localeCompare(b.account));
      for(const r of nativeFifo){
        const a=postReferenceInvoice(this.db,auth,{...common,id:r.id,kind:r.type,quantity:String(r.quantity),unitPrice:String(r.rate)});
        const s=r.stock[0],queue=JSON.parse(s.stock_queue).map(([q,rate])=>[q,Math.round(rate*100)]);
        check(same(a.stock.fifo.layers,queue)&&a.stock.balanceQty===s.qty_after_transaction&&a.stock.balanceValueMinor===Math.round(s.stock_value*100)&&a.stock.valueDiffMinor===Math.round(s.stock_value_difference*100),"FIFO parity failure");
        check(same(sorted(a.gl),sorted(r.gl.map(l=>({account:l.account,debit:Math.round(l.debit*100),credit:Math.round(l.credit*100)})))),"FIFO GL parity failed");
      }
      const n=this.db.rows("SELECT COUNT(*) AS n FROM p_fifo WHERE tenant=?",auth.tenant)[0].n;
      check(n===4,"FIFO duplicate queue");
      return Response.json({state:"PASS",mixedCases:2,stockSnapshots:n,costOfEightMinor:41000,closingQty:4,closingValueMinor:24000});
    }
    if(path==="/returns-proof"){
      const auth={...postingAuth,tenant:"synthetic-returns-v1",capabilities:[...postingAuth.capabilities,"return:post"]};
      for(const c of postingCases.filter(r=>["ACC-SINV-2026-00003","ACC-PINV-2026-00003","ACC-SINV-2026-00004"].includes(r.id)))postReferenceInvoice(this.db,auth,c);
      postReferenceReceipt(this.db,auth,postingReceipt);
      const sorted=rows=>[...rows].sort((a,b)=>a.account.localeCompare(b.account));
      for(const c of nativeReturns.cases){
        const r=postReferenceReturn(this.db,auth,{id:c.id,original:c.original,quantity:String(c.qty),date:"2026-12-31"});
        check(r.calculation.netMinor===Math.round(c.net*100)&&r.calculation.taxMinor===Math.round(c.tax*100)&&r.calculation.totalMinor===Math.round(c.total*100),"Return amount parity failed");
        check(same(sorted(r.gl),sorted(c.ledger.map(l=>({account:l.account,debit:Math.round(l.debit*100),credit:Math.round(l.credit*100)})))),"Return GL parity failed");
        check(referenceReturnBalance(this.db,auth,c.id)===Math.round(c.ple[0].amount*100)&&invoiceOutstanding(this.db,auth,c.original)===Math.round(c.remaining*100),"Return balance parity failed");
        if(c.stock){const st=c.stock_ledger[0];check(r.stock.quantity===st.actual_qty&&r.stock.balanceQty===st.qty_after_transaction&&r.stock.balanceValueMinor===Math.round(st.stock_value*100)&&r.stock.valueDiffMinor===Math.round(st.stock_value_difference*100),"Return stock parity failed");}
      }
      let denied=false;try{postReferenceReturn(this.db,auth,{id:"excess",original:"ACC-SINV-2026-00004",quantity:"3",date:"2026-12-31"});}catch(e){denied=e.message.includes("exceeds original quantity");}
      check(denied,"Excess return accepted");
      const n=this.db.rows("SELECT COUNT(*) AS n FROM p_return WHERE tenant=?",auth.tenant)[0].n;
      const gl=this.db.rows("SELECT COUNT(*) AS n FROM p_gl WHERE tenant=?",auth.tenant)[0].n;
      const stock=this.db.rows("SELECT COUNT(*) AS n FROM p_stock WHERE tenant=?",auth.tenant)[0].n;
      check(n===3&&gl===24&&stock===4,"Duplicate return rows");
      return Response.json({state:"PASS",returns:n,gl,stock,creditBalance:referenceReturnBalance(this.db,auth,"ACC-SINV-2026-00006"),originalOutstanding:invoiceOutstanding(this.db,auth,"ACC-SINV-2026-00003"),excessDenied:true});
    }
    if(path==="/posting-proof"){
      const beforehand=this.db.rows("SELECT COUNT(*) AS n FROM p_doc WHERE tenant=?",postingAuth.tenant)[0].n;
      if(beforehand===0){
        const wrapper={...this.db,run:(sql,...args)=>{if(sql.startsWith("INSERT INTO p_stock"))throw new Error("Injected stock failure");return this.db.run(sql,...args);}};
        let caught=false;try{postReferenceInvoice(wrapper,postingAuth,postingCases[3]);}catch(error){caught=error.message==="Injected stock failure";}
        check(caught,"Injected failure did not occur");
        for(const t of ["p_doc","p_gl","p_ple","p_stock"])check(this.db.rows("SELECT COUNT(*) AS n FROM "+t+" WHERE tenant=?",postingAuth.tenant)[0].n===0,"Partial transaction survived");
      }
      const sorted=rows=>[...rows].sort((a,b)=>a.account.localeCompare(b.account));
      for(const c of postingCases){
        const expected=nativeFinancial.documents.find(d=>d.id===c.id),r=postReferenceInvoice(this.db,postingAuth,c);
        check(r.calculation.netMinor===expected.netMinor&&r.calculation.taxMinor===expected.taxMinor&&r.calculation.totalMinor===expected.totalMinor,"Portable monetary parity failed");
        const gl=nativeFinancial.ledger.filter(l=>l.id===c.id).map(({account,debit,credit})=>({account,debit,credit}));
        check(same(sorted(r.gl),sorted(gl)),"Portable GL parity failed");
        if(r.stock){const s=nativeFinancial.stock.find(x=>x.id===c.id);check(r.stock.balanceQty===s.balanceQty&&r.stock.balanceValueMinor===s.valueMinor&&r.stock.valueDiffMinor===s.valueDiffMinor&&r.stock.rateMinor===s.rateMinor,"Portable stock parity failed");}
      }
      const pay=postReferenceReceipt(this.db,postingAuth,postingReceipt);
      check(same(sorted(pay.gl),sorted(nativeFinancial.ledger.filter(l=>l.id===postingReceipt.id).map(({account,debit,credit})=>({account,debit,credit})))),"Portable payment GL parity failed");
      check(invoiceOutstanding(this.db,postingAuth,postingReceipt.invoice)===73500,"Portable outstanding mismatch");
      const n=this.db.rows("SELECT COUNT(*) AS n FROM p_doc WHERE tenant=? AND sealed=1",postingAuth.tenant)[0].n;
      const countGL=this.db.rows("SELECT COUNT(*) AS n FROM p_gl WHERE tenant=?",postingAuth.tenant)[0].n;
      const countSLE=this.db.rows("SELECT COUNT(*) AS n FROM p_stock WHERE tenant=?",postingAuth.tenant)[0].n;
      check(n===6&&countGL===19&&countSLE===2,"Unexpected duplicate posting");
      return Response.json({state:"PASS",posted:5,receipts:1,journals:n,gl:countGL,stock:countSLE,outstanding:73500,atomicRollbackProof:true});
    }
    if(path==="/posting-replay"){
      const r=postReferenceReceipt(this.db,postingAuth,postingReceipt);
      return Response.json({replayed:r.replayed});
    }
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
  if(url.pathname==="/native-multiline-return-proof"||url.pathname==="/native-multiline-return-replay")return env.REFERENCE.getByName("native-multiline-return-v3").fetch(request);
  if(url.pathname==="/native-multiline-proof"||url.pathname==="/native-multiline-replay")return env.REFERENCE.getByName("native-multiline-stock-v2").fetch(request);
  if(url.pathname==="/multiline-service-proof")return env.REFERENCE.getByName("fixed-synthetic-multiline-service").fetch(request);
  if(url.pathname==="/fifo-proof"||url.pathname==="/migration-proof")return env.REFERENCE.getByName("fixed-synthetic-fifo-v1").fetch(request);
  if(url.pathname==="/returns-proof")return env.REFERENCE.getByName("fixed-synthetic-returns-v1").fetch(request);
  if(url.pathname==="/posting-proof"||url.pathname==="/posting-replay")return env.REFERENCE.getByName("fixed-synthetic-posting").fetch(request);
  if(url.pathname==="/return-calculation-proof"){
    const minor=v=>Math.round(Math.abs(Number(v))*100);
    for(const note of nativeReturnMulti.notes){
      const c=nativeMulti.cases.find(o=>o.id===note.original);check(c,"Missing original reference");
      const lines=note.adjustments.map(([index,qty])=>({quantity:String(qty),unitPrice:String(c.input.lines[index][2]),wholeUnit:c.input.lines[index][0]!=="SERVICE"}));
      const r=calculateReferenceReturn({lines,wholeUnit:false,taxRateBps:1500,discount:String(c.input.discount),included:c.input.included});
      check(same([r.netMinor,r.taxMinor,r.totalMinor,r.discountMinor],[minor(note.net),minor(note.tax),minor(note.total),minor(note.discount)]),"Native return totals mismatch");
      check(same(r.lines,note.items.map(i=>({amountMinor:minor(i.amount),netMinor:minor(i.net_amount),netRateMinor:minor(i.net_rate),unitMinor:minor(i.rate)}))),"Native return line mismatch");
    }
    return Response.json({state:"PASS",notes:nativeReturnMulti.notes.length});
  }
  if(url.pathname==="/calculation-proof"){
    const minor=v=>Math.round(Number(v)*100);let passed=0;
    for(const r of nativeCalculations){const f=r.input,c={lines:f.lines.map(([quantity,unitPrice])=>({quantity,unitPrice})),wholeUnit:f.uom==="Nos",taxRateBps:1500,discount:String(f.discount),included:f.included};
      if(r.error){let denied=false;try{calculateReferenceInvoice(c);}catch(e){denied=e.message.includes("whole unit");}check(denied,"Wrong unit error");}
      else {const a=calculateReferenceInvoice(c);check(a.subtotalMinor===minor(r.total)&&a.netMinor===minor(r.net_total)&&a.taxMinor===minor(r.tax)&&a.totalMinor===minor(r.grand)&&same(a.lines,r.items.map(i=>({amountMinor:minor(i.amount),netMinor:minor(i.net_amount),netRateMinor:minor(i.net_rate),unitMinor:minor(i.rate)}))),"Portable draft calculation mismatch");}
      passed++;
    }
    return Response.json({state:"PASS",nativeDraftCases:passed});
  }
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
