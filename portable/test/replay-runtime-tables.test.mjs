import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace} from '../app/workspace.mjs';
import {pendingReplay,discardReplay} from '../app/archive-stream-stage.mjs';
test('discarding an interrupted restore keeps the tables of the hosting runtime',()=>{const db=nodeStore();try{
 initializeWorkspace(db);db.run('CREATE TABLE _next_runtime_alarm(id INTEGER PRIMARY KEY CHECK(id=1),due INTEGER NOT NULL) STRICT');db.run('INSERT INTO _next_runtime_alarm VALUES(1,5)');
 assert.equal(pendingReplay(db),null);db.run('INSERT INTO w_stream_replay VALUES(1,?,?)','WS-1','job');
 assert.equal(discardReplay(db,initializeWorkspace),true);assert.equal(db.rows('SELECT due FROM _next_runtime_alarm')[0].due,5);assert.equal(pendingReplay(db),null);
}finally{db.close();}});
