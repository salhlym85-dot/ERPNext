// Read-only, array-like view of one validated archive table that stays in the
// isolated restore stage. A replay may walk or look up rows without holding
// the whole archive in memory; the stage itself is immutable while it exists.
const ok=(v,m)=>{if(!v)throw Error(m);};
const PAGE_ROWS=256,PAGE_BYTES=2*1024*1024;
export const ARCHIVE_TABLE_ROWS=5000000;
export function* stagedArchiveRows(db,job,table){
 let after=-1;for(;;){
  const page=db.rows('WITH page AS (SELECT ordinal,payload,length(CAST(payload AS BLOB)) n FROM w_stream_restore_row WHERE job=? AND table_name=? AND ordinal>? ORDER BY ordinal LIMIT ?), bounded AS (SELECT ordinal,payload,SUM(n) OVER(ORDER BY ordinal ROWS UNBOUNDED PRECEDING) bytes FROM page) SELECT ordinal,payload FROM bounded WHERE bytes<=? OR ordinal=? ORDER BY ordinal',job,table,after,PAGE_ROWS,PAGE_BYTES,after+1);
  if(!page.length)return;for(const v of page){ok(v.ordinal===after+1,'Invalid validated row order');after=v.ordinal;yield JSON.parse(v.payload);}
 }
}
export class StagedRows{
 constructor(db,job,table,length){this.db=db;this.job=job;this.table=table;this.length=length;Object.freeze(this);}
 [Symbol.iterator](){return stagedArchiveRows(this.db,this.job,this.table);}
 row(ordinal){const r=this.db.rows('SELECT payload FROM w_stream_restore_row WHERE job=? AND table_name=? AND ordinal=?',this.job,this.table,ordinal)[0];ok(r,'Missing validated restore row');return JSON.parse(r.payload);}
 some(f){for(const r of this)if(f(r))return true;return false;}
 every(f){for(const r of this)if(!f(r))return false;return true;}
 find(f){for(const r of this)if(f(r))return r;return undefined;}
 // Results are materialized: callers keep only keys or a small subset.
 filter(f){const out=[];for(const r of this)if(f(r))out.push(r);return out;}
 map(f){const out=[];let i=0;for(const r of this)out.push(f(r,i++));return out;}
 flatMap(f){const out=[];for(const r of this)out.push(...f(r));return out;}
 reduce(f,n){for(const r of this)n=f(n,r);return n;}
 slice(){return [...this];}
}
export const rowAt=(rows,i)=>rows instanceof StagedRows?rows.row(i):rows[i];
// Key index with the same "first matching row" meaning as Array.find. A staged
// table keeps only key => ordinal in memory.
export function keyedRows(rows,key){
 const index=new Map();let i=0;for(const r of rows){const k=key(r);if(!index.has(k))index.set(k,i);i++;}
 return {size:index.size,has:k=>index.has(k),get(k){const i=index.get(k);return i===undefined?undefined:rowAt(rows,i);}};
}
// Group index for repeated filters by one key, preserving archive row order.
export function groupedRows(rows,key){
 const index=new Map();let i=0;for(const r of rows){const k=key(r);if(k!==undefined){const at=index.get(k);if(at)at.push(i);else index.set(k,[i]);}i++;}
 return {get:k=>(index.get(k)??[]).map(i=>rowAt(rows,i))};
}
