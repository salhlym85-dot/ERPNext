"""Actual Chromium PDF proof of acquisition/depreciation/disposal book figures."""
import os,subprocess,tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
repo=Path(__file__).resolve().parents[3]
script="""
import {renderReferenceAssetVoucher} from './portable/src/reference-print-preview.mjs';
const kind=process.argv[1],doc={tenant:'test',id:'AS-TEST',asset:'AS-00000001',number:'EQ-001',name:'Synthetic Equipment',company:'شركة اختبار',journal:'JV-2026-000001',date:'2026-02-28',currency:'SAR',kind,costMinor:1200000,accumulatedMinor:kind==='Acquisition'?0:33334,bookMinor:kind==='Acquisition'?1200000:1166666,residualMinor:0,...(kind==='Acquisition'?{source:'Paid Acquisition',receipt:'ASSET-RECEIPT'}:kind==='Depreciation'?{depreciationMinor:16667}:{proceedsMinor:1000000,gainMinor:0,lossMinor:166666,reason:'Sale'})};
console.log(renderReferenceAssetVoucher(doc,{tenant:doc.tenant,capabilities:['print:preview']}));
"""
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ["NEXT_CHROMIUM_BINARY"],args=["--no-sandbox"])
    for i,kind in enumerate(["Acquisition","Depreciation","Disposal"]):
        html=subprocess.check_output(["node","--input-type=module","-e",script,kind],cwd=repo,text=True)
        page=browser.new_page();page.set_content(html);path=Path(tmp)/f"{i}.pdf";page.pdf(path=path,prefer_css_page_size=True,print_background=True);page.close()
        text=subprocess.check_output(["pdftotext","-layout",str(path),"-"],text=True)
        pages=int(next(l.split(":")[1] for l in subprocess.check_output(["pdfinfo",str(path)],text=True).splitlines() if l.startswith("Pages:")))
        assert pages==1 and "EQ-001" in text and "SAR 12,000.00" in text and "BOOK ACCOUNTING ONLY" in text
        if kind=="Acquisition": assert "ASSET-RECEIPT" in text
        if kind=="Depreciation": assert "SAR 166.67" in text and "SAR 11,666.66" in text
        if kind=="Disposal": assert "SAR 1,666.66" in text and "SAR 10,000.00" in text
        print("PDF PASS",kind,pages)
    browser.close()
