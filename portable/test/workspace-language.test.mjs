import test from 'node:test';
import assert from 'node:assert/strict';
import {translate,personalLanguageStore,persistLanguage} from '../app/web/workspace-language.mjs';

test('known labels translate exactly, unrelated business values are unchanged',()=>{
 assert.equal(translate('المبيعات','en'),'Sales');
 assert.equal(translate('المبيعات','ar'),'المبيعات');
 assert.equal(translate('شركة تجريبية','en'),'شركة تجريبية');
 assert.equal(translate('المبيعات - شركة تجريبية','en'),'المبيعات - شركة تجريبية');
});
test('local language preference is separated per actor and supports restricted storage',()=>{
 const items=new Map(),storage={getItem:k=>items.get(k),setItem:(k,v)=>items.set(k,v),removeItem:k=>items.delete(k)};
 const a=personalLanguageStore(storage,'tenant-a|staff'),b=personalLanguageStore(storage,'tenant-b|staff');
 assert.equal(a.set('en'),true);assert.equal(a.get(),'en');assert.equal(b.get(),null);
 a.set(null);assert.equal(a.get(),null);
 const restricted=personalLanguageStore({getItem(){throw Error()},setItem(){throw Error()}},'owner');
 assert.equal(restricted.get(),null);assert.equal(restricted.set('en'),false);
});
test('server language update uses personal revision and preserves every other preference',async()=>{
 const original={language:null,density:'compact',pageSize:50,mutedCategories:['messages']};
 const requests=[];const api=async(path,body)=>{requests.push([path,body]);return {user:{revision:4,value:original}};};
 assert.equal(await persistLanguage({api,language:'en',requestId:()=> 'lang-test',canRead:true,canWrite:true}),true);
 assert.deepEqual(requests,[['settings-read',{}],['settings-save',{requestId:'lang-test',scope:'user',expectedRevision:4,value:{...original,language:'en'}}]]);
 assert.equal(original.language,null);
 assert.equal(await persistLanguage({api,language:'en',canRead:true,canWrite:false}),false);
 assert.equal(requests.length,2);
});
test('uncertain server response reads back language and cannot overwrite a new revision',async()=>{
 let n=0;const original={language:null,density:null,pageSize:null,mutedCategories:[]};
 const api=async path=>{n++;if(path==='settings-save')throw Error('response lost');return {user:{revision:n,value:{...original,language:n===3?'en':null}}};};
 assert.equal(await persistLanguage({api,language:'en',requestId:()=> 'lang-readback',canRead:true,canWrite:true}),true);
 assert.equal(n,3);
});

test('explicit UI messages translate their authored labels but preserve raw business values verbatim',async()=>{
 const {uiMessage,uiLabel}=await import('../app/web/workspace-language.mjs');
 assert.equal(translate(uiMessage('المبيعات'),'en'),'Sales');
 assert.equal(translate(uiMessage('{0} · {1}',uiLabel('المبيعات'),'المبيعات'),'en'),'Sales · المبيعات');
 assert.equal(translate(uiMessage('{0} · {1}','شركة تجريبية','المبيعات'),'ar'),'شركة تجريبية · المبيعات');
 assert.equal(translate(uiMessage('فتح {0}','المبيعات'),'en'),'Open المبيعات');
 assert.equal(String(uiMessage('{0} · {1}',uiLabel('المبيعات'),'المبيعات')),'المبيعات · المبيعات');
 assert.equal(translate(uiMessage('سبب المرتجع'),'en'),'Return reason');
 assert.equal(translate(uiMessage('فتح وردية'),'en'),'Open shift');
 assert.equal(translate(uiMessage('طباعة صفحة التوفر'),'en'),'Print availability page');
});

test('all literal authored UI messages have a verified catalog entry with intact parameter slots',async()=>{
 const {uiCatalog}=await import('../app/web/ui-catalog.mjs');
 const {readFile,readdir}=await import('node:fs/promises');
 const source=new URL('../app/web/',import.meta.url);
 const slots=s=>[...s.matchAll(/\{\d+\}/g)].map(x=>x[0]).sort();
 for(const [ar,en] of Object.entries(uiCatalog)){
  assert.deepEqual(slots(ar),slots(en),ar);
  assert.ok(!/<\/?(?:html|body|div|span|header|script|style|svg|table|img|p)\b/i.test(ar),ar);
 }
 const missing=[];
 for(const f of await readdir(source)){
  if(!/\.(?:js|mjs)$/.test(f)||['ui-catalog.mjs','workspace-language.mjs'].includes(f))continue;
  const content=await readFile(new URL(f,source),'utf8');
  for(const m of content.matchAll(/\buiMessage\(\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/g)){
   const quoted=m[1];let ar;
   if(quoted.startsWith('"'))ar=JSON.parse(quoted);else ar=quoted.slice(1,-1).replace(/\\'/g,"'").replace(/\\n/g,'\n').replace(/\\\\/g,'\\');
   if(/[\u0621-\u064a]/.test(ar)&&!Object.hasOwn(uiCatalog,ar))missing.push([f,ar]);
  }
 }
 assert.deepEqual(missing,[]);
});
