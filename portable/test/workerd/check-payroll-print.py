"""Chromium PDF proof for private payslips: exact totals and all deductions."""
import os, subprocess, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
repo=Path(__file__).resolve().parents[3]
script="""
import {renderReferencePayrollSlip} from './portable/src/reference-print-preview.mjs';
const count=Number(process.argv[1]),voided=process.argv[2]==='void';
const doc={tenant:'test-print',company:'شركة اختبار',run:'JV-2026-000001',employee:'EMP-00000001',employeeName:'Synthetic employee',department:'Operations',designation:'Clerk',currency:'SAR',month:'2026-12',activeDays:31,paidDays:31,baseMinor:400000,allowancesMinor:50000,overtimeMinor:3000,bonusMinor:10000,grossMinor:463000,deductions:Array.from({length:count},(_,i)=>({reason:'DED-UNIQUE-'+String(i+1).padStart(3,'0'),amountMinor:1000})),deductionMinor:count*1000,netMinor:463000-count*1000,employerMinor:2000,voided};
console.log(renderReferencePayrollSlip(doc,{tenant:doc.tenant,capabilities:['payroll:print']}));
"""
with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ["NEXT_CHROMIUM_BINARY"],args=["--no-sandbox"])
    for count,kind in [(1,"active"),(50,"active"),(1,"void"),(50,"void")]:
        html=subprocess.check_output(["node","--input-type=module","-e",script,str(count),kind],cwd=repo,text=True)
        page=browser.new_page();page.set_content(html)
        path=Path(tmp)/f"payroll-{kind}-{count}.pdf";page.pdf(path=path,prefer_css_page_size=True,print_background=True);page.close()
        text=subprocess.check_output(["pdftotext","-layout",str(path),"-"],text=True)
        pages=int(next(line.split(":")[1] for line in subprocess.check_output(["pdfinfo",str(path)],text=True).splitlines() if line.startswith("Pages:")))
        assert (pages==1 if count==1 else pages>1),(count,kind,pages)
        assert f"{(463000-count*1000)/100:,.2f}" in text and "CONFIDENTIAL" in text and "EMP-00000001" in text
        assert ("VOIDED" in text)==(kind=="void")
        for i in range(1,count+1): assert text.count(f"DED-UNIQUE-{i:03d}")==1
        print(f"PDF PASS {kind}, {count} deductions, {pages} pages")
    browser.close()
