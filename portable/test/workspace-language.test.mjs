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
