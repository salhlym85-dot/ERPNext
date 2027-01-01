import {OperationalWorkspace as Workspace} from './scoped-detail-fixture.mjs';
export {default,WorkspaceDirectory,DemoGate,DemoSession} from './scoped-detail-fixture.mjs';
export class OperationalWorkspace extends Workspace{async fetch(r){if(r.url==='https://fixture/module-cache-counters')return Response.json({hits:this.workspaceReadCache?.hits??0,misses:this.workspaceReadCache?.misses??0});return super.fetch(r);}}
