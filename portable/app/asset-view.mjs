// Fixed asset register is a projection of the immutable acquisition and event
// journals, not a second accounting ledger. Lists omit schedules and payloads;
// details expose one asset at a time.
import {assetProfile,assetProfileHistory} from './asset-profile.mjs';
import {readJournal} from './accounting-engine.mjs';
const ok=(v,m)=>{if(!v)throw Error(m);};
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const key=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
const query=v=>typeof v==='string'&&v.length<=120;
const pg=v=>Number.isSafeInteger(v)&&v>=1&&v<=100000;
const normal=v=>String(v??'').normalize('NFKD').replace(/[\u064B-\u065F\u0670]/g,'').replace(/[أإآ]/g,'ا').replace(/[٠-٩]/g,n=>String(n.charCodeAt(0)-1632)).toLowerCase().trim();
const match=(v,q)=>normal(v.join(' ')).includes(normal(q));
const today=()=>new Date(Date.now()+10800000).toISOString().slice(0,10);
const size=25;
function paginated(rows,p,all=false){const count=rows.length,pages=Math.max(1,Math.ceil(count/size)),page=Math.min(p,pages);return {count,pages,page,rows:all?rows:rows.slice((page-1)*size,page*size)};}
const sum=(rows,k)=>rows.reduce((n,r)=>{ok(Number.isSafeInteger(n+r[k]),'Asset aggregate limit');return n+r[k];},0);
export function assetListInput(v){ok(exact(v,['query','status','page'])&&query(v.query)&&pg(v.page)&&['All','Active','Due','Complete','Disposed'].includes(v.status),'Invalid asset register query');return v;}
const registerSQL=`SELECT x.id,x.number,x.journal,x.actor,x.created,
 json_extract(x.input,'$.name') name,json_extract(x.input,'$.date') acquisitionDate,json_extract(x.input,'$.source') source,
 json_extract(x.input,'$.costAccount') costAccount,json_extract(x.input,'$.costMinor') costMinor,json_extract(x.input,'$.residualMinor') residualMinor,
 json_extract(x.input,'$.openingAccumulatedMinor') openingAccumulatedMinor,
 COALESCE(e.amount,0) postedDepreciationMinor,COALESCE(e.periods,0) postedPeriods,
 COALESCE(e.disposed,0) disposed,
 json_extract(x.result,'$.schedule['||COALESCE(e.periods,0)||']') nextJSON
 FROM a_asset x LEFT JOIN (
 SELECT asset,SUM(CASE WHEN kind='Depreciation' THEN json_extract(result,'$.depreciationMinor') ELSE 0 END) amount,
 COUNT(CASE WHEN kind='Depreciation' THEN 1 END) periods,MAX(CASE WHEN kind='Dispose' THEN 1 ELSE 0 END) disposed
 FROM a_asset_event WHERE tenant=? GROUP BY asset) e ON e.asset=x.id WHERE x.tenant=?`;
function project(r){const {nextJSON,disposed,...out}=r,accumulatedMinor=r.openingAccumulatedMinor+r.postedDepreciationMinor;
 const next=disposed||!nextJSON?null:JSON.parse(nextJSON),remainingMinor=r.costMinor-accumulatedMinor;
 ok(Number.isSafeInteger(accumulatedMinor)&&remainingMinor>=r.residualMinor,'Asset register reconciliation failed');
 return {...out,accumulatedMinor,bookMinor:disposed?0:remainingMinor,next,status:disposed?'Disposed':!next?'Complete':next.date<=today()?'Due':'Active'};}
export function assetDirectoryView(db,a,v,cap,all=false){assetListInput(v);
 const profileRows=new Map(db.rows('SELECT p.asset,p.input FROM a_asset_profile p WHERE p.tenant=? AND NOT EXISTS(SELECT 1 FROM a_asset_profile n WHERE n.tenant=p.tenant AND n.asset=p.asset AND n.revision>p.revision)',a.tenant).map(p=>[p.asset,JSON.parse(p.input)]));
 const rows=db.rows(registerSQL+' ORDER BY x.number',a.tenant,a.tenant).map(project).map(r=>{const p=profileRows.get(r.id);return {...r,category:p?.category??'',serial:p?.serial??'',location:p?.location??'',model:p?.model??'',manufacturer:p?.manufacturer??''};}).filter(r=>(v.status==='All'||r.status===v.status||v.status==='Active'&&r.status!=='Disposed')&&match([r.id,r.number,r.name,r.acquisitionDate,r.costAccount,r.source,r.category,r.serial,r.location,r.model,r.manufacturer],v.query));
 const live=rows.filter(r=>r.status!=='Disposed'),summary={active:live.length,disposed:rows.length-live.length,due:live.filter(r=>r.status==='Due').length,complete:live.filter(r=>r.status==='Complete').length,costMinor:sum(live,'costMinor'),accumulatedMinor:sum(live,'accumulatedMinor'),bookMinor:sum(live,'bookMinor')};
 return {...paginated(rows,v.page,all),summary,capabilities:cap,asOf:today()};}
// A review list spans the full authorized register, not the page currently
// visible. Only the next legally postable period for each asset is selectable.
export function assetDepreciationCandidates(db,a,v,company,cap){
 const iso=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
 ok(cap.depreciate,'Permission denied');ok(exact(v,['cutoff','query','page'])&&iso(v.cutoff)&&v.cutoff>=company.open_from&&v.cutoff<=company.open_to&&v.cutoff<=today()&&query(v.query)&&pg(v.page),'Invalid asset depreciation candidate query');
 const search=v.query.trim().toLowerCase(),sql="WITH projected AS ("+registerSQL+"), due AS (SELECT *,json_extract(nextJSON,'$.date') next_date FROM projected WHERE disposed=0 AND nextJSON IS NOT NULL AND json_extract(nextJSON,'$.date')<=? AND instr(lower(number||' '||name||' '||id||' '||costAccount),?)>0), totals AS (SELECT COUNT(CASE WHEN next_date>=? THEN 1 END) eligible,COUNT(CASE WHEN next_date<? THEN 1 END) blocked,COALESCE(SUM(CASE WHEN next_date>=? THEN json_extract(nextJSON,'$.depreciationMinor') ELSE 0 END),0) eligibleMinor FROM due), picked AS (SELECT * FROM due WHERE next_date>=? ORDER BY number,id LIMIT ? OFFSET ?) SELECT totals.*,picked.* FROM totals LEFT JOIN picked ON 1=1";
 const read=page=>db.rows(sql,a.tenant,a.tenant,v.cutoff,search,company.open_from,company.open_from,company.open_from,company.open_from,25,(page-1)*25);
 let raw=read(v.page),count=raw[0].eligible,pages=Math.max(1,Math.ceil(count/25)),page=Math.min(v.page,pages);if(page!==v.page)raw=read(page);const {blocked,eligibleMinor}=raw[0];ok(Number.isSafeInteger(eligibleMinor),'Asset aggregate limit');
 return {page,pages,count,blocked,eligibleMinor,cutoff:v.cutoff,query:v.query,rows:raw.filter(r=>r.id).map(r=>({id:r.id,number:r.number,name:r.name,next:JSON.parse(r.nextJSON)}))};
}
export function assetDetailInput(v){ok(exact(v,['asset','tab','page'])&&key(v.asset)&&pg(v.page)&&['overview','custody','schedule','history','journals'].includes(v.tab),'Invalid asset detail query');return v;}
export function assetDetailView(db,a,v,cap,all=false){assetDetailInput(v);
 const row=db.rows('SELECT * FROM a_asset WHERE tenant=? AND id=?',a.tenant,v.asset)[0];ok(row,'Unknown asset');
 const info=project(db.rows(registerSQL.replace('FROM a_asset_event WHERE tenant=? GROUP BY asset','FROM a_asset_event WHERE tenant=? AND asset=? GROUP BY asset')+' AND x.id=?',a.tenant,v.asset,a.tenant,v.asset)[0]),input=JSON.parse(row.input),result=JSON.parse(row.result),events=db.rows('SELECT id,kind,period,journal,actor,created,input,result FROM a_asset_event WHERE tenant=? AND asset=? ORDER BY rowid',a.tenant,v.asset).map(e=>({...e,input:JSON.parse(e.input),result:JSON.parse(e.result)}));
 const byPeriod=new Map(events.filter(e=>e.kind==='Depreciation').map(e=>[e.period,e]));
 let rows=[];
 if(v.tab==='schedule')rows=result.schedule.map(p=>({...p,accumulatedMinor:input.openingAccumulatedMinor+p.accumulatedMinor,posted:byPeriod.has(p.period),event:byPeriod.get(p.period)?.id??null,journal:byPeriod.get(p.period)?.journal??null,status:byPeriod.has(p.period)?'Posted':info.status==='Disposed'?'Cancelled':p.date<=today()?'Due':'Planned'}));
 if(v.tab==='custody')rows=assetProfileHistory(db,a,v.asset);
 if(v.tab==='history')rows=[{id:row.id,kind:'Acquisition',input,result:{bookMinor:result.openingBookMinor},journal:row.journal,actor:row.actor,created:row.created},...events].reverse();
 if(v.tab==='journals')rows=[row,...events].filter(e=>e.journal).flatMap(e=>{const j=readJournal(db,a,e.journal);ok(j,'Missing asset journal');return j.lines.map(l=>({journal:j.id,date:j.date,event:e.id,account:l.account,debit:l.debit,credit:l.credit}));});
 return {asset:{...info,profile:assetProfile(db,a,v.asset),input,companyName:result.companyName,disposal:events.find(e=>e.kind==='Dispose')??null},tab:v.tab,rows:paginated(rows,v.page,all),capabilities:cap,asOf:today()};}
export function assetLookups(db,a,v,cap){
 ok((cap.register||cap.dispose)&&exact(v,['query','page'])&&query(v.query)&&pg(v.page),'Permission denied');
 const accounts=db.rows("SELECT g.code,g.name,g.root,g.control,c.kind assetControl FROM g_account g LEFT JOIN a_asset_control c ON c.tenant=g.tenant AND c.account=g.code WHERE g.tenant=? AND g.active=1 ORDER BY g.code",a.tenant);
 const openings=!cap.register?[]:db.rows("SELECT j.id,j.date,j.memo FROM g_journal j WHERE j.tenant=? AND j.kind='Opening Balance' AND j.sealed=1 AND NOT EXISTS(SELECT 1 FROM g_journal r WHERE r.tenant=j.tenant AND r.original=j.id) ORDER BY j.date DESC,j.id DESC",a.tenant).filter(r=>match([r.id,r.date,r.memo],v.query));
 const page=paginated(openings,v.page);page.rows=page.rows.map(j=>{
  const used=db.rows("SELECT input FROM a_asset WHERE tenant=? AND json_extract(input,'$.source')='Allocated Opening' AND json_extract(input,'$.sourceJournal')=?",a.tenant,j.id).map(r=>JSON.parse(r.input));
  return {...j,directAvailable:!db.rows('SELECT 1 FROM a_asset WHERE tenant=? AND journal=?',a.tenant,j.id).length,lines:db.rows('SELECT account,debit,credit FROM g_line WHERE tenant=? AND id=? ORDER BY idx',a.tenant,j.id).filter(l=>accounts.some(x=>x.code===l.account&&x.root==='Asset'&&x.control==='ordinary'&&!x.assetControl)).map(l=>({...l,remainingDebit:l.debit-used.filter(v=>v.openingCostAccount===l.account).reduce((n,v)=>n+v.costMinor,0),remainingCredit:l.credit-used.filter(v=>v.openingAccumulatedAccount===l.account).reduce((n,v)=>n+v.openingAccumulatedMinor,0)}))};
 });return {accounts,openings:page};}
