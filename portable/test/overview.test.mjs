import test from 'node:test';
import assert from 'node:assert/strict';
import {overview,tradeStatus,modules} from '../app/web/overview.mjs';
const state={documents:[],commercial:[],items:[],warehouses:[],stocks:[],parties:[],ledger:[],company:{name:'A',open_from:'2027-01-01',open_to:'2027-12-31',tax_bps:1500}};
const values=(k,s)=>overview(k,{...state,...s},n=>n).map(([_,v])=>v);
test('all twenty-one modules have four compact indicators, even in a new workspace',()=>{
 assert.equal(new Set(modules.map(m=>m[0])).size,21);
 for(const [k] of modules)assert.equal(values(k).length,4);assert.deepEqual(values('documents',{documentRegister:{count:12,available:['sales','pos'],printableCount:9,fileCount:3}}),[12,2,9,3]);assert.deepEqual(values('projects',{projects:{summary:{open:2,closed:1,budgetMinor:50000,marginMinor:20000}}}),[2,1,50000,20000]);assert.deepEqual(values('assets',{assets:{summary:{active:6,due:2,disposed:1,bookMinor:50000}}}),[6,2,1,50000]);
});
test('sales figures separate invoice gross, return magnitude and remaining balance',()=>{
 const documents=[{kind:'Sales Invoice',calculation:{totalMinor:12000},outstanding:1200},
 {kind:'Sales Return',calculation:{totalMinor:-3000}},{kind:'Purchase Invoice',calculation:{totalMinor:50000},outstanding:50000}];
 assert.deepEqual(values('sales',{documents}),[1,12000,3000,1200]);
 assert.deepEqual(values('sales',{documents:documents.slice(2)}),[0,0,0,0]);
});
test('quote conversion counted once and order fulfillment is distinct from direct billing',()=>{
 const commercial=[{kind:'Quotation',linkedOrder:'SO1',calculation:{totalMinor:101}},{kind:'Quotation',calculation:{totalMinor:200}},{kind:'Sales Order',fulfillment:[{event:'Delivery'}],calculation:{totalMinor:101}}];
 assert.deepEqual(values('quotes',{commercial}),[2,301,1,1]);
 assert.deepEqual(values('salesOrders',{commercial}),[1,101,0,1]);
 assert.equal(tradeStatus(commercial[2]),'تنفيذ مرتبط');
});
test('receipts and payments use the cash voucher register, excluding unrelated movements',()=>{
 const documents=[{kind:'Payment Entry',paymentType:'Receive',amountMinor:1000},{kind:'Payment Entry',paymentType:'Pay',amountMinor:110},{kind:'Credit Allocation',amountMinor:500}];
 assert.deepEqual(values('payments',{documents}),[1,1000,1,110]);
 assert.deepEqual(values('accounting',{ledger:[{debit:110,credit:110}]}),[1,110,110,'متوازن']);
});

test('expense indicators use actual recognized expense and separate reimbursement',()=>{assert.deepEqual(values('expenses',{expenses:{summary:{expenseNet:5000,directNet:2000,claimsVisible:true,claimsOutstanding:1500,reimbursements:1500}}}),[5000,2000,1500,1500]);});

test('HR indicators contain only directory counts',()=>assert.deepEqual(values('hr',{hr:{summary:{total:9,active:7,inactive:2,departments:3}}}),[9,7,2,3]));

test('payroll compact indicators come from full filtered register',()=>assert.deepEqual(values('payroll',{payroll:{summary:{runs:2,netMinor:6000,paidMinor:2000,remainingMinor:4000}}}),[2,6000,2000,4000]));
