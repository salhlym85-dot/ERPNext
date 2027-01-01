import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {nodeStore} from '../src/node-store.mjs';
import {initializePosting,postReferenceInvoice,invoiceOutstanding,referenceReturnBalance} from '../src/reference-posting.mjs';
const frozen=JSON.parse(readFileSync(new URL('./legacy-posting-v1-fixture.json',import.meta.url)));
const auth={tenant:'migration-test',capabilities:['invoice:post','payment:post','return:post','invoice:read'],currency:'SAR',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500,accounts:{receivable:'AR',payable:'AP',cash:'Cash',revenue:'Revenue',expense:'COGS',outputTax:'Output VAT',inputTax:'Input VAT',inventory:'Inventory'},items:{SERVICE:{wholeUnit:true,stock:false},STOCK:{wholeUnit:true,stock:true,warehouse:'W'}}};
const buy={id:'buy',kind:'Purchase Invoice',item:'STOCK',quantity:'10',unitPrice:'50',date:'2026-12-31',discount:'0'};
const fifoAuth={...auth,items:{STOCK:{...auth.items.STOCK,valuationMethod:'FIFO'}}};
const seal=db=>db.rows("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='p_doc_seal'")[0].sql;
const marker=db=>db.rows("SELECT name FROM sqlite_master WHERE type='table' AND name='p_schema_version'").length;
const v1seal=frozen.ddl.find(x=>x.name==='p_doc_seal').sql;
const v0seal=v1seal.replace(/ OR \(SELECT COUNT\(\*\) FROM p_fifo WHERE tenant=OLD\.tenant AND id=OLD\.id\)<>CASE WHEN json_type\(OLD\.result,'\$\.stock\.fifo'\)='object' THEN 1 ELSE 0 END/,'');
assert.notEqual(v0seal,v1seal);
function legacy(db,data='normal',version=1){
 for(const d of frozen.ddl.filter(x=>x.type!=='trigger'&&(version||x.name!=='p_schema_version')))db.run(d.sql);
 for(const [table,rows] of Object.entries(data?frozen[data]:{}))for(const row of rows){const cols=Object.keys(row);db.run(`INSERT INTO ${table}(${cols.join(',')}) VALUES(${cols.map(()=>'?').join(',')})`,...cols.map(k=>row[k]));}
 if(version)db.run('INSERT INTO p_schema_version VALUES(1,1)');
 for(const d of frozen.ddl.filter(x=>x.type==='trigger'))db.run(!version&&d.name==='p_doc_seal'?v0seal:d.sql);
}
const snapshot=db=>Object.fromEntries(['p_doc','p_gl','p_ple','p_stock','p_return','p_fifo'].map(t=>[t,db.rows(`SELECT * FROM ${t} ORDER BY tenant,id`)]));
function legacyRows(db){const rows=snapshot(db);for(const t of ['p_stock','p_fifo'])for(const row of rows[t]){assert.equal(row.line_idx,0);delete row.line_idx;}return rows;}

test('migrate previously unversioned posting database without changing original invoice, note, receipt or ledger',()=>{
 const dir=mkdtempSync(join(tmpdir(),'next-posting-migration-'));const path=join(dir,'posting.sqlite');let db=nodeStore(path);
 try{legacy(db,'normal',0);const prior=snapshot(db);assert.equal(seal(db),v0seal);db.run('DROP TABLE p_fifo');db.close();db=nodeStore(path);
 assert.equal(initializePosting(db),15);assert.deepEqual(legacyRows(db),prior);assert.equal(invoiceOutstanding(db,auth,'svc'),85000);assert.equal(invoiceOutstanding(db,auth,'sale'),34500);assert.equal(referenceReturnBalance(db,auth,'note'),-11500);assert.notEqual(seal(db),v0seal);assert.match(seal(db),/FROM p_fifo/);
 assert.equal(initializePosting(db),15);assert.deepEqual(legacyRows(db),prior);db.close();db=nodeStore(path);assert.equal(initializePosting(db),15);assert.deepEqual(legacyRows(db),prior);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});
test('actual v1 FIFO database migrates unchanged and enforces per-line FIFO evidence',()=>{
 const db=nodeStore();legacy(db,'fifo',1);const prior=snapshot(db);assert.equal(initializePosting(db),15);assert.deepEqual(legacyRows(db),prior);
 const cmd={...buy,id:'new-buy'};
 const wrapper={...db,run(sql,...args){if(sql.startsWith('INSERT INTO p_fifo'))return;return db.run(sql,...args);}};
 assert.throws(()=>postReferenceInvoice(wrapper,fifoAuth,cmd),/Invalid journal seal/);
 assert.deepEqual(legacyRows(db),prior);
 assert.equal(postReferenceInvoice(db,fifoAuth,cmd).stock.balanceValueMinor,100000);db.close();
});
test('legacy inconsistent ledger causes rollback before schema migration marker or seal changes',()=>{
 const db=nodeStore();legacy(db,'normal',0);db.run('DROP TRIGGER p_gl_update');db.run("UPDATE p_gl SET account='Tampered' WHERE tenant=? AND id='svc' AND idx=0",auth.tenant);const bad=snapshot(db);
 assert.throws(()=>initializePosting(db),/migration integrity check/);assert.equal(marker(db),0);assert.equal(seal(db),v0seal);assert.deepEqual(snapshot(db),bad);assert.equal(db.rows("SELECT name FROM sqlite_master WHERE type='trigger' AND name='p_gl_update'").length,0);db.close();
});
test('legacy missing FIFO evidence fails closed, does not invent historic queue',()=>{
 const db=nodeStore();legacy(db,'fifo',0);db.run('DROP TABLE p_fifo');assert.throws(()=>initializePosting(db),/migration integrity check/);assert.equal(marker(db),0);assert.equal(seal(db),v0seal);assert.equal(db.rows("SELECT name FROM sqlite_master WHERE type='table' AND name='p_fifo'").length,0);assert.equal(db.rows('SELECT COUNT(*) n FROM p_doc')[0].n,1);db.close();
});
test('future version or changed current seal is rejected, without rewriting the schema',()=>{
 const db=nodeStore();initializePosting(db);const current=seal(db);db.run('UPDATE p_schema_version SET version=99 WHERE slot=1');assert.throws(()=>initializePosting(db),/Unsupported/);assert.equal(seal(db),current);assert.equal(db.rows('SELECT version FROM p_schema_version')[0].version,99);db.run('UPDATE p_schema_version SET version=11 WHERE slot=1');db.run('DROP TRIGGER p_doc_seal');db.run(v1seal);assert.throws(()=>initializePosting(db),/seal definition mismatch/);assert.equal(seal(db),v1seal);db.close();
});
test('v1 migration failure rolls back entire replacement and version marker',()=>{
 const db=nodeStore();legacy(db,'fifo',1);const before=snapshot(db);
 const broken={...db,run(sql,...args){if(sql.startsWith('ALTER TABLE p_fifo_v2'))throw Error('forced schema failure');return db.run(sql,...args);}};
 assert.throws(()=>initializePosting(broken),/forced schema failure/);assert.equal(db.rows('SELECT version FROM p_schema_version')[0].version,1);assert.equal(seal(db),v1seal);assert.deepEqual(snapshot(db),before);
 assert.equal(initializePosting(db),15);assert.deepEqual(legacyRows(db),before);db.close();
});

const frozenV2=JSON.parse(readFileSync(new URL('./legacy-posting-v2-fixture.json',import.meta.url)));
function actualV2(db){
 for(const d of frozenV2.ddl.filter(x=>x.type!=='trigger'))db.run(d.sql);
 for(const [table,rows] of Object.entries(frozenV2.rows))for(const row of rows){
  const cols=Object.keys(row);db.run(`INSERT INTO ${table}(${cols.join(',')}) VALUES(${cols.map(()=>'?').join(',')})`,...cols.map(k=>row[k]));
 }
 db.run('INSERT INTO p_schema_version VALUES(1,2)');
 for(const d of frozenV2.ddl.filter(x=>x.type==='trigger'))db.run(d.sql);
}
test('real v2 schema, legacy note and multi-line stock/evidence migrate byte-for-byte',()=>{
 const dir=mkdtempSync(join(tmpdir(),'next-posting-v2-'));const path=join(dir,'posting.sqlite');let db=nodeStore(path);
 try{
  actualV2(db);const before=snapshot(db),oldSeal=seal(db);
  assert.equal(initializePosting(db),15);assert.notEqual(seal(db),oldSeal);assert.deepEqual(snapshot(db),before);
  assert.equal(db.rows('SELECT COUNT(*) n FROM p_return_line')[0].n,0);
  assert.equal(referenceReturnBalance(db,auth,'note'),-11500);
  db.close();db=nodeStore(path);assert.equal(initializePosting(db),15);assert.deepEqual(snapshot(db),before);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});
test('v2 return copy failure reverts schema, original data and version',()=>{
 const db=nodeStore();actualV2(db);const before=snapshot(db),oldSeal=seal(db);
 const interrupted={...db,run(sql,...args){if(sql.startsWith('ALTER TABLE p_return_v3'))throw Error('forced return migration failure');return db.run(sql,...args);}};
 assert.throws(()=>initializePosting(interrupted),/forced return migration failure/);
 assert.equal(seal(db),oldSeal);assert.equal(db.rows('SELECT version FROM p_schema_version')[0].version,2);
 assert.deepEqual(snapshot(db),before);assert.equal(db.rows("SELECT name FROM sqlite_master WHERE type='table' AND name='p_return_line'").length,0);
 assert.equal(initializePosting(db),15);assert.deepEqual(snapshot(db),before);db.close();
});
test('v2 tampered return header rejected before schema update',()=>{
 const db=nodeStore();actualV2(db);const oldSeal=seal(db);
 db.run('DROP TRIGGER p_return_update');db.run("UPDATE p_return SET total=1 WHERE tenant=? AND id='note'",auth.tenant);
 const before=snapshot(db);assert.throws(()=>initializePosting(db),/migration integrity check/);
 assert.equal(seal(db),oldSeal);assert.equal(db.rows('SELECT version FROM p_schema_version')[0].version,2);assert.deepEqual(snapshot(db),before);db.close();
});

const frozenV3=JSON.parse(readFileSync(new URL('./legacy-posting-v3-fixture.json',import.meta.url)));
function actualV3(db){
 for(const d of frozenV3.ddl.filter(x=>x.type!=='trigger'))db.run(d.sql);
 for(const [table,rows] of Object.entries(frozenV3.rows))for(const row of rows){const cols=Object.keys(row);db.run('INSERT INTO '+table+'('+cols.join(',')+') VALUES('+cols.map(()=>'?').join(',')+')',...cols.map(k=>row[k]));}
 db.run('INSERT INTO p_schema_version VALUES(1,3)');
 for(const d of frozenV3.ddl.filter(x=>x.type==='trigger'))db.run(d.sql);
}
test('frozen v3 invoice/return rows migrate byte-for-byte to stock-entry seal',()=>{
 const db=nodeStore();actualV3(db);const before={...snapshot(db),p_return_line:db.rows('SELECT * FROM p_return_line')},old=seal(db);
 assert.equal(initializePosting(db),15);assert.notEqual(seal(db),old);assert.deepEqual({...snapshot(db),p_return_line:db.rows('SELECT * FROM p_return_line')},before);
 assert.equal(initializePosting(db),15);db.close();
});
test('v3 tampered posting explicitly rejected and original schema stays intact',()=>{
 const db=nodeStore();actualV3(db);const old=seal(db);db.run('DROP TRIGGER p_gl_update');db.run("UPDATE p_gl SET account='Tamper' WHERE id='sell' AND idx=0");
 const before=snapshot(db);assert.throws(()=>initializePosting(db),/migration integrity check/);assert.equal(seal(db),old);assert.equal(db.rows('SELECT version FROM p_schema_version')[0].version,3);assert.deepEqual(snapshot(db),before);db.close();
});

const frozenV4=JSON.parse(readFileSync(new URL('./legacy-posting-v4-fixture.json',import.meta.url)));
function actualV4(db){
 for(const d of frozenV4.ddl.filter(x=>x.type!=='trigger'))db.run(d.sql);
 for(const [table,rows] of Object.entries(frozenV4.rows))for(const row of rows){const cols=Object.keys(row);db.run('INSERT INTO '+table+'('+cols.join(',')+') VALUES('+cols.map(()=>'?').join(',')+')',...cols.map(k=>row[k]));}
 db.run('INSERT INTO p_schema_version VALUES(1,4)');
 for(const d of frozenV4.ddl.filter(x=>x.type==='trigger'))db.run(d.sql);
}
test('frozen v4 material receipt, issue and sale rows remain byte-for-byte during transfer seal migration',()=>{
 const db=nodeStore();actualV4(db);const before={...snapshot(db),p_return_line:db.rows('SELECT * FROM p_return_line')},old=seal(db);
 assert.equal(initializePosting(db),15);assert.notEqual(seal(db),old);assert.deepEqual({...snapshot(db),p_return_line:db.rows('SELECT * FROM p_return_line')},before);
 assert.equal(initializePosting(db),15);db.close();
});
test('v4 altered stock evidence aborts transfer migration with unchanged rows and version',()=>{
 const db=nodeStore();actualV4(db);const old=seal(db);db.run('DROP TRIGGER p_stock_update');db.run("UPDATE p_stock SET value_diff=value_diff+1 WHERE id='receive' AND line_idx=0");const before=snapshot(db);
 assert.throws(()=>initializePosting(db),/migration integrity check/);assert.equal(seal(db),old);assert.equal(db.rows('SELECT version FROM p_schema_version')[0].version,4);assert.deepEqual(snapshot(db),before);db.close();
});

const frozenV5=JSON.parse(readFileSync(new URL('./legacy-posting-v5-fixture.json',import.meta.url)));
function actualV5(db){
 for(const d of frozenV5.ddl.filter(x=>x.type!=='trigger'))db.run(d.sql);
 for(const [table,rows] of Object.entries(frozenV5.rows))for(const row of rows){const cols=Object.keys(row);db.run(`INSERT INTO ${table}(${cols.join(',')}) VALUES(${cols.map(()=>'?').join(',')})`,...cols.map(k=>row[k]));}
 db.run('INSERT INTO p_schema_version VALUES(1,5)');
 for(const d of frozenV5.ddl.filter(x=>x.type==='trigger'))db.run(d.sql);
}
test('actual v5 transfer and FIFO history migrate byte-for-byte',()=>{
 const db=nodeStore();try{actualV5(db);const before=snapshot(db),old=seal(db);assert.equal(initializePosting(db),15);assert.notEqual(seal(db),old);assert.deepEqual(snapshot(db),before);assert.equal(initializePosting(db),15);}finally{db.close();}
});
test('tampered v5 transfer evidence blocks migration without changing history or version',()=>{
 const db=nodeStore();try{actualV5(db);db.run('DROP TRIGGER p_stock_update');db.run("UPDATE p_stock SET value_diff=value_diff+1 WHERE id='move' AND line_idx=1");const before=snapshot(db),old=seal(db);assert.throws(()=>initializePosting(db),/migration integrity check/);assert.equal(seal(db),old);assert.equal(db.rows('SELECT version FROM p_schema_version')[0].version,5);assert.deepEqual(snapshot(db),before);}finally{db.close();}
});

const frozenV6=JSON.parse(readFileSync(new URL('./legacy-posting-v6-fixture.json',import.meta.url)));
function actualV6(db){
 for(const d of frozenV6.ddl.filter(x=>x.type!=='trigger'))db.run(d.sql);
 for(const [table,rows] of Object.entries(frozenV6.rows))for(const row of rows){const cols=Object.keys(row);db.run(`INSERT INTO ${table}(${cols.join(',')}) VALUES(${cols.map(()=>'?').join(',')})`,...cols.map(k=>row[k]));}
 db.run('INSERT INTO p_schema_version VALUES(1,6)');
 for(const d of frozenV6.ddl.filter(x=>x.type==='trigger'))db.run(d.sql);
}
test('actual v6 separate delivery, receipt and billing history migrates unchanged',()=>{
 const db=nodeStore();try{actualV6(db);const before=snapshot(db),old=seal(db);assert.equal(initializePosting(db),15);assert.notEqual(seal(db),old);assert.deepEqual(snapshot(db),before);assert.equal(initializePosting(db),15);}finally{db.close();}
});
test('v6 tampered financial billing row blocks migration without overwriting history',()=>{
 const db=nodeStore();try{actualV6(db);db.run('DROP TRIGGER p_gl_update');db.run("UPDATE p_gl SET debit=debit+1 WHERE id='si' AND idx=0");const before=snapshot(db),old=seal(db);assert.throws(()=>initializePosting(db),/migration integrity check/);assert.equal(seal(db),old);assert.equal(db.rows('SELECT version FROM p_schema_version')[0].version,6);assert.deepEqual(snapshot(db),before);}finally{db.close();}
});

const frozenV7=JSON.parse(readFileSync(new URL('./legacy-posting-v7-fixture.json',import.meta.url)));
function actualV7(db){
 for(const d of frozenV7.ddl.filter(x=>x.type!=='trigger'))db.run(d.sql);
 for(const [table,rows] of Object.entries(frozenV7.rows))for(const row of rows){const cols=Object.keys(row);db.run(`INSERT INTO ${table}(${cols.join(',')}) VALUES(${cols.map(()=>'?').join(',')})`,...cols.map(k=>row[k]));}
 db.run('INSERT INTO p_schema_version VALUES(1,7)');
 for(const d of frozenV7.ddl.filter(x=>x.type==='trigger'))db.run(d.sql);
}
test('actual v7 physical, billed, cancelled and replacement documents migrate without rewriting any row',()=>{
 const db=nodeStore();try{actualV7(db);const before=snapshot(db),notes=db.rows('SELECT * FROM p_return_line'),old=seal(db);assert.equal(initializePosting(db),15);assert.notEqual(seal(db),old);assert.deepEqual(snapshot(db),before);assert.deepEqual(db.rows('SELECT * FROM p_return_line'),notes);assert.equal(initializePosting(db),15);}finally{db.close();}
});
test('v7 altered financial cancellation evidence blocks migration with original seal and marker',()=>{
 const db=nodeStore();try{actualV7(db);db.run('DROP TRIGGER p_ple_update');db.run("UPDATE p_ple SET amount=amount+1 WHERE id='credit'");const before=snapshot(db),old=seal(db);assert.throws(()=>initializePosting(db),/migration integrity check/);assert.equal(seal(db),old);assert.equal(db.rows('SELECT version FROM p_schema_version')[0].version,7);assert.deepEqual(snapshot(db),before);}finally{db.close();}
});

const frozenV8=JSON.parse(readFileSync(new URL('./legacy-posting-v8-fixture.json',import.meta.url)));
function actualV8(db){
 for(const d of frozenV8.ddl.filter(x=>x.type!=='trigger'))db.run(d.sql);
 for(const [table,rows] of Object.entries(frozenV8.rows))for(const row of rows){const cols=Object.keys(row);db.run(`INSERT INTO ${table}(${cols.join(',')}) VALUES(${cols.map(()=>'?').join(',')})`,...cols.map(k=>row[k]));}
 db.run('INSERT INTO p_schema_version VALUES(1,8)');
 for(const d of frozenV8.ddl.filter(x=>x.type==='trigger'))db.run(d.sql);
}
test('actual v8 physical and financial return evidence migrates byte-for-byte',()=>{
 const db=nodeStore();try{actualV8(db);const before=snapshot(db),notes=db.rows('SELECT * FROM p_return_line'),old=seal(db);assert.equal(initializePosting(db),15);assert.notEqual(seal(db),old);assert.deepEqual(snapshot(db),before);assert.deepEqual(db.rows('SELECT * FROM p_return_line'),notes);assert.equal(initializePosting(db),15);}finally{db.close();}
});
test('v8 tampered physical return journal rejects migration and preserves previous seal',()=>{
 const db=nodeStore();try{actualV8(db);db.run('DROP TRIGGER p_gl_update');db.run("UPDATE p_gl SET debit=debit+1 WHERE id='dr' AND idx=0");const before=snapshot(db),old=seal(db);assert.throws(()=>initializePosting(db),/migration integrity check/);assert.equal(seal(db),old);assert.equal(db.rows('SELECT version FROM p_schema_version')[0].version,8);assert.deepEqual(snapshot(db),before);}finally{db.close();}
});

const frozenV9=JSON.parse(readFileSync(new URL('./legacy-posting-v9-fixture.json',import.meta.url)));
function actualV9(db){
 for(const d of frozenV9.ddl.filter(x=>x.type!=='trigger'))db.run(d.sql);
 for(const [table,rows] of Object.entries(frozenV9.rows))for(const row of rows){const cols=Object.keys(row);db.run(`INSERT INTO ${table}(${cols.join(',')}) VALUES(${cols.map(()=>'?').join(',')})`,...cols.map(k=>row[k]));}
 db.run('INSERT INTO p_schema_version VALUES(1,9)');
 for(const d of frozenV9.ddl.filter(x=>x.type==='trigger'))db.run(d.sql);
}
test('actual v9 receipt allocations and noncash settlement migrate without rewriting financial evidence',()=>{
 const db=nodeStore();try{actualV9(db);const before=snapshot(db),notes=db.rows('SELECT * FROM p_return_line'),old=seal(db);assert.equal(initializePosting(db),15);assert.notEqual(seal(db),old);assert.deepEqual(snapshot(db),before);assert.deepEqual(db.rows('SELECT * FROM p_return_line'),notes);assert.equal(initializePosting(db),15);}finally{db.close();}
});
test('altered v9 credit allocation fails the migration and preserves historical seal',()=>{
 const db=nodeStore();try{actualV9(db);db.run('DROP TRIGGER p_ple_update');db.run("UPDATE p_ple SET amount=amount+1 WHERE id='settle' AND invoice='si'");const before=snapshot(db),old=seal(db);assert.throws(()=>initializePosting(db),/migration integrity check/);assert.equal(seal(db),old);assert.equal(db.rows('SELECT version FROM p_schema_version')[0].version,9);assert.deepEqual(snapshot(db),before);}finally{db.close();}
});

const frozenV10=JSON.parse(readFileSync(new URL('./legacy-posting-v10-fixture.json',import.meta.url)));
function actualV10(db){
 for(const d of frozenV10.ddl.filter(x=>x.type!=='trigger'))db.run(d.sql);
 for(const [table,rows] of Object.entries(frozenV10.rows))for(const row of rows){const cols=Object.keys(row);db.run(`INSERT INTO ${table}(${cols.join(',')}) VALUES(${cols.map(()=>'?').join(',')})`,...cols.map(k=>row[k]));}
 db.run('INSERT INTO p_schema_version VALUES(1,10)');
 for(const d of frozenV10.ddl.filter(x=>x.type==='trigger'))db.run(d.sql);
}
test('actual v10 credit refunds migrate unchanged to advance-capable posting seal',()=>{
 const db=nodeStore();try{actualV10(db);const before=snapshot(db),notes=db.rows('SELECT * FROM p_return_line'),old=seal(db);assert.equal(initializePosting(db),15);assert.notEqual(seal(db),old);assert.deepEqual(snapshot(db),before);assert.deepEqual(db.rows('SELECT * FROM p_return_line'),notes);assert.equal(initializePosting(db),15);}finally{db.close();}
});
test('altered v10 refund ledger prevents migration',()=>{
 const db=nodeStore();try{actualV10(db);db.run('DROP TRIGGER p_ple_update');db.run("UPDATE p_ple SET amount=amount+1 WHERE id='refund'");const before=snapshot(db),old=seal(db);assert.throws(()=>initializePosting(db),/migration integrity check/);assert.equal(seal(db),old);assert.equal(db.rows('SELECT version FROM p_schema_version')[0].version,10);assert.deepEqual(snapshot(db),before);}finally{db.close();}
});

const frozenV14=JSON.parse(readFileSync(new URL('./legacy-posting-v14-fixture.json',import.meta.url)));
function actualV14(db){for(const d of frozenV14.ddl.filter(x=>x.type==='table'))db.run(d.sql);for(const [t,rows] of Object.entries(frozenV14.rows))for(const r of rows){const cols=Object.keys(r);db.run(`INSERT INTO ${t}(${cols.join(',')}) VALUES(${cols.map(()=>'?').join(',')})`,...cols.map(k=>r[k]));}db.run('INSERT INTO p_schema_version VALUES(1,14)');for(const d of frozenV14.ddl.filter(x=>x.type!=='table'))db.run(d.sql);}
test('actual v14 payments and dependent allocations migrate to v15 byte-for-byte and reopen',()=>{const db=nodeStore();try{actualV14(db);const before=snapshot(db),old=seal(db);assert.equal(initializePosting(db),15);assert.deepEqual(snapshot(db),before);assert.notEqual(seal(db),old);assert.equal(initializePosting(db),15);assert.deepEqual(snapshot(db),before);}finally{db.close();}});
test('v14 corrupted actual PLE fails atomically, and missing v15 unique reversal guard is refused',()=>{const db=nodeStore();try{actualV14(db);db.run('DROP TRIGGER p_ple_update');db.run("UPDATE p_ple SET amount=amount+1 WHERE id='receipt'");const old=seal(db),before=snapshot(db);assert.throws(()=>initializePosting(db),/migration integrity check/);assert.equal(seal(db),old);assert.deepEqual(snapshot(db),before);assert.equal(db.rows('SELECT version FROM p_schema_version')[0].version,14);}finally{db.close();}const good=nodeStore();try{actualV14(good);initializePosting(good);good.run('DROP INDEX p_payment_reversal_original');assert.throws(()=>initializePosting(good),/guard mismatch/);}finally{good.close();}});
