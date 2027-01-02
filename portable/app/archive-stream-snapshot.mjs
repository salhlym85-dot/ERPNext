// Candidate bounded byte-range exporter. This is private staged data, not a
// live backup path. The caller supplies an allowlisted server-side schema;
// no user-supplied SQL/table list. Capture is atomic within one local SQLite
// transaction, with an immutable copy independent of later business writes.
const ok=(v,m)=>{if(!v)throw Error(m);};
const ident=v=>{ok(typeof v==='string'&&/^[A-Za-z_][A-Za-z0-9_]*$/.test(v),'Invalid snapshot schema');return '"'+v+'"';};
const tenant=v=>typeof v==='string'&&/^WS-[a-f0-9-]{36}$/.test(v);
const uuid=v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v);
const CHUNK=192*1024,MAX=256*1024*1024,PAGE=1000,PACK=64*1024,PAGE_BYTES=8*1024*1024;
function authorize(a){ok(a?.role==='owner'&&tenant(a.tenant)&&typeof a.login==='string'&&a.login.length>0,'Permission denied');}
function init(db){for(const sql of [
 "CREATE TABLE IF NOT EXISTS w_stream_snapshot(id TEXT PRIMARY KEY,tenant TEXT NOT NULL,actor TEXT NOT NULL,schema_version INTEGER NOT NULL,captured TEXT NOT NULL,total_bytes INTEGER NOT NULL,manifest TEXT NOT NULL) STRICT",
 "CREATE UNIQUE INDEX IF NOT EXISTS w_stream_snapshot_actor ON w_stream_snapshot(tenant,actor)",
 "CREATE TABLE IF NOT EXISTS w_stream_snapshot_bytes(snapshot TEXT NOT NULL,start INTEGER NOT NULL,end INTEGER NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(snapshot,start),FOREIGN KEY(snapshot) REFERENCES w_stream_snapshot(id),CHECK(end>start)) STRICT",
 "DROP INDEX IF EXISTS w_stream_snapshot_bytes_end",
 "CREATE TRIGGER IF NOT EXISTS w_stream_snapshot_bytes_immutable BEFORE UPDATE ON w_stream_snapshot_bytes BEGIN SELECT RAISE(ABORT,'Snapshot bytes immutable'); END"
 ])db.run(sql);}
function metadata(db,a,id){authorize(a);ok(uuid(id),'Invalid snapshot ID');const r=db.rows('SELECT * FROM w_stream_snapshot WHERE tenant=? AND id=? AND actor=?',a.tenant,id,a.login)[0];ok(r,'Unknown snapshot');return r;}
// SQLite JSON construction remains SQLite's native encoder. Split wide
// objects into <= 10 key/value pairs to stay below SQL argument ceilings.
function objectSQL(cols){let parts=[];for(let i=0;i<cols.length;i+=10){const p=cols.slice(i,i+10);parts.push('json_object('+p.flatMap(c=>["'"+c+"'",ident(c)]).join(',')+')');}if(parts.length===1)return parts[0];return '('+parts.map((p,i)=>i===0?'substr('+p+',1,length('+p+')-1)':i===parts.length-1?"','||substr("+p+',2)':"','||substr("+p+',2,length('+p+')-2)').join('||')+')';}
export function captureStreamSnapshot(db,a,tables,schemaVersion,{maxBytes=MAX,now=new Date().toISOString(),replace=false}={}){
 authorize(a);ok(Array.isArray(tables)&&tables.length>0&&tables.length<=200&&new Set(tables).size===tables.length&&tables.every(t=>typeof t==='string'&&!t.startsWith('w_stream_'))&&Number.isSafeInteger(schemaVersion)&&schemaVersion>0&&Number.isSafeInteger(maxBytes)&&maxBytes>0&&maxBytes<=MAX,'Invalid snapshot schema');
 const id=crypto.randomUUID();return db.transaction(()=>{
  init(db);const previous=db.rows('SELECT id FROM w_stream_snapshot WHERE tenant=? AND actor=?',a.tenant,a.login)[0];if(previous){ok(replace,'Snapshot already exists');db.run('DELETE FROM w_stream_snapshot_bytes WHERE snapshot=?',previous.id);db.run('DELETE FROM w_stream_snapshot WHERE id=?',previous.id);}ok(db.rows('SELECT COUNT(*) n FROM w_stream_snapshot WHERE tenant=?',a.tenant)[0].n<2,'Snapshot limit reached');
  db.run('INSERT INTO w_stream_snapshot VALUES(?,?,?,?,?,?,?)',id,a.tenant,a.login,schemaVersion,now,0,'{}');
  let offset=0;const counts={};
  for(const t of tables){const q=ident(t),info=db.rows('PRAGMA table_info('+q+')'),cols=info.map(r=>r.name),pk=info.filter(r=>r.pk>0).sort((x,y)=>x.pk-y.pk).map(r=>r.name);ok(cols.includes('tenant')&&pk.length,'Invalid snapshot table');cols.forEach(ident);
   const json=objectSQL(cols),cursor=pk.filter(k=>k!=='tenant'),keys=(cursor.length?cursor:pk).map(ident).join(','),at='('+keys+')',marks='('+cursor.map(()=>'?').join(',')+')',prefix='{"table":"'+t+'","row":';
   // Bind the tenant and row prefix, so neither identifiers nor data become SQL.
   // Sequence byte offsets are computed inside SQLite, not a JS array. Pages in
   // primary key order keep the sort and window memory independent of table size.
   // The tenant is fixed, so it stays out of the cursor and the key can be used.
   // Records are packed into few stored rows: each written or deleted row, and
   // each index entry, counts against the daily write allowance of the account.
   const size=db.rows(`SELECT COUNT(*) n,COALESCE(MAX(${cols.map(c=>'COALESCE(length('+ident(c)+'),0)').join('+')}),0) widest FROM ${q} WHERE tenant=?`,a.tenant)[0],page=Math.max(1,Math.min(PAGE,Math.floor(PAGE_BYTES/(size.widest+1))));
   // Tables with large rows, such as attachments, use proportionally small pages.
   counts[t]=size.n;for(let last=null;;){
    const edge=cursor.length&&db.rows(`SELECT ${keys} FROM ${q} WHERE tenant=?${last?' AND '+at+'>'+marks:''} ORDER BY ${keys} LIMIT 1 OFFSET ?`,a.tenant,...(last??[]),page-1)[0],stop=edge?cursor.map(k=>edge[k]):null;
    db.run(`INSERT INTO w_stream_snapshot_bytes(snapshot,start,end,payload)
    WITH records AS (SELECT ?||${json}||'}'||char(10) payload,ROW_NUMBER() OVER(ORDER BY ${keys}) ordinal FROM ${q} WHERE tenant=?${last?' AND '+at+'>'+marks:''}${stop?' AND '+at+'<='+marks:''}),
    lengths AS (SELECT payload,ordinal,length(CAST(payload AS BLOB)) n FROM records),
    positions AS (SELECT payload,ordinal,n,SUM(n) OVER(ORDER BY ordinal ROWS UNBOUNDED PRECEDING) stop FROM lengths)
    SELECT ?,?+MIN(stop-n),?+MAX(stop),group_concat(payload,'' ORDER BY ordinal) FROM positions GROUP BY (stop-n)/${PACK}`,prefix,a.tenant,...(last??[]),...(stop??[]),id,offset,offset);
    const stats=db.rows('SELECT COALESCE(MAX(end),?) end FROM w_stream_snapshot_bytes WHERE snapshot=? AND start>=?',offset,id,offset)[0];offset=stats.end;ok(offset<=maxBytes,'Snapshot byte bound exceeded');
    if(!stop)break;last=stop;
   }
  }
  const manifest={format:'NEXT-workspace-ndjson-v2',schemaVersion,tenant:a.tenant,captured:now,counts,bytes:offset};db.run('UPDATE w_stream_snapshot SET total_bytes=?,manifest=? WHERE id=?',offset,JSON.stringify(manifest),id);return {id,manifest};
 });
}
export function streamSnapshotRange(db,a,id,offset,length=CHUNK){const r=metadata(db,a,id);ok(Number.isSafeInteger(offset)&&offset>=0&&offset<=r.total_bytes&&Number.isSafeInteger(length)&&length>=1&&length<=CHUNK,'Invalid snapshot byte range');const end=Math.min(offset+length,r.total_bytes),out=new Uint8Array(end-offset);if(end===offset)return {bytes:out,next:null};
 // Bound the SQL result by the requested byte interval even for huge rows.
 // Payloads are contiguous, so start from the one holding the first byte;
 // filtering on both start and end would scan half the snapshot per range.
 const parts=db.rows('SELECT MAX(start,?) pos,substr(CAST(payload AS BLOB),MAX(?,start)-start+1,MIN(end,?)-MAX(start,?)) part FROM w_stream_snapshot_bytes WHERE snapshot=? AND start>=(SELECT MAX(start) FROM w_stream_snapshot_bytes WHERE snapshot=? AND start<=?) AND start<? ORDER BY start',offset,offset,end,offset,id,id,offset,end);
 let received=0;for(const p of parts){const part=p.part instanceof ArrayBuffer?new Uint8Array(p.part):p.part;ok(p.pos===offset+received&&part instanceof Uint8Array,'Snapshot range discontinuity');out.set(part,received);received+=part.length;}ok(received===out.length,'Snapshot byte gap');return {bytes:out,next:end===r.total_bytes?null:end};
}
export function removeStreamSnapshot(db,a,id){metadata(db,a,id);db.transaction(()=>{db.run('DELETE FROM w_stream_snapshot_bytes WHERE snapshot=?',id);db.run('DELETE FROM w_stream_snapshot WHERE id=?',id);});}
