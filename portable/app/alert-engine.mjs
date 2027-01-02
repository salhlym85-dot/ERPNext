// Business alert episodes are observed from authoritative stock/cart state.
// Read/dismissal is personal; resolving a business condition is independent.
import {emitNotification,nextNotificationId} from './notification-engine.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const canonical=v=>JSON.stringify(stable(v));
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const schema=[
 "CREATE TABLE IF NOT EXISTS z_alert(tenant TEXT NOT NULL,id TEXT NOT NULL,recipient TEXT NOT NULL,condition_key TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN('Open','Resolve')),notice TEXT NOT NULL,input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(tenant,id),UNIQUE(tenant,notice,kind),FOREIGN KEY(tenant,notice) REFERENCES z_notice(tenant,id),CHECK(actor=recipient)) STRICT",
 "CREATE INDEX IF NOT EXISTS z_alert_condition ON z_alert(tenant,recipient,condition_key,id DESC)",
 "CREATE TRIGGER IF NOT EXISTS z_alert_update BEFORE UPDATE ON z_alert BEGIN SELECT RAISE(ABORT,'Immutable alert event'); END",
 "CREATE TRIGGER IF NOT EXISTS z_alert_delete BEFORE DELETE ON z_alert BEGIN SELECT RAISE(ABORT,'Immutable alert event'); END",
 "CREATE TRIGGER IF NOT EXISTS z_alert_insert BEFORE INSERT ON z_alert WHEN NOT EXISTS(SELECT 1 FROM z_notice n WHERE n.tenant=NEW.tenant AND n.id=NEW.notice AND n.recipient=NEW.recipient) OR (NEW.kind='Resolve' AND NOT EXISTS(SELECT 1 FROM z_alert a WHERE a.tenant=NEW.tenant AND a.notice=NEW.notice AND a.recipient=NEW.recipient AND a.condition_key=NEW.condition_key AND a.kind='Open')) OR (NEW.kind='Open' AND EXISTS(SELECT 1 FROM z_alert a WHERE a.tenant=NEW.tenant AND a.recipient=NEW.recipient AND a.condition_key=NEW.condition_key AND a.kind='Open' AND NOT EXISTS(SELECT 1 FROM z_alert r WHERE r.tenant=a.tenant AND r.notice=a.notice AND r.kind='Resolve'))) BEGIN SELECT RAISE(ABORT,'Invalid alert episode'); END"
];
export function initializeAlerts(db){db.transaction(()=>{for(const q of schema)db.run(q);});}
export function alertConditionKey(target){
 if(target?.type==='StockLow'&&key(target.item)&&key(target.warehouse)&&Object.keys(target).length===3)return canonical(target);
 if(target?.type==='StaleCart'&&key(target.cart)&&Object.keys(target).length===2)return canonical(target);
 throw Error('Invalid alert target');
}
export function evaluateAlert(target,policy,sources,observedAt){
 alertConditionKey(target);
 const now=Date.parse(observedAt);ok(Number.isFinite(now)&&new Date(now).toISOString()===observedAt,'Invalid observation time');
 if(target.type==='StockLow'){
  const s=sources.stock(target.item,target.warehouse);
  ok(s&&Number.isSafeInteger(s.balance_qty)&&s.balance_qty>=0,'Missing stock alert source');
  return {active:policy.stockLow&&s.balance_qty<=policy.stockThreshold, fact:{source:s.id,sequence:s.seq,quantity:s.balance_qty,threshold:policy.stockThreshold,enabled:policy.stockLow}};
 }
 const c=sources.cart(target.cart);ok(c&&Number.isFinite(Date.parse(c.created))&&Date.parse(c.created)<=now,'Missing draft alert source');
 return {active:policy.staleDraft&&!c.final&&now-Date.parse(c.created)>=policy.staleDraftHours*3600000,fact:{created:c.created,final:c.final??null,hours:policy.staleDraftHours,enabled:policy.staleDraft}};
}
export function activeAlertEpisodes(db,a,complete=false){
 if(complete)return db.rows('SELECT o.* FROM z_alert_active x JOIN z_alert o ON o.tenant=x.tenant AND o.id=x.id WHERE x.tenant=? AND x.recipient=? ORDER BY x.id',a.tenant,a.login);
 return db.rows("SELECT o.* FROM z_alert o WHERE o.tenant=? AND o.recipient=? AND o.kind='Open' AND NOT EXISTS(SELECT 1 FROM z_alert r WHERE r.tenant=o.tenant AND r.notice=o.notice AND r.kind='Resolve') ORDER BY o.id",a.tenant,a.login);
}
export function recordAlertEvent(db,a,target,policy,sources,created){
 ok(a?.capabilities?.includes('notice:emit')&&key(a.login),'Permission denied');
 const condition=alertConditionKey(target),observation=evaluateAlert(target,policy,sources,created);
 const open=db.rows("SELECT o.* FROM z_alert o WHERE o.tenant=? AND o.recipient=? AND o.condition_key=? AND o.kind='Open' AND NOT EXISTS(SELECT 1 FROM z_alert r WHERE r.tenant=o.tenant AND r.notice=o.notice AND r.kind='Resolve')",a.tenant,a.login,condition)[0];
 if(observation.active===!!open)return null;
 const id=nextNotificationId(db,a.tenant,'z_alert'),kind=observation.active?'Open':'Resolve';
 const notice=open?.notice??emitNotification(db,a,{recipient:a.login,category:target.type==='StockLow'?'inventory':'pos',sourceType:target.type,sourceId:target.type==='StockLow'?target.item:target.cart,eventKey:id,priority:'Warning',titleAr:target.type==='StockLow'?'انخفاض رصيد صنف في المستودع':'مسودة نقطة بيع متأخرة',titleEn:target.type==='StockLow'?'Low warehouse stock':'Overdue POS draft'},created).id;
 db.run('INSERT INTO z_alert VALUES(?,?,?,?,?,?,?,?,?)',a.tenant,id,a.login,condition,kind,notice,canonical({target,fact:observation.fact}),a.login,created);
 return db.rows('SELECT * FROM z_alert WHERE tenant=? AND id=?',a.tenant,id)[0];
}
