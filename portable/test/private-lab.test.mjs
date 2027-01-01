import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,workspaceState,saveParty} from '../app/workspace.mjs';
import {seedPrivateLab,privateLabAssetStartMonth} from '../app/private-lab.mjs';
const actor={tenant:'WS-12345678-1234-1234-1234-123456789abc',login:'lab-test',role:'owner',privateLab:true,entitlement:{managed:false,status:'PrivateLab',canWrite:true}};
test('private synthetic lab seeds through real engines atomically, balances and preserves subsequent edits',()=>{
 const db=nodeStore();initializeWorkspace(db);
 assert.throws(()=>seedPrivateLab(db,{...actor,privateLab:false}),/Permission denied/);
 assert.equal(seedPrivateLab(db,actor).seeded,true);
 const s=workspaceState(db,actor);assert.match(s.company.name,/تجريبية/);assert.ok(s.documents.length>=9);assert.ok(s.commercial.length>=3);assert.equal(s.ledger.reduce((v,r)=>v+r.debit-r.credit,0),0);
 for(const table of ['h_employee','h_payroll_run','a_asset','w_trade','ps_sale','w_meta','z_note','r_contract','m_order','m_completion','x_project','b_statement','h_claim','h_leave_request'])assert.ok(db.rows('SELECT COUNT(*) n FROM '+table+' WHERE tenant=?',actor.tenant)[0].n>0,table);
 const count=s.documents.length;
 saveParty(db,actor,{code:'EXTRA-TEST',kind:'Customer',name:'Additional lab record',vat:'',city:''});
 assert.equal(seedPrivateLab(db,actor).seeded,false);
 const after=workspaceState(db,actor);assert.equal(after.documents.length,count);assert.ok(after.parties.some(p=>p.code==='EXTRA-TEST'));
});

test('lab asset depreciation starts on or after purchase throughout the month and year boundary',()=>{assert.equal(privateLabAssetStartMonth('2027-01-01'),'2027-01');assert.equal(privateLabAssetStartMonth('2027-01-02'),'2027-02');assert.equal(privateLabAssetStartMonth('2027-12-31'),'2028-01');});
