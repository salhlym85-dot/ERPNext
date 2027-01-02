import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
const shim=new URL('./worker-shim.mjs',import.meta.url).href;
const fixture=new URL('../test/native-multiline-posted-reference.json',import.meta.url).href;
// The legacy synthetic preview class is imported by the operational Worker.
// Its fixture is not used by the Node server; adapt only this exact JSON import.
registerHooks({
 resolve(specifier,context,nextResolve){if(specifier==='cloudflare:workers')return {url:shim,shortCircuit:true};return nextResolve(specifier,context);},
 load(url,context,nextLoad){if(url===fixture)return {format:'module',source:'export default JSON.parse('+JSON.stringify(readFileSync(new URL(url),'utf8'))+');',shortCircuit:true};return nextLoad(url,context);}
});
export const worker=await import('../app/worker.mjs');
