"""Render actual PDFs using Chromium and verify every reference and totals.
Run from repository root with NEXT_CHROMIUM_BINARY and LD_LIBRARY_PATH."""
import os, subprocess, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
repo = Path(__file__).resolve().parents[3]
script = """
import {renderReferenceAllocationVoucher,renderReferenceAdvanceVoucher} from './portable/src/reference-print-preview.mjs';
const count=Number(process.argv[1]),credit=process.argv[2]==='credit',refund=process.argv[2].endsWith('refund'),advance=process.argv[2].endsWith('advance');
const allocations=Array.from({length:count},(_,i)=>({invoice:'INV-UNIQUE-'+String(i+1).padStart(4,'0'),amountMinor:1000}));
const doc={tenant:'print-test',id:credit?'CA-PRINT-TEST':'RC-PRINT-TEST',date:'2026-12-31',company:'شركة اختبار',party:'عميل تجريبي',kind:credit?'Credit Allocation':refund?'Credit Refund':'Allocated Payment',direction:process.argv[2]==='customer-refund'?'Pay':'Receive',currency:'SAR',amountMinor:count*1000,allocations,...(credit?{credit:'CN-ORIGINAL-TEST'}:{account:'1105 - Bank'})};
if(advance){doc.kind=process.argv[2]==='customer-advance'?'Customer Advance':'Supplier Advance';doc.direction=doc.kind==='Customer Advance'?'Receive':'Pay';console.log(renderReferenceAdvanceVoucher(doc,{tenant:doc.tenant,capabilities:['print:preview']}));}else console.log(renderReferenceAllocationVoucher(doc,{tenant:doc.tenant,capabilities:['print:preview']}));
"""
with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ["NEXT_CHROMIUM_BINARY"], args=["--no-sandbox"])
    for count, kind in [(2,"payment"), (100,"payment"), (2,"credit"), (100,"credit"), (2,"customer-refund"), (100,"customer-refund"), (2,"supplier-refund"), (100,"supplier-refund"), (2,"customer-advance"), (2,"supplier-advance")]:
        html = subprocess.check_output(["node","--input-type=module","-e",script,str(count),kind], cwd=repo, text=True)
        page = browser.new_page()
        page.set_content(html)
        path = Path(tmp) / f"{kind}-{count}.pdf"
        page.pdf(path=path, prefer_css_page_size=True, print_background=True)
        page.close()
        text = subprocess.check_output(["pdftotext","-layout",str(path),"-"],text=True)
        pages = int(next(line.split(":")[1] for line in subprocess.check_output(["pdfinfo",str(path)],text=True).splitlines() if line.startswith("Pages:")))
        assert (pages == 1 if count == 2 else pages > 1), (kind,count,pages)
        if not kind.endswith("advance"):
            for i in range(1,count+1):
                ref=f"INV-UNIQUE-{i:04d}"
                assert text.count(ref)==1, (kind,ref,text.count(ref))
        assert f"{count*10:,.2f}" in text
        if kind=="credit":
            assert "CN-ORIGINAL-TEST" in text and "NON-CASH ALLOCATION" in text and "Receipt Voucher" not in text
        elif kind=="customer-refund": assert "Customer Refund Voucher" in text and "Credit note reference" in text and "1105 - Bank" in text
        elif kind=="supplier-refund": assert "Supplier Refund Receipt" in text and "Credit note reference" in text and "1105 - Bank" in text
        elif kind=="customer-advance": assert "Customer Advance Receipt" in text and "ACCOUNTING ONLY" in text
        elif kind=="supplier-advance": assert "Supplier Advance Payment" in text and "ACCOUNTING ONLY" in text
        else: assert "Receipt Voucher" in text and "1105 - Bank" in text
        print(f"PDF PASS {kind}, {pages} pages, exact total and applicable reference markers")
    browser.close()
