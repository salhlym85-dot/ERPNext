import {planManufacturingMaterials,planManufacturingReceipt} from './manufacturing-calculation.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const txt=v=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=120&&!/[\u0000-\u001f\u007f]/.test(v);
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString().slice(0,10)===v;
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const canonical=v=>JSON.stringify(stable(v));
const schema=[
 "CREATE TABLE IF NOT EXISTS m_bom(tenant TEXT NOT NULL,id TEXT NOT NULL,number TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,number),UNIQUE(tenant,request)) STRICT",
 "CREATE TABLE IF NOT EXISTS m_order(tenant TEXT NOT NULL,id TEXT NOT NULL,bom TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL,result TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),FOREIGN KEY(tenant,bom) REFERENCES m_bom(tenant,id)) STRICT",
 "CREATE TABLE IF NOT EXISTS m_completion(tenant TEXT NOT NULL,id TEXT NOT NULL,work_order TEXT NOT NULL,request TEXT NOT NULL,issue_doc TEXT NOT NULL,receipt_doc TEXT NOT NULL,input TEXT NOT NULL,result TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),UNIQUE(tenant,issue_doc),UNIQUE(tenant,receipt_doc),FOREIGN KEY(tenant,work_order) REFERENCES m_order(tenant,id),FOREIGN KEY(tenant,issue_doc) REFERENCES p_doc(tenant,id),FOREIGN KEY(tenant,receipt_doc) REFERENCES p_doc(tenant,id),CHECK(issue_doc<>receipt_doc)) STRICT",
 "CREATE TABLE IF NOT EXISTS m_cancel(tenant TEXT NOT NULL,id TEXT NOT NULL,work_order TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL,result TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),UNIQUE(tenant,work_order),FOREIGN KEY(tenant,work_order) REFERENCES m_order(tenant,id)) STRICT",
 "CREATE INDEX IF NOT EXISTS m_order_bom ON m_order(tenant,bom,id)",
 "CREATE INDEX IF NOT EXISTS m_completion_order ON m_completion(tenant,work_order,id)",
 ...['m_bom','m_order','m_completion','m_cancel'].flatMap(t=>["CREATE TRIGGER IF NOT EXISTS "+t+"_update BEFORE UPDATE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable manufacturing record'); END","CREATE TRIGGER IF NOT EXISTS "+t+"_delete BEFORE DELETE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable manufacturing record'); END"]),
  "CREATE TRIGGER IF NOT EXISTS m_completion_capacity BEFORE INSERT ON m_completion WHEN EXISTS(SELECT 1 FROM m_cancel WHERE tenant=NEW.tenant AND work_order=NEW.work_order) OR COALESCE(json_extract(NEW.result,'$.quantity'),0)<=0 OR json_extract(NEW.result,'$.quantity') IS NOT json_extract(NEW.input,'$.quantity') OR COALESCE((SELECT SUM(json_extract(result,'$.quantity')) FROM m_completion WHERE tenant=NEW.tenant AND work_order=NEW.work_order),0)+json_extract(NEW.result,'$.quantity')>(SELECT json_extract(result,'$.quantity') FROM m_order WHERE tenant=NEW.tenant AND id=NEW.work_order) BEGIN SELECT RAISE(ABORT,'Manufacturing capacity or cancellation violation'); END",
"CREATE TRIGGER IF NOT EXISTS m_completion_sources BEFORE INSERT ON m_completion WHEN NOT EXISTS(SELECT 1 FROM p_doc a JOIN p_doc b ON a.tenant=b.tenant WHERE a.tenant=NEW.tenant AND a.id=NEW.issue_doc AND b.id=NEW.receipt_doc AND a.kind='Stock Entry' AND b.kind='Stock Entry' AND a.sealed=1 AND b.sealed=1 AND a.date=b.date AND json_extract(a.result,'$.purpose')='Material Issue' AND json_extract(b.result,'$.purpose')='Material Receipt' AND json_extract(a.result,'$.valueMinor')=json_extract(b.result,'$.valueMinor') AND json_extract(a.result,'$.valueMinor')=json_extract(NEW.result,'$.valueMinor')) BEGIN SELECT RAISE(ABORT,'Invalid manufacturing source links'); END"
];
export function initializeManufacturing(db){db.transaction(()=>{for(const q of schema)db.run(q);});}
function auth(a){ok(a&&key(a.tenant)&&key(a.login)&&a.capabilities?.includes('manufacture:post'),'Permission denied');}
function read(db,a,t,k,x){return db.rows('SELECT * FROM '+t+' WHERE tenant=? AND '+k+'=?',a.tenant,x)[0];}
function replay(db,a,t,v){const r=read(db,a,t,'request',v.requestId);if(r){ok(r.input===canonical(v),'Manufacturing request conflict');return {...r,replayed:true};}return null;}
function next(db,a,t,p){const n=db.rows('SELECT COUNT(*) n FROM '+t+' WHERE tenant=?',a.tenant)[0].n+1;ok(n<=99999999,'Manufacturing capacity reached');return p+String(n).padStart(8,'0');}
function stockItem(db,a,id){ok(db.rows('SELECT 1 FROM w_item WHERE tenant=? AND code=? AND stock=1 AND whole=1',a.tenant,id).length,'Manufacturing requires a whole-unit stock item');}
function warehouse(db,a,id){ok(db.rows('SELECT 1 FROM w_warehouse WHERE tenant=? AND code=?',a.tenant,id).length,'Invalid manufacturing warehouse');}
function bomInput(v){return {output:v.output,batchSize:v.batchSize,materials:v.materials};}
export function createManufacturingBOM(db,a,v,created=new Date().toISOString()){
 auth(a);ok(exact(v,['requestId','number','name','output','batchSize','materials'])&&key(v.requestId)&&key(v.number)&&txt(v.name),'Invalid BOM');
 return db.transaction(()=>{const old=replay(db,a,'m_bom',v);if(old)return old;
  const p=planManufacturingMaterials(bomInput(v),v.batchSize,'MAIN');stockItem(db,a,p.output);for(const l of p.lines)stockItem(db,a,l.item);
  // Prevent dependency cycles across all existing active immutable BOM definitions.
  const edges=new Map();for(const row of db.rows('SELECT input FROM m_bom WHERE tenant=?',a.tenant)){const b=JSON.parse(row.input);if(!edges.has(b.output))edges.set(b.output,new Set());for(const m of b.materials)edges.get(b.output).add(m.item);}
  for(const line of p.lines){const seen=new Set(),stack=[line.item];while(stack.length){const cur=stack.pop();ok(cur!==p.output,'Circular BOM dependency');if(seen.has(cur))continue;seen.add(cur);stack.push(...(edges.get(cur)??[]));}}
  const id=next(db,a,'m_bom','BOM-');db.run('INSERT INTO m_bom VALUES(?,?,?,?,?,?,?)',a.tenant,id,v.number.toUpperCase(),v.requestId,canonical(v),a.login,created);return {...read(db,a,'m_bom','id',id),replayed:false};
 });
}
export function createManufacturingOrder(db,a,v,created=new Date().toISOString()){
 auth(a);ok(exact(v,['requestId','bom','quantity','sourceWarehouse','targetWarehouse','date'])&&key(v.requestId)&&key(v.bom)&&key(v.sourceWarehouse)&&key(v.targetWarehouse)&&date(v.date),'Invalid manufacturing order');
 return db.transaction(()=>{const old=replay(db,a,'m_order',v);if(old)return old;
  const b=read(db,a,'m_bom','id',v.bom);ok(b,'Unknown BOM');warehouse(db,a,v.sourceWarehouse);warehouse(db,a,v.targetWarehouse);
  const plan=planManufacturingMaterials(bomInput(JSON.parse(b.input)),v.quantity,v.sourceWarehouse),id=next(db,a,'m_order','WO-');
  db.run('INSERT INTO m_order VALUES(?,?,?,?,?,?,?,?)',a.tenant,id,b.id,v.requestId,canonical(v),canonical(plan),a.login,created);
  return {...read(db,a,'m_order','id',id),replayed:false};
 });
}
function orderCompletions(db,a,id){return db.rows('SELECT * FROM m_completion WHERE tenant=? AND work_order=? ORDER BY id',a.tenant,id);}
function progress(order,completions,cancel){
 const planned=JSON.parse(order.result).quantity,completed=completions.reduce((sum,x)=>sum+JSON.parse(x.result).quantity,0);ok(Number.isSafeInteger(completed)&&completed<=planned,'Invalid manufacturing progress');
 return {planned,completed,remaining:planned-completed,status:cancel?'Cancelled':completed===planned?'Completed':completed>0?'In Progress':'Open'};
}
export function manufacturingCommands(db,a,v){
 auth(a);ok(exact(v,['requestId','order','date','differenceAccount','quantity'])&&key(v.requestId)&&key(v.order)&&key(v.differenceAccount)&&date(v.date)&&Number.isSafeInteger(v.quantity)&&v.quantity>0,'Invalid manufacturing completion');
 const order=read(db,a,'m_order','id',v.order);ok(order,'Unknown manufacturing order');
 const prior=JSON.parse(order.input),completions=orderCompletions(db,a,order.id),cancel=read(db,a,'m_cancel','work_order',order.id),p=progress(order,completions,cancel);
 ok(!cancel&&p.remaining>0,'Manufacturing order already completed or cancelled');
 ok(v.quantity<=p.remaining,'Manufacturing quantity exceeds remaining order');
 ok(v.date>=prior.date&&(!completions.length||v.date>=JSON.parse(completions.at(-1).input).date),'Manufacture before order or preceding completion');
 const b=read(db,a,'m_bom','id',order.bom),plan=planManufacturingMaterials(bomInput(JSON.parse(b.input)),v.quantity,prior.sourceWarehouse);
 const prefix='MFG-'+order.id+'-'+String(completions.length+1).padStart(4,'0');
 return {plan,progress:p,issue:{requestId:prefix+'-OUT',date:v.date,purpose:'Material Issue',differenceAccount:v.differenceAccount,memo:'Manufacture '+order.id,lines:plan.lines},receipt:issue=>{const r=planManufacturingReceipt(plan,issue,prior.targetWarehouse);return {requestId:prefix+'-IN',date:v.date,purpose:'Material Receipt',differenceAccount:v.differenceAccount,memo:'Manufacture '+order.id,lines:r.lines};}};
}
export function completeManufacturingOrder(db,a,v,post,created=new Date().toISOString()){
 auth(a);ok(v&&key(v.requestId),'Invalid manufacturing completion');
 return db.transaction(()=>{const old=replay(db,a,'m_completion',v);if(old)return old;
  const commands=manufacturingCommands(db,a,v),issue=post(commands.issue),spec=commands.receipt(issue),receipt=post(spec);
  ok(issue.valueMinor===receipt.valueMinor&&receipt.valueMinor>0&&issue.gl.length===2&&receipt.gl.length===2&&issue.gl.every(l=>receipt.gl.some(r=>r.account===l.account&&r.debit===l.credit&&r.credit===l.debit)),'Manufacturing value does not reconcile');
  const id=next(db,a,'m_completion','MC-'),result={order:v.order,output:commands.plan.output,quantity:commands.plan.quantity,valueMinor:receipt.valueMinor,unitRateMinor:spec.lines[0].rateMinor,remaining:commands.progress.remaining-v.quantity};
  db.run('INSERT INTO m_completion VALUES(?,?,?,?,?,?,?,?,?,?)',a.tenant,id,v.order,v.requestId,issue.id,receipt.id,canonical(v),canonical(result),a.login,created);
  return {...read(db,a,'m_completion','id',id),replayed:false};
 });
}
export function cancelManufacturingOrder(db,a,v,created=new Date().toISOString()){
 auth(a);ok(exact(v,['requestId','order','date','reason'])&&key(v.requestId)&&key(v.order)&&date(v.date)&&txt(v.reason),'Invalid manufacturing cancellation');
 return db.transaction(()=>{const old=replay(db,a,'m_cancel',v);if(old)return old;
  const order=read(db,a,'m_order','id',v.order);ok(order,'Unknown manufacturing order');
  const completions=orderCompletions(db,a,v.order),p=progress(order,completions,read(db,a,'m_cancel','work_order',v.order));
  ok(p.status==='Open'||p.status==='In Progress','Manufacturing order already completed or cancelled');
  ok(v.date>=JSON.parse(order.input).date&&(!completions.length||v.date>=JSON.parse(completions.at(-1).input).date),'Cancellation before manufacturing history');
  const id=next(db,a,'m_cancel','MX-');db.run('INSERT INTO m_cancel VALUES(?,?,?,?,?,?,?,?)',a.tenant,id,v.order,v.requestId,canonical(v),canonical({order:v.order,completed:p.completed,cancelled:p.remaining}),a.login,created);
  return {...read(db,a,'m_cancel','id',id),replayed:false};
 });
}
export function manufacturingState(db,a){auth(a);const boms=db.rows('SELECT * FROM m_bom WHERE tenant=? ORDER BY id',a.tenant),all=db.rows('SELECT * FROM m_completion WHERE tenant=? ORDER BY id',a.tenant),cancels=new Map(db.rows('SELECT * FROM m_cancel WHERE tenant=?',a.tenant).map(x=>[x.work_order,x]));
 const byOrder=new Map();for(const c of all){if(!byOrder.has(c.work_order))byOrder.set(c.work_order,[]);byOrder.get(c.work_order).push(c);}
 return {boms,orders:db.rows('SELECT * FROM m_order WHERE tenant=? ORDER BY id',a.tenant).map(o=>{const completions=byOrder.get(o.id)??[],last=completions.at(-1),cancel=cancels.get(o.id)??null;return {...o,...progress(o,completions,cancel),completions,cancel,completion:last?.id??null,issue_doc:last?.issue_doc??null,receipt_doc:last?.receipt_doc??null,completion_result:last?.result??null};})};
}

export function manufacturingRecord(db,a,id){
 auth(a);const bom=read(db,a,'m_bom','id',id);
 if(bom){const v=JSON.parse(bom.input);return {kind:'BOM',id:bom.id,number:bom.number,name:v.name,output:v.output,quantity:v.batchSize,materials:v.materials.map(x=>({item:x.item,quantity:String(x.quantity)}))};}
 const order=read(db,a,'m_order','id',id);if(!order)return null;
 const b=read(db,a,'m_bom','id',order.bom),v=JSON.parse(order.input),plan=JSON.parse(order.result),completions=orderCompletions(db,a,id),cancel=read(db,a,'m_cancel','work_order',id);
 return {kind:'Work Order',id:order.id,bom:b.number,output:plan.output,quantity:plan.quantity,date:v.date,sourceWarehouse:v.sourceWarehouse,targetWarehouse:v.targetWarehouse,materials:plan.lines,...progress(order,completions,cancel),completions:completions.map(c=>({id:c.id,issue:c.issue_doc,receipt:c.receipt_doc,date:JSON.parse(c.input).date,...JSON.parse(c.result)})),cancel:cancel?JSON.parse(cancel.input):null};
}
