import {normalizeSearch,sqlSearchKey,sqlUnsupportedSearch} from './search-normalize.mjs';
import {initializeStockEntrySearch} from './inventory-history-index.mjs';
// Derived latest balance and reservation totals. Source stock/FIFO and
// reservation events are immutable; restoration recreates this projection.
const latestFields="tenant,item,warehouse,qty,value,rate,seq,date";
const latestUpdate="qty=excluded.qty,value=excluded.value,rate=excluded.rate,seq=excluded.seq,date=excluded.date WHERE excluded.seq>w_stock_latest.seq";
export function initializeInventoryReadIndex(db){db.transaction(()=>{
 initializeStockEntrySearch(db);
 db.run("CREATE TABLE IF NOT EXISTS w_stock_latest(tenant TEXT NOT NULL,item TEXT NOT NULL,warehouse TEXT NOT NULL,qty INTEGER NOT NULL,value INTEGER NOT NULL,rate INTEGER NOT NULL,seq INTEGER NOT NULL,date TEXT NOT NULL,PRIMARY KEY(tenant,item,warehouse)) STRICT");
 db.run("CREATE INDEX IF NOT EXISTS next_stock_latest_warehouse ON w_stock_latest(tenant,warehouse,item)");
 db.run("CREATE INDEX IF NOT EXISTS next_stock_entry_read_date ON p_doc(tenant,date DESC,id DESC) WHERE kind='Stock Entry' AND sealed=1");
 db.run('CREATE INDEX IF NOT EXISTS next_stock_count_read_date ON w_count(tenant,date DESC,id DESC)');
 db.run('CREATE INDEX IF NOT EXISTS next_stock_reservation_read_date ON w_reservation(tenant,date DESC,id DESC)');
 db.run("CREATE TABLE IF NOT EXISTS w_inventory_reserved(tenant TEXT NOT NULL,item TEXT NOT NULL,warehouse TEXT NOT NULL,qty INTEGER NOT NULL,PRIMARY KEY(tenant,item,warehouse)) STRICT");
 db.run("CREATE TABLE IF NOT EXISTS w_inventory_reservation_seen(tenant TEXT NOT NULL,id TEXT NOT NULL,PRIMARY KEY(tenant,id)) STRICT");
 db.run("CREATE TABLE IF NOT EXISTS w_stock_latest_sync(tenant TEXT PRIMARY KEY,id TEXT NOT NULL,line INTEGER NOT NULL,complete INTEGER NOT NULL CHECK(complete IN(0,1))) STRICT");
 db.run("CREATE TABLE IF NOT EXISTS w_inventory_reserved_sync(tenant TEXT PRIMARY KEY,id TEXT NOT NULL,complete INTEGER NOT NULL CHECK(complete IN(0,1))) STRICT");
 db.run("CREATE TRIGGER IF NOT EXISTS next_inventory_projection_company AFTER INSERT ON w_company BEGIN INSERT OR IGNORE INTO w_stock_latest_sync VALUES(NEW.tenant,'',-1,1); INSERT OR IGNORE INTO w_inventory_reserved_sync VALUES(NEW.tenant,'',1); END");
 db.run("CREATE TRIGGER IF NOT EXISTS next_stock_latest_insert AFTER INSERT ON p_stock BEGIN INSERT INTO w_stock_latest("+latestFields+") VALUES(NEW.tenant,NEW.item,NEW.warehouse,NEW.balance_qty,NEW.balance_value,NEW.rate,NEW.seq,NEW.date) ON CONFLICT(tenant,item,warehouse) DO UPDATE SET "+latestUpdate+"; END");
 // A seen record's insert is itself the exactly-once aggregate operation.
 // Trigger and recovery backfill therefore cannot count the same event twice.
 db.run("CREATE TRIGGER IF NOT EXISTS next_inventory_reservation_seen AFTER INSERT ON w_inventory_reservation_seen BEGIN INSERT INTO w_inventory_reserved SELECT r.tenant,json_extract(l.value,'$.item'),json_extract(l.value,'$.warehouse'),SUM(CAST(json_extract(l.value,'$.change') AS INTEGER)) FROM w_reservation r,json_each(r.result,'$.lines') l WHERE r.tenant=NEW.tenant AND r.id=NEW.id GROUP BY r.tenant,json_extract(l.value,'$.item'),json_extract(l.value,'$.warehouse') ON CONFLICT(tenant,item,warehouse) DO UPDATE SET qty=qty+excluded.qty; END");
 db.run("CREATE TRIGGER IF NOT EXISTS next_inventory_reservation_insert AFTER INSERT ON w_reservation BEGIN INSERT OR IGNORE INTO w_inventory_reservation_seen VALUES(NEW.tenant,NEW.id); END");
});}
// Backfill each source in small transactions; partial data is never exposed.
export function inventoryReadIndexReady(db,tenant,max=256){
 const stock=db.rows('SELECT complete FROM w_stock_latest_sync WHERE tenant=?',tenant)[0],reserved=db.rows('SELECT complete FROM w_inventory_reserved_sync WHERE tenant=?',tenant)[0];if(stock?.complete&&reserved?.complete)return true;
 return db.transaction(()=>{
  db.run("INSERT OR IGNORE INTO w_stock_latest_sync VALUES(?,'',-1,0)",tenant);db.run("INSERT OR IGNORE INTO w_inventory_reserved_sync VALUES(?,'',0)",tenant);
  const s=db.rows('SELECT id,line,complete FROM w_stock_latest_sync WHERE tenant=?',tenant)[0],r=db.rows('SELECT id,complete FROM w_inventory_reserved_sync WHERE tenant=?',tenant)[0];let a=s.complete,b=r.complete;
  if(!a){
   const rows=db.rows('SELECT id,line_idx FROM p_stock WHERE tenant=? AND (id,line_idx)>(?,?) ORDER BY id,line_idx LIMIT ?',tenant,s.id,s.line,max),last=rows.at(-1)??{id:s.id,line_idx:s.line};
   if(rows.length)db.run("INSERT INTO w_stock_latest("+latestFields+") SELECT tenant,item,warehouse,balance_qty,balance_value,rate,seq,date FROM p_stock WHERE tenant=? AND (id,line_idx)>(?,?) AND (id,line_idx)<=(?,?) ON CONFLICT(tenant,item,warehouse) DO UPDATE SET "+latestUpdate,tenant,s.id,s.line,last.id,last.line_idx);
   a=rows.length<max;db.run('UPDATE w_stock_latest_sync SET id=?,line=?,complete=? WHERE tenant=?',last.id,last.line_idx,a?1:0,tenant);
  }
  if(!b){
   const rows=db.rows('SELECT id FROM w_reservation WHERE tenant=? AND id>? ORDER BY id LIMIT ?',tenant,r.id,max),last=rows.at(-1)?.id??r.id;
   if(rows.length)db.run('INSERT OR IGNORE INTO w_inventory_reservation_seen SELECT tenant,id FROM w_reservation WHERE tenant=? AND id>? AND id<=?',tenant,r.id,last);
   b=rows.length<max;db.run('UPDATE w_inventory_reserved_sync SET id=?,complete=? WHERE tenant=?',last,b?1:0,tenant);
  }
  return !!(a&&b);
 });
}
export function inventoryLatestRows(db,tenant,costs){
 return db.rows("SELECT s.item,s.warehouse,s.qty,s.value,s.rate,s.seq,s.date,COALESCE(r.qty,0) reserved,s.qty-COALESCE(r.qty,0) available FROM w_stock_latest s LEFT JOIN w_inventory_reserved r ON r.tenant=s.tenant AND r.item=s.item AND r.warehouse=s.warehouse WHERE s.tenant=? ORDER BY s.item,s.warehouse",tenant).map(r=>({...r,value:costs?r.value:null,rate:costs?r.rate:null}));
}

// Bounded SQL pages for current catalog/balance views. The materialized
// amounts are exact copies of stock source evidence, never recalculated.
export function inventoryIndexedPage(db,tenant,base,controls,v,size){
 const ok=(x,m)=>{if(!x)throw Error(m);};ok(['catalog','balances'].includes(v.tab)&&Number.isSafeInteger(size)&&size>=1&&size<=100,'Invalid inventory indexed page');
 const warehouses=db.rows("SELECT w.code,w.name,COALESCE(b.branch,'MAIN') branch FROM w_warehouse w LEFT JOIN w_branch_warehouse b ON b.tenant=w.tenant AND b.warehouse=w.code WHERE w.tenant=? ORDER BY w.code",tenant);
 ok(!v.warehouse||warehouses.some(w=>w.code===v.warehouse),'Permission denied');
 const threshold=controls.stockThreshold??null,costs=controls.costs,wh=v.warehouse,q=normalizeSearch(v.query),isCatalog=v.tab==='catalog',stockArgs=[tenant,...(wh?[wh]:[])];
 const fromStock=" FROM w_stock_latest s LEFT JOIN w_inventory_reserved r ON r.tenant=s.tenant AND r.item=s.item AND r.warehouse=s.warehouse",stockWhere=" WHERE s.tenant=?"+(wh?" AND s.warehouse=?":""),fromItems=" FROM w_item i WHERE i.tenant=?"+(wh?" AND (i.warehouse=? OR EXISTS(SELECT 1 FROM w_stock_latest s WHERE s.tenant=i.tenant AND s.item=i.code AND s.warehouse=?))":""),itemArgs=[tenant,...(wh?[wh,wh]:[])];
 const rawCatalog=["''","i.code","i.name","''","i.warehouse","''","''","''","''","''","''"].map(x=>"COALESCE("+x+",'')").join("||' '||");
 const {unsafe:catalogUnsafe=0,...catalog}=db.rows("SELECT COUNT(CASE WHEN i.stock=1 THEN 1 END) stockItems,COUNT(CASE WHEN i.stock=0 THEN 1 END) services"+(isCatalog&&q?",COUNT(CASE WHEN "+sqlUnsupportedSearch(rawCatalog)+" THEN 1 END) unsafe":"")+fromItems,...itemArgs)[0];
 const reserved="COALESCE(r.qty,0)",available="s.qty-"+reserved,status="CASE WHEN "+available+"<=0 THEN CASE WHEN "+reserved+">0 THEN 'Reserved' ELSE 'Zero' END WHEN s.qty<=? THEN 'Low' ELSE 'Available' END";
 const bal=db.rows("SELECT COUNT(*) n,COALESCE(SUM(s.value),0) totalValue,COUNT(CASE WHEN "+reserved+">0 THEN 1 END) reservedItems,COUNT(CASE WHEN s.qty=0 THEN 1 END) empty,COUNT(CASE WHEN s.qty<=? THEN 1 END) low,COUNT(CASE WHEN "+available+">0 AND (? IS NULL OR s.qty>?) THEN 1 END) availableStatus,COUNT(CASE WHEN "+available+">0 AND s.qty<=? THEN 1 END) lowStatus,COUNT(CASE WHEN "+available+"<=0 AND "+reserved+">0 THEN 1 END) reservedStatus,COUNT(CASE WHEN "+available+"<=0 AND "+reserved+"<=0 THEN 1 END) zeroStatus"+fromStock+stockWhere,threshold,threshold,threshold,threshold,...stockArgs)[0];
 for(const n of [...Object.values(catalog),...Object.values(bal)])ok(Number.isSafeInteger(n),'Inventory aggregate exceeds supported range');
 const metrics={...catalog,warehouses:warehouses.length,totalValue:costs?bal.totalValue:null,reservedItems:bal.reservedItems,empty:bal.empty,low:threshold===null?null:bal.low};
 const known=isCatalog?{All:catalog.stockItems+catalog.services,Stock:catalog.stockItems,Service:catalog.services}:{All:bal.n,Available:bal.availableStatus,Zero:bal.zeroStatus,Reserved:bal.reservedStatus,Low:bal.lowStatus};
 const cte=isCatalog?"WITH source AS (SELECT i.code,i.name,i.stock,i.whole wholeUnit,i.warehouse,CASE WHEN i.stock=1 THEN 'Stock' ELSE 'Service' END status"+fromItems+")":"WITH source AS (SELECT s.item,s.warehouse,s.qty,s.value,s.rate,s.seq,s.date,"+reserved+" reserved,"+available+" available,COALESCE(i.name,s.item) name,COALESCE(w.name,s.warehouse) warehouseName,"+status+" status"+fromStock+" LEFT JOIN w_item i ON i.tenant=s.tenant AND i.code=s.item LEFT JOIN w_warehouse w ON w.tenant=s.tenant AND w.code=s.warehouse"+stockWhere+")";
 const params=isCatalog?itemArgs:[threshold,...stockArgs],structural=v.status==='All'?'1':'status=?',args=v.status==='All'?params:[...params,v.status];
 const fields=isCatalog?["''","code","name","''","warehouse","''","''","''","''","''","''"]:["''","''","name","item","warehouse","warehouseName","''","''","''","date","''"],rawKey=fields.map(x=>"COALESCE("+x+",'')").join("||' '||");
 const sort=direction=>isCatalog?'code '+direction:'item '+direction+',warehouse '+direction;
 let total,page,pages,rows;
 const unsafe=q&&(isCatalog?catalogUnsafe:db.rows(cte+' SELECT 1 FROM source WHERE '+structural+' AND '+sqlUnsupportedSearch(rawKey)+' LIMIT 1',...args).length);
 if(unsafe){
  const candidates=db.rows(cte+' SELECT * FROM source WHERE '+structural+' AND (instr('+sqlSearchKey(rawKey)+',?)>0 OR '+sqlUnsupportedSearch(rawKey)+') ORDER BY '+sort('ASC'),...args,q).filter(r=>normalizeSearch([r.id,r.code,r.name,r.item,r.warehouse,r.warehouseName,r.memo,r.purpose,r.order,r.date,r.branch].join(' ')).includes(q));
  total=candidates.length;pages=Math.max(1,Math.ceil(total/size));page=Math.min(v.page,pages);rows=candidates.slice((page-1)*size,page*size);
 }else{
  const predicate=structural+(q?' AND instr('+sqlSearchKey(rawKey)+',?)>0':''),bound=q?[...args,q]:args;
  const probe=q?db.rows(cte+' SELECT * FROM source WHERE '+predicate+' ORDER BY '+sort('ASC')+' LIMIT ?',...bound,size+1):null;
  if(probe&&probe.length<=size){total=probe.length;pages=1;page=1;rows=probe;}
  else{total=q?db.rows(cte+' SELECT COUNT(*) n FROM source WHERE '+predicate,...bound)[0].n:(known[v.status]??0);pages=Math.max(1,Math.ceil(total/size));page=Math.min(v.page,pages);const start=(page-1)*size,count=Math.min(size,Math.max(0,total-start)),tail=total-start-count,reverse=tail<start,order=reverse?'DESC':'ASC';rows=count?(q&&page===1?probe.slice(0,size):db.rows(cte+' SELECT * FROM source WHERE '+predicate+' ORDER BY '+sort(order)+' LIMIT ? OFFSET ?',...bound,count,reverse?tail:start)):[];if(reverse)rows.reverse();}
 }
 if(isCatalog){
  // Aggregate quantities only for displayed stock items; catalog metrics
  // deliberately exclude expensive per-item joins across all 5,000+ rows.
  const codes=rows.filter(r=>r.stock).map(r=>r.code),grouped=new Map();
  if(codes.length)for(const r of db.rows("SELECT s.item,SUM(s.qty) qty,SUM("+reserved+") reserved,SUM("+available+") available,SUM(s.value) value"+fromStock+stockWhere+" AND s.item IN ("+codes.map(()=>'?').join(',')+") GROUP BY s.item",...stockArgs,...codes))grouped.set(r.item,r);
  rows=rows.map(r=>{const g=grouped.get(r.code);for(const n of Object.values(g??{}).slice(1))ok(Number.isSafeInteger(n),'Inventory aggregate exceeds supported range');return {...r,stock:!!r.stock,wholeUnit:!!r.wholeUnit,quantity:r.stock?(g?.qty??0):null,reserved:r.stock?(g?.reserved??0):null,available:r.stock?(g?.available??0):null,value:r.stock&&costs?(g?.value??0):null};});
 }else rows=rows.map(r=>({...r,value:costs?r.value:null,rate:costs?r.rate:null}));
 return {...base,inventory:{controls,warehouses,page,pages,total,tab:v.tab,metrics,rows}};
}
