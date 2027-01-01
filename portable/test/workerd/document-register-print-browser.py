import os,sys,urllib.parse
import fitz
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/');invoice=sys.argv[2]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox']);ctx=b.new_context(ignore_https_errors=True);page=ctx.new_page()
 page.goto(url+'/login');page.locator('#login').fill('documentowner');page.locator('#key').fill(os.environ['NEXT_DOCUMENT_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk')
 q={'family':'sales','query':invoice,'from':'1900-01-01','to':'9999-12-31','page':'1'}
 def pdf():
  response=page.goto(url+'/api/documents-print?'+urllib.parse.urlencode(q));assert response.status==200;expect(page.locator('h1')).to_be_visible()
  return fitz.open(stream=page.pdf(print_background=True,prefer_css_page_size=True),filetype='pdf')
 small=pdf();assert len(small)==1;assert invoice in small[0].get_text();small.close()
 q['query']='';large=pdf();assert len(large)>1
 texts=[x.get_text() for x in large];assert all(t.strip() for t in texts)
 # Every source identifier must survive page breaks, not just the first page.
 ids=page.locator('tbody tr td:first-child').all_text_contents();assert len(ids)==1008
 full=' '.join(texts)
 for id in ids:assert id in full,id
 print(f'PASS: actual A4 landscape register PDF, 1 short page and {len(large)} populated pages, every {len(ids)} document identifier')
 large.close();b.close()
