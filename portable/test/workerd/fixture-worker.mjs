// Isolated Miniflare entry only. The deployed bundle never imports this file.
// Seed through the test runner's DO binding, not through a public HTTP route.
import {WorkspaceDirectory as Directory} from '../../app/worker.mjs';
import {registerWorkspace,resetPreviewAccountsOnce} from '../../app/directory.mjs';
import {durableStore} from '../../src/do-store.mjs';
export {default,OperationalWorkspace,DemoGate,DemoSession} from '../../app/worker.mjs';
export class WorkspaceDirectory extends Directory {
 async fetch(r){
  if(!['https://fixture/seed','https://fixture/legacy-seed'].includes(r.url))return super.fetch(r);
  const db=durableStore(this.ctx.storage);if(r.url==='https://fixture/seed')resetPreviewAccountsOnce(db);const {session,...account}=await registerWorkspace(db,await r.json());
  return Response.json({ok:true,...account},{headers:{'Set-Cookie':'__Host-next-workspace='+session+'; Secure; HttpOnly; Path=/'}});
 }
}
