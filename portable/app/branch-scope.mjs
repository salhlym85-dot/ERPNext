// Derive branch scope only from persisted, tenant-local source evidence.
// No caller-supplied branch label is trusted. MAIN is explicit fallback for
// historically branchless services/advances; unknown records are not MAIN.
// This module is not yet wired into authorization.
import {branchOfWarehouse} from './branch-engine.mjs';
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const row=(db,a,t,k,v)=>{const index=db.branchScopeCache?.tables.get(t+':'+k);return index?index.get(v):db.rows('SELECT * FROM '+t+' WHERE tenant=? AND '+k+'=?',a.tenant,v)[0];};
const uniq=xs=>[...new Set(xs)].sort();
const combine=sets=>sets.some(x=>!Array.isArray(x)||!x.length)?null:uniq(sets.flat());
const warehouse=(db,a,w)=>key(w)?db.branchScopeCache?db.branchScopeCache.warehouses.get(w)??null:branchOfWarehouse(db,a,w):null;
function lineBranches(db,a,lines,service='MAIN'){
 if(!Array.isArray(lines)||!lines.length||lines.length>100)return null;
 const result=[];
 for(const l of lines){
  let fields=[l.warehouse,l.fromWarehouse,l.toWarehouse].filter(x=>x!==undefined&&x!==null&&x!=='');
  if(!fields.length){
   const item=key(l.item)&&row(db,a,'w_item','code',l.item);
   if(!item)return null;
   if(item.stock){if(!key(item.warehouse))return null;fields=[item.warehouse];}
   else{result.push(service);continue;}
  }
  for(const w of fields){const b=warehouse(db,a,w);if(!b)return null;result.push(b);}
 }
 return uniq(result);
}
function serviceAttribution(db,a,type,id){
 const cache=db.branchScopeCache?.service;return cache?cache.get(type+':'+id)??null:db.rows('SELECT * FROM w_service_branch WHERE tenant=? AND source_type=? AND source_id=?',a.tenant,type,id)[0]??null;
}
export function tradeBranches(db,a,id){
 const t=key(id)&&row(db,a,'w_trade','id',id);return t?lineBranches(db,a,JSON.parse(t.request_json).lines,serviceAttribution(db,a,'Trade',id)?.branch??'MAIN'):null;
}
export function terminalBranches(db,a,id){
 const t=key(id)&&row(db,a,'ps_terminal','id',id);if(!t)return null;const b=warehouse(db,a,JSON.parse(t.input).warehouse);return b?[b]:null;
}
export function shiftBranches(db,a,id){
 const s=key(id)&&row(db,a,'ps_shift','id',id);return s?terminalBranches(db,a,s.terminal):null;
}
export function cartBranches(db,a,id){
 const c=key(id)&&row(db,a,'ps_cart','id',id);return c?shiftBranches(db,a,c.shift):null;
}
export function posDocumentBranches(db,a,id){
 if(!key(id))return null;
 for(const t of ['ps_sale','ps_refund','ps_close','ps_drawer','ps_settlement']){
  const r=row(db,a,t,'id',id);if(r)return shiftBranches(db,a,r.shift);
 }
 for(const t of ['ps_kitchen','ps_cart_final','ps_cart_rev']){
  const r=row(db,a,t,'id',id);if(r)return cartBranches(db,a,r.cart);
 }
 return null;
}
export function businessDocumentBranches(db,a,id,seen=new Set()){
 if(!key(id)||seen.has(id)||seen.size>100)return null;
 const path=new Set([...seen,id]);
 const trade=tradeBranches(db,a,id);if(trade)return trade;
 if(id.startsWith('POS-'))return posDocumentBranches(db,a,id);
 const d=db.branchScopeCache?row(db,a,'p_doc','id',id):db.rows('SELECT kind,result,payload FROM p_doc WHERE tenant=? AND id=? AND sealed=1',a.tenant,id)[0];
 if(!d)return null;
 const r=JSON.parse(d.result),m=row(db,a,'w_meta','id',id),progress=row(db,a,'w_service_progress','invoice',id);
 if(progress)return tradeBranches(db,a,progress.order_id);
 if(r.stockCostAdjustment&&scopedBranch(a))return null;
 if(r.priceAdjustment&&r.original)return businessDocumentBranches(db,a,r.original,path);
 const physical=(db.branchScopeCache?(db.branchScopeCache.stock.get(id)??[]):db.rows('SELECT DISTINCT warehouse FROM p_stock WHERE tenant=? AND id=?',a.tenant,id)).map(x=>warehouse(db,a,x.warehouse));
 if(physical.some(x=>!x))return null;
 const salesOrBuy=['Sales Invoice','Purchase Invoice','Delivery Note','Purchase Receipt','Sales Return','Purchase Return','Sales Credit Note','Sales Debit Note','Purchase Credit Note','Purchase Debit Note','Delivery Return','Purchase Receipt Return'];
 const posSale=row(db,a,'ps_sale','invoice',id),posRefund=row(db,a,'ps_refund','credit',id);
 // POS terminals determine attribution even for a service-only sale;
 // enforce consistency with the actual physical records, if any.
 if(posSale||posRefund){const s=shiftBranches(db,a,(posSale??posRefund).shift);return s&&physical.every(x=>s.includes(x))?s:null;}
 if(d.kind==='Stock Entry')return physical.length?uniq(physical):null;
 if(salesOrBuy.includes(d.kind)){
  const fields=[];
  if(r.original)fields.push(businessDocumentBranches(db,a,r.original,path));
  if(r.billingOrder)fields.push(tradeBranches(db,a,r.billingOrder));
  if(r.order)fields.push(tradeBranches(db,a,r.order));
  if(physical.length)fields.push(uniq(physical));
  if(m){const lines=JSON.parse(m.lines_json),mapped=serviceAttribution(db,a,'Document',id)??(r.original?serviceAttribution(db,a,'Document',r.original):null)??(r.billingOrder?serviceAttribution(db,a,'Trade',r.billingOrder):null);if(lines.length)fields.push(lineBranches(db,a,lines,mapped?.branch??'MAIN'));}
  return fields.length?combine(fields):['MAIN'];
 }
 if(d.kind==='Payment Reversal')return businessDocumentBranches(db,a,r.original,path);
 if(['Customer Advance','Supplier Advance'].includes(d.kind))return [serviceAttribution(db,a,'Document',id)?.branch??'MAIN'];
 if(['Payment Entry','Allocated Payment','Credit Allocation','Credit Refund'].includes(d.kind)){
  const pos=row(db,a,'ps_payment','id',id)??db.rows('SELECT shift FROM ps_settlement WHERE tenant=? AND document=?',a.tenant,id)[0]??db.rows("SELECT x.shift FROM ps_refund x,json_each(x.result,'$.payments') p WHERE x.tenant=? AND json_extract(p.value,'$.kind')='Credit' AND json_extract(p.value,'$.id')=?",a.tenant,id)[0];if(pos)return shiftBranches(db,a,pos.shift);
  const refs=uniq([...(r.ple?[r.ple.invoice]:[]),...(r.pleRows??[]).map(x=>x.invoice)].filter(x=>x!==id));
  return refs.length?combine(refs.map(x=>businessDocumentBranches(db,a,x,path))):null;
 }
 return null;
}
export function branchScopeAllows(a,branches){const grant=a?.roleProfile?.branchCodes;return grant===undefined||grant===null||Array.isArray(branches)&&branches.length>0&&branches.every(b=>grant.includes(b));}
export function branchesForWarehouseInput(db,a,v){
 if(!v||!Array.isArray(v.lines)||!v.lines.length)return null;
 const mapped=v?.original?serviceAttribution(db,a,'Trade',v.original):null;const branch=v.branch??mapped?.branch??'MAIN';if(!validBranchCodes(db,a,[branch]))return null;return lineBranches(db,a,v.lines,branch);
}

export function validBranchCodes(db,a,codes){
 if(!Array.isArray(codes)||codes.length<1||codes.length>20||!codes.every(key)||new Set(codes).size!==codes.length)return false;
 if(!db.rows('SELECT 1 FROM w_company WHERE tenant=?',a.tenant).length)return false;
 return codes.every(c=>c==='MAIN'||db.rows("SELECT 1 FROM w_branch b WHERE b.tenant=? AND b.code=? AND COALESCE((SELECT json_extract(r.input,'$.active') FROM w_branch_rev r WHERE r.tenant=b.tenant AND r.branch=b.code ORDER BY r.revision DESC LIMIT 1),1)=1",a.tenant,c).length===1);
}
export function grantProof(db,a,codes){if(a.role!=='owner'||!validBranchCodes(db,a,codes))throw Error('Permission denied');return {tenant:a.tenant,branchCodes:[...codes]};}
export function warehouseAllowedByBranch(db,a,w){const b=warehouse(db,a,w);return branchScopeAllows(a,b?[b]:null);}
export const scopedBranch=a=>Array.isArray(a?.roleProfile?.branchCodes);
export function branchNoticeAllowed(db,a,n){
 if(!scopedBranch(a))return true;
 if(n.source_type==='Message')return true;
 if(n.source_type==='POSClose')return branchScopeAllows(a,posDocumentBranches(db,a,n.source_id));
 if(n.source_type==='StockLow'||n.source_type==='StaleCart'){
  const event=db.rows("SELECT input FROM z_alert WHERE tenant=? AND notice=? AND kind='Open'",a.tenant,n.id)[0];
  if(!event)return false;const t=JSON.parse(event.input).target;
  if(n.source_type==='StockLow'&&t.type==='StockLow')return warehouseAllowedByBranch(db,a,t.warehouse);
  if(n.source_type==='StaleCart'&&t.type==='StaleCart')return branchScopeAllows(a,cartBranches(db,a,t.cart));
 }
 return false;
}

// Scope at the API boundary, independently of the base role and plan. Routes
// not yet attributed to an operational branch fail closed for scoped users.
export function enforceBranchScope(db,a,path,v){
 if(!scopedBranch(a))return;
 const require=x=>{if(!x)throw Error('Permission denied');};
 require(validBranchCodes(db,a,a.roleProfile.branchCodes));
 if(['state','branches','branch-stock','settings-read','settings-save','settings-history','messages','message-send','message-mark','notes','note-create','note-revise','notifications','notification-mark','pos-read','pos-carts'].includes(path))return;
 let branches=null;
 if(['invoice','trade','stock-entry','stock-count'].includes(path)){
  branches=path==='trade'&&v?.lifecycle?tradeBranches(db,a,v.id):path==='trade'&&(v?.serviceEvent||v?.customerPO)?tradeBranches(db,a,v.order):branchesForWarehouseInput(db,a,v);
  if(path==='trade'&&v?.original)branches=combine([branches,tradeBranches(db,a,v.original)]);
  if(path==='trade'&&v?.revisionOf)branches=combine([tradeBranches(db,a,v.revisionOf),branchesForWarehouseInput(db,a,{...v,branch:serviceAttribution(db,a,'Trade',v.revisionOf)?.branch??'MAIN'})]);
 }else if(['reservation','fulfillment','trade-invoice','service-progress','purchase-progress'].includes(path))branches=tradeBranches(db,a,v?.order);
 else if(['return','price-note','physical-return','fulfillment-credit'].includes(path))branches=businessDocumentBranches(db,a,v?.original);
 else if(['receipt','supplier-payment'].includes(path))branches=businessDocumentBranches(db,a,v?.invoice);
 else if(path==='payment-reverse')branches=businessDocumentBranches(db,a,v?.original);
 else if(path==='allocated-payment'||path==='credit-allocation'||path==='credit-refund'){
  require(Array.isArray(v?.allocations)&&v.allocations.length>0&&v.allocations.length<=100);
  const refs=v.allocations.map(l=>path==='credit-refund'?l.credit:l.invoice);
  if(path==='credit-allocation')refs.push(v.credit);
  branches=combine(refs.map(id=>businessDocumentBranches(db,a,id)));
 }else if(path==='advance')branches=validBranchCodes(db,a,[v?.branch??'MAIN'])?[v?.branch??'MAIN']:null;
 else if(path==='print')branches=businessDocumentBranches(db,a,v?.id);
 else if(['pos-price','pos-open','pos-table'].includes(path))branches=terminalBranches(db,a,v?.terminal);
 else if(['pos-sale','pos-drawer','pos-settlement','pos-close','pos-cart','pos-refund'].includes(path)){
  branches=shiftBranches(db,a,v?.shift);
  if(path==='pos-refund')branches=combine([branches,posDocumentBranches(db,a,v?.sale)]);if(path==='pos-settlement')branches=combine([branches,posDocumentBranches(db,a,v?.record)]);
  if(path==='pos-drawer'&&v?.original)branches=combine([branches,posDocumentBranches(db,a,v.original)]);
 }else if(['pos-cart-revise','pos-cart-checkout','pos-cart-cancel','pos-kitchen'].includes(path))branches=cartBranches(db,a,v?.cart);
 require(branchScopeAllows(a,branches));
}
// One bounded tenant-local batch for state/notes instead of per-document
// database round trips. No cache survives the request or crosses tenants.
export function branchScopedReadStore(db,a){
 if(!scopedBranch(a)||db.branchScopeCache)return db;
 const tables=new Map(),stock=new Map();
 const load=(table,columns,keys,extra='')=>{const rows=db.rows('SELECT '+columns+' FROM '+table+' WHERE tenant=?'+extra,a.tenant);for(const k of keys)tables.set(table+':'+k,new Map(rows.map(r=>[r[k],r])));};
 load('w_item','code,stock,warehouse',['code']);
 load('w_trade','id,request_json',['id']);
 load('p_doc','id,kind,result',['id'],' AND sealed=1');
 load('w_meta','id,lines_json',['id']);
 load('w_service_progress','invoice,order_id',['invoice']);
 load('ps_terminal','id,input',['id']);
 load('ps_shift','id,terminal',['id']);
 load('ps_sale','id,shift,invoice',['id','invoice']);
 load('ps_refund','id,shift,credit',['id','credit']);
 load('ps_payment','id,shift',['id']);
 load('w_count','id,input',['id']);
 for(const r of db.rows('SELECT DISTINCT id,warehouse FROM p_stock WHERE tenant=?',a.tenant)){if(!stock.has(r.id))stock.set(r.id,[]);stock.get(r.id).push(r);}
 const warehouses=new Map(db.rows("SELECT w.code,COALESCE(b.branch,'MAIN') branch FROM w_warehouse w LEFT JOIN w_branch_warehouse b ON b.tenant=w.tenant AND b.warehouse=w.code WHERE w.tenant=?",a.tenant).map(r=>[r.code,r.branch]));
 const service=new Map(db.rows('SELECT * FROM w_service_branch WHERE tenant=?',a.tenant).map(r=>[r.source_type+':'+r.source_id,r]));
 return {...db,branchScopeCache:{tables,stock,warehouses,service,memo:new Map()}};
}
export function projectBranchState(db,a,state,exact=false){
 if(!scopedBranch(a))return state;
 // For a single document detail, indexed source lookups avoid reading the
 // complete tenant history merely to evaluate one branch grant.
 if(!exact)db=branchScopedReadStore(db,a);const allowed=b=>branchScopeAllows(a,b),memo=db.branchScopeCache?.memo??new Map(),allowedDoc=id=>{if(!memo.has(id))memo.set(id,businessDocumentBranches(db,a,id));return allowed(memo.get(id));},allowedTrade=id=>allowed(tradeBranches(db,a,id));
 const warehouses=state.warehouses.filter(w=>warehouseAllowedByBranch(db,a,w.code)),ids=new Set(warehouses.map(w=>w.code));
 return {...state,warehouses,items:state.items.map(i=>({...i,warehouse:ids.has(i.warehouse)?i.warehouse:''})),
  documents:state.documents.filter(d=>allowedDoc(d.id)),
  commercial:state.commercial.filter(d=>allowedTrade(d.id)).map(d=>({...d,fulfillment:d.fulfillment.filter(f=>allowedDoc(f.doc))})),
  stocks:state.stocks.filter(s=>ids.has(s.warehouse)),
  reservations:state.reservations.filter(r=>allowedTrade(r.order)),
  inventoryCounts:state.inventoryCounts.filter(c=>{
   const r=row(db,a,'w_count','id',c.id);return r&&allowed(branchesForWarehouseInput(db,a,JSON.parse(r.input)));
  }),
  // No invented accounting dimension or cross-branch general ledger.
  ledger:[],chart:[],journals:[],accounts:[]};
}
export function projectBranchPOS(db,a,state){
 if(!scopedBranch(a))return state;
 const terminals=state.terminals.filter(t=>warehouseAllowedByBranch(db,a,JSON.parse(t.input).warehouse)),ids=new Set(terminals.map(t=>t.id));
 const shifts=state.shifts.filter(s=>ids.has(s.terminal)),shiftIds=new Set(shifts.map(s=>s.id));
 return {...state,terminals,shifts,prices:state.prices.filter(p=>ids.has(p.terminal)),drawer:state.drawer.filter(d=>shiftIds.has(d.shift)),settlements:state.settlements.filter(d=>shiftIds.has(d.shift)),sales:state.sales.filter(s=>shiftIds.has(s.shift)),refunds:state.refunds.filter(r=>shiftIds.has(r.shift))};
}
export function projectBranchCarts(db,a,state){
 if(!scopedBranch(a))return state;
 const terminals=new Set(db.rows('SELECT id,input FROM ps_terminal WHERE tenant=?',a.tenant).filter(t=>warehouseAllowedByBranch(db,a,JSON.parse(t.input).warehouse)).map(t=>t.id)),shifts=new Set(db.rows('SELECT id,terminal FROM ps_shift WHERE tenant=?',a.tenant).filter(s=>terminals.has(s.terminal)).map(s=>s.id));
 const carts=state.carts.filter(c=>shifts.has(c.shift)),ids=new Set(carts.map(c=>c.id));
 return {...state,carts,kitchens:state.kitchens.filter(k=>ids.has(k.cart)),tables:state.tables.filter(t=>terminals.has(t.terminal))};
}

export const BRANCH_SCOPE_ROUTES=Object.freeze(['state','branches','branch-stock','settings-read','settings-save','settings-history','message-recipients','messages','message-send','message-mark','notes','note-create','note-revise','notifications','notification-mark','pos-read','pos-carts','invoice','trade','stock-entry','stock-count','reservation','fulfillment','trade-invoice','service-progress','purchase-progress','return','price-note','physical-return','fulfillment-credit','receipt','supplier-payment','allocated-payment','credit-allocation','credit-refund','payment-reverse','advance','print','pos-price','pos-open','pos-table','pos-sale','pos-drawer','pos-settlement','pos-close','pos-cart','pos-refund','pos-cart-revise','pos-cart-checkout','pos-cart-cancel','pos-kitchen']);
