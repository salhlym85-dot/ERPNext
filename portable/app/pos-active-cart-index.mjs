// Derived read index only. The immutable cart and final event remain authoritative.
// An incomplete migration always uses the original exact query.
export function initializeActiveCartIndex(db){db.transaction(()=>{
 db.run("CREATE TABLE IF NOT EXISTS ps_cart_active(tenant TEXT NOT NULL,id TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),FOREIGN KEY(tenant,id) REFERENCES ps_cart(tenant,id)) STRICT");
 db.run("CREATE INDEX IF NOT EXISTS ps_cart_active_age ON ps_cart_active(tenant,created,id)");
 db.run("CREATE TABLE IF NOT EXISTS ps_cart_active_sync(tenant TEXT PRIMARY KEY,id TEXT NOT NULL,complete INTEGER NOT NULL CHECK(complete IN(0,1))) STRICT");
 db.run("CREATE TRIGGER IF NOT EXISTS ps_cart_active_company AFTER INSERT ON w_company BEGIN INSERT OR IGNORE INTO ps_cart_active_sync VALUES(NEW.tenant,'',1); END");
 db.run("CREATE TRIGGER IF NOT EXISTS ps_cart_active_add AFTER INSERT ON ps_cart BEGIN INSERT INTO ps_cart_active VALUES(NEW.tenant,NEW.id,NEW.created); END");
 db.run("CREATE TRIGGER IF NOT EXISTS ps_cart_active_remove AFTER INSERT ON ps_cart_final BEGIN DELETE FROM ps_cart_active WHERE tenant=NEW.tenant AND id=NEW.cart; END");
});}
export function activeCartIndexReady(db,tenant,max=256){
 const current=db.rows('SELECT id,complete FROM ps_cart_active_sync WHERE tenant=?',tenant)[0];
 if(current?.complete)return true;
 return db.transaction(()=>{
  db.run("INSERT OR IGNORE INTO ps_cart_active_sync VALUES(?,'',0)",tenant);
  const state=db.rows('SELECT id,complete FROM ps_cart_active_sync WHERE tenant=?',tenant)[0];
  if(state.complete)return true;
  const rows=db.rows('SELECT id FROM ps_cart WHERE tenant=? AND id>? ORDER BY id LIMIT ?',tenant,state.id,max),last=rows.at(-1)?.id??state.id;
  if(rows.length)db.run("INSERT OR IGNORE INTO ps_cart_active SELECT c.tenant,c.id,c.created FROM ps_cart c WHERE c.tenant=? AND c.id>? AND c.id<=? AND NOT EXISTS(SELECT 1 FROM ps_cart_final f WHERE f.tenant=c.tenant AND f.cart=c.id)",tenant,state.id,last);
  const complete=rows.length<max;
  db.run('UPDATE ps_cart_active_sync SET id=?,complete=? WHERE tenant=?',last,complete?1:0,tenant);
  return complete;
 });
}
export function overdueCartCandidates(db,tenant,cutoff,complete){return complete?
 db.rows('SELECT id FROM ps_cart_active WHERE tenant=? AND created<=? ORDER BY id',tenant,cutoff):
 db.rows("SELECT c.id FROM ps_cart c WHERE c.tenant=? AND c.created<=? AND NOT EXISTS(SELECT 1 FROM ps_cart_final f WHERE f.tenant=c.tenant AND f.cart=c.id) ORDER BY c.id",tenant,cutoff);
}
