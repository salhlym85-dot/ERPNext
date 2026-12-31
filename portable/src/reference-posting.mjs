import {calculateReferenceInvoice} from './exact-invoice-calculation.mjs';
// Bounded transactional Phase 4 differential proof, synthetic only. A trusted
// authority supplies tenant, permission, account map, approved tax policy,
// item classification and open fiscal period. No HTTP production route.
const OK=(v,msg)=>{if(!v)throw new Error(msg);};
const ID=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/;
function id(s){OK(typeof s==="string"&&ID.test(s),"Invalid ID");return s;}
function cents(n){OK(Number.isSafeInteger(n)&&n>=0&&n<=1e12,"Invalid exact amount");return n;}
function add(a,b){return cents(a+b);}
function iso(s){OK(typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s,"Invalid date");return s;}
const schemas=[
 "CREATE TABLE IF NOT EXISTS p_doc(tenant TEXT NOT NULL,id TEXT NOT NULL,kind TEXT NOT NULL,date TEXT NOT NULL,payload TEXT NOT NULL,result TEXT NOT NULL,sealed INTEGER NOT NULL CHECK(sealed IN(0,1)),PRIMARY KEY(tenant,id)) STRICT",
 "CREATE TABLE IF NOT EXISTS p_gl(tenant TEXT NOT NULL,id TEXT NOT NULL,idx INTEGER NOT NULL,account TEXT NOT NULL,debit INTEGER NOT NULL CHECK(debit>=0),credit INTEGER NOT NULL CHECK(credit>=0),CHECK((debit>0 AND credit=0) OR (credit>0 AND debit=0)),PRIMARY KEY(tenant,id,idx),FOREIGN KEY(tenant,id) REFERENCES p_doc(tenant,id)) STRICT",
 "CREATE TABLE IF NOT EXISTS p_ple(tenant TEXT NOT NULL,id TEXT NOT NULL,invoice TEXT NOT NULL,account TEXT NOT NULL,amount INTEGER NOT NULL CHECK(amount<>0),PRIMARY KEY(tenant,id,invoice),FOREIGN KEY(tenant,id) REFERENCES p_doc(tenant,id),FOREIGN KEY(tenant,invoice) REFERENCES p_doc(tenant,id)) STRICT",
 "CREATE INDEX IF NOT EXISTS p_ple_invoice ON p_ple(tenant,invoice)",
 "CREATE TABLE IF NOT EXISTS p_stock(tenant TEXT NOT NULL,id TEXT NOT NULL,item TEXT NOT NULL,warehouse TEXT NOT NULL,seq INTEGER NOT NULL,date TEXT NOT NULL,quantity INTEGER NOT NULL CHECK(quantity<>0),balance_qty INTEGER NOT NULL CHECK(balance_qty>=0),value_diff INTEGER NOT NULL,balance_value INTEGER NOT NULL CHECK(balance_value>=0),rate INTEGER NOT NULL CHECK(rate>0),PRIMARY KEY(tenant,id,item,warehouse),UNIQUE(tenant,item,warehouse,seq),FOREIGN KEY(tenant,id) REFERENCES p_doc(tenant,id)) STRICT",
 "CREATE TRIGGER IF NOT EXISTS p_doc_insert BEFORE INSERT ON p_doc WHEN NEW.sealed<>0 OR EXISTS(SELECT 1 FROM p_doc WHERE tenant=NEW.tenant AND id=NEW.id) BEGIN SELECT RAISE(ABORT,'Document exists or sealed'); END",
 "CREATE TRIGGER IF NOT EXISTS p_doc_seal BEFORE UPDATE ON p_doc WHEN OLD.sealed<>0 OR NEW.sealed<>1 OR NEW.tenant<>OLD.tenant OR NEW.id<>OLD.id OR NEW.kind<>OLD.kind OR NEW.date<>OLD.date OR NEW.payload<>OLD.payload OR NEW.result<>OLD.result OR (SELECT COUNT(*) FROM p_gl WHERE tenant=OLD.tenant AND id=OLD.id)<2 OR (SELECT COALESCE(SUM(debit-credit),0) FROM p_gl WHERE tenant=OLD.tenant AND id=OLD.id)<>0 OR (SELECT COUNT(*) FROM p_ple WHERE tenant=OLD.tenant AND id=OLD.id)<>1 OR (SELECT COUNT(*) FROM p_stock WHERE tenant=OLD.tenant AND id=OLD.id)<>CASE WHEN json_type(OLD.result,'$.stock')='object' THEN 1 ELSE 0 END BEGIN SELECT RAISE(ABORT,'Invalid journal seal'); END",
 "CREATE TRIGGER IF NOT EXISTS p_doc_del BEFORE DELETE ON p_doc BEGIN SELECT RAISE(ABORT,'Immutable document'); END",
 ...["p_gl","p_ple","p_stock"].flatMap(t=>[
  "CREATE TRIGGER IF NOT EXISTS "+t+"_insert BEFORE INSERT ON "+t+" WHEN COALESCE((SELECT sealed FROM p_doc WHERE tenant=NEW.tenant AND id=NEW.id),-1)<>0 BEGIN SELECT RAISE(ABORT,'Frozen document'); END",
  "CREATE TRIGGER IF NOT EXISTS "+t+"_update BEFORE UPDATE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable ledger'); END",
  "CREATE TRIGGER IF NOT EXISTS "+t+"_delete BEFORE DELETE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable ledger'); END"
 ])
];
export function initializePosting(db){for(const s of schemas)db.run(s);}
function authority(a,cap,date){
 OK(a&&id(a.tenant)&&Array.isArray(a.capabilities)&&a.capabilities.includes(cap),"Permission denied");
 OK(iso(date)>=iso(a.openFrom)&&date<=iso(a.openTo),"Posting period closed");
 return a;
}
function currency(a){OK(a.currency==="SAR","Unsupported currency");}
function account(a,name){const s=a.accounts[name];OK(typeof s==="string"&&s.length>0&&s.length<=256,"Missing authorized account");return s;}
function stockState(db,a,item,warehouse){
 return db.rows("SELECT seq,date,balance_qty,balance_value,rate FROM p_stock WHERE tenant=? AND item=? AND warehouse=? ORDER BY seq DESC LIMIT 1",a.tenant,item,warehouse)[0];
}
function existing(db,a,doc,payload){
 const row=db.rows("SELECT payload,result,sealed FROM p_doc WHERE tenant=? AND id=?",a.tenant,doc)[0];
 if(!row)return null;
 OK(row.sealed===1&&row.payload===payload,"Document ID conflict");
 return {...JSON.parse(row.result),replayed:true};
}
function persist(db,a,doc,kind,date,payload,result){
 const debit=result.gl.reduce((n,r)=>add(n,r.debit),0),credit=result.gl.reduce((n,r)=>add(n,r.credit),0);
 OK(debit===credit&&debit>0,"Unbalanced journal");
 db.run("INSERT INTO p_doc VALUES(?,?,?,?,?,?,0)",a.tenant,doc,kind,date,payload,JSON.stringify(result));
 result.gl.forEach((r,i)=>db.run("INSERT INTO p_gl VALUES(?,?,?,?,?,?)",a.tenant,doc,i,r.account,r.debit,r.credit));
 if(result.ple)db.run("INSERT INTO p_ple VALUES(?,?,?,?,?)",a.tenant,doc,result.ple.invoice,result.ple.account,result.ple.amountMinor);
 if(result.stock) {
  const s=result.stock;
  db.run("INSERT INTO p_stock VALUES(?,?,?,?,?,?,?,?,?,?,?)",a.tenant,doc,s.item,s.warehouse,s.seq,date,s.quantity,s.balanceQty,s.valueDiffMinor,s.balanceValueMinor,s.rateMinor);
 }
 db.run("UPDATE p_doc SET sealed=1 WHERE tenant=? AND id=?",a.tenant,doc);
 return {...result,replayed:false};
}
function line(acc,debit,credit){cents(debit);cents(credit);OK((debit>0)!==(credit>0),"Zero or contradictory posting");return {account:acc,debit,credit};}
export function postReferenceInvoice(db,a,command){
 OK(command&&typeof command==="object"&&!Array.isArray(command),"Invalid invoice");
 const {id:doc,kind,date,item,quantity,unitPrice,discount,included=false}=command;
 id(doc);id(item);authority(a,"invoice:post",date);currency(a);
 OK(Object.keys(command).every(k=>["id","kind","date","item","quantity","unitPrice","discount","included"].includes(k)),"Unsupported invoice input");
 OK(["Sales Invoice","Purchase Invoice"].includes(kind),"Unsupported invoice type");
 const itemPolicy=a.items[item];OK(itemPolicy&&typeof itemPolicy.wholeUnit==="boolean"&&typeof itemPolicy.stock==="boolean","Unauthorized item");
 const sales=kind==="Sales Invoice";
 const taxRate=a.taxRateBps;OK(Number.isInteger(taxRate),"Tax policy unavailable");
 const calc=calculateReferenceInvoice({lines:[{quantity,unitPrice}],wholeUnit:itemPolicy.wholeUnit,taxRateBps:taxRate,discount,included});
 OK(calc.totalMinor>0,"Zero invoice not supported");
 const payload=JSON.stringify({command:{doc,kind,date,item,quantity,unitPrice,discount,included},policy:{taxRate,accounts:a.accounts,item:itemPolicy,currency:a.currency}});
 return db.transaction(()=>{
  const prior=existing(db,a,doc,payload);if(prior)return prior;
  const party=account(a,sales?"receivable":"payable"),vat=account(a,sales?"outputTax":"inputTax");
  const gl=[];let stock=null;
  if(itemPolicy.stock){
   OK(itemPolicy.wholeUnit&&/^\d+$/.test(quantity)&&Number.isSafeInteger(Number(quantity))&&Number(quantity)>0,"Unsupported stock quantity");
   const q=Number(quantity),warehouse=id(itemPolicy.warehouse);
   const prev=stockState(db,a,item,warehouse);
   OK(!prev||date>=prev.date,"Backdated valuation not supported");
   const oldQty=prev?.balance_qty||0,oldValue=prev?.balance_value||0;
   let rate,valueDiff,balanceQty,balanceValue;
   if(sales){
    OK(prev&&oldQty>=q,"Insufficient stock");
    rate=prev.rate;OK(oldValue===cents(oldQty*rate),"Unproven valuation state");
    valueDiff=-cents(q*rate);balanceQty=oldQty-q;balanceValue=oldValue+valueDiff;
    gl.push(line(account(a,"expense"),-valueDiff,0),line(account(a,"inventory"),0,-valueDiff));
   }else{
    OK(calc.netMinor%q===0,"Fractional inventory valuation not supported");
    rate=calc.netMinor/q;OK(rate>0&&(!oldQty||prev.rate===rate),"Mixed-cost valuation requires native contract");
    valueDiff=calc.netMinor;balanceQty=oldQty+q;balanceValue=add(oldValue,valueDiff);
   }
   OK(Number.isSafeInteger(balanceQty)&&balanceQty>=0&&balanceValue===cents(balanceQty*rate),"Inventory valuation mismatch");
   stock={item,warehouse,seq:(prev?.seq||0)+1,quantity:sales?-q:q,balanceQty,rateMinor:rate,balanceValueMinor:balanceValue,valueDiffMinor:valueDiff};
  }
  if(sales){
   gl.push(line(party,calc.totalMinor,0),line(account(a,"revenue"),0,calc.netMinor));
   if(calc.taxMinor)gl.push(line(vat,0,calc.taxMinor));
  }else{
   gl.push(line(account(a,itemPolicy.stock?"inventory":"expense"),calc.netMinor,0),line(party,0,calc.totalMinor));
   if(calc.taxMinor)gl.push(line(vat,calc.taxMinor,0));
  }
  const result={id:doc,kind,date,calculation:calc,gl,ple:{invoice:doc,account:party,amountMinor:calc.totalMinor},stock};
  return persist(db,a,doc,kind,date,payload,result);
 });
}
export function invoiceOutstanding(db,a,invoice){
 id(invoice);OK(a&&a.capabilities?.includes("invoice:read"),"Permission denied");
 const doc=db.rows("SELECT kind,sealed FROM p_doc WHERE tenant=? AND id=?",a.tenant,invoice)[0];
 OK(doc?.sealed===1&&["Sales Invoice","Purchase Invoice"].includes(doc.kind),"Unknown invoice");
 return cents(db.rows("SELECT COALESCE(SUM(amount),0) AS amount FROM p_ple WHERE tenant=? AND invoice=?",a.tenant,invoice)[0].amount);
}
export function postReferenceReceipt(db,a,command){
 OK(command&&typeof command==="object"&&!Array.isArray(command),"Invalid receipt");
 const {id:doc,date,invoice,amountMinor}=command;id(doc);id(invoice);authority(a,"payment:post",date);currency(a);
 OK(Object.keys(command).every(k=>["id","date","invoice","amountMinor"].includes(k))&&cents(amountMinor)>0,"Unsupported receipt");
 const payload=JSON.stringify({doc,date,invoice,amountMinor,accounts:a.accounts});
 return db.transaction(()=>{
  const prior=existing(db,a,doc,payload);if(prior)return prior;
  const d=db.rows("SELECT date,kind,sealed FROM p_doc WHERE tenant=? AND id=?",a.tenant,invoice)[0];
  OK(d?.sealed===1&&d.kind==="Sales Invoice"&&date>=d.date,"Unknown or future receivable");
  const outstanding=db.rows("SELECT COALESCE(SUM(amount),0) AS amount FROM p_ple WHERE tenant=? AND invoice=?",a.tenant,invoice)[0].amount;
  OK(cents(outstanding)>=amountMinor,"Payment exceeds outstanding");
  const result={id:doc,kind:"Payment Entry",date,gl:[line(account(a,"cash"),amountMinor,0),line(account(a,"receivable"),0,amountMinor)],ple:{invoice,account:account(a,"receivable"),amountMinor:-amountMinor},stock:null};
  return persist(db,a,doc,"Payment Entry",date,payload,result);
 });
}
