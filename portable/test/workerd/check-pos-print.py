"""Actual Chromium thermal POS receipt and refund plus A4 shift close."""
import os,subprocess,tempfile,json,re
from pathlib import Path
from playwright.sync_api import sync_playwright
repo=Path(__file__).resolve().parents[3]
script="""
import {nodeStore} from './portable/src/node-store.mjs';
import {initializeWorkspace,saveCompany,saveParty,saveItem,issueStockEntry,createWorkspacePOSTerminal,setWorkspacePOSPrice,openWorkspacePOSShift,postWorkspacePOSSale,postWorkspacePOSRefund,closeWorkspacePOSShift,workspacePrint} from './portable/app/workspace.mjs';
const db=nodeStore(),a={tenant:'WS-00000001-0000-4000-8000-000000000000',role:'owner',login:'owner'},date='2026-12-01';
initializeWorkspace(db);saveCompany(db,a,{name:'شركة اختبار',legalName:'شركة اختبار',vat:'',city:'',openFrom:'2026-01-01',openTo:'2026-12-31',taxRateBps:1500});
saveParty(db,a,{code:'C',kind:'Customer',name:'عميل اختبار',vat:'',city:''});
saveItem(db,a,{code:'SKU-1',name:'صنف اختبار',stock:true,wholeUnit:true,warehouse:'MAIN'});
issueStockEntry(db,a,{requestId:'receipt',date,purpose:'Material Receipt',differenceAccount:'5101',memo:'Stock',lines:[{item:'SKU-1',warehouse:'MAIN',quantity:'4',rateMinor:4000}]});
const t=createWorkspacePOSTerminal(db,a,{requestId:'terminal',number:'T1',name:'Till',warehouse:'MAIN',customer:'C',taxInclusive:true,operators:['owner'],methods:[{method:'CASH',kind:'Cash',account:'1102'},{method:'MADA',kind:'Electronic',account:'1105'}]});
setWorkspacePOSPrice(db,a,{requestId:'price',terminal:t.id,item:'SKU-1',date,priceMinor:11500});
const s=openWorkspacePOSShift(db,a,{requestId:'open',terminal:t.id,date,openingCashMinor:5000});
const sale=postWorkspacePOSSale(db,a,{requestId:'sale',shift:s.id,customer:null,lines:[{item:'SKU-1',quantity:'2'}],payments:[{method:'CASH',amountMinor:10000,tenderedMinor:12000},{method:'MADA',amountMinor:13000,tenderedMinor:13000}]});
const refund=postWorkspacePOSRefund(db,a,{requestId:'refund',shift:s.id,sale:sale.id,lines:[{originalLineIndex:0,quantity:'1'}],payments:[{method:'CASH',amountMinor:5000},{method:'MADA',amountMinor:6500}],reason:'Customer return'});
const close=closeWorkspacePOSShift(db,a,{requestId:'close',shift:s.id,countedCashMinor:9900,reason:'Count variance'});
console.log(JSON.stringify([workspacePrint(db,a,sale.id),workspacePrint(db,a,refund.id),workspacePrint(db,a,close.id)]));db.close();
"""
htmls=json.loads(subprocess.check_output(["node","--input-type=module","-e",script],cwd=repo,text=True))
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ["NEXT_CHROMIUM_BINARY"],args=["--no-sandbox"])
    for i,html in enumerate(htmls):
        page=browser.new_page();page.set_content(html);path=Path(tmp)/f"{i}.pdf";page.pdf(path=path,prefer_css_page_size=True,print_background=True);page.close()
        text=subprocess.check_output(["pdftotext","-layout",str(path),"-"],text=True)
        info=subprocess.check_output(["pdfinfo",str(path)],text=True)
        pages=int(next(l.split(":")[1] for l in info.splitlines() if l.startswith("Pages:")))
        width=float(re.search(r"Page size:\s*([\d.]+) x",info).group(1))
        assert pages==1 and "NOT A TAX INVOICE" in " ".join(text.split())
        if i<2: assert 225<=width<=229 and "SKU-1" in text and "CASH" in text and "MADA" in text
        if i==0: assert "230.00" in text and "100.00" in text and "130.00" in text and "20.00" in text
        if i==1: assert "115.00" in text and "50.00" in text and "65.00" in text
        if i==2: assert 594<=width<=596 and "100.00" in text and "99.00" in text and "-1.00" in text
        print("PDF PASS",i,pages,width)
    browser.close()
