"""Actual Chromium kitchen dispatch and cancellation thermal tickets."""
import os,subprocess,tempfile,json,re
from pathlib import Path
from playwright.sync_api import sync_playwright
repo=Path(__file__).resolve().parents[3]
script="""
import {nodeStore} from './portable/src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,createWorkspacePOSTerminal,setWorkspacePOSPrice,openWorkspacePOSShift,createWorkspacePOSTable,createWorkspacePOSCart,dispatchWorkspacePOSKitchen,cancelWorkspacePOSCart,workspacePrint} from './portable/app/workspace.mjs';
const db=nodeStore(),a={tenant:'WS-00000001-0000-4000-8000-000000000000',role:'owner',login:'owner'},date='2026-12-01';
initializeWorkspace(db);saveCompany(db,a,{name:'شركة اختبار',legalName:'شركة اختبار',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
saveParty(db,a,{code:'C',kind:'Customer',name:'عميل اختبار',vat:'',city:''});
saveItem(db,a,{code:'MEAL-01',name:'وجبة اختبار',stock:false,wholeUnit:true,warehouse:''});
const t=createWorkspacePOSTerminal(db,a,{requestId:'terminal',number:'T1',name:'Till',warehouse:'MAIN',customer:'C',taxInclusive:true,operators:['owner'],methods:[{method:'CASH',kind:'Cash',account:'1102'}]});
setWorkspacePOSPrice(db,a,{requestId:'price',terminal:t.id,item:'MEAL-01',date,priceMinor:11500});
const s=openWorkspacePOSShift(db,a,{requestId:'open',terminal:t.id,date,openingCashMinor:0});
const table=createWorkspacePOSTable(db,a,{requestId:'table',terminal:t.id,number:'T-07',name:'طاولة',kitchenRequired:true});
const cart=createWorkspacePOSCart(db,a,{requestId:'draft',shift:s.id,table:table.id,customer:null,lines:[{item:'MEAL-01',quantity:'2'}]});
const ticket=dispatchWorkspacePOSKitchen(db,a,{requestId:'k',cart:cart.id,expectedRevision:1});
const cancel=cancelWorkspacePOSCart(db,a,{requestId:'cancel',cart:cart.id,expectedRevision:1,reason:'Customer left'});
console.log(JSON.stringify([workspacePrint(db,a,ticket.id),workspacePrint(db,a,JSON.parse(cancel.result).kitchen)]));db.close();
"""
htmls=json.loads(subprocess.check_output(["node","--input-type=module","-e",script],cwd=repo,text=True))
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ["NEXT_CHROMIUM_BINARY"],args=["--no-sandbox"])
    for i,html in enumerate(htmls):
        assert "SAR" not in html
        page=browser.new_page();page.set_content(html);path=Path(tmp)/f"{i}.pdf";page.pdf(path=path,prefer_css_page_size=True,print_background=True);page.close()
        text=subprocess.check_output(["pdftotext","-layout",str(path),"-"],text=True)
        info=subprocess.check_output(["pdfinfo",str(path)],text=True)
        pages=int(next(l.split(":")[1] for l in info.splitlines() if l.startswith("Pages:")))
        width=float(re.search(r"Page size:\s*([\d.]+) x",info).group(1))
        assert pages==1 and 225<=width<=229 and "NOT A TAX INVOICE" in " ".join(text.split()) and "MEAL-01" in text and "T-07" in text
        if i==0: assert "ADD" in text and "+2" in text
        else: assert "REMOVE" in text and "Customer left" in text
        print("PDF PASS",i,pages,width)
    browser.close()
