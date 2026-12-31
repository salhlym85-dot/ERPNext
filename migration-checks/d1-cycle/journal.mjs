import {canonical,replay} from './fifo.mjs';
// Isolated experiment. Caller selects an authorized tenant database, never a request field.
export async function init(db){
  await db.exec('CREATE TABLE IF NOT EXISTS fifo_events (stream TEXT,rev INTEGER,id TEXT,body TEXT NOT NULL, PRIMARY KEY(stream,rev),UNIQUE(stream,id))');
  await db.exec('CREATE TABLE IF NOT EXISTS fifo_views (stream TEXT PRIMARY KEY,rev INTEGER NOT NULL,body TEXT NOT NULL)');
}
export async function read(db,key){
  const r=await db.prepare('SELECT rev,body FROM fifo_views WHERE stream=?').bind(key).first();
  return r?{revision:r.rev,...JSON.parse(r.body)}:{revision:0,...replay([])};
}
export async function append(db,key,event){
  if(typeof key!=='string'||!key.length) throw new Error('missing stream');
  const e=canonical(event),body=JSON.stringify(e);
  for(let attempt=0;attempt<12;attempt++){
    const {results}=await db.prepare('SELECT id,body,rev FROM fifo_events WHERE stream=? ORDER BY rev').bind(key).all();
    const old=results.find(r=>r.id===e.id);
    if(old){
      if(old.body!==body)throw new Error('id conflict');
      return {revision:old.rev};
    }
    const rev=results.length+1;
    const projection=replay([...results.map(r=>JSON.parse(r.body)),e]);
    try{
      await db.batch([
        db.prepare('INSERT INTO fifo_events(stream,rev,id,body) VALUES(?,?,?,?)').bind(key,rev,e.id,body),
        db.prepare('INSERT INTO fifo_views(stream,rev,body) VALUES(?,?,?) ON CONFLICT(stream) DO UPDATE SET rev=excluded.rev,body=excluded.body').bind(key,rev,JSON.stringify(projection))
      ]);
      return {revision:rev};
    }catch(err){
      if(!/UNIQUE constraint failed: fifo_events\.stream, fifo_events\.(rev|id)/.test(String(err)))throw err;
    }
  }
  throw new Error('busy: retry same command id');
}
