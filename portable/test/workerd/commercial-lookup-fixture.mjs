import {OperationalWorkspace as Contact} from './contact-performance-fixture.mjs';
export {default,WorkspaceDirectory,DemoGate,DemoSession} from './contact-performance-fixture.mjs';
import {durableStore} from '../../src/do-store.mjs';
import {saveItem} from '../../app/workspace.mjs';
export class OperationalWorkspace extends Contact{
 async fetch(r){if(r.url!=='https://fixture/master-item-seed')return super.fetch(r);const {actor:a,start,count}=await r.json(),db=durableStore(this.ctx.storage);for(let i=start;i<start+count;i++)saveItem(db,a,{code:'ITEM-'+String(i).padStart(5,'0'),name:'صنف '+i,stock:i%2===0,wholeUnit:i%2===0,warehouse:i%2===0?'MAIN':''});return Response.json({count});}
}
