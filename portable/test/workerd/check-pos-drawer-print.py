"""Actual Chromium cash drawer movement voucher and reconciled shift close."""
import os,subprocess,tempfile,json,re
from pathlib import Path
from playwright.sync_api import sync_playwright
repo=Path(__file__).resolve().parents[3]
script="""
import {nodeStore} from './portable/src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,createWorkspacePOSTerminal,openWorkspacePOSShift,postWorkspacePOSDrawer,closeWorkspacePOSShift,workspacePrint} from './portable/app/workspace.mjs';
const db=nodeStore(),a={tenant:'WS-00000001-0000-4000-8000-000000000000',role:'owner',login:'owner'},date='2026-12-01';
initializeWorkspace(db);saveCompany(db,a,{name:'شركة اختبار',legalName:'شركة اختبار',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
saveParty(db,a,{code:'C',kind:'Customer',name:'عميل اختبار',vat:'',city:''});
const t=createWorkspacePOSTerminal(db,a,{requestId:'t',number:'T1',name:'Till',warehouse:'MAIN',customer:'C',taxInclusive:true,operators:['owner'],methods:[{method:'CASH',kind:'Cash',account:'1102'}]});
const s=openWorkspacePOSShift(db,a,{requestId:'open',terminal:t.id,date,openingCashMinor:10000});
const m=postWorkspacePOSDrawer(db,a,{requestId:'in',shift:s.id,direction:'In',otherAccount:'1105',amountMinor:5000,reason:'Float from bank',original:null});
const c=closeWorkspacePOSShift(db,a,{requestId:'close',shift:s.id,countedCashMinor:15000,reason:''});
console.log(JSON.stringify([workspacePrint(db,a,m.id),workspacePrint(db,a,c.id),m.journal]));db.close();
"""
move,close,journal=json.loads(subprocess.check_output(["node","--input-type=module","-e",script],cwd=repo,text=True))
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ["NEXT_CHROMIUM_BINARY"],args=["--no-sandbox"])
    for i,html in enumerate([move,close]):
        page=browser.new_page();page.set_content(html);path=Path(tmp)/f"{i}.pdf";page.pdf(path=path,prefer_css_page_size=True,print_background=True);page.close()
        text=subprocess.check_output(["pdftotext","-layout",str(path),"-"],text=True)
        info=subprocess.check_output(["pdfinfo",str(path)],text=True)
        pages=int(next(l.split(":")[1] for l in info.splitlines() if l.startswith("Pages:")))
        width=float(re.search(r"Page size:\s*([\d.]+) x",info).group(1))
        assert pages==1 and 594<=width<=596 and "NOT A TAX INVOICE" in " ".join(text.split()) and "50.00" in text
        if i==0: assert journal in text and "Drawer Transfer" in text
        else: assert "150.00" in text and "100.00" in text and "Paid in" in text
        print("PDF PASS",i,pages,width)
    browser.close()
