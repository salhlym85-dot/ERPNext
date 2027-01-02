import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeStore} from '../src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueAttributedWorkspaceDocument,workspacePrint,readWorkspaceSettings,saveWorkspaceSettings,workspaceExport,restoreWorkspace,issueInvoice,workspaceStreamExport,workspaceArchiveSchema} from '../app/workspace.mjs';
import {emptyPrintProfile,validatePrintProfile} from '../app/commercial-print-data.mjs';
import {EMPTY_LETTERHEAD,extractBrandPalette} from '../app/web/letterhead-style.mjs';
import {applyCompanyLetterhead} from '../src/company-letterhead.mjs';
import {streamSnapshotRange,removeStreamSnapshot} from '../app/archive-stream-snapshot.mjs';
import {beginStreamRestore,putStreamRestoreChunk,validateStreamRestore,commitStreamRestore} from '../app/archive-stream-stage.mjs';
import {reportDocument} from '../app/report-document.mjs';
const pixel='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0iEAAAAASUVORK5CYII=';
const profile={...emptyPrintProfile(),nameEn:'Test Letterhead Ltd',commercialId:'1012345678',accent:'#123e70',letterhead:{...EMPTY_LETTERHEAD(),headerData:pixel,footerData:pixel,watermarkData:pixel,secondary:'#e57913',unifiedNumber:'7001112223'}};
const a={tenant:'WS-00000000-0000-4000-8000-000000000001',login:'owner',role:'owner'},b={...a,tenant:'WS-00000000-0000-4000-8000-000000000002'};
test('palette extracts readable dark and accent colors from company pixels; ignores white and transparency',()=>{
 const pixels=Uint8ClampedArray.from([...Array(40)].flatMap(()=>[255,255,255,255]).concat([...Array(24)].flatMap(()=>[18,62,112,255]),[...Array(12)].flatMap(()=>[229,121,19,255]),[0,255,0,0]));
 assert.deepEqual(extractBrandPalette([pixels]),{accent:'#123e70',secondary:'#e57913'});
 assert.deepEqual(extractBrandPalette([Uint8ClampedArray.from([255,255,255,255])],'#112233'),{accent:'#112233',secondary:'#112233'});
});
test('letterhead validates bounded raster-only assets and actual identifier format',()=>{
 assert.equal(validatePrintProfile(profile),profile);
 for(const x of ['https://evil.test/file.png','data:image/svg+xml;base64,PHN2Zz4=','data:image/png;base64,YWJjZA==','x'.repeat(72001)])assert.throws(()=>validatePrintProfile({...profile,letterhead:{...profile.letterhead,headerData:x}}),/letterhead/);
 assert.throws(()=>validatePrintProfile({...profile,letterhead:{...profile.letterhead,unifiedNumber:'123'}}),/letterhead/);
 assert.throws(()=>validatePrintProfile({...profile,letterhead:{...profile.letterhead,secondary:'red;display:none'}}),/letterhead/);
});
test('single A4 envelope preserves exact amounts, landscape, and thermal document; never duplicates',()=>{
 const html='<!doctype html><html><head><style>@page{size:A4 landscape;margin:10mm}</style></head><body><table><tr><td>975.50</td></tr></table></body></html>';
 const branded=applyCompanyLetterhead(html,profile);
 assert.match(branded,/size:A4 landscape/);assert.match(branded,/next-sheet-header-image/);assert.match(branded,/next-sheet-watermark/);assert.match(branded,/next-sheet-brand-footer/);assert.match(branded,/#123e70/);assert.match(branded,/#e57913/);assert.ok(branded.includes('<table><tr><td>975.50</td></tr></table>'));assert.equal(applyCompanyLetterhead(branded,profile),branded);
 const receipt=html.replace('A4 landscape','80mm auto');assert.equal(applyCompanyLetterhead(receipt,profile),receipt);assert.equal(applyCompanyLetterhead(html,emptyPrintProfile()),html);
});
test('tenant letterhead revisions are historical for documents, current for reports, tax identifiers are text, and v77 restores exact bytes',async()=>{
 const db=nodeStore();try{initializeWorkspace(db);saveCompany(db,a,{name:'Test',legalName:'Test Letterhead Ltd',vat:'300000000000003',city:'Khobar',openFrom:'2027-01-01',openTo:'2027-12-31',taxRateBps:1500});saveParty(db,a,{code:'C',kind:'Customer',name:'Buyer',vat:'300000000000003',city:'Khobar',expected:null});saveItem(db,a,{code:'S',name:'Service',stock:false,wholeUnit:false,warehouse:''});
 const cmd={kind:'Quotation',requestId:'quote-old',date:'2027-01-02',party:'C',lines:[{item:'S',quantity:'1',unitPrice:'1000'}],discount:'0',included:false,original:null};
 const old=issueAttributedWorkspaceDocument(db,a,'trade',cmd),previous=workspacePrint(db,a,old.id);const setting=readWorkspaceSettings(db,a).company;saveWorkspaceSettings(db,a,{requestId:'letterhead',scope:'company',expectedRevision:setting.revision,value:{...setting.value,printing:profile}});
 assert.equal(workspacePrint(db,a,old.id),previous);
 const quote=issueAttributedWorkspaceDocument(db,a,'trade',{...cmd,requestId:'quote-new'}),q=workspacePrint(db,a,quote.id);assert.match(q,/data-next-a4-letterhead/);assert.ok(!q.includes('7001112223'));
 const invoice=issueInvoice(db,a,{requestId:'invoice',date:cmd.date,kind:'Sales Invoice',party:'C',lines:cmd.lines,discount:'0',included:false}),i=workspacePrint(db,a,invoice.id);assert.match(i,/next-sheet-tax-ids/);for(const id of ['1012345678','7001112223','300000000000003'])assert.ok(i.includes(id));assert.match(i,/NOT A TAX INVOICE/);
 const report=reportDocument(db,a,'<html><head><style>@page{size:A4}</style></head><body><h1>General ledger</h1><table><tr><td>1000.00</td></tr></table></body></html>');assert.match(report,/next-sheet-header-image/);
 const archive=workspaceExport(db,a);assert.equal(archive.schemaVersion,77);assert.throws(()=>restoreWorkspace(db,b,{...archive,schemaVersion:76}),/letterhead requires archive v77/);
 restoreWorkspace(db,b,archive);assert.equal(workspacePrint(db,b,quote.id),q);assert.equal(workspacePrint(db,b,invoice.id),i);
 const c={...a,tenant:'WS-00000000-0000-4000-8000-000000000003'},stream=workspaceStreamExport(db,a),schema=workspaceArchiveSchema(db,77),job=crypto.randomUUID();assert.equal(stream.manifest.schemaVersion,77);beginStreamRestore(db,c,{job,manifest:stream.manifest},schema);let offset=0,part=0;while(offset!==null){const range=streamSnapshotRange(db,a,stream.id,offset);putStreamRestoreChunk(db,c,{job,part:part++,data:Buffer.from(range.bytes).toString('base64')});offset=range.next;}await validateStreamRestore(db,c,job,schema);await commitStreamRestore(db,c,job,schema,restoreWorkspace);assert.equal(workspacePrint(db,c,invoice.id),i);removeStreamSnapshot(db,a,stream.id);
 // A quote revised after the administrator removes its old branding must
 // use the explicit revision profile; the generic shim cannot revive it.
 const fresh=readWorkspaceSettings(db,a).company;saveWorkspaceSettings(db,a,{requestId:'remove-letterhead',scope:'company',expectedRevision:fresh.revision,value:{...fresh.value,printing:{...emptyPrintProfile(),nameEn:'Test Letterhead Ltd'}}});
 issueAttributedWorkspaceDocument(db,a,'trade',{...cmd,requestId:'revision-after-brand-removal',revisionOf:quote.id,expectedVersion:0,revisionNo:'01'});
 assert.ok(!workspacePrint(db,a,quote.id).includes('data-next-a4-letterhead'));assert.equal(workspacePrint(db,a,invoice.id),i);


 assert.equal(db.rows('SELECT SUM(debit-credit) n FROM p_gl WHERE tenant=?',a.tenant)[0].n,0);
 }finally{db.close();}
});
