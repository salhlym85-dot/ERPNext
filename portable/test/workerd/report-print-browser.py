import os,sys,urllib.parse,fitz
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/');invoice=sys.argv[2]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox']);ctx=b.new_context(ignore_https_errors=True);page=ctx.new_page()
 page.goto(url+'/login');page.locator('#login').fill('reportowner');page.locator('#key').fill(os.environ['NEXT_REPORT_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk')
 q={'id':'sales','query':invoice,'from':'2026-01-01','to':'2026-12-31','selector':'','month':'','status':'All','page':'1'}
 def pdf():
  response=page.goto(url+'/api/reports-document?'+urllib.parse.urlencode(q));assert response.status==200;expect(page.locator('h1')).to_be_visible();expect(page.locator('.next-report-letterhead')).to_be_visible()
  return fitz.open(stream=page.pdf(print_background=True,prefer_css_page_size=True),filetype='pdf')
 small=pdf();assert len(small)==1;assert invoice in small[0].get_text();small.close()
 q['query']='';large=pdf();assert len(large)>1;texts=[x.get_text() for x in large];assert all(t.strip() for t in texts)
 ids=page.locator('tbody tr td:first-child').all_text_contents();assert len(ids)==1007
 full=' '.join(texts)
 for id in ids:assert id in full,id
 for index,txt in enumerate(texts,1):
  # Page margin boxes are emitted by Chromium with page counts; strip direction markers.
  clean=''.join(c for c in txt if c not in '\u200e\u200f\u202a\u202b\u202c\u2066\u2067\u2069')
  assert str(index) in clean and str(len(large)) in clean, (index,len(large))
 print(f'PASS: actual A4 report PDF, one short page and {len(large)} nonempty pages, all {len(ids)} document identifiers')
 large.close();b.close()
