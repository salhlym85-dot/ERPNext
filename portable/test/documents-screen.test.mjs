import {verifyExpenseArchiveAttachments} from "../app/expense-attachments.mjs";
import test from 'node:test';import assert from 'node:assert/strict';import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueInvoice,issueTrade,issueReceipt,createWorkspaceAccount,issueWorkspaceExpense,hireWorkspaceEmployee,submitWorkspaceClaim,addWorkspaceExpenseAttachment,readWorkspaceExpenseAttachment,workspaceDocumentsView,workspaceExport,restoreWorkspace,workspacePrint,workspaceState} from '../app/workspace.mjs';
import {documentRegisterCSV} from '../app/document-register.mjs';
const a={tenant:'WS-00000001-0000-4000-8000-000000000000',login:'owner',role:'owner'},b={...a,tenant:'WS-00000002-0000-4000-8000-000000000000'},date='2026-12-31',q={family:'All',query:'',from:'1900-01-01',to:'9999-12-31',page:1};
const profile=(role,modules,ops,costs=true)=>({...a,role,roleProfile:{viewModules:modules,operations:ops,costs,profits:false}});
function setup(db,u){saveCompany(db,u,{name:'Test',legalName:'Test',vat:'',city:'',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});}
test('unified document register derives actual document IDs and authorized sources, page filters, original print and immutable archive',async()=>{
 const db=nodeStore();try{initializeWorkspace(db);setup(db,a);setup(db,{...b,tenant:'WS-00000003-0000-4000-8000-000000000000'});
 for(const [code,kind,name] of [['C','Customer','أحمد'],['V','Supplier','SECRET-SUPPLIER']])saveParty(db,a,{code,kind,name,vat:'',city:''});
 saveItem(db,a,{code:'I',name:'Service',stock:false,wholeUnit:false,warehouse:''});
 const sale={date,party:'C',requestId:'sale',kind:'Sales Invoice',discount:'0',included:false,lines:[{item:'I',quantity:'2',unitPrice:'100'}]};
 const invoice=issueInvoice(db,a,sale),purchase=issueInvoice(db,a,{...sale,party:'V',kind:'Purchase Invoice',requestId:'purchase'}),quote=issueTrade(db,a,{...sale,kind:'Quotation',requestId:'quote',original:null}),receipt=issueReceipt(db,a,{requestId:'receipt',invoice:invoice.id,date,amountMinor:5000});
 createWorkspaceAccount(db,a,{code:'5201',name:'Office',root:'Expense',control:'ordinary'});
 const expense=issueWorkspaceExpense(db,a,{requestId:'expense',date,payee:'=Office',reference:'REF1',memo:'Supplies',account:'1105',taxTreatment:'gross-no-input-vat',lines:[{account:'5201',amountMinor:1000}]});
 const employee=hireWorkspaceEmployee(db,a,{requestId:'hire',number:'EMP1',name:'Employee',department:'Operations',designation:'Clerk',joined:'2026-01-01'}).employee;
 const claim=submitWorkspaceClaim(db,a,{requestId:'claim',employee,date,payee:'Secret Claim Store',reference:'CLAIMREF',memo:'Supplies',taxTreatment:'gross-no-input-vat',lines:[{account:'5201',amountMinor:1000}]});
 const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jL1sAAAAASUVORK5CYII=',file=(await addWorkspaceExpenseAttachment(db,a,{requestId:'attachment',kind:'direct',source:expense.id,name:'دليل.png',mime:'image/png',data:png})).row;
 const before=workspaceExport(db,a),view=(p={},u=a,all=false)=>workspaceDocumentsView(db,u,{...q,...p},all).documentRegister;
 const all=view();for(const id of [invoice.id,purchase.id,quote.id,receipt.id,expense.id,claim.id,file.id])assert.ok(all.rows.some(r=>r.id===id),id);
 assert.equal(all.rows.find(r=>r.id===invoice.id).amountMinor,23000);assert.equal(view({family:'sales'}).count,2);assert.equal(view({query:'احمد'}).rows.some(r=>r.id===invoice.id),true);
 assert.equal(all.rows.find(r=>r.id===file.id).download,'/api/expense-attachment?id='+file.id);assert.equal(Buffer.from((await readWorkspaceExpenseAttachment(db,a,file.id)).bytes).toString('base64'),png);assert.ok(!JSON.stringify(all).includes(png));assert.match(workspacePrint(db,a,invoice.id),/230\.00/);
 assert.equal(view({},{...b,tenant:'WS-00000003-0000-4000-8000-000000000000'}).count,0);const sales=profile('sales',['sales'],['state'],false);const restricted=view({},sales);assert.deepEqual(restricted.available,['sales']);assert.equal(restricted.count,2);assert.ok(restricted.rows.every(r=>!r.print));assert.ok(!JSON.stringify(restricted).includes('SECRET-SUPPLIER'));assert.throws(()=>view({family:'expenses'},sales),/Permission denied/);assert.throws(()=>view({},sales,true),/Permission denied/);
 assert.match(documentRegisterCSV(view({},a,true)),/'=Office/);assert.deepEqual(workspaceExport(db,a).data,before.data);
 await verifyExpenseArchiveAttachments(before);assert.equal(restoreWorkspace(db,b,before).restored,before.data.p_doc.length);assert.deepEqual(view({},b).rows,all.rows);assert.deepEqual(workspaceState(db,b).ledger,workspaceState(db,a).ledger);
 }finally{db.close();}
});
