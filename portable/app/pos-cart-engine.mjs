// Persistent POS drafts and dining tables. Draft revisions never post
// inventory, revenue, payments or receivables. Checkout is a single
// transaction with the existing POS source documents and table release.
import {quotePOSCart,POSCartShift} from './pos-engine.mjs';
import {planKitchenDelta} from './pos-kitchen-calculation.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const txt=(v,n=120)=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=n&&!/[\u0000-\u001f\u007f]/.test(v);
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const canonical=v=>JSON.stringify(stable(v));
const schema=[
 "CREATE TABLE IF NOT EXISTS ps_table(tenant TEXT NOT NULL,id TEXT NOT NULL,terminal TEXT NOT NULL,number TEXT NOT NULL,request TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,terminal,number),UNIQUE(tenant,request),FOREIGN KEY(tenant,terminal) REFERENCES ps_terminal(tenant,id)) STRICT",
 "CREATE TABLE IF NOT EXISTS ps_cart(tenant TEXT NOT NULL,id TEXT NOT NULL,shift TEXT NOT NULL,table_id TEXT,request TEXT NOT NULL,input TEXT NOT NULL,result TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),FOREIGN KEY(tenant,shift) REFERENCES ps_shift(tenant,id),FOREIGN KEY(tenant,table_id) REFERENCES ps_table(tenant,id)) STRICT",
 "CREATE TABLE IF NOT EXISTS ps_cart_rev(tenant TEXT NOT NULL,id TEXT NOT NULL,cart TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>=2),request TEXT NOT NULL,input TEXT NOT NULL,result TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,cart,revision),UNIQUE(tenant,request),FOREIGN KEY(tenant,cart) REFERENCES ps_cart(tenant,id)) STRICT",
 "CREATE TABLE IF NOT EXISTS ps_cart_final(tenant TEXT NOT NULL,id TEXT NOT NULL,cart TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN('Checkout','Cancel')),sale TEXT,request TEXT NOT NULL,input TEXT NOT NULL,result TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,cart),UNIQUE(tenant,sale),UNIQUE(tenant,request),FOREIGN KEY(tenant,cart) REFERENCES ps_cart(tenant,id),FOREIGN KEY(tenant,sale) REFERENCES ps_sale(tenant,id),CHECK((kind='Checkout')=(sale IS NOT NULL))) STRICT",
 "CREATE INDEX IF NOT EXISTS ps_cart_table ON ps_cart(tenant,table_id)",
 "CREATE INDEX IF NOT EXISTS ps_cart_shift ON ps_cart(tenant,shift)",
 "CREATE TABLE IF NOT EXISTS ps_kitchen(tenant TEXT NOT NULL,id TEXT NOT NULL,cart TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>=1),kind TEXT NOT NULL CHECK(kind IN('Dispatch','Cancel')),request TEXT NOT NULL,input TEXT NOT NULL,result TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),UNIQUE(tenant,cart,revision,kind),FOREIGN KEY(tenant,cart) REFERENCES ps_cart(tenant,id)) STRICT",
 "CREATE INDEX IF NOT EXISTS ps_kitchen_cart ON ps_kitchen(tenant,cart,id)",
 ...['ps_table','ps_cart','ps_cart_rev','ps_cart_final','ps_kitchen'].flatMap(t=>["CREATE TRIGGER IF NOT EXISTS "+t+"_update BEFORE UPDATE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable POS draft record'); END","CREATE TRIGGER IF NOT EXISTS "+t+"_delete BEFORE DELETE ON "+t+" BEGIN SELECT RAISE(ABORT,'Immutable POS draft record'); END"]),
 "CREATE TRIGGER IF NOT EXISTS ps_cart_table_active BEFORE INSERT ON ps_cart WHEN NEW.table_id IS NOT NULL AND EXISTS(SELECT 1 FROM ps_cart c WHERE c.tenant=NEW.tenant AND c.table_id=NEW.table_id AND NOT EXISTS(SELECT 1 FROM ps_cart_final f WHERE f.tenant=c.tenant AND f.cart=c.id)) BEGIN SELECT RAISE(ABORT,'POS table already occupied'); END",
 "CREATE TRIGGER IF NOT EXISTS ps_cart_final_source BEFORE INSERT ON ps_cart_final WHEN json_extract(NEW.result,'$.revision') IS NOT COALESCE((SELECT MAX(revision) FROM ps_cart_rev r WHERE r.tenant=NEW.tenant AND r.cart=NEW.cart),1) OR (NEW.kind='Checkout' AND NOT EXISTS(SELECT 1 FROM ps_sale s JOIN ps_cart c ON c.tenant=s.tenant AND c.id=NEW.cart WHERE s.tenant=NEW.tenant AND s.id=NEW.sale AND s.shift=c.shift AND s.request='pos-cart:'||NEW.id AND s.invoice=json_extract(NEW.result,'$.invoice') AND json_extract(s.result,'$.totalMinor')=json_extract(NEW.result,'$.totalMinor'))) BEGIN SELECT RAISE(ABORT,'Invalid POS draft final source'); END",
 "CREATE TRIGGER IF NOT EXISTS ps_cart_shift_open BEFORE INSERT ON ps_cart WHEN EXISTS(SELECT 1 FROM ps_close WHERE tenant=NEW.tenant AND shift=NEW.shift) BEGIN SELECT RAISE(ABORT,'POS draft shift closed'); END",
 "CREATE TRIGGER IF NOT EXISTS ps_kitchen_current BEFORE INSERT ON ps_kitchen WHEN EXISTS(SELECT 1 FROM ps_cart_final WHERE tenant=NEW.tenant AND cart=NEW.cart) OR NEW.revision<>COALESCE((SELECT MAX(revision) FROM ps_cart_rev WHERE tenant=NEW.tenant AND cart=NEW.cart),1) OR (NEW.kind='Cancel' AND COALESCE(json_array_length(NEW.result,'$.snapshot'),-1)<>0) BEGIN SELECT RAISE(ABORT,'Invalid kitchen draft revision'); END",
 "CREATE TRIGGER IF NOT EXISTS ps_cart_terminal BEFORE INSERT ON ps_cart WHEN NEW.table_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM ps_table t JOIN ps_shift s ON s.tenant=t.tenant AND s.id=NEW.shift WHERE t.tenant=NEW.tenant AND t.id=NEW.table_id AND t.terminal=s.terminal) BEGIN SELECT RAISE(ABORT,'Invalid POS table terminal'); END",
 "CREATE TRIGGER IF NOT EXISTS ps_cart_revision_open BEFORE INSERT ON ps_cart_rev WHEN EXISTS(SELECT 1 FROM ps_cart_final f WHERE f.tenant=NEW.tenant AND f.cart=NEW.cart) OR NEW.revision<>COALESCE((SELECT MAX(revision) FROM ps_cart_rev r WHERE r.tenant=NEW.tenant AND r.cart=NEW.cart),1)+1 BEGIN SELECT RAISE(ABORT,'POS draft no longer editable or version conflict'); END"
];
export function initializePOSCarts(db){db.transaction(()=>{for(const q of schema)db.run(q);});}
function authorize(a,cap){ok(a&&key(a.tenant)&&key(a.login)&&a.capabilities?.includes(cap),'Permission denied');}
function read(db,a,t,k,x){return db.rows('SELECT * FROM '+t+' WHERE tenant=? AND '+k+'=?',a.tenant,x)[0];}
function replay(db,a,t,v){const r=read(db,a,t,'request',v.requestId);if(r){ok(r.input===canonical(v),'POS draft request conflict');return {...r,replayed:true};}return null;}
function next(db,a,t,prefix){const last=db.rows('SELECT MAX(id) id FROM '+t+' WHERE tenant=?',a.tenant)[0].id,n=last?Number(last.slice(prefix.length))+1:1;ok(Number.isSafeInteger(n)&&n>0&&n<=99999999,'POS sequence exhausted');return prefix+String(n).padStart(8,'0');}
function state(db,a,cart,{manage=false,closed=false}={}){
 const row=read(db,a,'ps_cart','id',cart);ok(row,'Unknown POS draft');POSCartShift(db,a,row.shift,manage,closed);
 const rev=db.rows('SELECT * FROM ps_cart_rev WHERE tenant=? AND cart=? ORDER BY revision DESC LIMIT 1',a.tenant,cart)[0],final=read(db,a,'ps_cart_final','cart',cart)??null;
 return {row,revision:rev?.revision??1,input:JSON.parse((rev??row).input),quote:JSON.parse((rev??row).result),final};
}
function editable(c,v){ok(!c.final,'POS draft already finalized');ok(Number.isSafeInteger(v.expectedRevision)&&v.expectedRevision===c.revision,'POS draft revision conflict');}
export function createPOSTable(db,a,v,created=new Date().toISOString()){
 authorize(a,'pos:admin');ok(exact(v,['requestId','terminal','number','name','kitchenRequired'])&&key(v.requestId)&&key(v.terminal)&&key(v.number)&&txt(v.name)&&typeof v.kitchenRequired==='boolean','Invalid POS table');
 return db.transaction(()=>{const old=replay(db,a,'ps_table',v);if(old)return old;
  ok(read(db,a,'ps_terminal','id',v.terminal),'Unknown POS terminal');const id=next(db,a,'ps_table','POS-TB-');
  db.run('INSERT INTO ps_table VALUES(?,?,?,?,?,?,?,?)',a.tenant,id,v.terminal,v.number.toUpperCase(),v.requestId,canonical(v),a.login,created);return {...read(db,a,'ps_table','id',id),replayed:false};
 });
}
export function createPOSCart(db,a,v,created=new Date().toISOString()){
 authorize(a,'pos:operate');ok(exact(v,['requestId','shift','table','customer','lines'])&&key(v.requestId)&&key(v.shift)&&(v.table===null||key(v.table))&&(v.customer===null||key(v.customer)),'Invalid POS draft');
 return db.transaction(()=>{const old=replay(db,a,'ps_cart',v);if(old){POSCartShift(db,a,old.shift,false,true);return old;}
  const {s,t}=POSCartShift(db,a,v.shift);if(v.table)ok(read(db,a,'ps_table','id',v.table)?.terminal===t.row.id,'Table belongs to different terminal');
  const quote=quotePOSCart(db,a,v),id=next(db,a,'ps_cart','POS-D-');
  db.run('INSERT INTO ps_cart VALUES(?,?,?,?,?,?,?,?,?)',a.tenant,id,s.id,v.table,v.requestId,canonical(v),canonical(quote),a.login,created);
  return {...read(db,a,'ps_cart','id',id),replayed:false};
 });
}
export function revisePOSCart(db,a,v,created=new Date().toISOString()){
 authorize(a,'pos:operate');ok(exact(v,['requestId','cart','expectedRevision','customer','lines'])&&key(v.requestId)&&key(v.cart)&&(v.customer===null||key(v.customer)),'Invalid POS draft revision');
 return db.transaction(()=>{const old=replay(db,a,'ps_cart_rev',v);if(old){state(db,a,old.cart,{closed:true});return old;}
  const c=state(db,a,v.cart);editable(c,v);const quote=quotePOSCart(db,a,{shift:c.row.shift,customer:v.customer,lines:v.lines}),id=next(db,a,'ps_cart_rev','POS-DV-');
  db.run('INSERT INTO ps_cart_rev VALUES(?,?,?,?,?,?,?,?,?)',a.tenant,id,c.row.id,c.revision+1,v.requestId,canonical(v),canonical(quote),a.login,created);return {...read(db,a,'ps_cart_rev','id',id),replayed:false};
 });
}
function kitchenHistory(db,a,cart){return db.rows('SELECT * FROM ps_kitchen WHERE tenant=? AND cart=? ORDER BY id',a.tenant,cart);}
function lastKitchen(db,a,cart){const row=kitchenHistory(db,a,cart).at(-1);return row?JSON.parse(row.result).snapshot:[];}
function addKitchen(db,a,c,v,kind,delta,created){
 const id=next(db,a,'ps_kitchen','POS-K-'),result={cart:c.row.id,revision:c.revision,table:c.row.table_id,...delta};
 db.run('INSERT INTO ps_kitchen VALUES(?,?,?,?,?,?,?,?,?,?)',a.tenant,id,c.row.id,c.revision,kind,v.requestId,canonical(v),canonical(result),a.login,created);
 return {...read(db,a,'ps_kitchen','id',id),replayed:false};
}
export function dispatchPOSKitchen(db,a,v,created=new Date().toISOString()){
 authorize(a,'pos:operate');ok(exact(v,['requestId','cart','expectedRevision'])&&key(v.requestId)&&key(v.cart)&&!v.requestId.startsWith('pos-kitchen-cancel:'),'Invalid kitchen dispatch');
 return db.transaction(()=>{const old=replay(db,a,'ps_kitchen',v);if(old){state(db,a,old.cart,{closed:true});return old;}
  const c=state(db,a,v.cart);editable(c,v);
  const delta=planKitchenDelta(lastKitchen(db,a,c.row.id),c.input.lines);ok(delta.changes.length>0,'No kitchen quantity changes');
  return addKitchen(db,a,c,v,'Dispatch',delta,created);
 });
}
export function checkoutPOSCart(db,a,v,post,created=new Date().toISOString()){
 authorize(a,'pos:operate');ok(exact(v,['requestId','cart','expectedRevision','payments'])&&key(v.requestId)&&key(v.cart),'Invalid POS draft checkout');
 return db.transaction(()=>{const old=replay(db,a,'ps_cart_final',v);if(old){state(db,a,old.cart,{closed:true});ok(old.kind==='Checkout','POS draft request conflict');return old;}
  const c=state(db,a,v.cart);editable(c,v);
  const table=c.row.table_id?read(db,a,'ps_table','id',c.row.table_id):null,history=kitchenHistory(db,a,c.row.id);
  if((table&&JSON.parse(table.input).kitchenRequired)||history.length){
   ok(history.length>0&&planKitchenDelta(lastKitchen(db,a,c.row.id),c.input.lines).changes.length===0,'Dispatch current quantities to kitchen before checkout');
  }
  const current=quotePOSCart(db,a,{shift:c.row.shift,customer:c.input.customer,lines:c.input.lines});
  ok(canonical(current)===canonical(c.quote),'POS price changed; revise draft before checkout');
  const id=next(db,a,'ps_cart_final','POS-DF-'),sale=post({requestId:'pos-cart:'+id,shift:c.row.shift,customer:c.input.customer,lines:c.input.lines,payments:v.payments}),out=JSON.parse(sale.result);
  ok(out.totalMinor===c.quote.calculation.totalMinor&&canonical(out.priceRefs)===canonical(c.quote.priceRefs),'POS checkout quote mismatch');
  const result={cart:c.row.id,revision:c.revision,sale:sale.id,invoice:sale.invoice,totalMinor:out.totalMinor};
  db.run('INSERT INTO ps_cart_final VALUES(?,?,?,?,?,?,?,?,?,?)',a.tenant,id,c.row.id,'Checkout',sale.id,v.requestId,canonical(v),canonical(result),a.login,created);return {...read(db,a,'ps_cart_final','id',id),replayed:false};
 });
}
export function cancelPOSCart(db,a,v,created=new Date().toISOString()){
 authorize(a,'pos:admin');ok(exact(v,['requestId','cart','expectedRevision','reason'])&&key(v.requestId)&&key(v.cart)&&txt(v.reason,256),'Invalid POS draft cancellation');
 return db.transaction(()=>{const old=replay(db,a,'ps_cart_final',v);if(old){state(db,a,old.cart,{manage:true,closed:true});ok(old.kind==='Cancel','POS draft request conflict');return old;}
  const c=state(db,a,v.cart,{manage:true});editable(c,v);const id=next(db,a,'ps_cart_final','POS-DF-');
  const delta=planKitchenDelta(lastKitchen(db,a,c.row.id),[]),kitchen=delta.changes.length?addKitchen(db,a,c,{requestId:'pos-kitchen-cancel:'+id,cart:c.row.id,expectedRevision:c.revision,reason:v.reason},'Cancel',delta,created):null;
  db.run('INSERT INTO ps_cart_final VALUES(?,?,?,?,?,?,?,?,?,?)',a.tenant,id,c.row.id,'Cancel',null,v.requestId,canonical(v),canonical({cart:c.row.id,revision:c.revision,reason:v.reason,kitchen:kitchen?.id??null}),a.login,created);return {...read(db,a,'ps_cart_final','id',id),replayed:false};
 });
}
export function POSCartState(db,a){
 authorize(a,'pos:operate');const admin=a.capabilities.includes('pos:admin'),terminals=db.rows('SELECT * FROM ps_terminal WHERE tenant=?',a.tenant).filter(r=>admin||JSON.parse(r.input).operators.includes(a.login)),ids=new Set(terminals.map(r=>r.id));
 const shifts=db.rows('SELECT * FROM ps_shift WHERE tenant=?',a.tenant).filter(r=>ids.has(r.terminal)&&(admin||r.operator===a.login)),shiftIds=new Set(shifts.map(r=>r.id));
 const carts=db.rows('SELECT * FROM ps_cart WHERE tenant=? ORDER BY id',a.tenant),revs=new Map();for(const r of db.rows('SELECT * FROM ps_cart_rev WHERE tenant=? ORDER BY revision,id',a.tenant))revs.set(r.cart,r);
 const visibleCartIds=new Set(carts.filter(c=>shiftIds.has(c.shift)).map(c=>c.id)),kitchens=db.rows('SELECT * FROM ps_kitchen WHERE tenant=? ORDER BY id',a.tenant).filter(k=>visibleCartIds.has(k.cart));
 const finals=new Map(db.rows('SELECT * FROM ps_cart_final WHERE tenant=?',a.tenant).map(r=>[r.cart,r])),occupied=new Set(carts.filter(c=>c.table_id&&!finals.has(c.id)).map(c=>c.table_id));
 return {kitchens,tables:db.rows('SELECT * FROM ps_table WHERE tenant=? ORDER BY number',a.tenant).filter(t=>ids.has(t.terminal)).map(t=>({...t,occupied:occupied.has(t.id)})),carts:carts.filter(c=>shiftIds.has(c.shift)).map(c=>{const r=revs.get(c.id);return {...c,revision:r?.revision??1,current:JSON.parse((r??c).input),quote:JSON.parse((r??c).result),final:finals.get(c.id)??null};})};
}

export function POSKitchenRecord(db,a,id){
 authorize(a,'pos:operate');const row=read(db,a,'ps_kitchen','id',id);if(!row)return null;
 const c=state(db,a,row.cart,{manage:true,closed:true}),s=POSCartShift(db,a,c.row.shift,true,true),v=JSON.parse(row.result),table=c.row.table_id?read(db,a,'ps_table','id',c.row.table_id):null;
 return {id:row.id,cart:row.cart,revision:row.revision,kind:row.kind,paperMm:s.t.input.receiptWidthMm??80,terminal:s.t.row.number,table:table?.number??'Takeaway',day:s.s.day,reason:row.kind==='Cancel'?JSON.parse(row.input).reason:null,changes:v.changes.map(x=>({...x,name:read(db,a,'w_item','code',x.item)?.name??x.item}))};
}
