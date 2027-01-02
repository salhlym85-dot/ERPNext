// Reuse the already-authorized COMPACT commercial register, not full fiscal
// documents or records with financial lines. Search and pagination do not
// change its date-range/actor projection. Limit memory explicitly; oversize
// registers still use the same authoritative uncached read path.
import {WorkspaceReadCache} from './workspace-read-cache.mjs';
import {workspaceSalesTradeSource} from './workspace.mjs';
import {projectBranchState} from './branch-scope.mjs';
import {projectEntitledState} from './entitlement-policy.mjs';
export const createTradeRegisterCache=()=>new WorkspaceReadCache({limit:3,maxBytes:1024*1024,ttl:30000});
export function tradeRegisterSource(db,actor,v,purchase,cache){
 const range={kind:v.kind,from:v.from,to:v.to};
 const produce=()=>{const source=workspaceSalesTradeSource(db,actor,range.kind,purchase,range);return projectEntitledState(db,actor,projectBranchState(db,actor,source,source.commercial.length<=64));};
 return cache?cache.get(db,actor,purchase?'purchase-trade-register':'sales-trade-register',range,produce):produce();
}
