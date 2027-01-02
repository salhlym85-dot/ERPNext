import {orderEquipmentIds} from './equipment-identity.mjs';
// Commercial rental/service actual-use lifecycle. This is evidence of
// delivery/return against the sales order, not a fabricated inventory move.
// Existing equipment/asset registers remain separate operational sources.
const ok=(v,m)=>{if(!v)throw Error(m);};
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const text=(v,n)=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=n&&!/[\u0000-\u001f\u007f]/.test(v);
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
import {measuredServiceUnit} from './web/service-usage.mjs';
export function initializeServiceOrderLifecycle(db){
 db.run("CREATE TABLE IF NOT EXISTS w_service_order_event(tenant TEXT NOT NULL,order_id TEXT NOT NULL,request TEXT NOT NULL,event TEXT NOT NULL CHECK(event IN('Handover','Return','Close','NoCharge')),input TEXT NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL,audit_seq INTEGER NOT NULL,PRIMARY KEY(tenant,request),UNIQUE(tenant,audit_seq),FOREIGN KEY(tenant,order_id) REFERENCES w_trade(tenant,id)) STRICT");
 db.run("CREATE UNIQUE INDEX IF NOT EXISTS w_service_order_unique_event ON w_service_order_event(tenant,order_id,event) WHERE event<>'NoCharge'");
 db.run("CREATE INDEX IF NOT EXISTS w_service_order_history ON w_service_order_event(tenant,order_id,created)");
 const previousGuard="CREATE TRIGGER IF NOT EXISTS w_service_order_event_guard BEFORE INSERT ON w_service_order_event WHEN NOT EXISTS(SELECT 1 FROM w_trade t,json_each(t.request_json,'$.lines') l WHERE t.tenant=NEW.tenant AND t.id=NEW.order_id AND t.kind='Sales Order' AND json_extract(l.value,'$.billingUnit') IN('monthly-hours','actual-hours')) OR EXISTS(SELECT 1 FROM w_service_order_event e WHERE e.tenant=NEW.tenant AND e.order_id=NEW.order_id AND e.event='Close') OR (NEW.event<>'Handover' AND NOT EXISTS(SELECT 1 FROM w_service_order_event e WHERE e.tenant=NEW.tenant AND e.order_id=NEW.order_id AND e.event='Handover')) OR (NEW.event='Close' AND NOT EXISTS(SELECT 1 FROM w_service_order_event e WHERE e.tenant=NEW.tenant AND e.order_id=NEW.order_id AND e.event='Return')) BEGIN SELECT RAISE(ABORT,'Invalid service order lifecycle'); END";
 const currentGuard=previousGuard.replace("SELECT 1 FROM w_trade t,json_each(t.request_json,'$.lines') l WHERE t.tenant=NEW.tenant AND t.id=NEW.order_id AND t.kind='Sales Order' AND json_extract(l.value,'$.billingUnit') IN('monthly-hours','actual-hours')","SELECT 1 FROM w_trade t WHERE t.tenant=NEW.tenant AND t.id=NEW.order_id AND t.kind='Sales Order' AND (EXISTS(SELECT 1 FROM json_each(t.request_json,'$.lines') l WHERE json_extract(l.value,'$.billingUnit') IN('monthly-hours','actual-hours')) OR EXISTS(SELECT 1 FROM json_each(t.request_json,'$.layout') l WHERE json_type(l.value,'$.equipment.id')='text'))");
 const installed=db.rows("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='w_service_order_event_guard'")[0]?.sql;if(installed===previousGuard.replace("CREATE TRIGGER IF NOT EXISTS","CREATE TRIGGER"))db.run("DROP TRIGGER w_service_order_event_guard");else ok(!installed||installed===currentGuard.replace("CREATE TRIGGER IF NOT EXISTS","CREATE TRIGGER"),"Unknown service order lifecycle guard");db.run(currentGuard);
 db.run("CREATE TRIGGER IF NOT EXISTS w_service_order_no_billing_after_close BEFORE INSERT ON w_service_progress WHEN EXISTS(SELECT 1 FROM w_service_order_event e WHERE e.tenant=NEW.tenant AND e.order_id=NEW.order_id AND e.event='Close') BEGIN SELECT RAISE(ABORT,'Measured sales order is closed'); END");
 for(const verb of ['UPDATE','DELETE'])db.run("CREATE TRIGGER IF NOT EXISTS w_service_order_event_"+verb.toLowerCase()+" BEFORE "+verb+" ON w_service_order_event BEGIN SELECT RAISE(ABORT,'Immutable service order event'); END");
}
export function serviceOrderLifecycle(db,a,order){
 const events=db.rows('SELECT * FROM w_service_order_event WHERE tenant=? AND order_id=? ORDER BY rowid',a.tenant,order).map(r=>({...r,details:JSON.parse(r.input)}));
 const handover=events.find(e=>e.event==='Handover'),returned=events.find(e=>e.event==='Return'),closed=events.find(e=>e.event==='Close');
 return {events,handover:handover?.details??null,returned:returned?.details??null,closed:closed?.details??null,status:closed?'Closed':returned?'Returned':handover?'InService':'AwaitingHandover'};
}
function usagePeriods(db,a,order,line){
 const amounts=db.rows("SELECT result FROM w_service_progress WHERE tenant=? AND order_id=? ORDER BY rowid",a.tenant,order).flatMap(r=>JSON.parse(r.result).lines).filter(l=>l.lineIndex===line&&l.measurement).map(l=>l.measurement);
 const waived=serviceOrderLifecycle(db,a,order).events.filter(e=>e.event==='NoCharge'&&e.details.lineIndex===line).map(e=>e.details);
 return [...amounts,...waived].sort((x,y)=>x.from.localeCompare(y.from));
}
export function verifyServiceUsagePeriod(db,a,order,idx,measurement){
 const state=serviceOrderLifecycle(db,a,order.id);
 ok(state.handover&&!state.closed&&measurement.from>=state.handover.date&&(!state.returned||measurement.to<=state.returned.date),'Measured service requires handover and an open returned service period');
 ok(!usagePeriods(db,a,order.id,idx).some(p=>p.from<=measurement.to&&p.to>=measurement.from||p.evidenceId===measurement.evidenceId),'Customer timesheet period already billed or confirmed');
}
const nextDay=d=>new Date(Date.parse(d)+86400000).toISOString().slice(0,10);
export function serviceOrderCoverage(db,a,order){
 const state=serviceOrderLifecycle(db,a,order.id),lines=JSON.parse(order.request_json).lines.map((l,i)=>({l,i})).filter(({l})=>measuredServiceUnit(l.billingUnit));
 if(!state.returned)return {complete:false,gaps:[]};
 const gaps=[];for(const {i} of lines){let cursor=state.handover.date;for(const p of usagePeriods(db,a,order.id,i)){if(p.to<cursor)continue;if(p.from>cursor)gaps.push({lineIndex:i,from:cursor,to:new Date(Date.parse(p.from)-86400000).toISOString().slice(0,10)});cursor=nextDay(p.to);}if(cursor<=state.returned.date)gaps.push({lineIndex:i,from:cursor,to:state.returned.date});}
 return {complete:gaps.length===0,gaps};
}
export function validateServiceOrderEvent(db,a,order,v,{asOf,verifyEvidence}){
 const base=['kind','order','requestId','serviceEvent','date','reference'],event=v.serviceEvent;
 const ext=event==='Handover'?['equipmentReference']:event==='NoCharge'?['lineIndex','from','to','evidenceId']:event==='Close'?['reviewed']:[];
 ok(order?.kind==='Sales Order'&&exact(v,[...base,...ext])&&v.kind==='Sales Order'&&v.order===order.id&&key(v.requestId)&&['Handover','Return','Close','NoCharge'].includes(event)&&day(v.date)&&v.date>=order.date&&v.date<=asOf&&text(v.reference,120),'Invalid sales order lifecycle event');
 const original=JSON.parse(order.request_json),lines=original.lines.filter(l=>measuredServiceUnit(l.billingUnit));ok(lines.length||orderEquipmentIds(order).length,'Measured service or linked equipment required');
 const state=serviceOrderLifecycle(db,a,order.id);ok(!state.closed,'Measured sales order is closed');
 if(event==='Handover')ok(!state.handover&&text(v.equipmentReference,120),'Equipment handover reference required');
 else{
  ok(state.handover&&v.date>=state.handover.date,'Measured service handover required');
  if(event==='Return'){ok(!state.returned,'Equipment already returned');for(let i=0;i<original.lines.length;i++)ok(usagePeriods(db,a,order.id,i).every(p=>p.to<=v.date),'Return precedes recorded work period');}
  if(event==='NoCharge'){ok(Number.isInteger(v.lineIndex)&&v.lineIndex>=0&&measuredServiceUnit(original.lines[v.lineIndex]?.billingUnit)&&day(v.from)&&day(v.to)&&v.from<=v.to&&v.to<=v.date&&v.from.slice(0,7)===v.to.slice(0,7)&&key(v.evidenceId),'Invalid zero-hours timesheet');verifyEvidence(v.evidenceId);verifyServiceUsagePeriod(db,a,order,v.lineIndex,v);}
  if(event==='Close'){ok(state.returned&&v.date>=state.returned.date&&v.reviewed===true,'Return and accounting review required');ok(serviceOrderCoverage(db,a,order).complete,'There are unbilled or unconfirmed service periods');}
 }
 return state;
}
