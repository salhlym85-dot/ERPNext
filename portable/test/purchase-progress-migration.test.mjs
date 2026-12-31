import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace} from '../app/workspace.mjs';
test('known original service progress trigger upgrades transactionally without weakening source kind guard',()=>{
 const db=nodeStore();try{
  initializeWorkspace(db);const upgraded=db.rows("SELECT sql FROM sqlite_master WHERE name='w_service_progress_insert'")[0].sql;
  assert.match(upgraded,/Purchase Invoice/);
  const old=upgraded.replace("((d.kind='Sales Invoice' AND t.kind='Sales Order') OR (d.kind='Purchase Invoice' AND t.kind='Purchase Order')) AND d.date=NEW.date AND t.date<=NEW.date","d.kind='Sales Invoice' AND d.date=NEW.date AND t.kind='Sales Order' AND t.date<=NEW.date");assert.notEqual(old,upgraded);
  db.run('DROP TRIGGER w_service_progress_insert');db.run(old);
  initializeWorkspace(db);assert.equal(db.rows("SELECT sql FROM sqlite_master WHERE name='w_service_progress_insert'")[0].sql,upgraded);initializeWorkspace(db);
 }finally{db.close();}
});
