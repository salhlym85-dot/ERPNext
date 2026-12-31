"""Chromium PDF proof for private employee expense claim and partial receipt."""
import os,subprocess,tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
repo=Path(__file__).resolve().parents[3]
script="""
import {renderReferenceClaimVoucher} from './portable/src/reference-print-preview.mjs';
const kind=process.argv[1],doc={tenant:'test',id:'JV-TEST',claim:'EC-00000001',employee:'EMP-00000001',employeeName:'Synthetic',payee:'Office Store',reference:'RECEIPT-UNIQUE',memo:'Office supply',currency:'SAR',kind,claimMinor:5000,amountMinor:kind==='Reimbursement'?2000:5000,date:'2026-12-31',status:kind==='Claim Void'?'Voided':'Approve'};
console.log(renderReferenceClaimVoucher(doc,{tenant:doc.tenant,capabilities:['claim:print']}));
"""
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ["NEXT_CHROMIUM_BINARY"],args=["--no-sandbox"])
    for i,kind in enumerate(["Claim","Reimbursement","Claim Void"]):
        html=subprocess.check_output(["node","--input-type=module","-e",script,kind],cwd=repo,text=True)
        page=browser.new_page();page.set_content(html);path=Path(tmp)/f"{i}.pdf";page.pdf(path=path,prefer_css_page_size=True,print_background=True);page.close()
        text=subprocess.check_output(["pdftotext","-layout",str(path),"-"],text=True)
        pages=int(next(l.split(":")[1] for l in subprocess.check_output(["pdfinfo",str(path)],text=True).splitlines() if l.startswith("Pages:")))
        assert pages==1 and "RECEIPT-UNIQUE" in text and "SAR 50.00" in text and "CONFIDENTIAL" in text
        if kind=="Reimbursement": assert "SAR 20.00" in text and "Reimbursement Voucher" in text
        print("PDF PASS",kind,pages)
    browser.close()
