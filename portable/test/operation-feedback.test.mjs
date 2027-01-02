import test from 'node:test';
import assert from 'node:assert/strict';
import {reasons,legacyErrors} from '../app/web/operation-feedback.mjs';
import {translations} from '../app/web/workspace-language.mjs';
import {submissionCoordinator} from '../app/web/submission-state.mjs';

test('workspace rejection reasons have Arabic and English explanations',()=>{
 const catalog={...legacyErrors,...Object.fromEntries(Object.entries(reasons).map(([key,[ar]])=>[key,ar]))};
 for(const [key,text] of Object.entries(catalog)){
  assert.match(text,/[\u0600-\u06ff]/,key);
  assert.ok(translations[text],key);
 }
});
test('equipment errors point to the field that needs attention',()=>{
 for(const [reason,field] of [
  ['Rented equipment requires a supplier and cannot be an owned asset','ownership'],
  ['Equipment source document is not a purchase from this supplier','sourceDocument'],
  ['Supplier rental period excludes an active customer contract','sourceFrom'],
  ['Duplicate equipment plate','plate']
 ])assert.equal(reasons[reason][2],field);
});
test('only a confirmed rejection unlocks a new equipment submission',async()=>{
 for(const definitive of [true,false]){
  const storage={getItem:()=>null,setItem(){},removeItem(){}};
  const post=async()=>{throw Object.assign(Error('test'),{definitive});};
  const coordinator=submissionCoordinator({storage,post,login:'test',tenant:'test',refresh:async()=>{}});
  const result=await coordinator.submit('rental-identity',{requestId:'example'});
  assert.equal(result.status,definitive?'rejected':'uncertain');
  assert.equal(!!coordinator.pending,!definitive);
 }
});
