import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueAttributedWorkspaceDocument,issueInvoice,issueReturn,workspacePrint,workspaceExport,restoreWorkspace,workspaceSalesDetailSource,readWorkspaceSettings,saveWorkspaceSettings} from '../app/workspace.mjs';
import {emptyPrintDetails,emptyPrintProfile} from '../app/commercial-print-data.mjs';
const a={tenant:'WS-00000000-0000-4000-8000-000000000001',login:'owner',role:'owner'}, b={...a,tenant:'WS-00000000-0000-4000-8000-000000000004'},date='2027-01-01';
function setup(){const db=nodeStore();initializeWorkspace(db);saveCompany(db,a,{name:'Test',legalName:'Test Trading',vat:'300000000000003',city:'الخبر',openFrom:date,openTo:'2027-12-31',taxRateBps:1500});saveParty(db,a,{code:'C',kind:'Customer',name:'Buyer',vat:'311111111111113',city:'الدمام'});saveItem(db,a,{code:'S',name:'خدمة معدات',stock:false,wholeUnit:false,warehouse:''});saveItem(db,a,{code:'G',name:'مادة',stock:true,wholeUnit:true,warehouse:'MAIN'});return db;}
const command={kind:'Quotation',requestId:'quote',date,party:'C',lines:[{item:'S',quantity:'2.5',unitPrice:'100',billingUnit:'hour'},{item:'S',quantity:'3',unitPrice:'200',billingUnit:'day'},{item:'S',quantity:'1',unitPrice:'500',billingUnit:'month'},{item:'S',quantity:'2',unitPrice:'70',billingUnit:'week'},{item:'S',quantity:'1',unitPrice:'10',billingUnit:'trip'}],discount:'0',included:false,original:null,printDetails:{...emptyPrintDetails(),paymentDays:45,deliveryTerms:'الشحن بحسب البند المستقل'}};
test('hour/day/week/month/trip are explicit service billing units, exact monetary parity, preserved quote-order-invoice-return and v62 restore',()=>{const db=setup();try{
 const q=issueAttributedWorkspaceDocument(db,a,'trade',command);assert.equal(q.calculation.netMinor,150000);assert.equal(q.calculation.taxMinor,22500);assert.equal(q.calculation.totalMinor,172500);
 const html=workspacePrint(db,a,q.id);for(const s of ['ساعة / Hr','يوم / Day','أسبوع / Week','شهر / Month','رحلة / Trip','45 يوم / days','شروط التسليم','SAR 1,725.00'])assert.ok(html.includes(s),s);
 const o=issueAttributedWorkspaceDocument(db,a,'trade',{...command,kind:'Sales Order',requestId:'order',original:q.id});
 const i=issueAttributedWorkspaceDocument(db,a,'trade-invoice',{requestId:'bill',order:o.id,date});
 assert.deepEqual(i.calculation,q.calculation);
 const d=workspaceSalesDetailSource(db,a,{id:i.id}).documents[0];assert.deepEqual(d.lines.map(l=>l.billingUnit),['hour','day','month','week','trip']);assert.equal(d.printDetails.paymentDays,45);
 const print=workspacePrint(db,a,i.id);assert.match(print,/45 يوم \/ days/);assert.match(print,/ساعة \/ Hr/);
 const ret=issueReturn(db,a,{requestId:'return',original:i.id,date,lines:[{originalLineIndex:0,quantity:'0.5'}]});assert.equal(ret.calculation.totalMinor,-5750);assert.match(workspacePrint(db,a,ret.id),/ساعة \/ Hr/);
 const before=db.rows('SELECT COUNT(*) n FROM p_doc')[0].n;
 assert.throws(()=>issueInvoice(db,a,{requestId:'bad',kind:'Sales Invoice',date,party:'C',discount:'0',included:false,lines:[{item:'G',quantity:'1',unitPrice:'100',warehouse:'MAIN',billingUnit:'month'}]}),/Invalid billing unit/);
 assert.equal(db.rows('SELECT COUNT(*) n FROM p_doc')[0].n,before);
 assert.throws(()=>issueAttributedWorkspaceDocument(db,a,'trade',{...command,requestId:'bad2',lines:[{item:'S',quantity:'1',unitPrice:'1',billingUnit:'<script>'}]}),/Invalid billing unit/);
 assert.equal(db.rows('SELECT SUM(debit-credit) n FROM p_gl')[0].n,0);
 const archive=workspaceExport(db,a);assert.equal(archive.schemaVersion,62);
 assert.throws(()=>restoreWorkspace(db,b,{...archive,schemaVersion:61}),/Billing units or payment days require archive v62/);
 restoreWorkspace(db,b,archive);assert.equal(workspacePrint(db,b,q.id),html);assert.equal(workspacePrint(db,b,i.id),print);assert.equal(db.rows('SELECT SUM(debit-credit) n FROM p_gl WHERE tenant=?',b.tenant)[0].n,0);
 }finally{db.close();}});
test('explicit immediate payment is preserved; defaults and metadata do not become fabricated financial due dates',()=>{const db=setup();try{
 const s=readWorkspaceSettings(db,a).company,p=emptyPrintProfile();p.invoice.paymentDays=0;
 saveWorkspaceSettings(db,a,{requestId:'profile',scope:'company',expectedRevision:s.revision,value:{...s.value,printing:p}});
 const i=issueInvoice(db,a,{kind:'Sales Invoice',requestId:'direct',date,party:'C',lines:[{item:'S',quantity:'1',unitPrice:'100',billingUnit:'job'}],discount:'0',included:false,printDetails:{...emptyPrintDetails(),paymentDays:0}});
 const h=workspacePrint(db,a,i.id);assert.match(h,/فوري \/ Immediate/);assert.match(h,/عمل \/ Job/);assert.equal(workspaceExport(db,a).schemaVersion,62);
 assert.throws(()=>issueInvoice(db,a,{kind:'Sales Invoice',requestId:'bad-days',date,party:'C',lines:[{item:'S',quantity:'1',unitPrice:'100'}],discount:'0',included:false,printDetails:{...emptyPrintDetails(),paymentDays:-1}}),/Invalid payment days/);
 }finally{db.close();}});
