// Retail checkout is an internal operational path until fiscal clearance
// is implemented. Its invoice/settlement sources are created by the shared
// workspace posting services inside one store transaction.
import {calculateReferenceInvoice} from '../src/exact-invoice-calculation.mjs';
import {minorPrice,planPOSTenders,planPOSRefund,planPOSClose} from './pos-calculation.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const login=v=>typeof v==='string'&&/^[a-z][a-z0-9_.-]{2,39}$/.test(v);
const txt=(v,n=120)=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=n&&!/[\u0000-\u001f\u007f]/.test(v);
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString().slice(0,10)===v;
const money=v=>Number.isSafeInteger(v)&&v>=0&&v<=1e12;
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const canonical=v=>JSON.stringify(stable(v));
const schema=[
 "CREATE TABLE IF NOT EXISTS ps_terminal(tenant TEXT NOT NULL,id TEXT NOT NULL,number TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,number),UNIQUE(tenant,request)) STRICT",
 "CREATE TABLE IF NOT EXISTS ps_price(tenant TEXT NOT NULL,id TEXT NOT NULL,terminal TEXT NOT NULL,item TEXT NOT NULL,day TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),FOREIGN KEY(tenant,terminal) REFERENCES ps_terminal(tenant,id)) STRICT",
 "CREATE INDEX IF NOT EXISTS ps_price_lookup ON ps_price(tenant,terminal,item,day,id)",
 "CREATE TABLE IF NOT EXISTS ps_shift(tenant TEXT NOT NULL,id TEXT NOT NULL,terminal TEXT NOT NULL,operator TEXT NOT NULL,day TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),FOREIGN KEY(tenant,terminal) REFERENCES ps_terminal(tenant,id)) STRICT",
 "CREATE INDEX IF NOT EXISTS ps_shift_terminal ON ps_shift(tenant,terminal,day)",
 "CREATE TABLE IF NOT EXISTS ps_sale(tenant TEXT NOT NULL,id TEXT NOT NULL,shift TEXT NOT NULL,invoice TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL,result TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),UNIQUE(tenant,invoice),FOREIGN KEY(tenant,shift) REFERENCES ps_shift(tenant,id),FOREIGN KEY(tenant,invoice) REFERENCES p_doc(tenant,id)) STRICT",
 "CREATE TABLE IF NOT EXISTS ps_refund(tenant TEXT NOT NULL,id TEXT NOT NULL,shift TEXT NOT NULL,sale TEXT NOT NULL,credit TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL,result TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),UNIQUE(tenant,credit),FOREIGN KEY(tenant,shift) REFERENCES ps_shift(tenant,id),FOREIGN KEY(tenant,sale) REFERENCES ps_sale(tenant,id),FOREIGN KEY(tenant,credit) REFERENCES p_doc(tenant,id)) STRICT",
 "CREATE TABLE IF NOT EXISTS ps_payment(tenant TEXT NOT NULL,id TEXT NOT NULL,shift TEXT NOT NULL,sale TEXT,refund TEXT,method TEXT NOT NULL,amount INTEGER NOT NULL CHECK(amount>0),account TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN('Cash','Electronic')),PRIMARY KEY(tenant,id),FOREIGN KEY(tenant,shift) REFERENCES ps_shift(tenant,id),FOREIGN KEY(tenant,sale) REFERENCES ps_sale(tenant,id),FOREIGN KEY(tenant,refund) REFERENCES ps_refund(tenant,id),FOREIGN KEY(tenant,id) REFERENCES p_doc(tenant,id),CHECK((sale IS NOT NULL)<>(refund IS NOT NULL)),UNIQUE(tenant,sale,method),UNIQUE(tenant,refund,method)) STRICT",
 "CREATE INDEX IF NOT EXISTS ps_payment_shift ON ps_payment(tenant,shift)",
 "CREATE INDEX IF NOT EXISTS ps_refund_sale ON ps_refund(tenant,sale)",
 "CREATE TABLE IF NOT EXISTS ps_close(tenant TEXT NOT NULL,id TEXT NOT NULL,shift TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL,result TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),UNIQUE(tenant,shift),FOREIGN KEY(tenant,shift) REFERENCES ps_shift(tenant,id)) STRICT",
 ...['ps_terminal','ps_price','ps_shift','ps_sale','ps_refund','ps_payment','ps_close'].flatMap(t=>["CREATE TRIGGER IF NOT EXISTS "+t+"_update BEFORE UPDATE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable POS record'); END","CREATE TRIGGER IF NOT EXISTS "+t+"_delete BEFORE DELETE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable POS record'); END"]),
 "CREATE TRIGGER IF NOT EXISTS ps_shift_open BEFORE INSERT ON ps_shift WHEN EXISTS(SELECT 1 FROM ps_shift s WHERE s.tenant=NEW.tenant AND s.terminal=NEW.terminal AND NOT EXISTS(SELECT 1 FROM ps_close c WHERE c.tenant=s.tenant AND c.shift=s.id)) BEGIN SELECT RAISE(ABORT,'POS terminal already has an open shift'); END",
 ...['ps_sale','ps_refund'].map(t=>"CREATE TRIGGER IF NOT EXISTS "+t+"_open BEFORE INSERT ON "+t+" WHEN EXISTS(SELECT 1 FROM ps_close c WHERE c.tenant=NEW.tenant AND c.shift=NEW.shift) BEGIN SELECT RAISE(ABORT,'POS shift is closed'); END"),
 "CREATE TRIGGER IF NOT EXISTS ps_sale_source BEFORE INSERT ON ps_sale WHEN NOT EXISTS(SELECT 1 FROM p_doc d JOIN ps_shift s ON s.tenant=d.tenant AND s.id=NEW.shift WHERE d.tenant=NEW.tenant AND d.id=NEW.invoice AND d.sealed=1 AND d.kind='Sales Invoice' AND d.date=s.day AND json_extract(d.result,'$.calculation.totalMinor')=json_extract(NEW.result,'$.totalMinor')) BEGIN SELECT RAISE(ABORT,'Invalid POS invoice source'); END",
 "CREATE TRIGGER IF NOT EXISTS ps_refund_source BEFORE INSERT ON ps_refund WHEN NOT EXISTS(SELECT 1 FROM p_doc d JOIN ps_sale s ON s.tenant=d.tenant AND s.id=NEW.sale JOIN ps_shift sh ON sh.tenant=d.tenant AND sh.id=NEW.shift WHERE d.tenant=NEW.tenant AND d.id=NEW.credit AND d.sealed=1 AND d.kind='Sales Return' AND d.date=sh.day AND json_extract(d.result,'$.original')=s.invoice AND -json_extract(d.result,'$.calculation.totalMinor')=json_extract(NEW.result,'$.totalMinor')) BEGIN SELECT RAISE(ABORT,'Invalid POS credit source'); END",
 "CREATE TRIGGER IF NOT EXISTS ps_payment_source BEFORE INSERT ON ps_payment WHEN NOT EXISTS(SELECT 1 FROM p_doc d JOIN ps_shift sh ON sh.tenant=d.tenant AND sh.id=NEW.shift JOIN g_account a ON a.tenant=d.tenant AND a.code=NEW.account WHERE d.tenant=NEW.tenant AND d.id=NEW.id AND d.sealed=1 AND d.date=sh.day AND a.root='Asset' AND a.active=1 AND a.control=CASE NEW.kind WHEN 'Cash' THEN 'cash' ELSE 'bank' END AND json_extract(d.payload,'$.policy.paymentAccount')=a.code||' - '||a.name AND json_extract(d.result,'$.amountMinor')=NEW.amount AND json_array_length(d.result,'$.pleRows')=1 AND ((NEW.sale IS NOT NULL AND d.kind='Allocated Payment' AND json_extract(d.result,'$.direction')='Receive' AND json_extract(d.result,'$.pleRows[0].amountMinor')=-NEW.amount AND EXISTS(SELECT 1 FROM ps_sale s WHERE s.tenant=d.tenant AND s.id=NEW.sale AND s.shift=NEW.shift AND s.invoice=json_extract(d.result,'$.pleRows[0].invoice'))) OR (NEW.refund IS NOT NULL AND d.kind='Credit Refund' AND json_extract(d.result,'$.direction')='Pay' AND json_extract(d.result,'$.pleRows[0].amountMinor')=NEW.amount AND EXISTS(SELECT 1 FROM ps_refund s WHERE s.tenant=d.tenant AND s.id=NEW.refund AND s.shift=NEW.shift AND s.credit=json_extract(d.result,'$.pleRows[0].invoice'))))) BEGIN SELECT RAISE(ABORT,'Invalid POS tender source'); END"
];
export function initializePOS(db){db.transaction(()=>{for(const q of schema)db.run(q);});}
function authorize(a,cap){ok(a&&key(a.tenant)&&login(a.login)&&a.capabilities?.includes(cap),'Permission denied');}
function read(db,a,t,k,v){return db.rows('SELECT * FROM '+t+' WHERE tenant=? AND '+k+'=?',a.tenant,v)[0];}
function replay(db,a,t,v){const r=read(db,a,t,'request',v.requestId);if(r){ok(r.input===canonical(v),'POS request conflict');return {...r,replayed:true};}return null;}
function next(db,a,t,prefix){const n=db.rows('SELECT COUNT(*) n FROM '+t+' WHERE tenant=?',a.tenant)[0].n+1;ok(n<=2000,'POS capacity reached');return prefix+String(n).padStart(8,'0');}
function terminal(db,a,id){const row=read(db,a,'ps_terminal','id',id);ok(row,'Unknown POS terminal');return {row,input:JSON.parse(row.input)};}
function customer(db,a,id){ok(db.rows("SELECT 1 FROM w_party WHERE tenant=? AND code=? AND kind='Customer'",a.tenant,id).length,'Unknown POS customer');}
function methodAccount(db,a,m){ok(db.rows('SELECT 1 FROM g_account WHERE tenant=? AND code=? AND active=1 AND root=\'Asset\' AND control=?',a.tenant,m.account,m.kind==='Cash'?'cash':'bank').length,'Invalid POS payment account');}
function permitted(a,t){return t.input.operators.includes(a.login);}
function supervisor(a){return a.capabilities?.includes('pos:admin');}
function activeShift(db,a,id,{closed=false,manage=false}={}){
 const s=read(db,a,'ps_shift','id',id);ok(s,'Unknown POS shift');
 const t=terminal(db,a,s.terminal);ok(s.operator===a.login&&permitted(a,t)||manage&&supervisor(a),'Permission denied');
 const close=read(db,a,'ps_close','shift',id);
 ok(closed||!close,'POS shift is closed');return {s,t,close};
}
function priceAt(db,a,t,item,day){return db.rows('SELECT * FROM ps_price WHERE tenant=? AND terminal=? AND item=? AND day<=? ORDER BY day DESC,id DESC LIMIT 1',a.tenant,t,item,day)[0];}
function payments(db,a,shift){return db.rows('SELECT * FROM ps_payment WHERE tenant=? AND shift=? ORDER BY id',a.tenant,shift).map(r=>({method:r.method,kind:r.kind,amountMinor:r.amount,sale:r.sale,refund:r.refund,id:r.id}));}
function shiftSummary(db,a,s,counted){const rows=payments(db,a,s.id);return planPOSClose(JSON.parse(s.input).openingCashMinor,rows.filter(p=>p.sale),rows.filter(p=>p.refund),counted);}
function existingSource(db,a,id,request){const r=read(db,a,'w_request','request',request);ok(r&&r.doc===id,'Missing POS source request');return r;}

export function createPOSTerminal(db,a,v,created=new Date().toISOString()){
 authorize(a,'pos:admin');ok(exact(v,['requestId','number','name','warehouse','customer','taxInclusive','operators','methods'])&&key(v.requestId)&&key(v.number)&&txt(v.name)&&key(v.warehouse)&&key(v.customer)&&typeof v.taxInclusive==='boolean'&&Array.isArray(v.operators)&&v.operators.length>0&&v.operators.length<=30&&v.operators.every(login)&&new Set(v.operators).size===v.operators.length&&Array.isArray(v.methods)&&v.methods.length>0&&v.methods.length<=8,'Invalid POS terminal');
 return db.transaction(()=>{const old=replay(db,a,'ps_terminal',v);if(old)return old;
  ok(db.rows('SELECT 1 FROM w_warehouse WHERE tenant=? AND code=?',a.tenant,v.warehouse).length,'Invalid POS warehouse');customer(db,a,v.customer);
  const seen=new Set();let cash=0;for(const m of v.methods){ok(exact(m,['method','kind','account'])&&key(m.method)&&['Cash','Electronic'].includes(m.kind)&&key(m.account)&&!seen.has(m.method),'Invalid POS method');seen.add(m.method);if(m.kind==='Cash')cash++;methodAccount(db,a,m);}
  ok(cash<=1,'Only one cash drawer per POS terminal');
  const id=next(db,a,'ps_terminal','POS-T-');db.run('INSERT INTO ps_terminal VALUES(?,?,?,?,?,?,?)',a.tenant,id,v.number.toUpperCase(),v.requestId,canonical(v),a.login,created);return {...read(db,a,'ps_terminal','id',id),replayed:false};
 });
}
export function setPOSPrice(db,a,v,created=new Date().toISOString()){
 authorize(a,'pos:admin');ok(exact(v,['requestId','terminal','item','date','priceMinor'])&&key(v.requestId)&&key(v.terminal)&&key(v.item)&&date(v.date)&&money(v.priceMinor)&&v.priceMinor>0,'Invalid POS price');
 return db.transaction(()=>{const old=replay(db,a,'ps_price',v);if(old)return old;terminal(db,a,v.terminal);
  ok(db.rows('SELECT 1 FROM w_item WHERE tenant=? AND code=?',a.tenant,v.item).length,'Unknown POS item');
  const latest=db.rows('SELECT MAX(day) day FROM ps_price WHERE tenant=? AND terminal=? AND item=?',a.tenant,v.terminal,v.item)[0].day;
  ok(!latest||v.date>=latest,'POS price cannot be backdated');
  const id=next(db,a,'ps_price','POS-P-');db.run('INSERT INTO ps_price VALUES(?,?,?,?,?,?,?,?,?)',a.tenant,id,v.terminal,v.item,v.date,v.requestId,canonical(v),a.login,created);return {...read(db,a,'ps_price','id',id),replayed:false};
 });
}
export function openPOSShift(db,a,v,created=new Date().toISOString()){
 authorize(a,'pos:operate');ok(exact(v,['requestId','terminal','date','openingCashMinor'])&&key(v.requestId)&&key(v.terminal)&&date(v.date)&&money(v.openingCashMinor),'Invalid POS shift');
 return db.transaction(()=>{const t=terminal(db,a,v.terminal);ok(permitted(a,t),'Permission denied');const old=replay(db,a,'ps_shift',v);if(old){ok(old.operator===a.login,'Permission denied');return old;}
  ok(t.input.methods.some(m=>m.kind==='Cash')||v.openingCashMinor===0,'No cash drawer configured');
  const latest=db.rows('SELECT MAX(day) day FROM ps_shift WHERE tenant=? AND terminal=?',a.tenant,v.terminal)[0].day;
  ok(!latest||v.date>=latest,'POS shift cannot be backdated');
  const id=next(db,a,'ps_shift','POS-S-');db.run('INSERT INTO ps_shift VALUES(?,?,?,?,?,?,?,?,?)',a.tenant,id,t.row.id,a.login,v.date,v.requestId,canonical(v),a.login,created);return {...read(db,a,'ps_shift','id',id),replayed:false};
 });
}
function quoteCartInput(db,a,s,t,chosen,requested){
 const party=chosen??t.input.customer;customer(db,a,party);
 ok(Array.isArray(requested)&&requested.length>0&&requested.length<=100,'Invalid POS lines');
 const seen=new Set(),priceRefs=[],policies=[],lines=requested.map(l=>{
  ok(exact(l,['item','quantity'])&&key(l.item)&&typeof l.quantity==='string'&&/^\d+(\.\d{1,6})?$/.test(l.quantity)&&Number(l.quantity)>0&&!seen.has(l.item),'Invalid or duplicate POS item');seen.add(l.item);
  const item=read(db,a,'w_item','code',l.item),price=priceAt(db,a,t.row.id,l.item,s.day);ok(item&&price,'POS item has no authorized price');
  priceRefs.push(price.id);policies.push(!!item.whole);return {item:l.item,quantity:l.quantity,unitPrice:minorPrice(JSON.parse(price.input).priceMinor),...(item.stock?{warehouse:t.input.warehouse}:{})};
 });
 const c=read(db,a,'w_company','tenant',a.tenant); // ensure current tenant policy
 ok(c,'Complete company setup first');
 const calculation=calculateReferenceInvoice({lines:lines.map((l,i)=>({...l,wholeUnit:policies[i]})),wholeUnit:false,taxRateBps:c.tax_bps,discount:'0',included:t.input.taxInclusive});
 return {party,lines,priceRefs,calculation,date:s.day,terminal:t.row.id};
}
export function quotePOSCart(db,a,v){
 authorize(a,'pos:operate');ok(v&&key(v.shift)&&(v.customer===null||key(v.customer)),'Invalid POS cart');
 const {s,t}=activeShift(db,a,v.shift);return quoteCartInput(db,a,s,t,v.customer,v.lines);
}
export function POSCartShift(db,a,id,manage=false,closed=false){
 authorize(a,'pos:operate');return activeShift(db,a,id,{manage,closed});
}
export function postPOSSale(db,a,v,postInvoice,postPayment,created=new Date().toISOString()){
 authorize(a,'pos:operate');ok(exact(v,['requestId','shift','customer','lines','payments'])&&key(v.requestId)&&key(v.shift)&&(v.customer===null||key(v.customer))&&Array.isArray(v.lines)&&v.lines.length>0&&v.lines.length<=100,'Invalid POS sale');
 return db.transaction(()=>{const old=replay(db,a,'ps_sale',v);if(old){activeShift(db,a,old.shift,{closed:true});return old;}
  const {s,t}=activeShift(db,a,v.shift),{party,priceRefs,lines,calculation}=quoteCartInput(db,a,s,t,v.customer,v.lines);
  const id=next(db,a,'ps_sale','POS-X-'),command={requestId:'pos-sale:'+id,kind:'Sales Invoice',date:s.day,party,lines,discount:'0',included:t.input.taxInclusive};
  const invoice=postInvoice(command);ok(canonical(invoice.calculation)===canonical(calculation),'POS authoritative quote mismatch');existingSource(db,a,invoice.id,command.requestId);
  const plan=planPOSTenders(t.input.methods,v.payments,invoice.calculation.totalMinor);
  const refs=plan.rows.map((p,i)=>{const cmd={requestId:'pos-pay:'+id+':'+(i+1),date:s.day,direction:'Receive',party,account:p.account,amountMinor:p.amountMinor,allocations:[{invoice:invoice.id,amountMinor:p.amountMinor}]},pay=postPayment(cmd);existingSource(db,a,pay.id,cmd.requestId);
   ok(pay.amountMinor===p.amountMinor&&pay.direction==='Receive','POS payment mismatch');return {...p,id:pay.id};});
  const result={shift:s.id,terminal:t.row.id,party,invoice:invoice.id,totalMinor:plan.totalMinor,changeMinor:plan.changeMinor,cashMinor:plan.cashMinor,priceRefs,payments:refs};
  db.run('INSERT INTO ps_sale VALUES(?,?,?,?,?,?,?,?,?)',a.tenant,id,s.id,invoice.id,v.requestId,canonical(v),canonical(result),a.login,created);
  for(const p of refs)db.run('INSERT INTO ps_payment VALUES(?,?,?,?,?,?,?,?,?)',a.tenant,p.id,s.id,id,null,p.method,p.amountMinor,p.account,p.kind);
  return {...read(db,a,'ps_sale','id',id),replayed:false};
 });
}
export function postPOSRefund(db,a,v,postCredit,postRefund,created=new Date().toISOString()){
 authorize(a,'pos:operate');ok(exact(v,['requestId','shift','sale','lines','payments','reason'])&&key(v.requestId)&&key(v.shift)&&key(v.sale)&&Array.isArray(v.lines)&&v.lines.length>0&&v.lines.length<=100&&txt(v.reason,256),'Invalid POS refund');
 return db.transaction(()=>{const old=replay(db,a,'ps_refund',v);if(old){activeShift(db,a,old.shift,{closed:true,manage:true});return old;}
  const {s,t}=activeShift(db,a,v.shift,{manage:true}),sale=read(db,a,'ps_sale','id',v.sale);ok(sale,'Unknown POS sale');
  const origin=JSON.parse(sale.result),originalShift=read(db,a,'ps_shift','id',sale.shift);
  ok(originalShift.terminal===s.terminal&&s.day>=originalShift.day,'POS refund must use original terminal and valid date');
  const id=next(db,a,'ps_refund','POS-R-'),cmd={requestId:'pos-credit:'+id,original:sale.invoice,date:s.day,lines:v.lines},credit=postCredit(cmd);existingSource(db,a,credit.id,cmd.requestId);
  const prior=new Map();for(const r of db.rows('SELECT p.method,p.amount FROM ps_payment p JOIN ps_refund f ON f.tenant=p.tenant AND f.id=p.refund WHERE f.tenant=? AND f.sale=?',a.tenant,sale.id))prior.set(r.method,(prior.get(r.method)??0)+r.amount);
  const plan=planPOSRefund(t.input.methods,v.payments,-credit.calculation.totalMinor,origin.payments,prior);
  ok(plan.cashMinor<=shiftSummary(db,a,s,0).expectedCashMinor,'Insufficient accountable till cash for refund');
  const refs=plan.rows.map((p,i)=>{const command={requestId:'pos-refund:'+id+':'+(i+1),date:s.day,direction:'Pay',party:origin.party,account:p.account,amountMinor:p.amountMinor,allocations:[{credit:credit.id,amountMinor:p.amountMinor}]},pay=postRefund(command);existingSource(db,a,pay.id,command.requestId);
   ok(pay.amountMinor===p.amountMinor&&pay.direction==='Pay','POS refund mismatch');return {...p,id:pay.id};});
  const result={shift:s.id,sale:sale.id,credit:credit.id,totalMinor:plan.totalMinor,cashMinor:plan.cashMinor,payments:refs};
  db.run('INSERT INTO ps_refund VALUES(?,?,?,?,?,?,?,?,?,?)',a.tenant,id,s.id,sale.id,credit.id,v.requestId,canonical(v),canonical(result),a.login,created);
  for(const p of refs)db.run('INSERT INTO ps_payment VALUES(?,?,?,?,?,?,?,?,?)',a.tenant,p.id,s.id,null,id,p.method,p.amountMinor,p.account,p.kind);
  return {...read(db,a,'ps_refund','id',id),replayed:false};
 });
}
export function closePOSShift(db,a,v,created=new Date().toISOString()){
 authorize(a,'pos:operate');ok(exact(v,['requestId','shift','countedCashMinor','reason'])&&key(v.requestId)&&key(v.shift)&&money(v.countedCashMinor)&&(v.reason===''||txt(v.reason,256)),'Invalid POS close');
 return db.transaction(()=>{const old=replay(db,a,'ps_close',v);if(old){activeShift(db,a,v.shift,{closed:true,manage:true});return old;}
  const {s,t}=activeShift(db,a,v.shift,{manage:true});ok(t.input.methods.some(m=>m.kind==='Cash')||v.countedCashMinor===0,'No cash drawer configured');
  if(db.rows("SELECT 1 FROM sqlite_master WHERE type='table' AND name='ps_cart'").length)ok(!db.rows("SELECT 1 FROM ps_cart c WHERE c.tenant=? AND c.shift=? AND NOT EXISTS(SELECT 1 FROM ps_cart_final f WHERE f.tenant=c.tenant AND f.cart=c.id) LIMIT 1",a.tenant,s.id).length,'Complete or cancel all POS drafts before shift close');
  const result=shiftSummary(db,a,s,v.countedCashMinor);ok((result.differenceMinor===0&&s.operator===a.login)||v.reason!=='','Cash difference or supervisor close requires reason');
  const id=next(db,a,'ps_close','POS-C-');db.run('INSERT INTO ps_close VALUES(?,?,?,?,?,?,?,?)',a.tenant,id,s.id,v.requestId,canonical(v),canonical(result),a.login,created);return {...read(db,a,'ps_close','id',id),replayed:false};
 });
}
export function POSState(db,a){
 authorize(a,'pos:operate');const admin=supervisor(a),terminals=db.rows('SELECT * FROM ps_terminal WHERE tenant=? ORDER BY id',a.tenant).filter(t=>admin||JSON.parse(t.input).operators.includes(a.login));
 const ids=new Set(terminals.map(t=>t.id)),shifts=db.rows('SELECT * FROM ps_shift WHERE tenant=? ORDER BY id',a.tenant).filter(s=>ids.has(s.terminal)&&(admin||s.operator===a.login));
 const shiftIds=new Set(shifts.map(s=>s.id)),closes=new Map(db.rows('SELECT * FROM ps_close WHERE tenant=?',a.tenant).filter(c=>shiftIds.has(c.shift)).map(c=>[c.shift,c]));
 const prices=db.rows('SELECT * FROM ps_price WHERE tenant=? ORDER BY id',a.tenant).filter(p=>ids.has(p.terminal));
 const byShift=new Map();for(const p of db.rows('SELECT * FROM ps_payment WHERE tenant=? ORDER BY id',a.tenant)){if(!shiftIds.has(p.shift))continue;if(!byShift.has(p.shift))byShift.set(p.shift,[]);byShift.get(p.shift).push({method:p.method,kind:p.kind,amountMinor:p.amount,sale:p.sale,refund:p.refund});}
 const redact=t=>{const v=JSON.parse(t.input);return {id:t.id,number:t.number,input:canonical({name:v.name,warehouse:v.warehouse,customer:v.customer,taxInclusive:v.taxInclusive,methods:v.methods.map(m=>({method:m.method,kind:m.kind}))})};};
 const redactResult=r=>{const v=JSON.parse(r.result);return {...r,result:canonical({...v,payments:v.payments.map(({account,...p})=>p)})};};
 return {terminals:admin?terminals:terminals.map(redact),prices,shifts:shifts.map(s=>{const rows=byShift.get(s.id)??[],close=closes.get(s.id)??null,summary=planPOSClose(JSON.parse(s.input).openingCashMinor,rows.filter(p=>p.sale),rows.filter(p=>p.refund),close?JSON.parse(close.input).countedCashMinor:0);return {...s,close,summary:close?summary:{...summary,countedCashMinor:null,differenceMinor:null}};}),sales:db.rows('SELECT * FROM ps_sale WHERE tenant=? ORDER BY id',a.tenant).filter(s=>shiftIds.has(s.shift)).map(s=>admin?s:redactResult(s)),refunds:db.rows('SELECT * FROM ps_refund WHERE tenant=? ORDER BY id',a.tenant).filter(s=>shiftIds.has(s.shift)).map(s=>admin?s:redactResult(s))};
}

export function POSRecord(db,a,id){
 authorize(a,'pos:operate');
 const sale=id.startsWith('POS-X-')?read(db,a,'ps_sale','id',id):null,refund=id.startsWith('POS-R-')?read(db,a,'ps_refund','id',id):null,close=id.startsWith('POS-C-')?read(db,a,'ps_close','id',id):null;
 const row=sale??refund??close;if(!row)return null;
 const {s,t}=activeShift(db,a,row.shift,{closed:true,manage:true});
 if(close)return {kind:'Close',id:row.id,shift:s.id,terminal:t.row.number,date:s.day,operator:s.operator,reason:JSON.parse(row.input).reason,...JSON.parse(row.result)};
 const result=JSON.parse(row.result),docId=sale?sale.invoice:refund.credit,doc=read(db,a,'p_doc','id',docId),meta=read(db,a,'w_meta','id',docId);
 ok(doc&&meta&&doc.sealed===1,'Missing POS posting source');
 const calc=JSON.parse(doc.result).calculation,party=JSON.parse(meta.party_json),company=JSON.parse(meta.company_json),display=JSON.parse(meta.lines_json);
 ok(Math.abs(calc.totalMinor)===result.totalMinor&&calc.lines.length===display.length,'POS posting amount mismatch');
 return {kind:sale?'Sale':'Refund',id:row.id,document:docId,shift:s.id,terminal:t.row.number,date:s.day,company:company.legal_name,customer:party.name,operator:s.operator,netMinor:Math.abs(calc.netMinor),taxMinor:Math.abs(calc.taxMinor),totalMinor:Math.abs(calc.totalMinor),changeMinor:result.changeMinor??0,lines:display.map((l,i)=>({name:l.name,item:l.item,quantity:l.quantity,unitMinor:Math.abs(calc.lines[i].unitMinor),amountMinor:Math.abs(calc.lines[i].amountMinor)})),payments:result.payments.map(({account,...p})=>p)};
}
