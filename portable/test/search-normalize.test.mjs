import test from 'node:test';import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';import {normalizeSearch,sqlSearchKey,sqlUnsupportedSearch} from '../app/search-normalize.mjs';
test('SQL supported alphabet has exact NFKD parity; all other Unicode takes conservative fallback',()=>{
 const db=nodeStore();try{
  const chars=[...Array.from({length:95},(_,i)=>String.fromCodePoint(32+i)),...Array.from({length:0x64a-0x621+1},(_,i)=>String.fromCodePoint(0x621+i)),...Array.from({length:21},(_,i)=>String.fromCodePoint(0x64b+i)),'ٰ',...Array.from({length:10},(_,i)=>String.fromCodePoint(0x660+i))];
  const sql=`SELECT ${sqlSearchKey('v')} k,${sqlUnsupportedSearch('v')} unsafe FROM (SELECT ? v)`;
  for(const ch of chars){const raw='x'+ch+'y',r=db.rows(sql,raw)[0];assert.equal(r.unsafe,0,ch);assert.equal(r.k,normalizeSearch(raw),ch);}
  for(const raw of ['Élodie','ＡＢＣ','ﷲ','شركة تجارية','中文','👩‍💻','ٱسم'])assert.equal(db.rows(sql,raw)[0].unsafe,1,raw);
 }finally{db.close();}
});
