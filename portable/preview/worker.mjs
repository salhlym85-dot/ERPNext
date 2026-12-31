import {DurableObject} from 'cloudflare:workers';
import {durableStore} from '../src/do-store.mjs';
import {initializePosting,postReferenceInvoice,postReferenceReceipt,invoiceOutstanding} from '../src/reference-posting.mjs';
import {renderReferencePrintPreview} from '../src/reference-print-preview.mjs';
import fixture from '../test/native-multiline-posted-reference.json';
// Entire application is a synthetic, time-limited branch test. No production
// data source, credentials, fiscal submission, signup or customer delivery.
const MODE='synthetic-branch-preview-v1',TTL=4*60*60*1000,TENANT='demo';
const AUTH={tenant:TENANT,capabilities:['invoice:post','invoice:read','payment:post','print:preview'],currency:'SAR',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500,
 accounts:{receivable:'Debtors - NSR',payable:'Creditors - NSR',cash:'Cash - NSR',revenue:'Sales - NSR',expense:'Cost of Goods Sold - NSR',outputTax:'NEXT Output VAT - NSR',inputTax:'NEXT Input VAT - NSR',inventory:'Stock In Hand - NSR'},
 items:{'STOCK-A':{wholeUnit:true,stock:true,warehouse:'Stores',warehouses:['Stores','Finished-Goods'],valuationMethod:'FIFO'},'STOCK-B':{wholeUnit:true,stock:true,warehouse:'Stores',valuationMethod:'FIFO'},SERVICE:{wholeUnit:false,stock:false},'SERVICE-NOS':{wholeUnit:true,stock:false}}};
const FIXED_DATE='2026-12-31',cookieName='__Host-next-preview',maxDocs=40;
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','X-Frame-Options':'DENY','Permissions-Policy':'camera=(), microphone=(), geolocation=()'};
function json(value,status=200,extra={}){return Response.json(value,{status,headers:{...headers,...extra}});}
const error=(message,status=400)=>json({ok:false,error:message},status);
const missing=()=>error('Not found',404);
const sessionCookie=s=>s?cookieName+'='+s+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=14400':cookieName+'=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0';
function sessionId(request){const v=request.headers.get('cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))?.slice(cookieName.length+1);return /^[a-f0-9]{64}$/.test(v||'')?v:null;}
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
function originOK(r){return r.headers.get('origin')===new URL(r.url).origin;}
function textError(e){const msg=String(e?.message||'Request failed');return /^(Invalid|Unsupported|Insufficient|Permission|Unauthorized|Document ID conflict|Backdated|Fractional|Mixed-cost|Zero|Missing|Discount|Tax|Payment|Unknown|Unproven|Inventory|FIFO|Warehouse)/.test(msg)?msg.slice(0,180):'Operation could not be completed';}
async function body(r){
 if(!r.headers.get('content-type')?.toLowerCase().startsWith('application/json'))throw Error('Invalid content type');
 const reader=r.body?.getReader();if(!reader)throw Error('Invalid JSON');
 let len=0,parts=[];try{for(;;){const {done,value}=await reader.read();if(done)break;len+=value.length;if(len>16384){await reader.cancel();throw Error('Invalid request size');}parts.push(value);}}finally{reader.releaseLock();}
 const b=new Uint8Array(len);let o=0;for(const p of parts){b.set(p,o);o+=p.length;}
 const v=JSON.parse(new TextDecoder().decode(b));if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Invalid JSON');return v;
}
const exactKeys=(v,keys)=>Object.keys(v).every(k=>keys.includes(k));
const allowedId=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(x);
function fixtureCommand(c){return {id:c.id,kind:c.kind,date:FIXED_DATE,lines:c.input.lines.map(([item,q,p,wh])=>({item,quantity:String(q),unitPrice:String(p),...(wh?{warehouse:wh.replaceAll(' ','-')}:{})})),discount:String(c.input.discount),included:c.input.included};}
function present(db){
 const docs=db.rows('SELECT id,kind,date,payload,result FROM p_doc WHERE tenant=? AND sealed=1 ORDER BY rowid DESC',TENANT).map(r=>{const payload=JSON.parse(r.payload),result=JSON.parse(r.result);return {id:r.id,kind:r.kind,date:r.date,command:payload.command??{invoice:payload.invoice,amountMinor:payload.amountMinor},calculation:result.calculation??null,gl:result.gl,stocks:result.stocks??(result.stock?[result.stock]:[]),outstanding:['Sales Invoice','Purchase Invoice'].includes(r.kind)?invoiceOutstanding(db,AUTH,r.id):null};});
 const gl=db.rows('SELECT account,SUM(debit) debit,SUM(credit) credit FROM p_gl WHERE tenant=? GROUP BY account ORDER BY account',TENANT);
 const stocks=db.rows('SELECT s.item,s.warehouse,s.balance_qty qty,s.balance_value value,s.rate FROM p_stock s WHERE s.tenant=? AND s.seq=(SELECT MAX(x.seq) FROM p_stock x WHERE x.tenant=s.tenant AND x.item=s.item AND x.warehouse=s.warehouse) ORDER BY s.item,s.warehouse',TENANT);
 return {ok:true,mode:MODE,date:FIXED_DATE,items:Object.entries(AUTH.items).map(([id,p])=>({id,stock:p.stock,wholeUnit:p.wholeUnit,warehouses:p.stock?p.warehouses??[p.warehouse]:[]})),documents:docs,ledger:gl,stocks};
}
function printDoc(db,id){
 const d=db.rows('SELECT kind,date,payload,result FROM p_doc WHERE tenant=? AND id=? AND sealed=1',TENANT,id)[0];
 if(!d)return null;
 const p=JSON.parse(d.payload),r=JSON.parse(d.result),c=r.calculation;
 if(!c||!['Sales Invoice','Purchase Invoice'].includes(d.kind))return null;
 const rows=p.command.lines??[{item:p.command.item,quantity:p.command.quantity}];
 return renderReferencePrintPreview({tenant:TENANT,id,date:d.date,type:d.kind,currency:'SAR',company:'NEXT ERP — شركة اختبار افتراضية',party:d.kind==='Sales Invoice'?'عميل تجريبي':'مورد تجريبي',subtotalMinor:c.subtotalMinor,discountMinor:c.discountMinor,netMinor:c.netMinor,taxMinor:c.taxMinor,totalMinor:c.totalMinor,taxInclusive:p.command.included===true,lines:rows.map((l,i)=>({code:l.item,name:l.item,uom:AUTH.items[l.item].wholeUnit?'Nos':'Hour',qty:l.quantity,unitMinor:c.lines[i].unitMinor,amountMinor:c.lines[i].amountMinor,netMinor:c.lines[i].netMinor}))},AUTH);
}
export class DemoGate extends DurableObject{
 fetch(request){
  if(new URL(request.url).pathname!=='/reserve'||request.method!=='POST')return missing();
  const db=durableStore(this.ctx.storage),now=Date.now(),hour=Math.floor(now/3600000),day=Math.floor(now/86400000);
  const allowed=db.transaction(()=>{db.run('CREATE TABLE IF NOT EXISTS limits(slot TEXT PRIMARY KEY,n INTEGER NOT NULL)');const keys=['h'+hour,'d'+day];db.run('DELETE FROM limits WHERE slot NOT IN(?,?)',...keys);const n=keys.map(k=>db.rows('SELECT n FROM limits WHERE slot=?',k)[0]?.n??0);if(n[0]>=10||n[1]>=40)return false;for(const k of keys)db.run('INSERT INTO limits VALUES(?,1) ON CONFLICT(slot) DO UPDATE SET n=n+1',k);return true;});
  return json({ok:allowed},allowed?200:429);
 }
}
export class DemoSession extends DurableObject{
 async fetch(request){
  const p=new URL(request.url).pathname,d=this.ctx.storage;
  if(p==='/internal/activate'&&request.method==='POST'){
   if(await d.get('expires'))return error('Session exists',409);
   const expiry=Date.now()+TTL;initializePosting(durableStore(d));await d.put('expires',expiry);await d.setAlarm(expiry);
   return json({ok:true,expiry});
  }
  const expiry=await d.get('expires');if(!expiry||expiry<=Date.now())return error('Session expired',401);
  const db=durableStore(d);
  try{
   initializePosting(db);
   if(p==='/internal/check')return json({ok:true,expiry});
   if(p==='/api/state'&&request.method==='GET')return json(present(db));
   if(p.startsWith('/api/print/')&&request.method==='GET'){
    const id=decodeURIComponent(p.slice('/api/print/'.length));if(!allowedId(id))return missing();
    const html=printDoc(db,id);return html?new Response(html,{headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'"}}):missing();
   }
   if(request.method!=='POST')return missing();
   const v=await body(request);
   const count=db.rows('SELECT COUNT(*) n FROM p_doc WHERE tenant=?',TENANT)[0].n;
   if(p==='/api/seed'){
    if(Object.keys(v).length)return error('Invalid seed input');
    const fixtureIds=new Set(fixture.cases.map(c=>c.id));
    if(db.rows('SELECT id FROM p_doc WHERE tenant=?',TENANT).some(r=>!fixtureIds.has(r.id)))return error('Start a fresh session to load the complete test fixture',409);
    // Idempotent fixture seed; a partially completed seed resumes the same
    // immutable documents and never overwrites submitted data.
    for(const c of fixture.cases)postReferenceInvoice(db,AUTH,fixtureCommand(c));
    return json(present(db));
   }
   if(p==='/api/invoice'){
    if(!exactKeys(v,['id','kind','lines','discount','included'])||!allowedId(v.id)||!Array.isArray(v.lines)||v.lines.length<1||v.lines.length>20||v.lines.some(r=>!r||typeof r!=='object'||!exactKeys(r,['item','quantity','unitPrice','warehouse'])))return error('Invalid invoice');
    const exists=db.rows('SELECT 1 FROM p_doc WHERE tenant=? AND id=?',TENANT,v.id).length>0;
    if(count>=maxDocs&&!exists)return error('Preview document limit reached',429);
    const result=postReferenceInvoice(db,AUTH,{...v,date:FIXED_DATE});
    return json({ok:true,result});
   }
   if(p==='/api/payment'){
    if(!exactKeys(v,['id','invoice','amountMinor'])||!allowedId(v.id)||!allowedId(v.invoice)||!Number.isSafeInteger(v.amountMinor))return error('Invalid payment');
    const exists=db.rows('SELECT 1 FROM p_doc WHERE tenant=? AND id=?',TENANT,v.id).length>0;
    if(count>=maxDocs&&!exists)return error('Preview document limit reached',429);
    return json({ok:true,result:postReferenceReceipt(db,AUTH,{...v,date:FIXED_DATE})});
   }
   return missing();
  }catch(e){return error(textError(e),409);}
 }
 async alarm(){const expires=await this.ctx.storage.get('expires');if(expires&&expires>Date.now()){await this.ctx.storage.setAlarm(expires);return;}await this.ctx.storage.deleteAll();}
}
const csp="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
async function asset(env,request,path,cache=false){const url=new URL(request.url);url.pathname=path;url.search='';const res=await env.ASSETS.fetch(new Request(url,{method:'GET'}));return new Response(res.body,{status:res.status,headers:{...Object.fromEntries(res.headers),...headers,...(cache?{'Cache-Control':'public, max-age=300, must-revalidate'}:{}),'Content-Security-Policy':csp}});}
export default {async fetch(request,env){
 if(env.NEXT_TEST_MODE!==MODE)return error('Preview is disabled',503);
 const url=new URL(request.url),path=url.pathname;
 if(path==='/api/version'&&request.method==='GET')return asset(env,request,'/version.json');
 if(request.method==='GET'&&(/^\/assets\/erpnext\/(?:css\/(?:next_login|next_login_transition|sumou_native_desk|next_internal_desk)\.css|js\/(?:next_login|next_login_transition)\.js|images\/next-theme\/[A-Za-z0-9_.-]+\.(?:svg|ttf))$/.test(path)||['/preview.css','/preview.js','/login.js','/transition.js'].includes(path)))return asset(env,request,path,true);
 const id=sessionId(request),actor=id?env.DEMO.getByName(id):null;
 if(path==='/api/session'&&request.method==='POST'){
  if(!originOK(request))return error('Invalid origin',403);
  if(actor&&(await actor.fetch('https://internal/internal/check')).ok)return json({ok:true});
  const gate=await env.GATE.getByName('preview-rate-limit').fetch('https://internal/reserve',{method:'POST'});
  if(!gate.ok)return error('Preview session limit reached; try again later',429);
  const next=token(),res=await env.DEMO.getByName(next).fetch('https://internal/internal/activate',{method:'POST'});
  return res.ok?json({ok:true},200,{'Set-Cookie':sessionCookie(next)}):error('Could not start demo',503);
 }
 if(path==='/api/logout'&&request.method==='POST'){
  if(!originOK(request))return error('Invalid origin',403);
  return json({ok:true},200,{'Set-Cookie':sessionCookie(null)});
 }
 if(path==='/'||path==='/login'||path==='/desk'){
  if(request.method!=='GET')return missing();
  const valid=actor&&(await actor.fetch('https://internal/internal/check')).ok;
  if(path==='/'||path==='/desk'&&!valid||path==='/login'&&valid)return new Response(null,{status:302,headers:{...headers,Location:valid?'/desk':'/login'}});
  return asset(env,request,path==='/login'?'/login.html':'/desk.html');
 }
 if(path.startsWith('/api/')){
  if(request.method==='POST'&&!originOK(request))return error('Invalid origin',403);
  if(!actor)return error('Start a demo session',401);
  if(!['/api/state','/api/invoice','/api/payment','/api/seed'].includes(path)&&!path.startsWith('/api/print/'))return missing();
  return actor.fetch(request);
 }
 return missing();
}};
