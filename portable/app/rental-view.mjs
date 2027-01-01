// Tenant-scoped rental operational reads. Booking is an estimate; billing
// comes only from immutable actual return evidence and the posted invoice.
import {validateRentalBooking,rentalDays,planRentalFinalBalance} from './rental-calculation.mjs';
import {projectMasterRows} from './project-engine.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const date=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const pg=v=>Number.isSafeInteger(v)&&v>=1&&v<=100000;const query=v=>typeof v==='string'&&v.length<=120;
const today=()=>new Date(Date.now()+10800000).toISOString().slice(0,10);
const norm=v=>String(v??'').normalize('NFKD').replace(/[\u064B-\u065F\u0670]/g,'').replace(/[أإآ]/g,'ا').replace(/[٠-٩]/g,n=>String(n.charCodeAt(0)-1632)).toLowerCase().trim();
const match=(v,q)=>norm(v.join(' ')).includes(norm(q));
const sum=(r,k)=>r.reduce((n,x)=>{ok(Number.isSafeInteger(n+(x[k]??0)),'Rental aggregate limit');return n+(x[k]??0);},0);
function page(rows,p,all=false){const count=rows.length,pages=Math.max(1,Math.ceil(count/25)),current=Math.min(p,pages);return {count,pages,page:current,rows:all?rows:rows.slice((current-1)*25,current*25)};}
const contractSQL=`SELECT c.id,c.unit,c.created,c.actor,u.number unitNumber,json_extract(u.input,'$.name') unitName,u.asset,json_extract(c.input,'$.customer') customer,p.name customerName,
 json_extract(c.input,'$.project') project,json_extract(c.input,'$.from') start,json_extract(c.input,'$.to') end,json_extract(c.input,'$.rateMinor') rateMinor,json_extract(c.input,'$.billingUnit') billingUnit,json_extract(c.result,'$.quantity') plannedQuantity,
 json_extract(c.result,'$.days') plannedDays,json_extract(c.result,'$.amountMinor') plannedMinor,
 json_extract(d.input,'$.date') dispatched,json_extract(r.input,'$.date') returned,json_extract(z.input,'$.date') cancelled,
 json_extract(r.result,'$.days') actualDays,json_extract(r.result,'$.quantity') actualQuantity,json_extract(r.result,'$.amountMinor') actualMinor,i.id invoice,
 json_extract(i.result,'$.taxMinor') taxMinor,json_extract(i.result,'$.totalMinor') totalMinor,
 CASE WHEN i.id IS NOT NULL THEN COALESCE((SELECT SUM(amount) FROM p_ple WHERE tenant=i.tenant AND invoice=i.id),0) ELSE NULL END outstandingMinor,
 CASE WHEN i.id IS NULL THEN 0 ELSE COALESCE((SELECT SUM(-COALESCE((SELECT SUM(p.amount) FROM p_ple p WHERE p.tenant=n.tenant AND p.invoice=n.id),0)) FROM p_doc n WHERE n.tenant=i.tenant AND n.sealed=1 AND n.kind IN('Sales Return','Sales Credit Note') AND json_extract(n.result,'$.original')=i.id),0) END availableCreditMinor,
 CASE WHEN i.id IS NULL THEN 0 ELSE COALESCE((SELECT SUM(COALESCE((SELECT SUM(p.amount) FROM p_ple p WHERE p.tenant=n.tenant AND p.invoice=n.id),0)) FROM p_doc n WHERE n.tenant=i.tenant AND n.sealed=1 AND n.kind='Sales Debit Note' AND json_extract(n.result,'$.original')=i.id),0) END debitOutstandingMinor
 FROM r_contract c JOIN r_unit u ON u.tenant=c.tenant AND u.id=c.unit LEFT JOIN w_party p ON p.tenant=c.tenant AND p.code=json_extract(c.input,'$.customer') AND p.kind='Customer'
 LEFT JOIN r_event d ON d.tenant=c.tenant AND d.contract=c.id AND d.kind='Dispatch'
 LEFT JOIN r_event r ON r.tenant=c.tenant AND r.contract=c.id AND r.kind='Return'
 LEFT JOIN r_event z ON z.tenant=c.tenant AND z.contract=c.id AND z.kind='Cancel'
 LEFT JOIN r_invoice i ON i.tenant=c.tenant AND i.contract=c.id WHERE c.tenant=?`;
function contract(r){const status=r.cancelled?'Cancelled':r.returned?'Returned':r.dispatched?'Dispatched':'Booked';return {...r,status,late:status==='Dispatched'&&r.end<today()||status==='Returned'&&r.returned>r.end,billingStatus:r.invoice?'Billed':status==='Returned'?'Unbilled':'NotDue'};}
function contracts(db,a,id=null,unit=null){
 const progress=new Map();
 for(const row of db.rows("SELECT r.id,r.contract,r.kind,r.through,r.result,r.input,r.actor,r.created,COALESCE((SELECT SUM(amount) FROM p_ple WHERE tenant=r.tenant AND invoice=r.id),0) outstandingMinor,COALESCE((SELECT SUM(l.qty_micros) FROM p_return p JOIN p_return_line l ON l.tenant=p.tenant AND l.id=p.id WHERE p.tenant=r.tenant AND p.original=r.id),0) creditedMicros,COALESCE((SELECT SUM(-p.amount) FROM p_doc n JOIN p_ple p ON p.tenant=n.tenant AND p.invoice=n.id WHERE n.tenant=r.tenant AND n.sealed=1 AND n.kind IN('Sales Return','Sales Credit Note') AND json_extract(n.result,'$.original')=r.id),0) availableCreditMinor,COALESCE((SELECT SUM(p.amount) FROM p_doc n JOIN p_ple p ON p.tenant=n.tenant AND p.invoice=n.id WHERE n.tenant=r.tenant AND n.sealed=1 AND n.kind='Sales Debit Note' AND json_extract(n.result,'$.original')=r.id),0) debitOutstandingMinor FROM r_progress r WHERE r.tenant=?"+(id?' AND r.contract=?':unit?' AND r.contract IN(SELECT c.id FROM r_contract c WHERE c.tenant=r.tenant AND c.unit=?)':'')+" ORDER BY r.through,CASE r.kind WHEN 'Interim' THEN 0 ELSE 1 END",a.tenant,...(id?[id]:unit?[unit]:[]))){
  if(!progress.has(row.contract))progress.set(row.contract,[]);progress.get(row.contract).push({...row,evidence:JSON.parse(row.result)});
 }
 return db.rows(contractSQL+(id?' AND c.id=?':unit?' AND c.unit=?':'')+' ORDER BY c.id DESC',a.tenant,...(id?[id]:unit?[unit]:[])).map(raw=>{
  const c=contract(raw),rows=progress.get(c.id)??[];if(!rows.length)return c;
  const evidence=rows.map(x=>x.evidence),last=rows.at(-1);let balance=null;
  if(c.status==='Returned'){
   const micros=sum(rows,'creditedMicros');
   ok(Number.isSafeInteger(micros)&&micros>=0,'Invalid credited rental quantity');
   const credited=String(Math.floor(micros/1000000))+'.'+String(micros%1000000).padStart(6,'0');
   balance=last.kind==='Final'?{status:'FullyBilled'}:planRentalFinalBalance({...c,actual:{days:c.actualDays,quantity:c.actualQuantity}},evidence,{creditedQuantity:credited});
  }
  return {...c,progress:rows.map(({result,...row})=>row),billingStatus:balance?.status==='CorrectionRequired'?'CorrectionRequired':balance?.status==='FullyBilled'?'Billed':balance?'Unbilled':'PartiallyBilled',remaining:balance,nextBillingFrom:new Date(Date.parse(last.through)+86400000).toISOString().slice(0,10),invoice:last.id,totalMinor:sum(evidence,'totalMinor'),taxMinor:sum(evidence,'taxMinor'),outstandingMinor:sum(rows,'outstandingMinor'),availableCreditMinor:sum(rows,'availableCreditMinor'),debitOutstandingMinor:sum(rows,'debitOutstandingMinor')};
 });
}
function units(db,a,asOf,id=null){return db.rows("SELECT u.id,u.number,u.asset,u.created,u.actor,json_extract(u.input,'$.name') name,json_extract(u.input,'$.serviceItem') serviceItem,json_extract(a.input,'$.name') assetName,CASE WHEN EXISTS(SELECT 1 FROM a_asset_event x WHERE x.tenant=u.tenant AND x.asset=u.asset AND x.kind='Dispose') THEN 1 ELSE 0 END disposed FROM r_unit u LEFT JOIN a_asset a ON a.tenant=u.tenant AND a.id=u.asset WHERE u.tenant=?"+(id?' AND u.id=?':'')+' ORDER BY u.number',a.tenant,...(id?[id]:[])).map(r=>({...r,status:r.disposed?'Disposed':'Available',asOf}));}
export function rentalListInput(v){ok(exact(v,['tab','query','status','from','to','page'])&&['contracts','units'].includes(v.tab)&&query(v.query)&&pg(v.page)&&date(v.from)&&date(v.to)&&v.from<=v.to&&['All','Booked','Dispatched','Returned','Cancelled','Billed','Unbilled','PartiallyBilled','CorrectionRequired','Overdue','Available','Reserved','Occupied','Disposed'].includes(v.status),'Invalid rental register query');return v;}
export function rentalDirectoryView(db,a,v,cap,all=false){rentalListInput(v);const actual=contracts(db,a),asOf=today(),allUnits=units(db,a,asOf),byUnit=new Map();for(const c of actual){if(!byUnit.has(c.unit))byUnit.set(c.unit,[]);byUnit.get(c.unit).push(c);}
 for(const u of allUnits){const cs=byUnit.get(u.id)??[];u.contracts=cs.length;u.active=cs.filter(c=>c.status==='Booked'||c.status==='Dispatched').length;if(u.status!=='Disposed')u.status=cs.some(c=>c.status==='Dispatched')?'Occupied':cs.some(c=>c.status==='Booked'&&c.start<=asOf&&c.end>=asOf)?'Reserved':'Available';}
 const filtered=actual.filter(r=>r.start<=v.to&&(r.returned??(r.status==='Dispatched'&&r.end<asOf?asOf:r.end))>=v.from&&match([r.id,r.unitNumber,r.unitName,r.customer,r.customerName,r.project,r.invoice,...(r.progress??[]).map(x=>x.id)],v.query));
 const r=v.tab==='units'?allUnits.filter(r=>match([r.id,r.number,r.name,r.asset,r.assetName,r.serviceItem],v.query)&&(v.status==='All'||r.status===v.status)):filtered.filter(r=>v.status==='All'||r.status===v.status||r.billingStatus===v.status||v.status==='Overdue'&&r.status==='Dispatched'&&r.late);
 const summary={units:allUnits.length,available:allUnits.filter(x=>x.status==='Available').length,occupied:allUnits.filter(x=>x.status==='Occupied').length,booked:filtered.filter(x=>x.status==='Booked').length,dispatched:filtered.filter(x=>x.status==='Dispatched').length,returned:filtered.filter(x=>x.status==='Returned').length,overdue:filtered.filter(x=>x.status==='Dispatched'&&x.late).length,unbilled:filtered.filter(x=>x.billingStatus==='Unbilled').length,billed:filtered.filter(x=>x.billingStatus==='Billed').length,actualMinor:sum(filtered.filter(x=>x.status==='Returned'),'actualMinor'),invoicedMinor:sum(filtered.filter(x=>x.invoice),'totalMinor'),outstandingMinor:sum(filtered.filter(x=>x.invoice),'outstandingMinor'),availableCreditMinor:sum(filtered,'availableCreditMinor'),debitOutstandingMinor:sum(filtered,'debitOutstandingMinor')};
 return {...page(r,v.page,all),summary,capabilities:cap,asOf,tab:v.tab,from:v.from,to:v.to};}
// Availability calendar is a scoped operational projection; no financial
// ledger or customer balance is loaded. Planned booking availability uses
// the very same inclusive-date guard as issuance. An undelivered return
// remains a visible physical risk even beyond the planned reservation.
export function rentalCalendar(db,a,v,cap){
 ok(exact(v,['from','to','query','page'])&&date(v.from)&&date(v.to)&&v.from<=v.to&&query(v.query)&&pg(v.page)&&rentalDays(v.from,v.to)<=31,'Invalid rental calendar range');
 const from=v.from,to=v.to,asOf=today(),search=v.query.trim().toLowerCase(),sql="WITH roster AS(SELECT u.id,u.number,json_extract(u.input,'$.name') name,u.asset,json_extract(a.input,'$.date') acquired,(SELECT json_extract(e.input,'$.date') FROM a_asset_event e WHERE e.tenant=u.tenant AND e.asset=u.asset AND e.kind='Dispose' LIMIT 1) disposed FROM r_unit u LEFT JOIN a_asset a ON a.tenant=u.tenant AND a.id=u.asset WHERE u.tenant=? AND instr(lower(u.number||' '||json_extract(u.input,'$.name')||' '||COALESCE(u.asset,'')),?)>0), totals AS(SELECT COUNT(*) n FROM roster), picked AS(SELECT * FROM roster ORDER BY number,id LIMIT 20 OFFSET ?) SELECT totals.n,picked.* FROM totals LEFT JOIN picked ON 1=1";
 const read=p=>db.rows(sql,a.tenant,search,(p-1)*20);let result=read(v.page),count=result[0].n,pages=Math.max(1,Math.ceil(count/20)),current=Math.min(v.page,pages);if(current!==v.page)result=read(current);const units=result.filter(r=>r.id),ids=units.map(r=>r.id),byUnit=new Map();
 if(ids.length){const marks=ids.map(()=>'?').join(','),rows=db.rows("SELECT c.id,c.unit,json_extract(c.input,'$.from') start,json_extract(c.input,'$.to') end,json_extract(d.input,'$.date') dispatched,json_extract(r.input,'$.date') returned FROM r_contract c LEFT JOIN r_event d ON d.tenant=c.tenant AND d.contract=c.id AND d.kind='Dispatch' LEFT JOIN r_event r ON r.tenant=c.tenant AND r.contract=c.id AND r.kind='Return' WHERE c.tenant=? AND c.unit IN("+marks+") AND NOT EXISTS(SELECT 1 FROM r_event z WHERE z.tenant=c.tenant AND z.contract=c.id AND z.kind='Cancel') AND ((r.id IS NOT NULL AND json_extract(d.input,'$.date')<=? AND json_extract(r.input,'$.date')>=?) OR (r.id IS NULL AND json_extract(c.input,'$.from')<=? AND (json_extract(c.input,'$.to')>=? OR d.id IS NOT NULL))) ORDER BY c.id",a.tenant,...ids,to,from,to,from);
  for(const r of rows){if(!byUnit.has(r.unit))byUnit.set(r.unit,[]);byUnit.get(r.unit).push({...r,from:r.start,to:r.end,status:r.returned?'Returned':r.dispatched?'Dispatched':'Booked'});}
 }
 const days=Array.from({length:rentalDays(from,to)},(_,i)=>new Date(Date.parse(from)+i*86400000).toISOString().slice(0,10));
 const rows=units.map(u=>{const cs=byUnit.get(u.id)??[];let bookable=!u.disposed&&(!u.asset||u.acquired&&from>=u.acquired);try{validateRentalBooking(u.id,from,to,cs);}catch{bookable=false;}
  const cells=days.map(day=>{if(u.disposed&&day>=u.disposed)return {status:'Disposed',contracts:[]};if(u.asset&&(!u.acquired||day<u.acquired))return {status:'NotAcquired',contracts:[]};const actual=cs.filter(c=>c.status==='Returned'?c.dispatched<=day&&day<=c.returned:c.status==='Dispatched'&&c.dispatched<=day&&day<=c.end),planned=cs.filter(c=>c.status!=='Returned'&&c.start<=day&&day<=c.end),outstanding=cs.filter(c=>c.status==='Dispatched'&&day>c.end&&c.dispatched<=day);
   const links=[...new Set([...actual,...planned,...outstanding].map(c=>c.id))];return {status:outstanding.length?'AwaitReturn':actual.length?'Occupied':planned.length?'Reserved':'Available',contracts:links};});
  return {id:u.id,number:u.number,name:u.name,asset:u.asset,bookable,awaitReturn:cs.some(c=>c.status==='Dispatched'&&c.end<asOf),cells};});
 return {from,to,days,query:v.query,page:current,pages,count,rows,asOf,canBook:cap.book};
}
export function rentalDetailInput(v){ok(exact(v,['kind','id','page'])&&['unit','contract'].includes(v.kind)&&key(v.id)&&pg(v.page),'Invalid rental detail query');return v;}
export function rentalDetailView(db,a,v,cap,all=false){rentalDetailInput(v);
 if(v.kind==='unit'){const u=units(db,a,today(),v.id)[0];ok(u,'Unknown rental unit');const rows=contracts(db,a,null,v.id);if(u.status!=='Disposed')u.status=rows.some(c=>c.status==='Dispatched')?'Occupied':rows.some(c=>c.status==='Booked'&&c.start<=today()&&c.end>=today())?'Reserved':'Available';return {kind:'unit',unit:u,rows:page(rows,v.page,all),capabilities:cap};}
 const c=contracts(db,a,v.id)[0];ok(c,'Unknown rental contract');const raw=db.rows('SELECT input,result,actor,created FROM r_contract WHERE tenant=? AND id=?',a.tenant,c.id)[0],events=db.rows('SELECT id,kind,input,result,actor,created FROM r_event WHERE tenant=? AND contract=? ORDER BY id',a.tenant,c.id).map(r=>({...r,input:JSON.parse(r.input),result:JSON.parse(r.result)}));const invoice=c.invoice?db.rows('SELECT input,result,actor,created FROM r_invoice WHERE tenant=? AND contract=?',a.tenant,c.id)[0]:null;
 const history=[{id:c.id,kind:'Booking',input:JSON.parse(raw.input),result:JSON.parse(raw.result),actor:raw.actor,created:raw.created},...events,...(c.progress??[]).map(x=>({id:x.id,kind:x.kind==='Interim'?'InterimInvoice':'Invoice',input:{...JSON.parse(x.input),date:x.through},result:x.evidence,actor:x.actor,created:x.created})),...(invoice?[{id:c.invoice,kind:'Invoice',input:JSON.parse(invoice.input),result:JSON.parse(invoice.result),actor:invoice.actor,created:invoice.created}]:[])].sort((a,b)=>a.created.localeCompare(b.created)||a.id.localeCompare(b.id));
 const adjustments=c.invoice?db.rows("SELECT n.id,n.kind,n.date,json_extract(n.result,'$.calculation.totalMinor') totalMinor,COALESCE((SELECT SUM(p.amount) FROM p_ple p WHERE p.tenant=n.tenant AND p.invoice=n.id),0) balanceMinor FROM p_doc n WHERE n.tenant=? AND n.sealed=1 AND n.kind IN('Sales Return','Sales Credit Note','Sales Debit Note') AND (json_extract(n.result,'$.original')=? OR EXISTS(SELECT 1 FROM r_progress r WHERE r.tenant=n.tenant AND r.contract=? AND r.id=json_extract(n.result,'$.original'))) ORDER BY n.date,n.id",a.tenant,c.invoice,c.id):[];return {kind:'contract',contract:c,adjustments,rows:page(history,v.page,all),capabilities:cap};}
export function rentalLookups(db,a,v,cap){ok(exact(v,['kind','query','page'])&&query(v.query)&&pg(v.page)&&['units','customers','projects','assets','services'].includes(v.kind),'Invalid rental lookup');
 let rows=[];
 if(v.kind==='units'&&cap.book)rows=units(db,a,today()).filter(x=>x.status!=='Disposed').map(x=>({id:x.id,name:x.number+' · '+x.name}));
 else if(v.kind==='customers'&&cap.book)rows=db.rows("SELECT code id,name FROM w_party WHERE tenant=? AND kind='Customer' ORDER BY code",a.tenant);
 else if(v.kind==='projects'&&cap.book)rows=projectMasterRows(db,{...a,capabilities:['project:read']}).filter(x=>x.status==='Open').map(x=>({id:x.id,name:x.number+' · '+x.details.name,customer:x.details.customer}));
 else if(v.kind==='assets'&&cap.register)rows=db.rows("SELECT a.id,a.number||' · '||json_extract(a.input,'$.name') name FROM a_asset a WHERE a.tenant=? AND NOT EXISTS(SELECT 1 FROM a_asset_event e WHERE e.tenant=a.tenant AND e.asset=a.id AND e.kind='Dispose') AND NOT EXISTS(SELECT 1 FROM r_unit u WHERE u.tenant=a.tenant AND u.asset=a.id) ORDER BY a.number",a.tenant);
 else if(v.kind==='services'&&cap.register)rows=db.rows("SELECT code id,name FROM w_item WHERE tenant=? AND stock=0 ORDER BY code",a.tenant);
 else throw Error('Permission denied');
 return page(rows.filter(x=>match([x.id,x.name],v.query)),v.page);}
