// Current unresolved episodes, derived from append-only alert events.
// The archive retains source evidence and recreates this index on replay.
export function initializeActiveAlertIndex(db){db.transaction(()=>{
 db.run("CREATE TABLE IF NOT EXISTS z_alert_active(tenant TEXT NOT NULL,id TEXT NOT NULL,recipient TEXT NOT NULL,notice TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,notice),FOREIGN KEY(tenant,id) REFERENCES z_alert(tenant,id)) STRICT");
 db.run("CREATE INDEX IF NOT EXISTS z_alert_active_recipient ON z_alert_active(tenant,recipient,id)");
 db.run("CREATE TABLE IF NOT EXISTS z_alert_active_sync(tenant TEXT PRIMARY KEY,id TEXT NOT NULL,complete INTEGER NOT NULL CHECK(complete IN(0,1))) STRICT");
 db.run("CREATE TRIGGER IF NOT EXISTS z_alert_active_company AFTER INSERT ON w_company BEGIN INSERT OR IGNORE INTO z_alert_active_sync VALUES(NEW.tenant,'',1); END");
 db.run("CREATE TRIGGER IF NOT EXISTS z_alert_active_open AFTER INSERT ON z_alert WHEN NEW.kind='Open' BEGIN INSERT INTO z_alert_active VALUES(NEW.tenant,NEW.id,NEW.recipient,NEW.notice); END");
 db.run("CREATE TRIGGER IF NOT EXISTS z_alert_active_resolve AFTER INSERT ON z_alert WHEN NEW.kind='Resolve' BEGIN DELETE FROM z_alert_active WHERE tenant=NEW.tenant AND notice=NEW.notice; END");
});}
export function activeAlertIndexReady(db,tenant,max=256){
 const current=db.rows('SELECT id,complete FROM z_alert_active_sync WHERE tenant=?',tenant)[0];
 if(current?.complete)return true;
 return db.transaction(()=>{
  db.run("INSERT OR IGNORE INTO z_alert_active_sync VALUES(?,'',0)",tenant);
  const state=db.rows('SELECT id,complete FROM z_alert_active_sync WHERE tenant=?',tenant)[0];
  if(state.complete)return true;
  const rows=db.rows('SELECT id FROM z_alert WHERE tenant=? AND id>? ORDER BY id LIMIT ?',tenant,state.id,max),last=rows.at(-1)?.id??state.id;
  if(rows.length)db.run("INSERT OR IGNORE INTO z_alert_active SELECT o.tenant,o.id,o.recipient,o.notice FROM z_alert o WHERE o.tenant=? AND o.id>? AND o.id<=? AND o.kind='Open' AND NOT EXISTS(SELECT 1 FROM z_alert r WHERE r.tenant=o.tenant AND r.notice=o.notice AND r.kind='Resolve')",tenant,state.id,last);
  const complete=rows.length<max;
  db.run('UPDATE z_alert_active_sync SET id=?,complete=? WHERE tenant=?',last,complete?1:0,tenant);
  return complete;
 });
}
