import {normalizeSearch,sqlSearchKey,sqlUnsupportedSearch} from './search-normalize.mjs';
import {inventoryView} from './inventory-view.mjs';

// Rebuildable compact search projection for stock-entry receipts. The request
// and line snapshot remain immutable authoritative evidence.
const entryLineItems="(SELECT group_concat(json_extract(l.value,'$.item'),' ') FROM json_each(m.lines_json) l)";
const entryRaw=["d.id","''","''","''","''","''","json_extract(r.payload,'$.memo')","json_extract(d.result,'$.purpose')","''","d.date","''",entryLineItems].map(x=>"COALESCE("+x+",'')").join("||' '||");
const entryWarehouses="(SELECT COALESCE(json_group_array(code),'[]') FROM (SELECT json_extract(l.value,'$.warehouse') code FROM json_each(m.lines_json) l UNION SELECT json_extract(l.value,'$.fromWarehouse') FROM json_each(m.lines_json) l UNION SELECT json_extract(l.value,'$.toWarehouse') FROM json_each(m.lines_json) l) WHERE code IS NOT NULL)";
const searchProjection=where=>"SELECT tenant,request,id,date,raw,"+sqlSearchKey('raw')+","+sqlUnsupportedSearch('raw')+",warehouses FROM (SELECT r.tenant,r.request,d.id,d.date,"+entryRaw+" raw,"+entryWarehouses+" warehouses FROM w_request r JOIN p_doc d ON d.tenant=r.tenant AND d.id=r.doc JOIN w_meta m ON m.tenant=d.tenant AND m.id=d.id WHERE d.sealed=1 AND d.kind='Stock Entry' AND "+where+")";
export function initializeStockEntrySearch(db){
 db.run("CREATE TABLE IF NOT EXISTS w_stock_entry_search(tenant TEXT NOT NULL,request TEXT NOT NULL,id TEXT NOT NULL,date TEXT NOT NULL,raw TEXT NOT NULL,search_key TEXT NOT NULL,unsafe INTEGER NOT NULL CHECK(unsafe IN(0,1)),warehouses TEXT NOT NULL,PRIMARY KEY(tenant,request)) STRICT");
 db.run('CREATE INDEX IF NOT EXISTS next_stock_entry_search_date ON w_stock_entry_search(tenant,date DESC,id DESC,request)');
 db.run('CREATE TABLE IF NOT EXISTS w_stock_entry_search_sync(tenant TEXT PRIMARY KEY,cursor TEXT NOT NULL,complete INTEGER NOT NULL CHECK(complete IN(0,1))) STRICT');
 db.run("CREATE TRIGGER IF NOT EXISTS next_stock_entry_search_company AFTER INSERT ON w_company BEGIN INSERT OR IGNORE INTO w_stock_entry_search_sync VALUES(NEW.tenant,'',1); END");
 db.run("CREATE TRIGGER IF NOT EXISTS next_stock_entry_search_insert AFTER INSERT ON w_request BEGIN INSERT OR IGNORE INTO w_stock_entry_search "+searchProjection("r.tenant=NEW.tenant AND r.request=NEW.request")+"; END");
}
export function stockEntrySearchReady(db,tenant,max=256){
 const old=db.rows('SELECT complete FROM w_stock_entry_search_sync WHERE tenant=?',tenant)[0];if(old?.complete)return true;
 return db.transaction(()=>{db.run("INSERT OR IGNORE INTO w_stock_entry_search_sync VALUES(?,'',0)",tenant);const s=db.rows('SELECT cursor,complete FROM w_stock_entry_search_sync WHERE tenant=?',tenant)[0];if(s.complete)return true;
 const batch=db.rows('SELECT request FROM w_request WHERE tenant=? AND request>? ORDER BY request LIMIT ?',tenant,s.cursor,max),last=batch.at(-1)?.request??s.cursor;if(batch.length)db.run('INSERT OR IGNORE INTO w_stock_entry_search '+searchProjection('r.tenant=? AND r.request>? AND r.request<=?'),tenant,s.cursor,last);
 const complete=batch.length<max;db.run('UPDATE w_stock_entry_search_sync SET cursor=?,complete=? WHERE tenant=?',last,complete?1:0,tenant);return complete;});
}
function stockEntryKeys(db,tenant,v,size){
 const query=normalizeSearch(v.query),params=[tenant],base=" FROM w_stock_entry_search s WHERE s.tenant=?"+(v.warehouse?" AND EXISTS(SELECT 1 FROM json_each(s.warehouses) w WHERE w.value=?)":"");if(v.warehouse)params.push(v.warehouse);
 const sort=direction=>" ORDER BY date "+direction+",id "+direction+",request "+(direction==='DESC'?'ASC':'DESC');
 let keys,total,page,pages;
 if(query){
  const where=base+' AND (instr(s.search_key,?)>0 OR s.unsafe=1)',bound=[...params,query];
  const select='SELECT request,raw,COUNT(*) OVER() n,MAX(unsafe) OVER() anyUnsafe'+where+sort('DESC')+' LIMIT ? OFFSET ?';
  let rs=db.rows(select,...bound,size,(v.page-1)*size);if(!rs.length&&v.page>1)rs=db.rows(select,...bound,size,0);
  if(rs[0]?.anyUnsafe){const all=db.rows('SELECT request,raw'+where+sort('DESC'),...bound).filter(r=>normalizeSearch(r.raw).includes(query));total=all.length;pages=Math.max(1,Math.ceil(total/size));page=Math.min(v.page,pages);keys=all.slice((page-1)*size,page*size).map(r=>r.request);}
  else{total=rs[0]?.n??0;pages=Math.max(1,Math.ceil(total/size));page=Math.min(v.page,pages);if(total&&page!==v.page&&page!==1)rs=db.rows(select,...bound,size,(page-1)*size);keys=rs.map(r=>r.request);}
 }else{total=db.rows('SELECT COUNT(*) n'+base,...params)[0].n;pages=Math.max(1,Math.ceil(total/size));page=Math.min(v.page,pages);const start=(page-1)*size,count=Math.min(size,Math.max(0,total-start)),tail=total-start-count,rev=tail<start,rs=count?db.rows('SELECT request'+base+sort(rev?'ASC':'DESC')+' LIMIT ? OFFSET ?',...params,count,rev?tail:start):[];if(rev)rs.reverse();keys=rs.map(r=>r.request);}
 return {keys,total,page,pages};
}

// Page immutable stock evidence before hydrating its JSON line items. The
// original inventoryDirectory remains the restricted-role/export fallback.
export function inventoryHistoryPage(db,tenant,shell,v,controls,size){
 const kind=v.tab,warehouse=v.warehouse,q=normalizeSearch(v.query),empty=()=>({...shell,inventory:{...shell.inventory,tab:kind,rows:[],total:0,page:1,pages:1}});
 if(v.status!=='All')return null;
 if(kind==='warehouses'){const rows=shell.inventory.warehouses.filter(r=>(!warehouse||r.code===warehouse)&&normalizeSearch([r.id,r.code,r.name,r.item,r.warehouse,r.warehouseName,r.memo,r.purpose,r.order,r.date,r.branch].join(' ')).includes(q)),pages=Math.max(1,Math.ceil(rows.length/size)),page=Math.min(v.page,pages);return {...shell,inventory:{...shell.inventory,tab:kind,rows:rows.slice((page-1)*size,page*size),total:rows.length,page,pages}};}
 let source,fields,lines,memo,purpose,order,id,date,map;
 if(kind==='entries'){
  source=" FROM p_doc d INDEXED BY next_stock_entry_read_date CROSS JOIN w_meta m ON m.tenant=d.tenant AND m.id=d.id CROSS JOIN w_request r ON r.tenant=d.tenant AND r.doc=d.id WHERE d.tenant=? AND d.sealed=1 AND d.kind='Stock Entry'";
  fields="d.id,d.kind,d.date,d.result,m.lines_json,m.actor,m.created,r.payload";lines='m.lines_json';memo="json_extract(r.payload,'$.memo')";purpose="json_extract(d.result,'$.purpose')";order="''";id='d.id';date='d.date';
  map=raw=>{const docs=raw.map(r=>{const x=JSON.parse(r.result);return {id:r.id,kind:r.kind,date:r.date,actor:r.actor,created:r.created,party:{kind:'Internal'},lines:JSON.parse(r.lines_json),stockPurpose:x.purpose,stockMemo:JSON.parse(r.payload).memo,stockValueMinor:controls.costs?x.valueMinor:null,stocks:x.stocks??[],gl:[],paymentAllocations:[]};});return inventoryView({documents:docs},controls,[]).inventory.entries;};
 }else if(kind==='counts'){
  source=" FROM w_count d WHERE d.tenant=?";fields="d.id,d.date,d.input,d.result,d.actor,d.created";lines="json_extract(d.result,'$.lines')";memo="json_extract(d.input,'$.memo')";purpose="''";order="''";id='d.id';date='d.date';
  map=raw=>raw.map(r=>({id:r.id,date:r.date,actor:r.actor,created:r.created,memo:JSON.parse(r.input).memo,...JSON.parse(r.result)}));
 }else if(kind==='reservations'){
  source=" FROM w_reservation d WHERE d.tenant=?";fields="d.id,d.order_id,d.date,d.event,d.result,d.invoice_doc";lines="json_extract(d.result,'$.lines')";memo="''";purpose="''";order='d.order_id';id='d.id';date='d.date';
  map=raw=>raw.map(r=>({id:r.id,order:r.order_id,date:r.date,event:r.event,invoice:r.invoice_doc,...JSON.parse(r.result)}));
 }else return empty();
 if(kind==='entries'&&stockEntrySearchReady(db,tenant)){const p=stockEntryKeys(db,tenant,v,size);const selected=p.keys.length?db.rows('SELECT '+fields+" FROM w_request r CROSS JOIN p_doc d ON d.tenant=r.tenant AND d.id=r.doc CROSS JOIN w_meta m ON m.tenant=d.tenant AND m.id=d.id WHERE r.tenant=? AND d.sealed=1 AND d.kind='Stock Entry' AND r.request IN ("+p.keys.map(()=>'?').join(',')+') ORDER BY d.date DESC,d.id DESC',tenant,...p.keys):[];return {...shell,inventory:{...shell.inventory,tab:kind,rows:map(selected),total:p.total,page:p.page,pages:p.pages}};}
 const params=[tenant];if(warehouse){source+=" AND EXISTS(SELECT 1 FROM json_each("+lines+") l WHERE json_extract(l.value,'$.warehouse')=?"+(kind==='entries'?" OR json_extract(l.value,'$.fromWarehouse')=? OR json_extract(l.value,'$.toWarehouse')=?":"")+")";params.push(warehouse,...(kind==='entries'?[warehouse,warehouse]:[]));}
 const raw=[id,"''","''","''","''","''",memo,purpose,order,date,"''","(SELECT group_concat(json_extract(l.value,'$.item'),' ') FROM json_each("+lines+") l)"].map(x=>"COALESCE("+x+",'')").join("||' '||");
 let rows,total,page,pages;
 // For text filters, compute the count and unsupported-character flag in
 // the same source scan. Normally only the requested page is hydrated.
 if(q){
  const where=source+' AND (instr('+sqlSearchKey(raw)+',?)>0 OR '+sqlUnsupportedSearch(raw)+')',bound=[...params,q];
  const select='WITH candidates AS MATERIALIZED(SELECT '+fields+',CASE WHEN '+sqlUnsupportedSearch(raw)+' THEN 1 ELSE 0 END _unsafe'+where+') SELECT *,COUNT(*) OVER() _count,MAX(_unsafe) OVER() _anyUnsafe FROM candidates ORDER BY date DESC,id DESC LIMIT ? OFFSET ?';
  let pageRows=db.rows(select,...bound,size,(v.page-1)*size);if(!pageRows.length&&v.page>1)pageRows=db.rows(select,...bound,size,0);
  if(pageRows[0]?._anyUnsafe){const candidates=map(db.rows('SELECT '+fields+where+' ORDER BY '+date+' DESC,'+id+' DESC',...bound)).filter(r=>normalizeSearch([r.id,r.code,r.name,r.item,r.warehouse,r.warehouseName,r.memo,r.purpose,r.order,r.date,r.branch,...(r.lines??[]).map(l=>l.item)].join(' ')).includes(q));total=candidates.length;pages=Math.max(1,Math.ceil(total/size));page=Math.min(v.page,pages);rows=candidates.slice((page-1)*size,page*size);}
  else{total=pageRows[0]?._count??0;pages=Math.max(1,Math.ceil(total/size));page=Math.min(v.page,pages);if(total&&page!==v.page&&page!==1)pageRows=db.rows(select,...bound,size,(page-1)*size);rows=map(pageRows);}
 }else{
  const sort=direction=>' ORDER BY '+date+' '+direction+','+id+' '+direction;
  total=kind==='entries'&&!warehouse?db.rows("SELECT COALESCE(SUM((SELECT COUNT(*) FROM w_request r WHERE r.tenant=d.tenant AND r.doc=d.id)),0) n FROM p_doc d INDEXED BY next_stock_entry_read_date WHERE d.tenant=? AND d.sealed=1 AND d.kind='Stock Entry' AND EXISTS(SELECT 1 FROM w_meta m WHERE m.tenant=d.tenant AND m.id=d.id)",tenant)[0].n:db.rows('SELECT COUNT(*) n'+source,...params)[0].n;
  pages=Math.max(1,Math.ceil(total/size));page=Math.min(v.page,pages);const offset=(page-1)*size,n=Math.min(size,Math.max(0,total-offset)),tail=total-offset-n,reverse=tail<offset;const rawRows=n?db.rows('SELECT '+fields+source+sort(reverse?'ASC':'DESC')+' LIMIT ? OFFSET ?',...params,n,reverse?tail:offset):[];if(reverse)rawRows.reverse();rows=map(rawRows);
 }
 return {...shell,inventory:{...shell.inventory,tab:kind,rows,total,page,pages}};
}
