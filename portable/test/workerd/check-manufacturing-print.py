"""Actual Chromium PDF from a persisted BOM and completed work order."""
import os,subprocess,tempfile,json
from pathlib import Path
from playwright.sync_api import sync_playwright
repo=Path(__file__).resolve().parents[3]
script="""
import {nodeStore} from './portable/src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveItem,createWorkspaceAccount,issueStockEntry,createWorkspaceBOM,createWorkspaceWorkOrder,completeWorkspaceWorkOrder,workspacePrint} from './portable/app/workspace.mjs';
const db=nodeStore(),a={tenant:'WS-00000001-0000-4000-8000-000000000000',role:'owner',login:'owner'};
initializeWorkspace(db);saveCompany(db,a,{name:'شركة اختبار',legalName:'شركة اختبار',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
for(const code of ['RAW','PART','FG'])saveItem(db,a,{code,name:code,stock:true,wholeUnit:true,warehouse:'MAIN'});
createWorkspaceAccount(db,a,{code:'5209',name:'Manufacturing clearing',root:'Expense',control:'ordinary'});
const date='2026-12-01';
issueStockEntry(db,a,{requestId:'stock',date,purpose:'Material Receipt',differenceAccount:'5209',memo:'Raw',lines:[{item:'RAW',warehouse:'MAIN',quantity:'6',rateMinor:5000},{item:'PART',warehouse:'MAIN',quantity:'2',rateMinor:5500}]});
const b=createWorkspaceBOM(db,a,{requestId:'bom',number:'BOM-TEST',name:'وصفة تصنيع',output:'FG',batchSize:2,materials:[{item:'RAW',quantity:3},{item:'PART',quantity:1}]});
const w=createWorkspaceWorkOrder(db,a,{requestId:'wo',bom:b.id,quantity:4,sourceWarehouse:'MAIN',targetWarehouse:'MAIN',date});
const c=completeWorkspaceWorkOrder(db,a,{requestId:'complete',order:w.id,date,differenceAccount:'5209',quantity:4});
console.log(JSON.stringify([workspacePrint(db,a,b.id),workspacePrint(db,a,w.id),c.issue_doc,c.receipt_doc]));db.close();
"""
bom,order,issue,receipt=json.loads(subprocess.check_output(["node","--input-type=module","-e",script],cwd=repo,text=True))
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ["NEXT_CHROMIUM_BINARY"],args=["--no-sandbox"])
    for i,html in enumerate([bom,order]):
        page=browser.new_page();page.set_content(html);path=Path(tmp)/f"{i}.pdf";page.pdf(path=path,prefer_css_page_size=True,print_background=True);page.close()
        text=subprocess.check_output(["pdftotext","-layout",str(path),"-"],text=True)
        pages=int(next(l.split(":")[1] for l in subprocess.check_output(["pdfinfo",str(path)],text=True).splitlines() if l.startswith("Pages:")))
        assert pages==1 and "RAW" in text and "PART" in text and "NOT A TAX INVOICE" in text
        if i==0: assert "BOM-TEST" in text and "Bill of Materials" in text
        else: assert "410.00" in text and issue in text and receipt in text
        print("PDF PASS",i,pages)
    browser.close()
