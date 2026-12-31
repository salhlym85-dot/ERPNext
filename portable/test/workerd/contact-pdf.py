import os,sys,json,subprocess
from playwright.sync_api import sync_playwright
url=sys.argv[1].rstrip('/')
ids=json.loads(os.environ['NEXT_PDF_IDS'])
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox','--disable-dev-shm-usage']);ctx=browser.new_context(ignore_https_errors=url.startswith('https://127.0.0.1:'))
 p=ctx.new_page();p.goto(url+'/login');p.locator('#login').fill('contactowner');p.locator('#key').fill(os.environ['NEXT_PDF_KEY']);p.locator('#auth-submit').click();p.wait_for_url('**/desk',timeout=10000);response=p.goto(url+'/api/contact-statement-print?code=C&kind=Customer&from=2026-12-31&to=2026-12-31');assert response.status==200,response.status;p.evaluate('document.fonts.ready');out='/tmp/next-contact-statement-large.pdf';p.pdf(path=out,format='A4',prefer_css_page_size=True);browser.close()
 info=subprocess.check_output(['pdfinfo',out],text=True);pages=int(next(x.split()[-1] for x in info.splitlines() if x.startswith('Pages:')));assert pages>=2,pages
 text=subprocess.check_output(['pdftotext',out,'-'],text=True);missing=[x for x in ids if text.count(x)!=1];assert not missing,missing
 print(f'PDF PASS: {len(ids)} unique actual invoice numbers preserved exactly once across {pages} A4 pages')
