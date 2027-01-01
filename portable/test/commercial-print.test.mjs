import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueAttributedWorkspaceDocument,issueInvoice,workspacePrint,readWorkspaceSettings,saveWorkspaceSettings,workspaceExport,restoreWorkspace} from '../app/workspace.mjs';
import {emptyPrintProfile,emptyPrintDetails,validatePrintProfile} from '../app/commercial-print-data.mjs';
import {EMPTY_CONTACT} from '../app/contact-profile.mjs';
const tenant='WS-00000000-0000-4000-8000-000000000001',a={tenant,login:'owner',role:'owner'},b={...a,tenant:'WS-00000000-0000-4000-8000-000000000004'},date='2026-12-31';
const profile={...emptyPrintProfile(),nameAr:'شركة الاختبار',nameEn:'Example Trading Ltd',address:'العنوان التجريبي',commercialId:'1234567890',phone:'0500000000',email:'test@example.invalid',website:'example.invalid',contactName:'مسؤول مبيعات تجريبي',contactTitle:'مدير المبيعات',contactEmail:'contact@example.invalid',footer:'تذييل المنشأة',quoteValidityDays:30,accent:'#734725'};
const details={...emptyPrintDetails(),validUntil:'2027-01-30',attention:'المهندس التجريبي',reference:'REQ-SAMPLE',intro:'عرض تجاري تجريبي',paymentTerms:'45 يومًا من تاريخ الفاتورة',deliveryTerms:'ثلاثة أيام بعد أمر الشراء',conditions:'السعر حسب الكمية المتفق عليها\n<unsafe> لن يظهر كوسم'};
const cmd={kind:'Quotation',requestId:'quote',date,party:'C',lines:[{item:'S',quantity:'2',unitPrice:'1000'}],discount:'0',included:false,original:null,printDetails:details};
function setup(){const db=nodeStore();initializeWorkspace(db);saveCompany(db,a,{name:'Example',legalName:'Example Trading Ltd',vat:'300000000000003',city:'الخبر',openFrom:'2026-01-01',openTo:date,taxRateBps:1500});
 const fields={...EMPTY_CONTACT,nameAr:'مؤسسة العميل',nameEn:'Example Buyer',contactPerson:'مسؤول العميل',email:'buyer@example.invalid',commercialId:'7000000000',street:'شارع العميل',building:'1234',district:'حي العميل',postal:'12345',country:'SA'};
 saveParty(db,a,{code:'C',kind:'Customer',name:'Example Buyer',vat:'311111111111113',city:'الدمام',expected:null,profile:{expectedRevision:0,fields}});
 saveItem(db,a,{code:'S',name:'خدمة توريد',stock:false,wholeUnit:false,warehouse:''});
 const p=readWorkspaceSettings(db,a).company;saveWorkspaceSettings(db,a,{requestId:'print-profile',scope:'company',expectedRevision:p.revision,value:{...p.value,printing:profile}});return db;}
test('commercial letterhead uses saved tenant identity, client data, actual commercial terms and immutable chronological settings; archive v61 restores identical print',()=>{const db=setup();try{
 const q=issueAttributedWorkspaceDocument(db,a,'trade',cmd),html=workspacePrint(db,a,q.id);
 for(const x of ['Example Trading Ltd','شركة الاختبار','1234567890','المهندس التجريبي','311111111111113','7000000000','شارع العميل','مسؤول مبيعات تجريبي','contact@example.invalid','45 يومًا','ثلاثة أيام','2027-01-30','REQ-SAMPLE','SAR 2,300.00','تذييل المنشأة'])assert.ok(html.includes(x),x);
 assert.ok(!html.includes('INTERNAL DOCUMENT'));assert.ok(html.includes('NOT A TAX INVOICE'));assert.ok(html.includes('&lt;unsafe&gt;'));assert.ok(!html.includes('<unsafe>'));
 assert.throws(()=>issueAttributedWorkspaceDocument(db,a,'trade',{...cmd,requestId:'bad',printDetails:{...details,validUntil:'2026-01-01'}}),/validity/);
 const c=readWorkspaceSettings(db,a).company;saveWorkspaceSettings(db,a,{requestId:'later-profile',scope:'company',expectedRevision:c.revision,value:{...c.value,printing:{...profile,contactName:'مسؤول جديد',footer:'تذييل جديد'}}});
 saveParty(db,a,{code:'C',kind:'Customer',name:'Example Buyer',vat:'311111111111113',city:'الدمام',expected:{name:'Example Buyer',vat:'311111111111113',city:'الدمام'},profile:{expectedRevision:1,fields:{...EMPTY_CONTACT,nameAr:'عميل جديد'}}});
 assert.equal(workspacePrint(db,a,q.id),html);
 const inv=issueInvoice(db,a,{requestId:'inv',date,kind:'Sales Invoice',party:'C',lines:cmd.lines,discount:'0',included:false,printDetails:{...details,validUntil:''}});
 const ih=workspacePrint(db,a,inv.id);assert.match(ih,/مسؤول جديد/);assert.match(ih,/عميل جديد/);assert.match(ih,/NOT A TAX INVOICE/);assert.equal(db.rows('SELECT SUM(debit-credit) n FROM p_gl')[0].n,0);
 const archive=workspaceExport(db,a);assert.equal(archive.schemaVersion,61);
 assert.throws(()=>restoreWorkspace(db,b,{...archive,schemaVersion:60}),/Print metadata requires archive v61/);
 restoreWorkspace(db,b,archive);assert.equal(workspacePrint(db,b,q.id),html);assert.equal(workspacePrint(db,b,inv.id),ih);
 }finally{db.close();}});
test('print profile rejects untrusted SVG, external image, malformed colors and invalid terms',()=>{
 for(const logoData of ['https://evil.invalid/image','data:image/svg+xml;base64,PHN2Zz4=','data:image/png;base64,YWJjZGVmZ2g='])assert.throws(()=>validatePrintProfile({...profile,logoData}),/logo/);
 assert.throws(()=>validatePrintProfile({...profile,accent:'red;display:none'}),/style/);
 assert.throws(()=>validatePrintProfile({...profile,quotation:{...details,validUntil:'2027-01-30'}}),/fixed expiry/);
});
