"""Actual PDF from posted rental record and central invoice."""
import os,subprocess,tempfile,json
from pathlib import Path
from playwright.sync_api import sync_playwright
repo=Path(__file__).resolve().parents[3]
script="""
import {nodeStore} from './portable/src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,registerWorkspaceRentalUnit,bookWorkspaceRental,operateWorkspaceRental,invoiceWorkspaceRental,workspacePrint} from './portable/app/workspace.mjs';
const db=nodeStore(),a={tenant:'WS-00000001-0000-4000-8000-000000000000',role:'owner',login:'owner'};
initializeWorkspace(db);saveCompany(db,a,{name:'شركة اختبار',legalName:'شركة اختبار',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
saveParty(db,a,{code:'C',kind:'Customer',name:'عميل اختبار',vat:'',city:''});
saveItem(db,a,{code:'RENT',name:'تأجير معدات',stock:false,wholeUnit:true,warehouse:''});
const u=registerWorkspaceRentalUnit(db,a,{requestId:'u',number:'EQ-001',name:'معدة اختبار',asset:null,serviceItem:'RENT'});
const c=bookWorkspaceRental(db,a,{requestId:'b',unit:u.id,customer:'C',project:null,from:'2026-12-01',to:'2026-12-10',rateMinor:12345});
operateWorkspaceRental(db,a,{requestId:'d',contract:c.id,kind:'Dispatch',date:'2026-12-03',reason:'Delivered'});
operateWorkspaceRental(db,a,{requestId:'r',contract:c.id,kind:'Return',date:'2026-12-08',reason:'Returned'});
const i=invoiceWorkspaceRental(db,a,{requestId:'i',contract:c.id,date:'2026-12-10'});
console.log(JSON.stringify([workspacePrint(db,a,c.id),workspacePrint(db,a,i.id)]));db.close();
"""
htmls=json.loads(subprocess.check_output(["node","--input-type=module","-e",script],cwd=repo,text=True))
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ["NEXT_CHROMIUM_BINARY"],args=["--no-sandbox"])
    for i,html in enumerate(htmls):
        page=browser.new_page();page.set_content(html);path=Path(tmp)/f"{i}.pdf";page.pdf(path=path,prefer_css_page_size=True,print_background=True);page.close()
        text=subprocess.check_output(["pdftotext","-layout",str(path),"-"],text=True)
        pages=int(next(l.split(":")[1] for l in subprocess.check_output(["pdfinfo",str(path)],text=True).splitlines() if l.startswith("Pages:")))
        assert pages==1 and "740.70" in text and "NOT A TAX INVOICE" in text
        if i==0: assert "EQ-001" in text and "2026-12-03" in text and "2026-12-08" in text and "SI-2026-000001" in text
        else: assert "851.81" in text and "111.11" in text
        print("PDF PASS",i,pages)
    browser.close()
