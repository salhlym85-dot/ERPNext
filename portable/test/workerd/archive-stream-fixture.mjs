import {DurableObject} from 'cloudflare:workers';
import {captureStreamSnapshot,streamSnapshotRange,removeStreamSnapshot} from '../../app/archive-stream-snapshot.mjs';
const actor={role:'owner',tenant:'WS-00000000-0000-4000-8000-000000000001',login:'isolated-test'},other={...actor,tenant:'WS-00000000-0000-4000-8000-000000000002'};
export class SnapshotFixture extends DurableObject {
 async fetch(req){const u=new URL(req.url),storage=this.ctx.storage,sql=storage.sql,db={run:(q,...a)=>sql.exec(q,...a),rows:(q,...a)=>sql.exec(q,...a).toArray(),transaction:f=>storage.transactionSync(f)};
  try{
   if(u.pathname==='/seed'){db.transaction(()=>{db.run('CREATE TABLE source(tenant TEXT,id INTEGER,data TEXT,PRIMARY KEY(tenant,id)) STRICT');for(let i=0;i<3000;i++)db.run('INSERT INTO source VALUES(?,?,?)',actor.tenant,i,'العربية🙂'.repeat(900)+String(i));db.run('INSERT INTO source VALUES(?,?,?)',other.tenant,0,'must-not-leak');});return Response.json({ok:true});}
   if(u.pathname==='/capture'){const t=Date.now(),s=captureStreamSnapshot(db,actor,['source'],60);return Response.json({...s,elapsed:Date.now()-t});}
   if(u.pathname==='/mutate'){db.run('UPDATE source SET data=? WHERE tenant=? AND id=0','mutated',actor.tenant);return Response.json({ok:true});}
   if(u.pathname==='/range'){const r=streamSnapshotRange(db,actor,u.searchParams.get('id'),Number(u.searchParams.get('offset')));return new Response(r.bytes,{headers:{'x-next':r.next===null?'end':String(r.next)}});}
   if(u.pathname==='/denied'){streamSnapshotRange(db,other,u.searchParams.get('id'),0);return Response.json({bad:true});}
   if(u.pathname==='/remove'){removeStreamSnapshot(db,actor,u.searchParams.get('id'));return Response.json({ok:true});}
   return new Response(null,{status:404});
  }catch(e){return Response.json({error:e.message},{status:409});}
 }
}
export default {fetch(req,env){return env.SNAPSHOT.get(env.SNAPSHOT.idFromName('isolated-snapshot')).fetch(req);}};
