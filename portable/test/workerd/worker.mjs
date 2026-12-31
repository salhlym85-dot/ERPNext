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
  constructor(ctx,env){super(ctx,env);this.db=durableStore(ctx.storage);this.db.transaction(()=>initialize(this.db));}
  async fetch(request){
    const path=new URL(request.url).pathname;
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
  if(!["/proof","/parallel","/parallel-summary"].includes(url.pathname))return new Response("Not found",{status:404});
  return env.REFERENCE.getByName("fixed-synthetic-proof").fetch(request);
}};
