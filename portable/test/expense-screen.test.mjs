import test from 'node:test';import assert from 'node:assert/strict';import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,createWorkspaceAccount,hireWorkspaceEmployee,issueWorkspaceExpense,reverseWorkspaceExpense,submitWorkspaceClaim,decideWorkspaceClaim,payWorkspaceClaim,reverseWorkspaceClaimPayment,voidWorkspaceClaim,workspacePrint,postWorkspaceJournal,workspaceExpenseView,workspaceExpenseDetail,addWorkspaceExpenseAttachment,readWorkspaceExpenseAttachment,workspaceExport,restoreWorkspace} from '../app/workspace.mjs';import {expenseCSV,expensePrint} from '../app/expense-print.mjs';
const a={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},b={...a,tenant:'WS-00000002-0000-4000-8000-000000000000'};
function setup(db){initializeWorkspace(db);saveCompany(db,a,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2027-01-01',openTo:'2027-12-31',taxRateBps:1500});for(const [code,name,root] of [['5201','Office','Expense'],['5202','Travel','Expense'],['2204','Employee Reimbursements','Liability']])createWorkspaceAccount(db,a,{code,name,root,control:'ordinary'});return hireWorkspaceEmployee(db,a,{requestId:'hire',number:'EMP1',name:'Synthetic Employee',department:'Operations',designation:'Clerk',joined:'2027-01-01'}).employee;}
test('expense view recognizes expense only once, date-cutoff reversals/claims, partial reimbursement and protected read',()=>{const db=nodeStore();try{const employee=setup(db),v={requestId:'direct',date:'2027-01-02',payee:'=Office',reference:'REF1',memo:'Office',account:'1105',taxTreatment:'gross-no-input-vat',lines:[{account:'5201',amountMinor:2000},{account:'5202',amountMinor:1000}]};const e=issueWorkspaceExpense(db,a,v);reverseWorkspaceExpense(db,a,{requestId:'reverse',original:e.id,date:'2027-02-02',reason:'Correction'});const c=submitWorkspaceClaim(db,a,{requestId:'claim',employee,date:'2027-01-03',payee:'Employee Store',reference:'C1',memo:'Travel',taxTreatment:'gross-no-input-vat',lines:[{account:'5202',amountMinor:5000}]});decideWorkspaceClaim(db,a,{requestId:'approve',claim:c.id,date:'2027-02-01',kind:'Approve',payableAccount:'2204',reason:'Reviewed'});payWorkspaceClaim(db,a,{requestId:'payment',claim:c.id,date:'2027-02-03',account:'1105',amountMinor:2000});
 const get=(tab,from,to,actor=a)=>workspaceExpenseView(db,actor,{tab,from,to}).expenses;const jan=get('direct','2027-01-01','2027-01-31');assert.equal(jan.summary.directNet,3000);assert.equal(jan.rows[0].status,'Posted');assert.equal(jan.summary.claimsApproved,0);assert.equal(jan.summary.pendingClaims,1);const feb=get('claims','2027-02-01','2027-02-28');assert.equal(feb.summary.directNet,-3000);assert.equal(feb.summary.claimsNet,5000);assert.equal(feb.summary.expenseNet,2000);assert.equal(feb.summary.reimbursements,2000);assert.equal(feb.summary.claimsOutstanding,3000);const full=get('claims','2027-01-01','2027-02-28');assert.equal(full.rows[0].status,'PartiallyPaid');assert.equal(full.summary.expenseNet,5000);assert.equal(workspaceExpenseDetail(db,a,{kind:'claim',id:c.id}).remainingMinor,3000);assert.equal(workspaceExpenseDetail(db,a,{kind:'direct',id:e.id}).canReverse,false);assert.match(expenseCSV(jan),/'=Office/);assert.match(expensePrint('A&B',full),/A&amp;B/);assert.throws(()=>get('claims','2027-01-01','2027-02-28',{...a,role:'accountant'}),/Permission denied/);assert.equal(get('direct','2027-01-01','2027-02-28',{...a,role:'accountant'}).summary.claimsVisible,false);assert.throws(()=>workspaceExpenseDetail(db,{...a,role:'sales'},{kind:'direct',id:e.id}),/Permission denied/);
 const archive=workspaceExport(db,a);restoreWorkspace(db,b,archive);assert.deepEqual(get('claims','2027-01-01','2027-02-28',b).summary,full.summary);
 }finally{db.close();}});

test('claim reimbursement corrections preserve historical cutoff, source print and archive v50',()=>{const db=nodeStore();try{const employee=setup(db);const c=submitWorkspaceClaim(db,a,{requestId:'claim1',employee,date:'2027-01-03',payee:'Vendor',reference:'C1',memo:'Travel',taxTreatment:'gross-no-input-vat',lines:[{account:'5202',amountMinor:5000}]});decideWorkspaceClaim(db,a,{requestId:'approve1',claim:c.id,date:'2027-02-01',kind:'Approve',payableAccount:'2204',reason:'Reviewed'});const p=payWorkspaceClaim(db,a,{requestId:'payment1',claim:c.id,date:'2027-02-03',account:'1105',amountMinor:2000});
const input={requestId:'correct1',original:p.id,date:'2027-03-03',reason:'Incorrect account'};assert.throws(()=>reverseWorkspaceClaimPayment(db,{...a,role:'accountant'},input),/Permission denied/);assert.throws(()=>postWorkspaceJournal(db,a,{...input,kind:'Reversal',memo:'Invalid',lines:[],original:p.id}),/original module/);const r=reverseWorkspaceClaimPayment(db,a,input);assert.equal(reverseWorkspaceClaimPayment(db,a,input).id,r.id);assert.throws(()=>reverseWorkspaceClaimPayment(db,a,{...input,requestId:'new'}),/reversed reimbursement/);assert.match(workspacePrint(db,a,r.id),/Reimbursement Reversal/);assert.match(workspacePrint(db,a,r.id),/Incorrect account/);
const view=(actor,to)=>workspaceExpenseView(db,actor,{tab:'claims',from:'2027-01-01',to}).expenses;assert.equal(view(a,'2027-02-28').summary.claimsOutstanding,3000);assert.equal(view(a,'2027-03-31').summary.claimsOutstanding,5000);assert.equal(view(a,'2027-03-31').summary.reimbursements,0);assert.equal(view(a,'2027-03-31').summary.expenseNet,5000);
const archive=workspaceExport(db,a);assert.equal(archive.schemaVersion,50);assert.equal(archive.data.h_claim_payment_reversal.length,1);const bad=structuredClone(archive);bad.data.h_claim_payment_reversal[0].amount++;assert.throws(()=>restoreWorkspace(db,b,bad),/parity/);restoreWorkspace(db,b,archive);assert.deepEqual(view(b,'2027-03-31').summary,view(a,'2027-03-31').summary);assert.equal(workspaceExpenseDetail(db,b,{kind:'claim',id:c.id}).payments[0].reversedBy,r.id);assert.match(workspacePrint(db,b,r.id),/Incorrect account/);
}finally{db.close();}});
test('linked reissue keeps original receipt, single successor and archive chronology',()=>{const db=nodeStore();try{
 const employee=setup(db),v={requestId:'direct1',date:'2027-01-02',payee:'Vendor',reference:'R-1',memo:'Office',account:'1105',taxTreatment:'gross-no-input-vat',lines:[{account:'5201',amountMinor:2000}]};const e=issueWorkspaceExpense(db,a,v);
 assert.throws(()=>issueWorkspaceExpense(db,a,{...v,requestId:'before',corrects:e.id}),/Invalid linked/);
 reverseWorkspaceExpense(db,a,{requestId:'rev1',original:e.id,date:'2027-02-01',reason:'Correction'});
 assert.throws(()=>issueWorkspaceExpense(db,a,{...v,requestId:'backdate',corrects:e.id}),/Invalid linked/);
 assert.throws(()=>issueWorkspaceExpense(db,a,{...v,requestId:'diffref',corrects:e.id,date:'2027-02-02',reference:'R-2'}),/Invalid linked/);
 const newv={...v,requestId:'successor',corrects:e.id,date:'2027-02-02',lines:[{account:'5201',amountMinor:3000}]};const successor=issueWorkspaceExpense(db,a,newv);assert.equal(issueWorkspaceExpense(db,a,newv).id,successor.id);
 assert.throws(()=>issueWorkspaceExpense(db,a,{...newv,requestId:'repeat-new'}),/Invalid linked/);assert.throws(()=>issueWorkspaceExpense(db,a,{...v,requestId:'plain'}),/Duplicate expense/);
 const cv={requestId:'claim1',employee,date:'2027-01-03',payee:'Other Store',reference:'C1',memo:'Travel',taxTreatment:'gross-no-input-vat',lines:[{account:'5202',amountMinor:5000}]};const c=submitWorkspaceClaim(db,a,cv);decideWorkspaceClaim(db,a,{requestId:'reject1',claim:c.id,date:'2027-02-02',kind:'Reject',reason:'Incorrect'});
 const replacement=submitWorkspaceClaim(db,a,{...cv,requestId:'replacement',corrects:c.id,lines:[{account:'5202',amountMinor:4000}]});
 assert.throws(()=>submitWorkspaceClaim(db,a,{...cv,requestId:'duplicate-claim',corrects:c.id}),/Invalid linked/);
 assert.throws(()=>decideWorkspaceClaim(db,a,{requestId:'prior',claim:replacement.id,date:'2027-01-04',kind:'Approve',payableAccount:'2204',reason:'Invalid'}),/Decision date/);
 decideWorkspaceClaim(db,a,{requestId:'approve-new',claim:replacement.id,date:'2027-02-03',kind:'Approve',payableAccount:'2204',reason:'Reviewed'});
 assert.equal(workspaceExpenseDetail(db,a,{kind:'direct',id:e.id}).correctedBy,successor.id);assert.equal(workspaceExpenseDetail(db,a,{kind:'claim',id:c.id}).correctedBy,replacement.id);
 const archive=workspaceExport(db,a);assert.equal(archive.schemaVersion,50);restoreWorkspace(db,b,archive);assert.equal(workspaceExpenseDetail(db,b,{kind:'direct',id:e.id}).correctedBy,successor.id);assert.equal(workspaceExpenseDetail(db,b,{kind:'claim',id:c.id}).correctedBy,replacement.id);
 const summary=workspaceExpenseView(db,b,{tab:'claims',from:'2027-01-01',to:'2027-02-28'}).expenses.summary;assert.equal(summary.expenseNet,7000);assert.equal(summary.claimsOutstanding,4000);
}finally{db.close();}});

import {verifyExpenseArchiveAttachments} from '../app/expense-attachments.mjs';
test('immutable evidence scoped to source, hash verification and authenticated archive restore',async()=>{const db=nodeStore();try{
 const employee=setup(db),v={requestId:'direct1',date:'2027-01-02',payee:'Vendor',reference:'R-1',memo:'Office',account:'1105',taxTreatment:'gross-no-input-vat',lines:[{account:'5201',amountMinor:2000}]},e=issueWorkspaceExpense(db,a,v);
 const c=submitWorkspaceClaim(db,a,{requestId:'claim1',employee,date:'2027-01-03',payee:'Other',reference:'R2',memo:'Travel',taxTreatment:'gross-no-input-vat',lines:[{account:'5202',amountMinor:5000}]});
 const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jL1sAAAAASUVORK5CYII=',input={requestId:'attachment1',kind:'direct',source:e.id,name:'إيصال.png',mime:'image/png',data:png};
 await assert.rejects(addWorkspaceExpenseAttachment(db,a,{...input,data:btoa('bad')}),/signature/);
 await assert.rejects(addWorkspaceExpenseAttachment(db,a,{...input,name:'../test.png'}),/filename/);
 await assert.rejects(addWorkspaceExpenseAttachment(db,a,{...input,data:'A'.repeat(1500000)}),/size/);
 await assert.rejects(addWorkspaceExpenseAttachment(db,{...a,role:'sales'},input),/Permission denied/);
 const r=await addWorkspaceExpenseAttachment(db,a,input);const same=await addWorkspaceExpenseAttachment(db,a,{...input,requestId:'another'});assert.equal(same.row.id,r.row.id);assert.equal(same.replayed,true);assert.equal((await addWorkspaceExpenseAttachment(db,a,input)).replayed,true);
 const privateFile=await addWorkspaceExpenseAttachment(db,a,{...input,requestId:'claim-attachment',kind:'claim',source:c.id});await assert.rejects(readWorkspaceExpenseAttachment(db,{...a,role:'accountant'},privateFile.row.id),/Permission denied/);
 await assert.rejects(readWorkspaceExpenseAttachment(db,b,r.row.id),/Unknown attachment/);const bytes=await readWorkspaceExpenseAttachment(db,a,r.row.id);assert.equal(Buffer.from(bytes.bytes).toString('base64'),png);
 assert.equal(workspaceExpenseDetail(db,a,{kind:'direct',id:e.id}).attachments[0].sha256,bytes.sha256);assert.throws(()=>db.run('DELETE FROM e_attachment WHERE tenant=?',a.tenant),/Immutable attachment/);
 const archive=workspaceExport(db,a);assert.equal(archive.schemaVersion,51);assert.throws(()=>restoreWorkspace(db,b,archive),/unverified attachment/);
 const corrupt=structuredClone(archive);corrupt.data.e_attachment[0].sha256='0'.repeat(64);await assert.rejects(verifyExpenseArchiveAttachments(corrupt),/integrity/);
 await verifyExpenseArchiveAttachments(archive);restoreWorkspace(db,b,archive);assert.equal(Buffer.from((await readWorkspaceExpenseAttachment(db,b,r.row.id)).bytes).toString('base64'),png);
 const altered=structuredClone(archive);await verifyExpenseArchiveAttachments(altered);altered.data.e_attachment[0].name='changed.png';assert.throws(()=>restoreWorkspace(db,{...a,tenant:'WS-00000003-0000-4000-8000-000000000000'},altered),/unverified attachment/);
}finally{db.close();}});
test('claim directory exceeds old thousand-record cap, server page/search and home totals use exact period',()=>{const db=nodeStore();try{const employee=setup(db);
 for(let i=0;i<1005;i++)submitWorkspaceClaim(db,a,{requestId:'req-'+i,employee,date:'2027-01-03',payee:i===1004?'أحمد':'Vendor',reference:'CLAIM-'+i,memo:'Travel',taxTreatment:'gross-no-input-vat',lines:[{account:'5202',amountMinor:100}]});
 const view=workspaceExpenseView(db,a,{tab:'claims',page:21,from:'2027-01-01',to:'2027-12-31'}).expenses;assert.equal(view.count,1005);assert.equal(view.pages,21);assert.equal(view.rows.length,5);assert.equal(view.summary.pendingClaims,1005);assert.equal(view.summary.expenseNet,0);
 const found=workspaceExpenseView(db,a,{tab:'claims',query:'احمد',from:'2027-01-01',to:'2027-12-31'}).expenses;assert.equal(found.count,1);assert.equal(found.rows[0].reference,'CLAIM-1004');assert.equal(found.summary.pendingClaims,1005);
}finally{db.close();}});

import {personalExpenseList,personalExpenseDetail,personalExpenseSubmit,personalExpenseAttach,personalExpenseFile} from '../app/workspace.mjs';
test('company-paid operating expense and employee-related direct costs are separated from claim settlement, preserved in archive',()=>{const db=nodeStore();try{
 const employee=setup(db),base={date:'2027-01-02',payee:'Vendor',memo:'Office',account:'1105',taxTreatment:'gross-no-input-vat',lines:[{account:'5201',amountMinor:2000}]};
 const general=issueWorkspaceExpense(db,a,{...base,requestId:'general',reference:'R1'});
 const cost=issueWorkspaceExpense(db,a,{...base,requestId:'cost',reference:'R2',employee});
 assert.throws(()=>issueWorkspaceExpense(db,a,{...base,requestId:'bad',reference:'R3',employee:'UNKNOWN'}),/inactive employee/);
 const cv={requestId:'claim',employee,date:'2027-01-02',payee:'Other',reference:'C1',memo:'Travel',taxTreatment:'gross-no-input-vat',lines:[{account:'5202',amountMinor:5000}]},claim=submitWorkspaceClaim(db,a,cv);
 decideWorkspaceClaim(db,a,{requestId:'approve',claim:claim.id,date:'2027-01-02',kind:'Approve',payableAccount:'2204',reason:'Reviewed'});
 payWorkspaceClaim(db,a,{requestId:'pay',claim:claim.id,date:'2027-01-03',account:'1105',amountMinor:3000});
 let v=workspaceExpenseView(db,a,{tab:'costs',from:'2027-01-01',to:'2027-01-31'}).expenses;
 assert.deepEqual(v.employeeCosts.rows,[{employee,directMinor:2000,claimMinor:5000,payrollMinor:0}]);assert.equal(v.summary.expenseNet,9000);assert.equal(v.summary.claimsOutstanding,2000);
 assert.equal(workspaceExpenseDetail(db,a,{kind:'direct',id:cost.id}).details.employee,employee);
 assert.equal(workspaceExpenseDetail(db,a,{kind:'direct',id:general.id}).details.employee,undefined);
 reverseWorkspaceExpense(db,a,{requestId:'reverse',original:cost.id,date:'2027-02-01',reason:'Correction'});
 v=workspaceExpenseView(db,a,{tab:'costs',from:'2027-02-01',to:'2027-02-28'}).expenses;assert.equal(v.employeeCosts.rows[0].directMinor,-2000);
 const archive=workspaceExport(db,a);assert.equal(archive.schemaVersion,78);restoreWorkspace(db,b,archive);
 assert.deepEqual(workspaceExpenseView(db,b,{tab:'costs',from:'2027-01-01',to:'2027-02-28'}).expenses.employeeCosts.rows,[{employee,directMinor:0,claimMinor:5000,payrollMinor:0}]);
 const corrupted=structuredClone(archive);const row=corrupted.data.e_expense.find(e=>e.id===cost.id);row.input=JSON.stringify({...JSON.parse(row.input),employee:'UNKNOWN'});assert.throws(()=>restoreWorkspace(db,{...a,tenant:'WS-00000003-0000-4000-8000-000000000000'},corrupted),/expense|Employee/i);
}finally{db.close();}});
test('self-service submissions use authenticated employee binding and cannot read or mutate another claimant',async()=>{const db=nodeStore();try{
 const employee=setup(db),other=hireWorkspaceEmployee(db,a,{requestId:'hire2',number:'EMP2',name:'Other Employee',department:'Office',designation:'Clerk',joined:'2027-01-01'}).employee;
 const self={...a,role:'sales',login:'staff-one',expenseEmployee:employee},stranger={...a,role:'sales',login:'staff-two',expenseEmployee:other},v={requestId:'self1',date:'2027-01-02',payee:'Vendor',reference:'OWN1',memo:'Travel',taxTreatment:'gross-no-input-vat',lines:[{account:'5202',amountMinor:5000}]};
 assert.throws(()=>personalExpenseSubmit(db,self,{...v,employee:other}),/Permission denied/);assert.throws(()=>personalExpenseSubmit(db,{...self,expenseEmployee:null},v),/Permission denied/);
 const claim=personalExpenseSubmit(db,self,v);assert.equal(personalExpenseSubmit(db,self,v).replayed,true);assert.equal(db.rows('SELECT COUNT(*) n FROM g_journal')[0].n,0);
 assert.equal(personalExpenseList(db,self,{page:1}).rows.length,1);assert.equal(personalExpenseList(db,stranger,{page:1}).rows.length,0);
 assert.throws(()=>personalExpenseDetail(db,stranger,{id:claim.id}),/Unknown claim/);assert.throws(()=>personalExpenseSubmit(db,stranger,v),/Permission denied/);assert.throws(()=>decideWorkspaceClaim(db,self,{requestId:'unauth',claim:claim.id,date:v.date,kind:'Reject',reason:'Invalid'}),/Permission denied/);
 const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jL1sAAAAASUVORK5CYII=',input={requestId:'own-file',kind:'claim',source:claim.id,name:'receipt.png',mime:'image/png',data:png};
 await assert.rejects(personalExpenseAttach(db,stranger,input),/Unknown claim/);
 const file=await personalExpenseAttach(db,self,input);assert.equal(Buffer.from((await personalExpenseFile(db,self,file.id)).bytes).toString('base64'),png);await assert.rejects(personalExpenseFile(db,stranger,file.id),/Unknown claim/);
 decideWorkspaceClaim(db,a,{requestId:'review-own',claim:claim.id,date:v.date,kind:'Approve',payableAccount:'2204',reason:'Reviewed'});
 await assert.rejects(personalExpenseAttach(db,self,{...input,requestId:'new-file'}),/already decided/);
 assert.equal(personalExpenseDetail(db,self,{id:claim.id}).decision.kind,'Approve');
}finally{db.close();}});

test('classification, real account types and report net reconcile at cutoff; v81 archive immutable classification',()=>{const db=nodeStore();try{
 setup(db);const base={date:'2027-01-02',payee:'Vendor',memo:'Office',account:'1105',taxTreatment:'gross-no-input-vat'};
 const operating=issueWorkspaceExpense(db,a,{...base,requestId:'op-class',reference:'OP-1',category:'Operating',lines:[{account:'5201',amountMinor:2000},{account:'5202',amountMinor:1000}]});
 issueWorkspaceExpense(db,a,{...base,requestId:'gov-class',reference:'GOV-1',category:'Government',lines:[{account:'5202',amountMinor:500}]});
 issueWorkspaceExpense(db,a,{...base,requestId:'old-exp',reference:'OLD-1',lines:[{account:'5201',amountMinor:300}]});
 assert.throws(()=>issueWorkspaceExpense(db,a,{...base,requestId:'bad-class',reference:'BAD-1',category:'Made up',lines:[{account:'5201',amountMinor:100}]}),/Invalid direct expense/);
 assert.equal(issueWorkspaceExpense(db,a,{...base,requestId:'op-class',reference:'OP-1',category:'Operating',lines:[{account:'5201',amountMinor:2000},{account:'5202',amountMinor:1000}]}).replayed,true);
 const view=workspaceExpenseView(db,a,{tab:'direct',from:'2027-01-01',to:'2027-01-31',category:'Operating',type:'5202'}).expenses;assert.equal(view.count,1);assert.equal(view.rows[0].id,operating.id);assert.equal(view.rows[0].typeCount,2);assert.equal(view.rows[0].typeName,'Office');
 assert.equal(workspaceExpenseView(db,a,{tab:'direct',category:'Unclassified'}).expenses.count,1);
 assert.equal(workspaceExpenseView(db,a,{tab:'direct',query:'المصروفات الحكومية'}).expenses.count,1);
 let report=workspaceExpenseView(db,a,{tab:'report',from:'2027-01-01',to:'2027-01-31',reportGroup:'category'}).expenses;assert.equal(report.groups.find(g=>g.category==='Operating').net,3000);assert.equal(report.groups.find(g=>g.category==='Unclassified').net,300);assert.equal(report.summary.directNet,3800);assert.equal(report.accountGroups.find(g=>g.account==='5201').net,2300);assert.equal(report.accountGroups.find(g=>g.account==='5202').net,1500);assert.equal(report.rows.length,0);
 assert.match(expenseCSV(report),/المصروفات الحكومية/);assert.match(expensePrint('Company',report),/38.00/);assert.match(workspacePrint(db,a,operating.id),/Operating expenses/);
 reverseWorkspaceExpense(db,a,{requestId:'class-rev',original:operating.id,date:'2027-02-01',reason:'Correction'});
 report=workspaceExpenseView(db,a,{tab:'report',from:'2027-02-01',to:'2027-02-28',reportGroup:'account',language:'en'}).expenses;assert.equal(report.accountGroups.find(g=>g.account==='5201').net,-2000);assert.equal(report.summary.directNet,-3000);assert.match(expenseCSV(report),/Expense report by account/);assert.match(expensePrint('Company',report),/lang="en" dir="ltr"/);assert.match(expensePrint('Company',report),/-30.00/);
 const types=workspaceExpenseView(db,a,{tab:'types'}).expenses.types;assert.deepEqual(types.map(t=>t.code),['5201','5202']);
 assert.throws(()=>workspaceExpenseView(db,{...a,role:'sales'},{tab:'report'}),/Permission denied/);
 const archive=workspaceExport(db,a);assert.equal(archive.schemaVersion,81);restoreWorkspace(db,b,archive);assert.equal(workspaceExpenseView(db,b,{tab:'direct',category:'Operating'}).expenses.count,1);
 const altered=structuredClone(archive),row=altered.data.e_expense.find(r=>r.id===operating.id);const input=JSON.parse(row.input);input.category='Government';row.input=JSON.stringify(input);assert.throws(()=>restoreWorkspace(db,{...a,tenant:'WS-00000003-0000-4000-8000-000000000000'},altered),/expense parity|expense metadata/i);
}finally{db.close();}});
