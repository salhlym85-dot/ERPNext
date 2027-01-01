// Compact manufacturing views. Plans and forecasts are distinguished from
// physically consumed stock and posted, reconciled FIFO production costs.
const ok=(v,m)=>{if(!v)throw Error(m);};
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const date=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const pg=v=>Number.isSafeInteger(v)&&v>=1&&v<=100000,query=v=>typeof v==='string'&&v.length<=120;
const normal=v=>String(v??'').normalize('NFKD').replace(/[\u064B-\u065F\u0670]/g,'').replace(/[أإآ]/g,'ا').replace(/[٠-٩]/g,n=>String(n.charCodeAt(0)-1632)).toLowerCase().trim();
const match=(v,q)=>normal(v.join(' ')).includes(normal(q));
const sum=(rows,k)=>rows.reduce((n,r)=>{ok(Number.isSafeInteger(n+(r[k]??0)),'Manufacturing aggregate limit');return n+(r[k]??0);},0);
function page(rows,p,all=false){const count=rows.length,pages=Math.max(1,Math.ceil(count/25)),current=Math.min(p,pages);return {count,pages,page:current,rows:all?rows:rows.slice((current-1)*25,current*25)};}
const orderSQL=`SELECT o.id,o.bom,o.created,o.actor,b.number bomNumber,json_extract(b.input,'$.name') bomName,
 json_extract(o.input,'$.date') date,json_extract(o.result,'$.output') output,i.name outputName,
 json_extract(o.input,'$.sourceWarehouse') sourceWarehouse,json_extract(o.input,'$.targetWarehouse') targetWarehouse,
 json_extract(o.result,'$.quantity') planned,COALESCE(c.completed,0) completed,COALESCE(c.valueMinor,0) valueMinor,COALESCE(c.batches,0) batches,x.id cancelled
 FROM m_order o JOIN m_bom b ON b.tenant=o.tenant AND b.id=o.bom LEFT JOIN w_item i ON i.tenant=o.tenant AND i.code=json_extract(o.result,'$.output')
 LEFT JOIN (SELECT work_order,SUM(json_extract(result,'$.quantity')) completed,SUM(json_extract(result,'$.valueMinor')) valueMinor,COUNT(*) batches FROM m_completion WHERE tenant=? GROUP BY work_order) c ON c.work_order=o.id
 LEFT JOIN m_cancel x ON x.tenant=o.tenant AND x.work_order=o.id WHERE o.tenant=?`;
function orders(db,a,id=null){return db.rows(orderSQL+(id?' AND o.id=?':'')+' ORDER BY o.id DESC',a.tenant,a.tenant,...(id?[id]:[])).map(r=>{ok(Number.isSafeInteger(r.completed)&&r.completed<=r.planned,'Manufacturing progress mismatch');return {...r,remaining:r.planned-r.completed,status:r.cancelled?'Cancelled':r.completed===r.planned?'Completed':r.completed?'In Progress':'Open'};});}
function boms(db,a){return db.rows("SELECT b.id,b.number,b.created,b.actor,json_extract(b.input,'$.name') name,json_extract(b.input,'$.output') output,i.name outputName,json_extract(b.input,'$.batchSize') batchSize,json_array_length(json_extract(b.input,'$.materials')) materialCount,(SELECT COUNT(*) FROM m_order o WHERE o.tenant=b.tenant AND o.bom=b.id) orderCount FROM m_bom b LEFT JOIN w_item i ON i.tenant=b.tenant AND i.code=json_extract(b.input,'$.output') WHERE b.tenant=? ORDER BY b.number",a.tenant);}
export function manufacturingListInput(v){ok(exact(v,['tab','query','status','from','to','page'])&&['orders','boms'].includes(v.tab)&&query(v.query)&&pg(v.page)&&date(v.from)&&date(v.to)&&v.from<=v.to&&['All','Open','In Progress','Completed','Cancelled'].includes(v.status),'Invalid manufacturing list');return v;}
export function manufacturingDirectoryView(db,a,v,cap,all=false){manufacturingListInput(v);const bs=boms(db,a),os=orders(db,a).filter(r=>r.date>=v.from&&r.date<=v.to&&match([r.id,r.bomNumber,r.bomName,r.output,r.outputName,r.sourceWarehouse,r.targetWarehouse],v.query)),rows=v.tab==='boms'?bs.filter(r=>match([r.id,r.number,r.name,r.output,r.outputName],v.query)):os.filter(r=>v.status==='All'||r.status===v.status);
 const summary={boms:bs.length,orders:os.length,open:os.filter(r=>r.status==='Open').length,inProgress:os.filter(r=>r.status==='In Progress').length,completed:os.filter(r=>r.status==='Completed').length,cancelled:os.filter(r=>r.status==='Cancelled').length,productionValueMinor:sum(os,'valueMinor'),batches:sum(os,'batches')};
 return {...page(rows,v.page,all),summary,capabilities:cap,tab:v.tab,from:v.from,to:v.to};}
// Allocate a read-only snapshot of currently unreserved materials to open
// orders in planned-date/id order. Earlier open orders are included even
// before the visible date range. This is an advisory forecast, NOT a stock
// reservation; actual production always revalidates the original guard.
export function manufacturingReadiness(db,a,v,cap,balance,all=false){
 ok(exact(v,['from','to','query','status','page'])&&date(v.from)&&date(v.to)&&v.from<=v.to&&query(v.query)&&pg(v.page)&&['All','Ready','Partial','Waiting'].includes(v.status),'Invalid manufacturing readiness query');
 const sql=orderSQL.replace('SELECT o.id,o.bom','SELECT o.result planJSON,b.input bomJSON,o.id,o.bom')+" AND x.id IS NULL AND COALESCE(c.completed,0)<json_extract(o.result,'$.quantity') AND json_extract(o.input,'$.date')<=? ORDER BY date,o.id";
 const rows=db.rows(sql,a.tenant,a.tenant,v.to),stock=new Map(),labels=new Map(db.rows('SELECT code,name FROM w_item WHERE tenant=?',a.tenant).map(r=>[r.code,r.name])),forecast=[];
 for(const raw of rows){const {planJSON,bomJSON,...r}=raw,plan=JSON.parse(planJSON),bom=JSON.parse(bomJSON),remaining=r.planned-r.completed,batch=bom.batchSize;ok(Number.isSafeInteger(remaining)&&remaining>0&&Number.isSafeInteger(batch)&&batch>0&&remaining%batch===0&&plan.quantity===r.planned,'Manufacturing progress mismatch');
  const requirements=plan.lines.map(l=>{const n=BigInt(l.quantity)*BigInt(batch),den=BigInt(r.planned);ok(n%den===0n&&n>0n,'Manufacturing plan quantity mismatch');const perBatch=Number(n/den),k=l.item+'\0'+l.warehouse;let b=stock.get(k);if(!b){const initial=balance(l.item,l.warehouse);ok(Number.isSafeInteger(initial.physical)&&Number.isSafeInteger(initial.totalReserved)&&initial.totalReserved>=0,'Invalid manufacturing material balance');b={physical:initial.physical,reserved:initial.totalReserved,remaining:Math.max(0,initial.physical-initial.totalReserved)};stock.set(k,b);}return {item:l.item,name:labels.get(l.item)??l.item,warehouse:l.warehouse,perBatch,required:perBatch*(remaining/batch),physical:b.physical,reserved:b.reserved,available:b.remaining,k};});
  const possible=Math.min(remaining/batch,...requirements.map(l=>Math.floor(l.available/l.perBatch))),readyQuantity=possible*batch,status=readyQuantity===remaining?'Ready':readyQuantity>0?'Partial':'Waiting';
  const materials=requirements.map(({k,perBatch,...l})=>{const assigned=perBatch*possible,b=stock.get(k);b.remaining-=assigned;return {...l,assigned,shortage:Math.max(0,l.required-l.available)};});
  forecast.push({id:r.id,bomNumber:r.bomNumber,date:r.date,output:r.output,outputName:r.outputName,sourceWarehouse:r.sourceWarehouse,remaining,readyQuantity,status,materials});
 }
 const visible=forecast.filter(r=>r.date>=v.from&&match([r.id,r.bomNumber,r.output,r.outputName,r.sourceWarehouse,...r.materials.flatMap(m=>[m.item,m.name])],v.query)),summary={ready:visible.filter(r=>r.status==='Ready').length,partial:visible.filter(r=>r.status==='Partial').length,waiting:visible.filter(r=>r.status==='Waiting').length,earlier:forecast.filter(r=>r.date<v.from).length},filtered=visible.filter(r=>v.status==='All'||v.status===r.status);
 return {...page(filtered,v.page,all),summary,from:v.from,to:v.to,query:v.query,status:v.status,capabilities:cap,asOf:new Date(Date.now()+10800000).toISOString().slice(0,10)};
}
export function manufacturingDetailInput(v){ok(exact(v,['kind','id','page'])&&['bom','order'].includes(v.kind)&&key(v.id)&&pg(v.page),'Invalid manufacturing detail');return v;}
export function manufacturingDetailView(db,a,v,cap,all=false){manufacturingDetailInput(v);const labels=new Map(db.rows('SELECT code,name FROM w_item WHERE tenant=?',a.tenant).map(r=>[r.code,r.name]));
 if(v.kind==='bom'){const row=db.rows('SELECT * FROM m_bom WHERE tenant=? AND id=?',a.tenant,v.id)[0];ok(row,'Unknown BOM');const input=JSON.parse(row.input),record={id:row.id,number:row.number,name:input.name,output:input.output,outputName:labels.get(input.output),batchSize:input.batchSize,materials:input.materials.map(x=>({...x,name:labels.get(x.item)})),actor:row.actor,created:row.created};return {kind:'bom',bom:record,rows:page(orders(db,a).filter(r=>r.bom===v.id),v.page,all),capabilities:cap};}
 const o=orders(db,a,v.id)[0];ok(o,'Unknown manufacturing order');const raw=db.rows('SELECT input,result FROM m_order WHERE tenant=? AND id=?',a.tenant,v.id)[0],plan=JSON.parse(raw.result),batches=db.rows('SELECT * FROM m_completion WHERE tenant=? AND work_order=? ORDER BY id DESC',a.tenant,v.id).map(r=>({id:r.id,issue:r.issue_doc,receipt:r.receipt_doc,date:JSON.parse(r.input).date,actor:r.actor,created:r.created,...JSON.parse(r.result)})),cancel=db.rows('SELECT input,result,actor,created FROM m_cancel WHERE tenant=? AND work_order=?',a.tenant,v.id)[0];return {kind:'order',order:o,materials:plan.lines.map(x=>({...x,name:labels.get(x.item)})),rows:page(batches,v.page,all),cancel:cancel?{input:JSON.parse(cancel.input),result:JSON.parse(cancel.result),actor:cancel.actor,created:cancel.created}:null,capabilities:cap};}
export function manufacturingLookups(db,a,v,cap){ok(exact(v,['kind','query','page'])&&['items','boms','warehouses','accounts'].includes(v.kind)&&query(v.query)&&pg(v.page),'Invalid manufacturing lookup');let rows=[];
 if(v.kind==='items'&&cap.bom)rows=db.rows('SELECT code id,name FROM w_item WHERE tenant=? AND stock=1 AND whole=1 ORDER BY code',a.tenant);
 else if(v.kind==='boms'&&cap.order)rows=boms(db,a).map(r=>({id:r.id,name:r.number+' · '+r.name+' · '+r.output,batchSize:r.batchSize}));
 else if(v.kind==='warehouses'&&cap.order)rows=db.rows('SELECT code id,name FROM w_warehouse WHERE tenant=? ORDER BY code',a.tenant);
 else if(v.kind==='accounts'&&cap.complete)rows=db.rows("SELECT code id,name FROM g_account WHERE tenant=? AND active=1 AND root='Expense' AND control='ordinary' ORDER BY code",a.tenant);
 else throw Error('Permission denied');
 return page(rows.filter(r=>match([r.id,r.name],v.query)),v.page);}
export function manufacturingSourceRecord(db,a,id,cap){
 ok(cap&&key(id),'Permission denied');const link=db.rows('SELECT id,work_order,issue_doc,receipt_doc FROM m_completion WHERE tenant=? AND (issue_doc=? OR receipt_doc=?)',a.tenant,id,id)[0];ok(link,'Permission denied');
 const d=db.rows("SELECT id,date,result FROM p_doc WHERE tenant=? AND id=? AND kind='Stock Entry' AND sealed=1",a.tenant,id)[0],m=db.rows('SELECT company_json,lines_json FROM w_meta WHERE tenant=? AND id=?',a.tenant,id)[0];ok(d&&m,'Missing manufacturing stock source');const v=JSON.parse(d.result),rows=JSON.parse(m.lines_json),stock=db.rows('SELECT item,warehouse,quantity,value_diff,rate FROM p_stock WHERE tenant=? AND id=? ORDER BY seq,item,warehouse',a.tenant,id),gl=db.rows('SELECT account,debit,credit FROM p_gl WHERE tenant=? AND id=? ORDER BY idx',a.tenant,id);
 return {company:JSON.parse(m.company_json),record:{id,date:d.date,purpose:v.purpose,memo:'Manufacture '+link.work_order,valueMinor:v.valueMinor,lines:rows.map(l=>{const x=stock.find(r=>r.item===l.item&&r.warehouse===l.warehouse);return {...l,lineValueMinor:x?Math.abs(x.value_diff):null};})},link,stock,gl};
}
