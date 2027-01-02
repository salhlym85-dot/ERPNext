import {guardEquipmentSupplierPeriod,guardEquipmentDispatch,guardEquipmentBooking} from './equipment-identity.mjs';
// Operational daily equipment rental, separate from fiscal invoicing.
// A unit is either linked to an owned fixed asset or independently
// managed (e.g. leased equipment). No inventory movement is fabricated.
import {dailyRentalAmount,measuredRentalAmount,RENTAL_MEASURED_UNITS,validateRentalBooking,validateRentalDispatch,planRentalReturn,planRentalInterim,planRentalFinalBalance} from './rental-calculation.mjs';
import {emptyPrintDetails} from './commercial-print-data.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const txt=(v,max=120)=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString().slice(0,10)===v;
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const canonical=v=>JSON.stringify(Array.isArray(v)?v.map(x=>JSON.parse(canonical(x))):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,JSON.parse(canonical(v[k]))])):v);
const schema=[
 "CREATE TABLE IF NOT EXISTS r_unit(tenant TEXT NOT NULL,id TEXT NOT NULL,number TEXT NOT NULL,request TEXT NOT NULL,asset TEXT,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,number),UNIQUE(tenant,request),UNIQUE(tenant,asset),FOREIGN KEY(tenant,asset) REFERENCES a_asset(tenant,id)) STRICT",
 "CREATE TABLE IF NOT EXISTS r_contract(tenant TEXT NOT NULL,id TEXT NOT NULL,unit TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL,result TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),FOREIGN KEY(tenant,unit) REFERENCES r_unit(tenant,id)) STRICT",
 "CREATE INDEX IF NOT EXISTS r_contract_unit ON r_contract(tenant,unit)",
 "CREATE TABLE IF NOT EXISTS r_event(tenant TEXT NOT NULL,id TEXT NOT NULL,contract TEXT NOT NULL,request TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN('Dispatch','Return','Cancel')),input TEXT NOT NULL,result TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),UNIQUE(tenant,contract,kind),FOREIGN KEY(tenant,contract) REFERENCES r_contract(tenant,id)) STRICT",
  "CREATE TABLE IF NOT EXISTS r_invoice(tenant TEXT NOT NULL,id TEXT NOT NULL,contract TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL,result TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,contract),UNIQUE(tenant,request),FOREIGN KEY(tenant,contract) REFERENCES r_contract(tenant,id),FOREIGN KEY(tenant,id) REFERENCES p_doc(tenant,id)) STRICT",
 "CREATE TRIGGER IF NOT EXISTS r_invoice_valid BEFORE INSERT ON r_invoice WHEN NOT EXISTS(SELECT 1 FROM p_doc d JOIN r_event e ON e.tenant=d.tenant AND e.contract=NEW.contract AND e.kind='Return' WHERE d.tenant=NEW.tenant AND d.id=NEW.id AND d.kind='Sales Invoice' AND d.sealed=1 AND d.date>=json_extract(e.input,'$.date') AND json_extract(d.result,'$.calculation.netMinor')=json_extract(e.result,'$.amountMinor')) BEGIN SELECT RAISE(ABORT,'Invalid rental invoice source'); END",
 "CREATE TABLE IF NOT EXISTS r_progress(tenant TEXT NOT NULL,id TEXT NOT NULL,contract TEXT NOT NULL,request TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN('Interim','Final')),through TEXT NOT NULL,input TEXT NOT NULL,result TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),UNIQUE(tenant,contract,through,kind),FOREIGN KEY(tenant,contract) REFERENCES r_contract(tenant,id),FOREIGN KEY(tenant,id) REFERENCES p_doc(tenant,id)) STRICT",
 "CREATE INDEX IF NOT EXISTS r_progress_contract ON r_progress(tenant,contract,through)",
 "CREATE TRIGGER IF NOT EXISTS r_progress_valid BEFORE INSERT ON r_progress WHEN NOT EXISTS(SELECT 1 FROM p_doc d WHERE d.tenant=NEW.tenant AND d.id=NEW.id AND d.kind='Sales Invoice' AND d.sealed=1 AND d.date>=NEW.through AND json_extract(d.result,'$.calculation.netMinor')=json_extract(NEW.result,'$.netMinor')) OR EXISTS(SELECT 1 FROM r_invoice WHERE tenant=NEW.tenant AND contract=NEW.contract) OR EXISTS(SELECT 1 FROM r_progress WHERE tenant=NEW.tenant AND contract=NEW.contract AND (through>NEW.through OR through=NEW.through AND NEW.kind<>'Final' OR kind='Final')) BEGIN SELECT RAISE(ABORT,'Invalid rental progress invoice'); END",
 "CREATE TRIGGER IF NOT EXISTS r_invoice_no_periods BEFORE INSERT ON r_invoice WHEN EXISTS(SELECT 1 FROM r_progress WHERE tenant=NEW.tenant AND contract=NEW.contract) BEGIN SELECT RAISE(ABORT,'Periodic rental requires remaining-usage reconciliation'); END",
 "CREATE TRIGGER IF NOT EXISTS r_progress_event_evidence BEFORE INSERT ON r_progress WHEN NOT EXISTS(SELECT 1 FROM r_event e WHERE e.tenant=NEW.tenant AND e.contract=NEW.contract AND e.kind='Dispatch' AND json_extract(e.input,'$.date')<=json_extract(NEW.result,'$.from')) OR (NEW.kind='Final' AND NOT EXISTS(SELECT 1 FROM r_event e WHERE e.tenant=NEW.tenant AND e.contract=NEW.contract AND e.kind='Return' AND json_extract(e.input,'$.date')=NEW.through)) OR (NEW.kind='Interim' AND EXISTS(SELECT 1 FROM r_event e WHERE e.tenant=NEW.tenant AND e.contract=NEW.contract AND e.kind IN('Return','Cancel'))) BEGIN SELECT RAISE(ABORT,'Invalid periodic rental event evidence'); END",
 ...['r_unit','r_contract','r_event','r_invoice','r_progress'].flatMap(t=>["CREATE TRIGGER IF NOT EXISTS "+t+"_update BEFORE UPDATE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable rental history'); END","CREATE TRIGGER IF NOT EXISTS "+t+"_delete BEFORE DELETE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable rental history'); END"]),
 "CREATE TRIGGER IF NOT EXISTS r_event_order BEFORE INSERT ON r_event WHEN (NEW.kind IN('Dispatch','Cancel') AND EXISTS(SELECT 1 FROM r_event WHERE tenant=NEW.tenant AND contract=NEW.contract)) OR (NEW.kind='Return' AND NOT EXISTS(SELECT 1 FROM r_event WHERE tenant=NEW.tenant AND contract=NEW.contract AND kind='Dispatch')) BEGIN SELECT RAISE(ABORT,'Invalid rental event chronology'); END"
];
export function initializeRentals(db){db.transaction(()=>{for(const q of schema)db.run(q);});}
function auth(a){ok(a&&key(a.tenant)&&key(a.login)&&a.capabilities?.includes('rental:post'),'Permission denied');}
function read(db,a,t,k,id){return db.rows('SELECT * FROM '+t+' WHERE tenant=? AND '+k+'=?',a.tenant,id)[0];}
function replay(db,a,t,v){const r=read(db,a,t,'request',v.requestId);if(r){ok(r.input===canonical(v),'Rental request conflict');return {...r,replayed:true};}return null;}
function next(db,a,t,prefix,max){const n=db.rows('SELECT COUNT(*) n FROM '+t+' WHERE tenant=?',a.tenant)[0].n+1;ok(n<=max,'Rental capacity reached');return prefix+String(n).padStart(8,'0');}
function unitAvailable(db,a,u,historical=false,day=null){if(u.asset){const asset=read(db,a,'a_asset','id',u.asset);ok(asset&&(historical||!db.rows("SELECT 1 FROM a_asset_event WHERE tenant=? AND asset=? AND kind='Dispose'",a.tenant,u.asset).length)&&(!day||day>=JSON.parse(asset.input).date),'Owned rental asset unavailable');}}
function contractState(db,a,r,loaded=null){const v=JSON.parse(r.input),events=loaded?loaded.events:db.rows('SELECT * FROM r_event WHERE tenant=? AND contract=? ORDER BY id',a.tenant,r.id),dispatch=events.find(e=>e.kind==='Dispatch'),returned=events.find(e=>e.kind==='Return'),cancel=events.find(e=>e.kind==='Cancel');
 return {...r,...v,id:r.id,status:cancel?'Cancelled':returned?'Returned':dispatch?'Dispatched':'Booked',dispatched:dispatch?JSON.parse(dispatch.input).date:null,returned:returned?JSON.parse(returned.input).date:null,actual:returned?JSON.parse(returned.result):null,invoice:loaded?loaded.invoice:read(db,a,'r_invoice','contract',r.id)?.id??null};}
function contractsFor(db,a,unit){return db.rows('SELECT * FROM r_contract WHERE tenant=? AND unit=? ORDER BY id',a.tenant,unit).map(r=>contractState(db,a,r));}
export function registerRentalUnit(db,a,v,created=new Date().toISOString(),historical=false){
 auth(a);ok(exact(v,['requestId','number','name','asset','serviceItem'])&&key(v.requestId)&&key(v.number)&&txt(v.name)&&(v.asset===null||key(v.asset))&&key(v.serviceItem),'Invalid rental unit');
 return db.transaction(()=>{const old=replay(db,a,'r_unit',v);if(old)return old;
  ok(db.rows('SELECT 1 FROM w_item WHERE tenant=? AND code=? AND stock=0',a.tenant,v.serviceItem).length,'Rental billing item must be a service');
  unitAvailable(db,a,v,historical);ok(!read(db,a,'r_unit','number',v.number.toUpperCase())&&(!v.asset||!read(db,a,'r_unit','asset',v.asset)),'Duplicate rental unit');
  const id=next(db,a,'r_unit','RU-',99999999);db.run('INSERT INTO r_unit VALUES(?,?,?,?,?,?,?,?)',a.tenant,id,v.number.toUpperCase(),v.requestId,v.asset,canonical(v),a.login,created);return {...read(db,a,'r_unit','id',id),replayed:false};
 });
}
export function bookRental(db,a,v,created=new Date().toISOString(),historical=false){
 auth(a);const basic=['requestId','unit','customer','project','from','to','rateMinor'],measured=exact(v,[...basic,'billingUnit','plannedQuantity']),dayUnit=exact(v,[...basic,'billingUnit'])&&v.billingUnit==='day';ok((exact(v,basic)||dayUnit||measured&&RENTAL_MEASURED_UNITS.includes(v.billingUnit))&&key(v.requestId)&&key(v.unit)&&key(v.customer)&&(v.project===null||key(v.project)),'Invalid rental booking');
 return db.transaction(()=>{const old=replay(db,a,'r_contract',v);if(old)return old;
  const unit=read(db,a,'r_unit','id',v.unit);ok(unit,'Unknown rental unit');unitAvailable(db,a,unit,historical,v.from);
  ok(db.rows("SELECT 1 FROM w_party WHERE tenant=? AND code=? AND kind='Customer'",a.tenant,v.customer).length,'Unknown rental customer');
  if(v.project){const p=read(db,a,'x_project','id',v.project),s=db.rows('SELECT input FROM x_project_status WHERE tenant=? AND project=? ORDER BY id DESC LIMIT 1',a.tenant,v.project)[0];ok(p&&(historical||!s||JSON.parse(s.input).status==='Open')&&(!JSON.parse(p.input).customer||JSON.parse(p.input).customer===v.customer),'Unknown, closed or mismatched rental project');}
  validateRentalBooking(v.unit,v.from,v.to,contractsFor(db,a,v.unit));if(!historical)guardEquipmentBooking(db,a,v.unit,v.from,v.to);
  const service=JSON.parse(unit.input).serviceItem,policy=db.rows('SELECT whole FROM w_item WHERE tenant=? AND code=? AND stock=0',a.tenant,service)[0];ok(policy,'Rental billing item must be a service');let estimate=measured?measuredRentalAmount(v.from,v.to,v.rateMinor,v.billingUnit,v.plannedQuantity,!!policy.whole):dailyRentalAmount(v.from,v.to,v.rateMinor);if(dayUnit)estimate={...estimate,billingUnit:'day',quantity:String(estimate.days)};const id=next(db,a,'r_contract','RCN-',99999999);
  db.run('INSERT INTO r_contract VALUES(?,?,?,?,?,?,?,?)',a.tenant,id,v.unit,v.requestId,canonical(v),canonical({...estimate,serviceItem:JSON.parse(unit.input).serviceItem}),a.login,created);
  return {...read(db,a,'r_contract','id',id),replayed:false};
 });
}
export function operateRental(db,a,v,created=new Date().toISOString(),historical=false){
 auth(a);const basic=['requestId','contract','kind','date','reason'],measured=exact(v,[...basic,'actualQuantity','usageReference']);ok((exact(v,basic)||measured&&v.kind==='Return'&&txt(v.usageReference,256))&&key(v.requestId)&&key(v.contract)&&['Dispatch','Return','Cancel'].includes(v.kind)&&date(v.date)&&txt(v.reason,256),'Invalid rental event');
 return db.transaction(()=>{const old=replay(db,a,'r_event',v);if(old)return old;
  const raw=read(db,a,'r_contract','id',v.contract);ok(raw,'Unknown rental contract');const c=contractState(db,a,raw),unit=read(db,a,'r_unit','id',c.unit);let result;
  if(v.kind==='Dispatch'){unitAvailable(db,a,unit,historical,v.date);validateRentalDispatch(c,v.date,contractsFor(db,a,c.unit));if(!historical){guardEquipmentSupplierPeriod(db,a,c.unit,v.date,v.date);guardEquipmentDispatch(db,a,c.unit,v.date,null,c.id);}result={dispatched:v.date};}
  else if(v.kind==='Return'){ok(!!c.billingUnit&&c.billingUnit!=='day'?measured:!measured,'Measured rental return requires actual billed quantity and evidence');const service=JSON.parse(unit.input).serviceItem,policy=db.rows('SELECT whole FROM w_item WHERE tenant=? AND code=? AND stock=0',a.tenant,service)[0];ok(policy,'Rental billing item must be a service');result=planRentalReturn(c,v.date,measured?{quantity:v.actualQuantity,wholeUnit:!!policy.whole}:null);}
  else{ok(c.status==='Booked','Only undelivered booking may be cancelled');result={cancelled:v.date};}
  const id=next(db,a,'r_event','RE-',99999999);db.run('INSERT INTO r_event VALUES(?,?,?,?,?,?,?,?,?)',a.tenant,id,c.id,v.requestId,v.kind,canonical(v),canonical(result),a.login,created);return {...read(db,a,'r_event','id',id),replayed:false};
 });
}
export function rentalState(db,a){
 auth(a);const units=db.rows('SELECT * FROM r_unit WHERE tenant=? ORDER BY number',a.tenant),byContract=new Map();
 for(const event of db.rows('SELECT * FROM r_event WHERE tenant=? ORDER BY id',a.tenant)){if(!byContract.has(event.contract))byContract.set(event.contract,[]);byContract.get(event.contract).push(event);}
 const invoices=new Map(db.rows('SELECT contract,id FROM r_invoice WHERE tenant=?',a.tenant).map(r=>[r.contract,r.id]));
 const periods=new Map();for(const r of db.rows('SELECT contract,id,result FROM r_progress WHERE tenant=? ORDER BY through,kind DESC',a.tenant)){if(!periods.has(r.contract))periods.set(r.contract,[]);periods.get(r.contract).push({...JSON.parse(r.result),id:r.id});}
 return {units,contracts:db.rows('SELECT * FROM r_contract WHERE tenant=? ORDER BY id',a.tenant).map(r=>{const c=contractState(db,a,r,{events:byContract.get(r.id)??[],invoice:invoices.get(r.id)??null}),progress=periods.get(r.id);return progress?{...c,progress}:c;})};
}
export function rentalRecord(db,a,id){
 auth(a);const r=read(db,a,'r_contract','id',id);if(!r)return null;
 const c=contractState(db,a,r),u=read(db,a,'r_unit','id',c.unit),plan=JSON.parse(r.result);
 const progress=rentalProgressHistory(db,a,id).map(r=>({id:r.id,...r.evidence}));
 return {...c,number:u.number,name:JSON.parse(u.input).name,plannedDays:plan.days,plannedMinor:plan.amountMinor,...(plan.billingUnit?{plannedQuantity:plan.quantity}:{}),...(progress.length?{progress}:{})};
}
export function rentalBillEvidence(db,a,id){
 auth(a);const r=read(db,a,'r_contract','id',id);ok(r,'Unknown rental contract');const c=contractState(db,a,r);
 ok(c.status==='Returned'&&c.actual,'Only actual returned rental may be billed');
 return {contract:c.id,customer:c.customer,project:c.project,serviceItem:JSON.parse(r.result).serviceItem,days:c.actual.days,rateMinor:c.actual.rateMinor,netMinor:c.actual.amountMinor,returned:c.actual.returned,...(c.actual.billingUnit?{billingUnit:c.actual.billingUnit,quantity:c.actual.quantity}:{})};
}

// Derive the invoice command from actual immutable return evidence.
export function rentalInvoiceCommand(db,a,v){
 auth(a);ok(exact(v,['requestId','contract','date'])&&key(v.requestId)&&key(v.contract)&&date(v.date),'Invalid rental invoice');
 ok(!db.rows('SELECT 1 FROM r_progress WHERE tenant=? AND contract=? LIMIT 1',a.tenant,v.contract).length,'Periodic rental requires remaining-usage reconciliation');const e=rentalBillEvidence(db,a,v.contract);ok(v.date>=e.returned,'Rental invoice precedes actual return');
 const unitPrice=String(Math.floor(e.rateMinor/100))+'.'+String(e.rateMinor%100).padStart(2,'0');
 return {requestId:'rental:'+v.contract,kind:'Sales Invoice',date:v.date,party:e.customer,lines:[{item:e.serviceItem,quantity:e.billingUnit?e.quantity:String(e.days),unitPrice,...(e.billingUnit?{billingUnit:e.billingUnit}:{})}],discount:'0',included:false};
}
export function rentalInvoiceReplay(db,a,v){
 auth(a);return replay(db,a,'r_invoice',v);
}
export function linkRentalInvoice(db,a,v,id,created=new Date().toISOString()){
 auth(a);const command=rentalInvoiceCommand(db,a,v),e=rentalBillEvidence(db,a,v.contract);
 return db.transaction(()=>{const old=replay(db,a,'r_invoice',v);if(old){ok(old.id===id,'Rental invoice conflict');return old;}
  ok(!read(db,a,'r_invoice','contract',v.contract),'Rental already billed');
  const req=read(db,a,'w_request','request',command.requestId),doc=read(db,a,'p_doc','id',id),m=read(db,a,'w_meta','id',id);
  ok(req&&req.doc===id&&req.payload===canonical(command)&&doc?.kind==='Sales Invoice'&&doc.sealed===1&&doc.date===v.date&&m?.party_code===e.customer&&m.party_kind==='Customer'&&m.actor===a.login,'Invalid rental invoice evidence');
  const result=JSON.parse(doc.result);ok(result.calculation.netMinor===e.netMinor&&!db.rows('SELECT 1 FROM p_stock WHERE tenant=? AND id=?',a.tenant,id).length,'Rental invoice amount or stock mismatch');
  db.run('INSERT INTO r_invoice VALUES(?,?,?,?,?,?,?,?)',a.tenant,id,v.contract,v.requestId,canonical(v),canonical({...e,invoice:id,taxMinor:result.calculation.taxMinor,totalMinor:result.calculation.totalMinor}),a.login,created);
  return {...read(db,a,'r_invoice','id',id),replayed:false};
 });
}

// Immutable periodic rental invoices coexist with the original one-invoice
// return workflow. Old contracts and archives need no destructive migration.
export function rentalProgressHistory(db,a,contract){
 auth(a);return db.rows("SELECT * FROM r_progress WHERE tenant=? AND contract=? ORDER BY through,CASE kind WHEN 'Interim' THEN 0 ELSE 1 END",a.tenant,contract).map(r=>({...r,evidence:JSON.parse(r.result)}));
}
export function rentalProgressReplay(db,a,v){auth(a);return replay(db,a,'r_progress',v);}
export function rentalProgressEvidence(db,a,v,asOf=new Date(Date.now()+10800000).toISOString().slice(0,10)){
 auth(a);const interim=exact(v,['requestId','contract','date','through','actualQuantity','usageReference']),final=exact(v,['requestId','contract','date']);
 ok((interim||final)&&key(v.requestId)&&key(v.contract)&&date(v.date),'Invalid periodic rental invoice');
 const raw=read(db,a,'r_contract','id',v.contract);ok(raw,'Unknown rental contract');const c=contractState(db,a,raw),history=rentalProgressHistory(db,a,c.id);
 ok(!c.invoice&&!history.some(r=>r.kind==='Final'),'Rental already finally billed');
 const serviceItem=JSON.parse(raw.result).serviceItem,policy=db.rows('SELECT whole FROM w_item WHERE tenant=? AND code=? AND stock=0',a.tenant,serviceItem)[0];ok(policy,'Rental billing item must be a service');
 const previous=history.map(r=>r.evidence);let slice;
 if(interim){ok(date(v.through)&&v.date>=v.through&&v.date<=asOf&&txt(v.usageReference,256),'Invalid interim rental evidence or issue date');slice=planRentalInterim(c,previous,{through:v.through,actualQuantity:v.actualQuantity,asOf,wholeUnit:!!policy.whole});}
 else{ok(history.length>0&&date(c.returned)&&v.date>=c.returned,'Final periodic rental requires return evidence');slice=planRentalFinalBalance(c,previous,{wholeUnit:!!policy.whole});ok(slice.status==='Remaining',slice.status==='FullyBilled'?'Rental usage fully billed':'Excess billing requires authorized correction');}
 return {contract:c.id,customer:c.customer,project:c.project,serviceItem,periodKind:interim?'Interim':'Final',from:slice.from,to:slice.to,days:slice.days,billingUnit:slice.billingUnit,quantity:slice.quantity,rateMinor:slice.rateMinor,netMinor:slice.amountMinor,...(interim?{usageReference:v.usageReference}:{returned:c.returned})};
}
export function rentalProgressCommand(db,a,v,asOf){
 const e=rentalProgressEvidence(db,a,v,asOf);
 const unitPrice=String(Math.floor(e.rateMinor/100))+'.'+String(e.rateMinor%100).padStart(2,'0');
 return {requestId:'rental:period:'+v.contract+':'+e.to+(e.periodKind==='Final'?':final':''),kind:'Sales Invoice',date:v.date,party:e.customer,lines:[{item:e.serviceItem,quantity:e.quantity,unitPrice,billingUnit:e.billingUnit}],discount:'0',included:false,printDetails:{...emptyPrintDetails(),reference:e.contract,intro:'فترة خدمة التأجير الفعلية / Actual rental service period: '+e.from+' — '+e.to}};
}
export function linkRentalProgress(db,a,v,id,created=new Date().toISOString(),asOf){
 auth(a);
 return db.transaction(()=>{const old=replay(db,a,'r_progress',v);if(old){ok(old.id===id,'Rental progress invoice conflict');return old;}
 const command=rentalProgressCommand(db,a,v,asOf),e=rentalProgressEvidence(db,a,v,asOf),req=read(db,a,'w_request','request',command.requestId),doc=read(db,a,'p_doc','id',id),m=read(db,a,'w_meta','id',id);
 ok(req&&req.doc===id&&req.payload===canonical(command)&&doc?.kind==='Sales Invoice'&&doc.sealed===1&&doc.date===v.date&&m?.party_code===e.customer&&m.party_kind==='Customer'&&m.actor===a.login,'Invalid rental progress invoice evidence');
 const result=JSON.parse(doc.result);ok(result.calculation.netMinor===e.netMinor&&!db.rows('SELECT 1 FROM p_stock WHERE tenant=? AND id=?',a.tenant,id).length,'Rental progress invoice amount or stock mismatch');
 db.run('INSERT INTO r_progress VALUES(?,?,?,?,?,?,?,?,?,?)',a.tenant,id,v.contract,v.requestId,e.periodKind,e.to,canonical(v),canonical({...e,invoice:id,taxMinor:result.calculation.taxMinor,totalMinor:result.calculation.totalMinor}),a.login,created);
 return {...read(db,a,'r_progress','id',id),replayed:false};});
}
