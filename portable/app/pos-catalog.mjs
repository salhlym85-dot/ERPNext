// Additive, append-only product merchandising. It never changes an item's
// financial master, price, stock quantity, or an already issued document.
const ok=(v,m)=>{if(!v)throw Error(m);};
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const barcode=v=>typeof v==='string'&&/^[A-Z0-9_.:-]{0,64}$/.test(v);
const category=v=>typeof v==='string'&&v===v.trim()&&v.length<=80&&v!=='@none'&&!/[\u0000-\u001f\u007f]/.test(v);
const canonical=v=>JSON.stringify(Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])));
const exact=(v,ks)=>v&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
export function initializePOSCatalog(db){db.transaction(()=>{
 db.run("CREATE TABLE IF NOT EXISTS ps_catalog_event(tenant TEXT NOT NULL,id TEXT NOT NULL,request TEXT NOT NULL,item TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>0),category TEXT NOT NULL,barcode TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,request),UNIQUE(tenant,item,revision),FOREIGN KEY(tenant,item) REFERENCES w_item(tenant,code)) STRICT");
 db.run("CREATE INDEX IF NOT EXISTS ps_catalog_barcode ON ps_catalog_event(tenant,barcode,item,revision)");
 for(const op of ['UPDATE','DELETE'])db.run("CREATE TRIGGER IF NOT EXISTS ps_catalog_immutable_"+op.toLowerCase()+" BEFORE "+op+" ON ps_catalog_event BEGIN SELECT RAISE(ABORT,'Immutable POS catalog history'); END");
 db.run("CREATE TRIGGER IF NOT EXISTS ps_catalog_revision_gate BEFORE INSERT ON ps_catalog_event WHEN NEW.revision<>COALESCE((SELECT MAX(x.revision) FROM ps_catalog_event x WHERE x.tenant=NEW.tenant AND x.item=NEW.item),0)+1 OR (NEW.barcode<>'' AND (EXISTS(SELECT 1 FROM ps_catalog_event x WHERE x.tenant=NEW.tenant AND x.barcode=NEW.barcode AND x.item<>NEW.item AND x.revision=(SELECT MAX(y.revision) FROM ps_catalog_event y WHERE y.tenant=x.tenant AND y.item=x.item)) OR EXISTS(SELECT 1 FROM w_item i WHERE i.tenant=NEW.tenant AND upper(i.code)=NEW.barcode AND i.code<>NEW.item))) BEGIN SELECT RAISE(ABORT,'POS catalog revision or barcode conflict'); END");
 });}
export function POSCatalog(db,a,items=null){ok(a.capabilities?.includes('pos:operate'),'Permission denied');return db.rows("SELECT p.item,p.category,p.barcode,p.revision FROM ps_catalog_event p WHERE p.tenant=?"+(items===null?'':' AND p.item IN(SELECT value FROM json_each(?))')+" AND p.revision=(SELECT MAX(x.revision) FROM ps_catalog_event x WHERE x.tenant=p.tenant AND x.item=p.item) ORDER BY p.item",a.tenant,...(items===null?[]:[JSON.stringify(items)]));}
export function catalogBarcodeEverUsed(db,tenant,code){return !!db.rows('SELECT 1 FROM ps_catalog_event WHERE tenant=? AND barcode=? LIMIT 1',tenant,String(code).toUpperCase()).length;}
export function catalogBarcodeOwner(db,tenant,code){return db.rows("SELECT p.item FROM ps_catalog_event p WHERE p.tenant=? AND p.barcode=? AND p.revision=(SELECT MAX(x.revision) FROM ps_catalog_event x WHERE x.tenant=p.tenant AND x.item=p.item)",tenant,String(code).toUpperCase())[0]?.item??null;}
export function savePOSCatalog(db,a,v,now=new Date().toISOString()){
 ok(a.capabilities?.includes('pos:admin'),'Permission denied');ok(exact(v,['requestId','item','expectedRevision','category','barcode'])&&key(v.requestId)&&key(v.item)&&Number.isSafeInteger(v.expectedRevision)&&v.expectedRevision>=0&&category(v.category)&&barcode(v.barcode)&&Number.isFinite(Date.parse(now))&&new Date(now).toISOString()===now,'Invalid POS catalog change');
 return db.transaction(()=>{const previous=db.rows('SELECT * FROM ps_catalog_event WHERE tenant=? AND request=?',a.tenant,v.requestId)[0];if(previous){ok(previous.input===canonical(v),'POS catalog request conflict');return {...previous,replayed:true};}
  ok(db.rows('SELECT 1 FROM w_item WHERE tenant=? AND code=?',a.tenant,v.item).length,'Unknown item');
  const current=db.rows('SELECT * FROM ps_catalog_event WHERE tenant=? AND item=? ORDER BY revision DESC LIMIT 1',a.tenant,v.item)[0];ok((current?.revision??0)===v.expectedRevision,'POS catalog revision conflict');
  const other=v.barcode&&catalogBarcodeOwner(db,a.tenant,v.barcode);ok(!other||other===v.item,'POS barcode already used');if(v.barcode)ok(!db.rows('SELECT 1 FROM w_item WHERE tenant=? AND upper(code)=? AND code<>?',a.tenant,v.barcode,v.item).length,'POS barcode conflicts with item code');
  const last=db.rows('SELECT MAX(id) id FROM ps_catalog_event WHERE tenant=?',a.tenant)[0].id,n=last?Number(last.slice(4))+1:1;ok(Number.isSafeInteger(n)&&n>0&&n<=99999999,'POS catalog sequence exhausted');
  const r={tenant:a.tenant,id:'PCE-'+String(n).padStart(8,'0'),request:v.requestId,item:v.item,revision:v.expectedRevision+1,category:v.category,barcode:v.barcode,input:canonical(v),actor:a.login,created:now};
  db.run('INSERT INTO ps_catalog_event VALUES(?,?,?,?,?,?,?,?,?,?)',...Object.values(r));return {...r,replayed:false};
 });
}
