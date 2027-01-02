import {ARCHIVE_MAX_BYTES} from './web/archive-crypto.mjs';
import {STREAM_REPLAY_LIMIT} from './web/archive-stream-file.mjs';
// Track both legacy JSON and exact NDJSON row bytes; the latter governs the
// streamed recoverable limit. Leave 2 MiB headroom below the replay limit.
export const ARCHIVE_HEADROOM=64*1024,LEGACY_BUSINESS_BUDGET=ARCHIVE_MAX_BYTES-ARCHIVE_HEADROOM,BUSINESS_BUDGET=STREAM_REPLAY_LIMIT-2*1024*1024;
const ident=s=>{if(!/^[A-Za-z_][A-Za-z0-9_]*$/.test(s))throw Error('Invalid capacity schema');return '"'+s+'"';};
const rowExpr=(cols,prefix='')=>'length(CAST(json_object('+cols.flatMap(c=>["'"+c+"'",prefix+ident(c)]).join(',')+') AS BLOB))+1';
export function initializeArchiveCapacity(db,tables,budget=BUSINESS_BUDGET){
 if(!Array.isArray(tables)||!tables.length||!Number.isSafeInteger(budget)||budget<1||budget>BUSINESS_BUDGET)throw Error('Invalid archive capacity policy');const signature='row-ndjson-v2:'+budget+':'+tables.join(',');
 db.transaction(()=>{
  db.run('CREATE TABLE IF NOT EXISTS w_archive_capacity_meta(id INTEGER PRIMARY KEY CHECK(id=1),signature TEXT NOT NULL) STRICT');db.run('CREATE TABLE IF NOT EXISTS w_archive_capacity(tenant TEXT PRIMARY KEY,used INTEGER NOT NULL CHECK(used>=0),stream_used INTEGER NOT NULL DEFAULT 0 CHECK(stream_used>=0)) STRICT');db.run('CREATE TABLE IF NOT EXISTS w_archive_capacity_import(tenant TEXT PRIMARY KEY) STRICT');
  if(!db.rows('PRAGMA table_info(w_archive_capacity)').some(r=>r.name==='stream_used'))db.run('ALTER TABLE w_archive_capacity ADD COLUMN stream_used INTEGER NOT NULL DEFAULT 0 CHECK(stream_used>=0)');
  const prior=db.rows('SELECT signature FROM w_archive_capacity_meta WHERE id=1')[0];if(prior?.signature===signature)return;
  const previous=prior?.signature.split(':').at(-1).split(',')??[];for(const t of new Set([...previous,...tables]))for(const event of ['insert','update','delete'])db.run('DROP TRIGGER IF EXISTS '+ident('cap_'+t+'_'+event));
  db.run('DELETE FROM w_archive_capacity');db.run('DELETE FROM w_archive_capacity_import');
  const add=(prefix,expr,extra)=>`INSERT INTO w_archive_capacity(tenant,used,stream_used) VALUES(${prefix}tenant,${expr},(${expr})+${extra}) ON CONFLICT(tenant) DO UPDATE SET used=used+excluded.used,stream_used=stream_used+excluded.stream_used;`;
  const sub=(prefix,expr,extra)=>`UPDATE w_archive_capacity SET used=used-(${expr}),stream_used=stream_used-(${expr})-${extra} WHERE tenant=${prefix}tenant;`;
  const check=(delta='1')=>`SELECT CASE WHEN (${delta})>0 AND (SELECT stream_used FROM w_archive_capacity WHERE tenant=NEW.tenant)>${budget} AND NOT EXISTS(SELECT 1 FROM w_archive_capacity_import WHERE tenant=NEW.tenant) THEN RAISE(ABORT,'Workspace archive capacity reached') END;`;
  for(const t of tables){const table=ident(t),cols=db.rows('PRAGMA table_info('+table+')').map(r=>r.name);if(!cols.includes('tenant'))throw Error('Invalid archive capacity tenant column');const est=rowExpr(cols),n=rowExpr(cols,'NEW.'),o=rowExpr(cols,'OLD.'),extra=('{"table":"'+t+'","row":').length+1;
   for(const r of db.rows('SELECT tenant,COALESCE(SUM('+est+'),0) used,COALESCE(SUM(('+est+')+'+extra+'),0) stream_used FROM '+table+' GROUP BY tenant'))db.run('INSERT INTO w_archive_capacity(tenant,used,stream_used) VALUES(?,?,?) ON CONFLICT(tenant) DO UPDATE SET used=used+excluded.used,stream_used=stream_used+excluded.stream_used',r.tenant,r.used,r.stream_used);
   db.run(`CREATE TRIGGER ${ident('cap_'+t+'_insert')} AFTER INSERT ON ${table} BEGIN ${add('NEW.',n,extra)} ${check()} END`);
   db.run(`CREATE TRIGGER ${ident('cap_'+t+'_update')} AFTER UPDATE ON ${table} BEGIN ${sub('OLD.',o,extra)} ${add('NEW.',n,extra)} ${check('CASE WHEN NEW.tenant<>OLD.tenant THEN 1 ELSE ('+n+')-('+o+') END')} END`);
   db.run(`CREATE TRIGGER ${ident('cap_'+t+'_delete')} AFTER DELETE ON ${table} BEGIN ${sub('OLD.',o,extra)} END`);
  }
  db.run('INSERT INTO w_archive_capacity_meta VALUES(1,?) ON CONFLICT(id) DO UPDATE SET signature=excluded.signature',signature);
 });
}
// The host-specific limit is stored with the exact trigger specification.
// It is derived state, not a fiscal record or portable archive table.
export function archiveBudget(db){const sig=db.rows('SELECT signature FROM w_archive_capacity_meta WHERE id=1')[0]?.signature,match=/^row-ndjson-v2:(\d+):/.exec(sig??'');const n=Number(match?.[1]);if(!Number.isSafeInteger(n)||n<1||n>BUSINESS_BUDGET)throw Error('Invalid archive capacity policy');return n;}
export function archiveCapacity(db,a){if(a?.role!=='owner')throw Error('Permission denied');const r=db.rows('SELECT used,stream_used FROM w_archive_capacity WHERE tenant=?',a.tenant)[0]??{used:0,stream_used:0},budget=archiveBudget(db);return {usedBytes:r.used,streamUsedBytes:r.stream_used,budgetBytes:budget,archiveMaxBytes:budget===BUSINESS_BUDGET?STREAM_REPLAY_LIMIT:budget,legacyMaxBytes:Math.min(ARCHIVE_MAX_BYTES,budget),streamRequired:r.used>LEGACY_BUSINESS_BUDGET,warning:r.stream_used>=budget*.8};}
export function beginCapacityImport(db,a){db.run('INSERT INTO w_archive_capacity_import VALUES(?)',a.tenant);}
export function endCapacityImport(db,a){db.run('DELETE FROM w_archive_capacity_import WHERE tenant=?',a.tenant);}
