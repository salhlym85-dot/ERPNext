// The operational screen reads active drafts, latest applicable prices and a
// bounded history page; the full archive/legacy API remains independent.
import {warehouseAllowedByBranch} from './branch-scope.mjs';
import {POSOperationalSummary} from './pos-engine.mjs';
import {cartTableSQL,tableOccupiedSQL} from './pos-cart-engine.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const json=x=>JSON.parse(x);
export function POSHomeTotals(db,a){
 const admin=a.capabilities.includes('pos:admin'),ids=db.rows('SELECT id,input FROM ps_terminal WHERE tenant=?',a.tenant).filter(t=>(admin||json(t.input).operators.includes(a.login))&&warehouseAllowedByBranch(db,a,json(t.input).warehouse)).map(t=>t.id),operator=admin?'':a.login;
 return db.rows("SELECT s.day date,COUNT(*) count,SUM(json_extract(x.result,'$.totalMinor')) amountMinor FROM ps_sale x JOIN ps_shift s ON s.tenant=x.tenant AND s.id=x.shift WHERE s.tenant=? AND s.terminal IN(SELECT value FROM json_each(?)) AND (?='' OR s.operator=?) GROUP BY s.day",a.tenant,JSON.stringify(ids),operator,operator);
}
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString().slice(0,10)===v;
function posQuery(a,query){
 ok(a.capabilities?.includes('pos:operate')&&query&&Object.keys(query).every(k=>['page','query','terminal','mode','from','to'].includes(k))&&(!Object.hasOwn(query,'mode')||['till','history','shifts','settings'].includes(query.mode))&&Number.isSafeInteger(query.page)&&query.page>0&&query.page<=100000&&typeof(query.query??'')==='string'&&(query.query??'').length<=96&&typeof(query.terminal??'')==='string'&&(query.from===undefined||query.from===''||day(query.from))&&(query.to===undefined||query.to===''||day(query.to))&&(!query.from||!query.to||query.from<=query.to),'Invalid POS query');
}
function historyScope(db,a,query){
 posQuery(a,query);const admin=a.capabilities.includes('pos:admin'),rows=db.rows('SELECT * FROM ps_terminal WHERE tenant=? ORDER BY id',a.tenant).filter(t=>(admin||json(t.input).operators.includes(a.login))&&warehouseAllowedByBranch(db,a,json(t.input).warehouse));
 const ids=rows.map(t=>t.id);ok(!query.terminal||ids.includes(query.terminal),'Permission denied');
 const scope=JSON.stringify(ids),actor=admin?'':a.login,historyScope=JSON.stringify(query.terminal?[query.terminal]:ids),q=(query.query??'').trim().toLowerCase(),visible="s.tenant=? AND s.terminal IN(SELECT value FROM json_each(?)) AND (?='' OR s.operator=?)",args=[a.tenant,scope,actor,actor],params=[a.tenant,historyScope,actor,actor];
 let where=visible;if(query.from){where+=' AND s.day>=?';params.push(query.from);}if(query.to){where+=' AND s.day<=?';params.push(query.to);}
 if(q){where+=" AND (instr(lower(x.id),?)>0 OR instr(lower(s.id),?)>0 OR instr(lower(x.created),?)>0 OR instr(lower(s.day),?)>0 OR instr(lower(COALESCE(json_extract(x.result,'$.party'),'')),?)>0)";params.push(q,q,q,q,q);}
 const history=(table,count,offset=null)=>db.rows('SELECT '+(count?'COUNT(*) n':'x.*,s.day business_day,s.terminal terminal_id')+' FROM '+table+' x JOIN ps_shift s ON s.tenant=x.tenant AND s.id=x.shift WHERE '+where+(count?'':' ORDER BY x.id DESC'+(offset===null?'':' LIMIT 25 OFFSET ?')),...params,...(count||offset===null?[]:[offset]));
 return {admin,rows,scope,actor,visible,args,history};
}
const cell=v=>{let s=String(v??'');if(/^\s*[=+@-]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
export function POSHistoryCSV(db,a,query){
 const {rows,history}=historyScope(db,a,query),names=new Map(rows.map(t=>[t.id,json(t.input).name]));
 const out=[['المستند','نوع المستند','تاريخ العمل','نقطة البيع','الوردية','الإجمالي (ريال)']];
 for(const [table,kind] of [['ps_sale','إيصال بيع'],['ps_refund','مرتجع']])for(const r of history(table,false)){const total=json(r.result).totalMinor;ok(Number.isSafeInteger(total)&&total>=0,'Invalid POS total');out.push([r.id,kind,r.business_day,names.get(r.terminal_id),r.shift,(total/100).toFixed(2)]);}
 return '\ufeff'+out.map(r=>r.map(cell).join(',')).join('\r\n');
}
export function POSScreenPage(db,a,query){
 const {admin,rows,scope,actor,visible,args,history}=historyScope(db,a,query);
 const mode=query.mode??'full',historyVisible=mode==='full'||mode==='history',shiftHistory=mode==='full'||mode==='shifts',tillVisible=mode==='full'||mode==='till';
 const active=db.rows('SELECT s.* FROM ps_shift s WHERE '+visible+' AND NOT EXISTS(SELECT 1 FROM ps_close c WHERE c.tenant=s.tenant AND c.shift=s.id) ORDER BY s.id',...args);
 const recent=shiftHistory?db.rows('SELECT s.* FROM ps_shift s WHERE '+visible+' ORDER BY s.id DESC LIMIT 25',...args):[];
 const shifts=[...new Map([...active,...recent].map(s=>[s.id,s])).values()].sort((a,b)=>a.id.localeCompare(b.id));
 const shiftIds=JSON.stringify(shifts.map(s=>s.id)),activeIds=JSON.stringify(active.map(s=>s.id));
 const redact=t=>{const v=json(t.input);return {id:t.id,number:t.number,input:JSON.stringify({name:v.name,warehouse:v.warehouse,customer:v.customer,taxInclusive:v.taxInclusive,receiptWidthMm:v.receiptWidthMm??80,methods:v.methods.map(m=>({method:m.method,kind:m.kind}))})};};
 const redactResult=r=>{if(admin)return r;const v=json(r.result);return {...r,result:JSON.stringify({...v,payments:v.payments.map(({account,...p})=>p)})};};
 const [saleCount,refundCount]=historyVisible?['ps_sale','ps_refund'].map(t=>history(t,true)[0].n):[0,0],pages=Math.max(1,Math.ceil(Math.max(saleCount,refundCount)/25)),page=Math.min(query.page,pages),offset=(page-1)*25;
 // Latest applicable price for each active terminal/item. No entire price history.
 const prices=tillVisible?db.rows("WITH candidates AS (SELECT p.*, ROW_NUMBER() OVER(PARTITION BY p.terminal,p.item ORDER BY p.day DESC,p.id DESC) rank FROM ps_price p JOIN ps_shift s ON s.tenant=p.tenant AND s.terminal=p.terminal AND p.day<=s.day WHERE p.tenant=? AND s.id IN(SELECT value FROM json_each(?))) SELECT tenant,id,terminal,item,day,request,input,actor,created FROM candidates WHERE rank=1",a.tenant,activeIds):[];
 const carts=(tillVisible?db.rows("SELECT c.*,"+cartTableSQL('c')+" effective_table,(SELECT m.id FROM ps_cart_rev m WHERE m.tenant=c.tenant AND m.cart=c.id AND json_type(m.input,'$.table')='text' ORDER BY m.revision DESC LIMIT 1) move_ticket,r.revision revision_latest,r.input input_latest,r.result result_latest FROM ps_cart c LEFT JOIN ps_cart_rev r ON r.tenant=c.tenant AND r.cart=c.id AND r.revision=(SELECT MAX(v.revision) FROM ps_cart_rev v WHERE v.tenant=c.tenant AND v.cart=c.id) WHERE c.tenant=? AND c.shift IN(SELECT value FROM json_each(?)) AND NOT EXISTS(SELECT 1 FROM ps_cart_final f WHERE f.tenant=c.tenant AND f.cart=c.id) ORDER BY c.id",a.tenant,activeIds):[]).map(({effective_table,move_ticket,revision_latest,input_latest,result_latest,...c})=>({...c,table_id:effective_table,moveTicket:move_ticket,revision:revision_latest??1,current:json(input_latest??c.input),quote:json(result_latest??c.result),final:null}));
 const cartIds=JSON.stringify(carts.map(c=>c.id));
 const tables=(tillVisible?db.rows("SELECT t.*,"+tableOccupiedSQL('t.tenant','t.id')+" occupied FROM ps_table t WHERE t.tenant=? AND t.terminal IN(SELECT value FROM json_each(?)) ORDER BY t.number",a.tenant,scope):[]).map(t=>({...t,occupied:!!t.occupied}));
 const recentFinals=(tillVisible?db.rows("SELECT f.* FROM ps_cart_final f JOIN ps_cart c ON c.tenant=f.tenant AND c.id=f.cart JOIN ps_shift s ON s.tenant=c.tenant AND s.id=c.shift WHERE "+visible+" ORDER BY f.id DESC LIMIT 25",...args):[]).map(f=>({id:f.cart,final:f}));
 const drawer=(shiftHistory?db.rows('SELECT * FROM ps_drawer WHERE tenant=? AND shift IN(SELECT value FROM json_each(?)) ORDER BY id',a.tenant,shiftIds):[]).map(r=>{if(admin)return r;const {cashAccount,otherAccount,...result}=json(r.result),{otherAccount:ignored,...input}=json(r.input);return {...r,input:JSON.stringify(input),result:JSON.stringify(result)};});
 const settlements=(shiftHistory?db.rows('SELECT * FROM ps_settlement WHERE tenant=? AND shift IN(SELECT value FROM json_each(?)) ORDER BY id',a.tenant,shiftIds):[]).map(r=>{if(admin)return r;const {account,...result}=json(r.result);return {...r,result:JSON.stringify(result)};});
 return {terminals:admin?rows:rows.map(redact),prices,shifts:shifts.map(s=>POSOperationalSummary(db,a,s)),drawer,settlements,sales:historyVisible?history('ps_sale',false,offset).map(redactResult):[],refunds:historyVisible?history('ps_refund',false,offset).map(redactResult):[],tables,carts,recentFinals,kitchens:tillVisible?db.rows('SELECT * FROM ps_kitchen WHERE tenant=? AND cart IN(SELECT value FROM json_each(?)) ORDER BY id',a.tenant,cartIds):[],page,pages,saleCount,refundCount};
}
