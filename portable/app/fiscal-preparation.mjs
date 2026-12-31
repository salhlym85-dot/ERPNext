import {CLOSE_REVIEW_IGNORED_AUDIT} from './close-preflight.mjs';
import {fiscalState,previewFiscalClose} from './fiscal-period-engine.mjs';
// Per-workspace preparation cache, not fiscal finalization. The approved
// review evidence lives in the immutable fiscal close event and business
// archive. This renewable draft is private, disposable and never posts GL.
const day=now=>new Date(now+3*3600000).toISOString().slice(0,10);
function init(db){db.transaction(()=>{db.run('CREATE TABLE IF NOT EXISTS w_close_preparation(tenant TEXT NOT NULL,period TEXT NOT NULL,open_from TEXT NOT NULL,open_to TEXT NOT NULL,prepared TEXT NOT NULL,report TEXT NOT NULL,PRIMARY KEY(tenant,period)) STRICT');});}
const planner=tenant=>({tenant,login:'fiscal-scheduler',role:'owner'});
function company(db,tenant){return db.rows('SELECT tenant FROM w_company WHERE tenant=?',tenant)[0];}
export function preparedFiscalPeriods(db,a){if(a?.role!=='owner')throw Error('Permission denied');init(db);const ignored=[...CLOSE_REVIEW_IGNORED_AUDIT],current=db.rows('SELECT COALESCE(MAX(seq),0) n FROM w_audit WHERE tenant=? AND action NOT IN('+ignored.map(()=>'?').join(',')+')',a.tenant,...ignored)[0]?.n??0;return db.rows('SELECT period,open_from,open_to,prepared,report FROM w_close_preparation WHERE tenant=? ORDER BY open_to',a.tenant).map(r=>{const report=JSON.parse(r.report);return {period:r.period,from:r.open_from,to:r.open_to,preparedAt:r.prepared,blockers:report.blockers,reviewCount:report.review.checks.filter(x=>x.status==='REVIEW').length,sourceAuditRevision:report.review.auditRevision,possiblyStale:current!==report.review.auditRevision};});}
export function nextFiscalPreparationTime(db,tenant,now=Date.now()){
 init(db);if(!company(db,tenant))return null;const a=planner(tenant),s=fiscalState(db,a),prepared=new Set(db.rows('SELECT period,open_from,open_to FROM w_close_preparation WHERE tenant=?',tenant).map(r=>r.period+'|'+r.open_from+'|'+r.open_to));let next=null;for(const p of s.periods){if(p.financiallyClosed||prepared.has(p.id+'|'+p.from+'|'+p.to))continue;const due=Date.parse(p.to+'T21:00:00Z');if(!Number.isFinite(due))throw Error('Invalid fiscal preparation date');const at=Math.max(now+1000,due);next=next===null?at:Math.min(next,at);}return next;
}
export function runFiscalPreparation(db,tenant,now=Date.now()){
 init(db);if(!company(db,tenant))return {prepared:0};const a=planner(tenant);return db.transaction(()=>{let count=0;for(const p of fiscalState(db,a).periods){if(p.financiallyClosed||p.to>=day(now)||db.rows('SELECT 1 FROM w_close_preparation WHERE tenant=? AND period=? AND open_from=? AND open_to=?',tenant,p.id,p.from,p.to).length)continue;const report=previewFiscalClose(db,a,{period:p.id});db.run('INSERT INTO w_close_preparation VALUES(?,?,?,?,?,?) ON CONFLICT(tenant,period) DO UPDATE SET open_from=excluded.open_from,open_to=excluded.open_to,prepared=excluded.prepared,report=excluded.report',tenant,p.id,p.from,p.to,new Date(now).toISOString(),JSON.stringify(report));count++;}return {prepared:count};});
}
export async function scheduleFiscalPreparation(db,storage,tenant,now=Date.now()){
 const next=nextFiscalPreparationTime(db,tenant,now),existing=await storage.getAlarm();if(next===null){if(existing!==null)await storage.deleteAlarm();return null;}if(existing===null||Math.abs(existing-next)>2000)await storage.setAlarm(next);return next;
}
