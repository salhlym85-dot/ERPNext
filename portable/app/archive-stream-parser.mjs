// A bounded UTF-8 NDJSON parser for isolated restore staging. It verifies
// schema, source tenant, table order/counts and byte counts. Financial
// semantics must still be verified by authoritative replay before activation.
const ok=(v,m)=>{if(!v)throw Error(m);};
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const tenant=v=>typeof v==='string'&&/^WS-[a-f0-9-]{36}$/.test(v);
const utf8=new TextEncoder(),MAX_ROW=8*1024*1024,MAX_CHUNK=192*1024;
export function createArchiveRowParser(manifest,schema,{stage,finish,abort,maxBytes=256*1024*1024}){
 ok(exact(manifest,['format','schemaVersion','tenant','captured','counts','bytes'])&&manifest.format==='NEXT-workspace-ndjson-v2'&&Number.isSafeInteger(manifest.schemaVersion)&&manifest.schemaVersion>0&&tenant(manifest.tenant)&&typeof manifest.captured==='string'&&Number.isFinite(Date.parse(manifest.captured))&&Number.isSafeInteger(manifest.bytes)&&manifest.bytes>=1&&manifest.bytes<=maxBytes,'Invalid archive manifest');
 ok(Array.isArray(schema)&&schema.length>0&&schema.length<=200&&exact(manifest.counts,schema.map(x=>x.table))&&schema.every(x=>typeof x.table==='string'&&Array.isArray(x.columns)&&x.columns.includes('tenant')&&Array.isArray(x.primaryKey)&&x.primaryKey.length&&x.primaryKey.every(k=>x.columns.includes(k)))&&schema.every(x=>Number.isSafeInteger(manifest.counts[x.table])&&manifest.counts[x.table]>=0),'Invalid archive schema');
 ok([stage,finish,abort].every(f=>typeof f==='function'),'Isolated staging required');
 const decoder=new TextDecoder('utf-8',{fatal:true}),seen=Object.fromEntries(schema.map(s=>[s.table,0]));let index=0,partial='',received=0,closed=false,failed=false;
 const advance=()=>{while(index<schema.length&&seen[schema[index].table]===manifest.counts[schema[index].table])index++;};
 async function row(line){ok(line.length>0&&utf8.encode(line).length<=MAX_ROW,'Invalid archive row size');let v;try{v=JSON.parse(line);}catch{throw Error('Invalid archive row JSON');}advance();const s=schema[index];ok(s&&exact(v,['table','row'])&&v.table===s.table&&exact(v.row,s.columns)&&v.row.tenant===manifest.tenant,'Archive row schema or tenant mismatch');const primary=s.primaryKey.map(k=>v.row[k]);ok(primary.every(x=>x!==null&&x!==undefined&&['string','number'].includes(typeof x)),'Invalid archive primary key');await stage({table:s.table,ordinal:seen[s.table],primaryKey:JSON.stringify(primary),row:v.row});seen[s.table]++;}
 async function fail(e){failed=true;await abort();throw e;}
 return {
  async push(bytes){ok(!closed&&!failed&&bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=MAX_CHUNK,'Invalid archive parser chunk');try{received+=bytes.length;ok(received<=manifest.bytes,'Archive byte count exceeded');const text=partial+decoder.decode(bytes,{stream:true});const lines=text.split('\n');partial=lines.pop();ok(utf8.encode(partial).length<=MAX_ROW,'Archive row size exceeded');for(const line of lines)await row(line);}catch(e){return fail(e);}},
  async complete(){ok(!closed&&!failed,'Archive parser closed');try{partial+=decoder.decode();ok(partial===''&&received===manifest.bytes,'Incomplete archive row or byte count');advance();ok(index===schema.length,'Incomplete archive table counts');closed=true;return await finish({bytes:received,counts:{...seen}});}catch(e){return fail(e);}},
 };
}
