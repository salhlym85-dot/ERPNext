import {OperationalWorkspace as Base} from './scale-api-fixture.mjs';
export {default,WorkspaceDirectory,DemoGate,DemoSession} from './scale-api-fixture.mjs';
import {durableStore} from '../../src/do-store.mjs';
export class OperationalWorkspace extends Base{
 async fetch(r){if(!['https://fixture/statement-old','https://fixture/statement-sql','https://fixture/statement-source-proof'].includes(r.url))return super.fetch(r);const {actor}=await r.json();const db=durableStore(this.ctx.storage);if(r.url.endsWith('source-proof')){const proof={};for(const table of ['p_doc','p_gl','p_ple','p_stock','p_fifo','w_seq']){const rows=db.rows('SELECT * FROM '+table+' WHERE tenant=?',actor.tenant).map(row=>JSON.stringify(row)).sort();proof[table]=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(rows))))].map(b=>b.toString(16).padStart(2,'0')).join('');}return Response.json(proof);}const names=['next_party_ledger_meta','next_party_ledger_ple'];let sql=names.map(name=>db.rows("SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?",name)[0].sql);
  if(r.url.endsWith('old'))db.transaction(()=>{for(const [i,name] of names.entries()){db.run('DROP TRIGGER '+name);db.run(sql[i].replaceAll(' CROSS JOIN ',' JOIN '));}});
  return Response.json(names.map(name=>db.rows("SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?",name)[0].sql));
 }
}
