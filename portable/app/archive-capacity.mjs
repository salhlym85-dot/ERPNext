import {ARCHIVE_MAX_BYTES} from './web/archive-crypto.mjs';
// Charge serialized business rows, not a count of invoices. The reserve covers
// the archive envelope, table names, digest, and small serialization variance.
export const ARCHIVE_HEADROOM=64*1024, BUSINESS_BUDGET=ARCHIVE_MAX_BYTES-ARCHIVE_HEADROOM;
const ident=s=>{if(!/^[A-Za-z_][A-Za-z0-9_]*$/.test(s))throw Error('Invalid capacity schema');return '"'+s+'"';};
const rowExpr=(cols,prefix='')=>'length(CAST(json_object('+cols.flatMap(c=>["'"+c+"'",prefix+ident(c)]).join(',')+') AS BLOB))+1';
export function initializeArchiveCapacity(db,tables,budget=BUSINESS_BUDGET){
 if(!Array.isArray(tables)||!tables.length||!Number.isSafeInteger(budget)||budget<1||budget>BUSINESS_BUDGET)throw Error('Invalid archive capacity policy');const signature='row-json-v1:'+budget+':'+tables.join(',');
 db.transaction(()=>{
  db.run('CREATE TABLE IF NOT EXISTS w_archive_capacity_meta(id INTEGER PRIMARY KEY CHECK(id=1),signature TEXT NOT NULL) STRICT');db.run('CREATE TABLE IF NOT EXISTS w_archive_capacity(tenant TEXT PRIMARY KEY,used INTEGER NOT NULL CHECK(used>=0)) STRICT');db.run('CREATE TABLE IF NOT EXISTS w_archive_capacity_import(tenant TEXT PRIMARY KEY) STRICT');
  const prior=db.rows('SELECT signature FROM w_archive_capacity_meta WHERE id=1')[0];if(prior?.signature===signature)return;
  const previous=prior?.signature.split(':').at(-1).split(',')??[];for(const t of new Set([...previous,...tables]))for(const event of ['insert','update','delete'])db.run('DROP TRIGGER IF EXISTS '+ident('cap_'+t+'_'+event));
  db.run('DELETE FROM w_archive_capacity');db.run('DELETE FROM w_archive_capacity_import');
  const add=(prefix,expr)=>`INSERT INTO w_archive_capacity(tenant,used) VALUES(${prefix}tenant,${expr}) ON CONFLICT(tenant) DO UPDATE SET used=used+excluded.used;`;
  const sub=(prefix,expr)=>`UPDATE w_archive_capacity SET used=used-(${expr}) WHERE tenant=${prefix}tenant;`;
  const check=(delta='1')=>`SELECT CASE WHEN (${delta})>0 AND (SELECT used FROM w_archive_capacity WHERE tenant=NEW.tenant)>${budget} AND NOT EXISTS(SELECT 1 FROM w_archive_capacity_import WHERE tenant=NEW.tenant) THEN RAISE(ABORT,'Workspace archive capacity reached') END;`;
  for(const t of tables){const table=ident(t),cols=db.rows('PRAGMA table_info('+table+')').map(r=>r.name);if(!cols.includes('tenant'))throw Error('Invalid archive capacity tenant column');const est=rowExpr(cols),n=rowExpr(cols,'NEW.'),o=rowExpr(cols,'OLD.');
   for(const r of db.rows('SELECT tenant,COALESCE(SUM('+est+'),0) used FROM '+table+' GROUP BY tenant'))db.run('INSERT INTO w_archive_capacity VALUES(?,?) ON CONFLICT(tenant) DO UPDATE SET used=used+excluded.used',r.tenant,r.used);
   db.run(`CREATE TRIGGER ${ident('cap_'+t+'_insert')} AFTER INSERT ON ${table} BEGIN ${add('NEW.',n)} ${check()} END`);
   db.run(`CREATE TRIGGER ${ident('cap_'+t+'_update')} AFTER UPDATE ON ${table} BEGIN ${sub('OLD.',o)} ${add('NEW.',n)} ${check('('+n+')-('+o+')')} END`);
   db.run(`CREATE TRIGGER ${ident('cap_'+t+'_delete')} AFTER DELETE ON ${table} BEGIN ${sub('OLD.',o)} END`);
  }
  db.run('INSERT INTO w_archive_capacity_meta VALUES(1,?) ON CONFLICT(id) DO UPDATE SET signature=excluded.signature',signature);
 });
}
export function archiveCapacity(db,a){if(a?.role!=='owner')throw Error('Permission denied');const used=db.rows('SELECT used FROM w_archive_capacity WHERE tenant=?',a.tenant)[0]?.used??0;return {usedBytes:used,budgetBytes:BUSINESS_BUDGET,archiveMaxBytes:ARCHIVE_MAX_BYTES,warning:used>=BUSINESS_BUDGET*.8};}
// Used only within the existing trusted atomic archive replay transaction.
// If replay throws, SQL rolls this flag back with all imported records.
export function beginCapacityImport(db,a){db.run('INSERT INTO w_archive_capacity_import VALUES(?)',a.tenant);}
export function endCapacityImport(db,a){db.run('DELETE FROM w_archive_capacity_import WHERE tenant=?',a.tenant);}
