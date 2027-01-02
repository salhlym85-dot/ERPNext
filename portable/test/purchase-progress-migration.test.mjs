import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace} from '../app/workspace.mjs';
test('known original service progress trigger upgrades transactionally without weakening source kind guard',()=>{
 const db=nodeStore();try{
  initializeWorkspace(db);const upgraded=db.rows("SELECT sql FROM sqlite_master WHERE name='w_service_progress_insert'")[0].sql;
  assert.match(upgraded,/Purchase Invoice/);
  // Reconstruct the two actually installed versions, not a hybrid trigger that was never shipped.
  const previous=upgraded.replace("((SELECT COALESCE(SUM(json_extract(l.value,'$.netMinor')),0) FROM json_each(NEW.result,'$.lines') l)+(SELECT COALESCE(SUM(json_extract(ch.value,'$.netMinor')),0) FROM json_each(NEW.result,'$.charges') ch)) IS NOT json_extract(NEW.result,'$.netMinor') OR COALESCE(json_array_length(NEW.result,'$.lines'),0)+COALESCE(json_array_length(NEW.result,'$.charges'),0)>100","(SELECT COALESCE(SUM(json_extract(l.value,'$.netMinor')),0) FROM json_each(NEW.result,'$.lines') l) IS NOT json_extract(NEW.result,'$.netMinor')");
  const old=previous.replace("((d.kind='Sales Invoice' AND t.kind='Sales Order') OR (d.kind='Purchase Invoice' AND t.kind='Purchase Order')) AND d.date=NEW.date AND t.date<=NEW.date","d.kind='Sales Invoice' AND d.date=NEW.date AND t.kind='Sales Order' AND t.date<=NEW.date");assert.notEqual(previous,upgraded);assert.notEqual(old,previous);
  for(const installed of [old,previous]){db.run('DROP TRIGGER w_service_progress_insert');db.run(installed);initializeWorkspace(db);assert.equal(db.rows("SELECT sql FROM sqlite_master WHERE name='w_service_progress_insert'")[0].sql,upgraded);initializeWorkspace(db);}
  // Unknown triggers are not silently replaced, keeping source-kind integrity.
  const unknown=upgraded.replace("t.date<=NEW.date","t.date<NEW.date");db.run('DROP TRIGGER w_service_progress_insert');db.run(unknown);
  assert.throws(()=>initializeWorkspace(db),/Unknown service progress trigger/);assert.equal(db.rows("SELECT sql FROM sqlite_master WHERE name='w_service_progress_insert'")[0].sql,unknown);
 }finally{db.close();}
});
