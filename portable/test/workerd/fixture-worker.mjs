// Isolated Miniflare entry only. The deployed bundle never imports this file.
// Seed through the test runner's DO binding, not through a public HTTP route.
import {WorkspaceDirectory as Directory,OperationalWorkspace as Workspace} from '../../app/worker.mjs';
import {registerWorkspace,resetPreviewAccountsOnce} from '../../app/directory.mjs';
import {durableStore} from '../../src/do-store.mjs';
export {default,DemoGate,DemoSession} from '../../app/worker.mjs';
export class WorkspaceDirectory extends Directory {
 async fetch(r){
  if(!['https://fixture/seed','https://fixture/legacy-seed'].includes(r.url))return super.fetch(r);
  const db=durableStore(this.ctx.storage);if(r.url==='https://fixture/seed')resetPreviewAccountsOnce(db);const {session,...account}=await registerWorkspace(db,await r.json());
  return Response.json({ok:true,...account},{headers:{'Set-Cookie':'__Host-next-workspace='+session+'; Secure; HttpOnly; Path=/'}});
 }
}

// Set up a historical scheduler configuration only via the isolated DO binding.
import {createBackupChallenge,configureMonthlyBackup,scheduleWorkspaceAlarm} from '../../app/monthly-backup-engine.mjs';
export class OperationalWorkspace extends Workspace{
 async fetch(r){if(!['https://fixture/backup-clock','https://fixture/backup-challenge'].includes(r.url))return super.fetch(r);const {actor,input,configuredAt}=await r.json(),db=durableStore(this.ctx.storage);if(r.url==='https://fixture/backup-challenge')return Response.json(await createBackupChallenge(db,actor,input,configuredAt));await configureMonthlyBackup(db,actor,input,configuredAt);return Response.json({alarm:await scheduleWorkspaceAlarm(db,this.ctx.storage,actor.tenant)});}
}
