// Owner's rule: no rounding difference may remain anywhere. Partial documents
// always add up to the document they settle, and an agreed tax-inclusive price
// is never changed or refused.
import test from 'node:test';import assert from 'node:assert/strict';import {existsSync,readFileSync} from 'node:fs';import {nodeStore} from '../src/node-store.mjs';
import {calculateReferenceInvoice} from '../src/exact-invoice-calculation.mjs';
import {taxShare} from '../src/exact-remainder.mjs';
import * as W from '../app/workspace.mjs';
const a={tenant:'WS-00000000-0000-4000-8000-000000000001',login:'owner',role:'owner'},b={...a,tenant:'WS-00000000-0000-4000-8000-000000000002'},date='2026-12-31';
const price=m=>(m/100).toFixed(2),keys=['netMinor','taxMinor','totalMinor'];
const sum=docs=>keys.map(k=>docs.reduce((n,d)=>n+d.calculation[k],0)),values=c=>keys.map(k=>c[k]);
function random(seed){return max=>{seed=(Math.imul(seed,1103515245)+12345)>>>0;return Math.floor(seed/4294967296*max);};}
function open(){
 const db=nodeStore();W.initializeWorkspace(db);W.saveCompany(db,a,{name:'Test',legalName:'شركة الاختبار',vat:'',city:'',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});
 for(const [code,kind] of [['C','Customer'],['V','Supplier']])W.saveParty(db,a,{code,name:code,kind,vat:'',city:''});
 W.saveItem(db,a,{code:'G',name:'Goods',stock:true,wholeUnit:true,warehouse:'MAIN'});W.saveItem(db,a,{code:'S',name:'Service',stock:false,wholeUnit:false,warehouse:null});
 W.issueStockEntry(db,a,{requestId:'stock',date,purpose:'Material Receipt',differenceAccount:'5101',memo:'m',lines:[{item:'G',warehouse:'MAIN',quantity:'100000',rateMinor:7}]});return db;
}
const line=(item,quantity,minor)=>({item,...(item==='G'?{warehouse:'MAIN'}:{}),quantity:String(quantity),unitPrice:price(minor)});
function settled(db,id){assert.equal(db.rows("SELECT COUNT(*) n FROM (SELECT SUM(g.debit-g.credit) v FROM p_gl g WHERE g.id IN (SELECT id FROM p_doc WHERE id=? OR json_extract(result,'$.original')=?) AND g.account IN (SELECT json_extract(payload,'$.policy.accounts.'||k.value) FROM p_doc,json_each('[\"receivable\",\"payable\",\"outputTax\",\"inputTax\"]') k WHERE p_doc.id=?) GROUP BY g.account HAVING v<>0)",id,id,id)[0].n,0,'VAT and party accounts of '+id);}
const roundTrip=db=>{const archive=W.workspaceExport(db,a),copy=nodeStore();W.initializeWorkspace(copy);W.restoreWorkspace(copy,b,archive);for(const t of ['p_doc','p_gl','p_ple','p_stock'])assert.deepEqual(copy.rows(`SELECT * FROM ${t} ORDER BY id`+(t==='p_gl'?',idx':t==='p_stock'?',line_idx':'')).map(r=>({...r,tenant:''})),db.rows(`SELECT * FROM ${t} ORDER BY id`+(t==='p_gl'?',idx':t==='p_stock'?',line_idx':'')).map(r=>({...r,tenant:''})),t);};

test('every tax-inclusive amount is accepted and its total is the agreed price',()=>{
 for(let n=1;n<=20000;n++){const c=calculateReferenceInvoice({lines:[{quantity:'1',unitPrice:price(n)}],wholeUnit:true,taxRateBps:1500,discount:'0',included:true});assert.equal(c.totalMinor,n);assert.equal(c.netMinor+c.taxMinor,n);assert.ok(Math.abs(c.taxMinor-c.netMinor*0.15)<=1);}
 const half=calculateReferenceInvoice({lines:[{quantity:'1',unitPrice:'0.50'}],wholeUnit:true,taxRateBps:1500,discount:'0',included:true});assert.deepEqual(values(half),[43,7,50]);
});
test('shares never exceed the whole and the last one closes it',()=>{
 const pick=random(7);for(let n=0;n<3000;n++){const baseNetMinor=1+pick(5000),baseTaxMinor=Math.round(baseNetMinor*0.15);let priorNetMinor=0,priorTaxMinor=0;
  while(priorNetMinor<baseNetMinor){const take=1+pick(baseNetMinor-priorNetMinor),tax=taxShare({baseNetMinor,baseTaxMinor,priorNetMinor,priorTaxMinor},take);assert.ok(tax>=0&&Math.abs(tax-take*baseTaxMinor/baseNetMinor)<=1);priorNetMinor+=take;priorTaxMinor+=tax;}assert.equal(priorTaxMinor,baseTaxMinor);}
});
test('partial returns of sales and purchases add up to the invoice, in the books and after an archive restore',()=>{
 const db=open(),pick=random(11);let shared=0;
 for(let n=0;n<70;n++){
  const kind=n%3===2?'Purchase Invoice':'Sales Invoice',included=pick(2)===1,lines=Array.from({length:1+pick(3)},()=>line(pick(2)&&kind==='Sales Invoice'?'G':'S',1+pick(6),7+pick(n%2?60:4000)));
  const bill=W.issueInvoice(db,a,{requestId:'i'+n,kind,date,party:kind==='Sales Invoice'?'C':'V',discount:'0',included,lines}),left=lines.map(l=>Number(l.quantity)),docs=[bill];
  if(included)assert.equal(bill.calculation.totalMinor,lines.reduce((t,l)=>t+Number(l.quantity)*Math.round(Number(l.unitPrice)*100),0));
  for(let k=0;left.some(Boolean);k++){const take=left.map((q,i)=>({originalLineIndex:i,quantity:q?pick(q+1):0})).filter(x=>x.quantity);if(!take.length)continue;
   const r=W.issueReturn(db,a,{requestId:'r'+n+'-'+k,original:bill.id,date,lines:take.map(x=>({...x,quantity:String(x.quantity)}))});shared+=!!r.taxShare;docs.push(r);for(const x of take)left[x.originalLineIndex]-=x.quantity;}
  assert.deepEqual(sum(docs),[0,0,0],JSON.stringify({kind,included,lines}));settled(db,bill.id);
 }
 assert.ok(shared>20);roundTrip(db);
});
test('partial bills, cancellations and milestone invoices add up to the order',()=>{
 const db=open(),pick=random(23);
 for(let n=0;n<36;n++){
  const sales=n%2===0,included=pick(2)===1,mixed=pick(2)===1,lines=[line('G',2+pick(7),3+pick(n%3?50:3000)),...(mixed?[line('S',1,50+pick(900))]:[])];
  const order=W.issueTrade(db,a,{requestId:'o'+n,kind:sales?'Sales Order':'Purchase Order',date,party:sales?'C':'V',discount:'0',included,original:null,lines}),docs=[];let left=Number(lines[0].quantity),k=0;
  W.issueFulfillment(db,a,{requestId:'f'+n,order:order.id,event:sales?'Deliver':'Receive',date,lines:[{lineIndex:0,quantity:left}]});
  const progress=()=>{let rest=order.calculation.lines[1].netMinor;for(let i=0;rest;i++){const netMinor=Math.min(rest,1+pick(rest));docs.push(W.issueServiceProgress(db,a,{requestId:'m'+n+'-'+i,order:order.id,date,reference:'M'+i,lines:[{lineIndex:1,netMinor}]},!sales));rest-=netMinor;}};
  if(mixed&&pick(2))progress();
  while(left){const quantity=1+pick(left),bill=W.issueFulfillment(db,a,{requestId:'b'+n+'-'+k++,order:order.id,event:'Bill',date,lines:[{lineIndex:0,quantity}]});docs.push(bill);left-=quantity;
   if(k<4&&pick(3)===0){let rest=quantity;const parts=[bill];while(rest){const q=1+pick(rest),c=W.issueFulfillmentCredit(db,a,{requestId:'c'+n+'-'+k+'-'+rest,original:bill.id,date,reason:'Correction',lines:[{originalLineIndex:0,quantity:String(q)}]});parts.push(c);docs.push(c);rest-=q;}assert.deepEqual(sum(parts),[0,0,0]);left+=quantity;}}
  if(mixed&&!docs.some(d=>db.rows('SELECT 1 FROM w_service_progress WHERE invoice=?',d.id).length))progress();
  assert.deepEqual(sum(docs),values(order.calculation),JSON.stringify({sales,included,lines}));
 }
 roundTrip(db);
});
test('repeated price credits close an invoice; a return after a note stays within the adjusted value',()=>{
 const db=open(),pick=random(31);
 for(let n=0;n<20;n++){const bill=W.issueInvoice(db,a,{requestId:'i'+n,kind:'Sales Invoice',date,party:'C',discount:'0',included:n%2===0,lines:[line('S',1,5+pick(90))]}),docs=[bill];let left=bill.calculation.netMinor;
  for(let k=0;left;k++){const netMinor=1+pick(left);docs.push(W.issueWorkspacePriceNote(db,a,{requestId:'n'+n+'-'+k,original:bill.id,date,direction:'Credit',reason:'Discount',lines:[{originalLineIndex:0,netMinor}]}));left-=netMinor;}assert.deepEqual(sum(docs),[0,0,0]);settled(db,bill.id);}
 const bill=W.issueInvoice(db,a,{requestId:'x',kind:'Sales Invoice',date,party:'C',discount:'0',included:false,lines:[line('S',10,1000)]});W.issueWorkspacePriceNote(db,a,{requestId:'xn',original:bill.id,date,direction:'Credit',reason:'Discount',lines:[{originalLineIndex:0,netMinor:1000}]});
 assert.throws(()=>W.issueReturn(db,a,{requestId:'xr',original:bill.id,date,lines:[{originalLineIndex:0,quantity:'10'}]}),/adjusted consideration/);roundTrip(db);
});
test('POS refunds one by one return exactly what was paid, and the quote equals the posted refund',()=>{
 const db=open(),pick=random(41),t=W.createWorkspacePOSTerminal(db,a,{requestId:'t',number:'T1',name:'Till',warehouse:'MAIN',customer:'C',taxInclusive:true,operators:['owner'],methods:[{method:'CASH',kind:'Cash',account:'1102'}]}),shift=W.openWorkspacePOSShift(db,a,{requestId:'s',terminal:t.id,date,openingCashMinor:0}).id;
 for(let n=0;n<18;n++){const priceMinor=7+pick(300),quantity=1+pick(5),paid=priceMinor*quantity;W.setWorkspacePOSPrice(db,a,{requestId:'p'+n,terminal:t.id,item:'G',date,priceMinor});
  const sale=W.postWorkspacePOSSale(db,a,{requestId:'q'+n,shift,customer:null,lines:[{item:'G',quantity:String(quantity)}],payments:[{method:'CASH',amountMinor:paid,tenderedMinor:paid}]});const sold=JSON.parse(sale.result);assert.equal(sold.totalMinor,paid);let back=0;
  for(let i=0;i<quantity;i++){const lines=[{originalLineIndex:0,quantity:'1'}],q=W.workspacePOSRefundQuote(db,a,{shift,sale:sale.id,lines});assert.equal(q.totalMinor,priceMinor);const r=W.postWorkspacePOSRefund(db,a,{requestId:'z'+n+'-'+i,shift,sale:sale.id,reason:'Return',lines,payments:[{method:'CASH',amountMinor:q.totalMinor}]});back+=JSON.parse(r.result).totalMinor;}
  assert.equal(back,paid);settled(db,sold.invoice);}
 roundTrip(db);
});
// Written by the release before this rule; its documents keep their amounts.
const file=new URL('./rounding-archive-before-shares.json',import.meta.url);
test('an archive with former rounding differences restores unchanged and then continues exactly',()=>{
 assert.ok(existsSync(file));const {archive,open:pending,settledWithDifference}=JSON.parse(readFileSync(file,'utf8')),db=nodeStore();W.initializeWorkspace(db);W.restoreWorkspace(db,a,archive);
 const related=id=>db.rows("SELECT result FROM p_doc WHERE id=? OR json_extract(result,'$.original')=? ORDER BY rowid",id,id).map(r=>JSON.parse(r.result));
 for(const r of archive.data.p_doc)assert.equal(db.rows('SELECT result FROM p_doc WHERE id=?',r.id)[0].result,r.result);
 assert.ok(settledWithDifference.length>0);for(const id of settledWithDifference)assert.notDeepEqual(sum(related(id)),[0,0,0]);
 W.issueReturn(db,a,{requestId:'last',original:pending,date,lines:[{originalLineIndex:0,quantity:'1'}]});assert.deepEqual(sum(related(pending)),[0,0,0]);
});
