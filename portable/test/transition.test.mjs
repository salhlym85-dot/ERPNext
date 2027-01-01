import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';
for(const variant of ['app','preview'])test(variant+' Vertical Cut handles canceled transitions without hiding unrelated errors',()=>{
 const hooks=new Map(),location={origin:'https://next.invalid',href:'https://next.invalid/desk'};vm.runInNewContext(readFileSync(new URL('../'+variant+'/web/transition.js',import.meta.url),'utf8'),{URL,location,window:{navigation:{activation:{from:{url:'https://next.invalid/login'}}}},matchMedia:()=>({matches:false}),addEventListener:(n,f)=>hooks.set(n,f)});
 let caught=0,selected=[],skipped=0;const stages=[0,1,2].map(()=>({catch:f=>{caught++;f({name:'AbortError',message:'Transition aborted'});assert.throws(()=>f(Error('Unrelated application failure')),/Unrelated/);}}));
 const viewTransition={ready:stages[0],updateCallbackDone:stages[1],finished:stages[2],types:{add:t=>selected.push(t)},skipTransition:()=>skipped++};
 hooks.get('pagereveal')({viewTransition});assert.deepEqual(selected,['next-login-cut']);assert.equal(caught,3);
 hooks.get('pageswap')({viewTransition,activation:{from:{url:'https://next.invalid/desk'},entry:{url:'https://next.invalid/api/hr-profile-print'}}});assert.equal(skipped,1);
 let prevented=0;const event=reason=>({reason,preventDefault:()=>prevented++});hooks.get('unhandledrejection')(event({name:'AbortError',message:'Transition was aborted because of invalid state. ViewTransition opt-in disabled'}));assert.equal(prevented,1);hooks.get('unhandledrejection')(event(Error('Unrelated application failure')));assert.equal(prevented,1);
});
