"""Actual expense and reversal PDF pagination and exact content checks."""
import os, subprocess, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
repo=Path(__file__).resolve().parents[3]
script="""
import {renderReferenceExpenseVoucher} from './portable/src/reference-print-preview.mjs';
const count=Number(process.argv[1]),reverse=process.argv[2]==='reverse';
const doc={tenant:'test-print',id:'JV-EXPENSE-TEST',company:'شركة اختبار',date:'2026-12-31',payee:'Office Store',reference:'REC-123',memo:'Office expenses',account:'1105 - Bank',currency:'SAR',kind:reverse?'Expense Reversal':'Paid Expense',amountMinor:count*1000,lines:Array.from({length:count},(_,i)=>({account:'EXP-UNIQUE-'+String(i+1).padStart(3,'0'),amountMinor:1000})),...(reverse?{original:'JV-ORIGINAL',reason:'Receipt voided'}:{})};
console.log(renderReferenceExpenseVoucher(doc,{tenant:doc.tenant,capabilities:['print:preview']}));
"""
with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ["NEXT_CHROMIUM_BINARY"],args=["--no-sandbox"])
    for count,kind in [(1,"expense"),(50,"expense"),(1,"reverse"),(50,"reverse")]:
        source=subprocess.check_output(["node","--input-type=module","-e",script,str(count),kind],cwd=repo,text=True)
        page=browser.new_page();page.set_content(source)
        path=Path(tmp)/f"{kind}-{count}.pdf";page.pdf(path=path,prefer_css_page_size=True,print_background=True);page.close()
        text=subprocess.check_output(["pdftotext","-layout",str(path),"-"],text=True)
        pages=int(next(line.split(":")[1] for line in subprocess.check_output(["pdfinfo",str(path)],text=True).splitlines() if line.startswith("Pages:")))
        assert (pages==1 if count==1 else pages>1),(count,kind,pages)
        assert f"{count*10:,.2f}" in text and "ACCOUNTING ONLY" in text and "REC-123" in text
        if kind=="reverse": assert "Expense Reversal" in text and "JV-ORIGINAL" in text
        else: assert "Paid Expense Voucher" in text
        for i in range(1,count+1): assert text.count(f"EXP-UNIQUE-{i:03d}")==1
        print(f"PDF PASS {kind}, {count} lines, {pages} pages")
    browser.close()
