import os,sys,time,json,urllib.parse,fitz
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/');timings={}
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox']);ctx=b.new_context(ignore_https_errors=True,viewport={'width':1440,'height':950});page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(url+'/login');page.locator('#login').fill('contactperf');page.locator('#key').fill(os.environ['NEXT_CONTACT_PERF_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk')
 def measure(name,fn):t=time.monotonic();fn();timings[name]=round((time.monotonic()-t)*1000,1)
 def directory():page.locator('.modulegrid [data-view=contacts]').click();expect(page.locator('#screen tbody tr').first).to_be_visible(timeout=30000)
 measure('directory',directory);assert page.locator('#screen tbody tr').count()==25
 def search():page.get_by_role('searchbox',name='بحث في الجهات').fill('SYN-04999');expect(page.locator('#screen tbody tr')).to_have_count(1,timeout=30000)
 measure('search',search);expect(page.locator('#screen tbody tr')).to_contain_text('SYN-04999')
 def master():page.get_by_role('searchbox',name='بحث في الجهات').fill('Customer');expect(page.locator('#screen tbody tr').filter(has_text='Customer')).to_be_visible(timeout=30000);page.locator('#screen tbody tr').filter(has_text='Customer').get_by_role('button',name='فتح').click();expect(page.get_by_role('button',name='رجوع إلى الدليل')).to_be_visible(timeout=30000)
 measure('open_5000_document_contact',master)
 q={'code':'C','kind':'Customer','from':'2026-01-01','to':'2026-12-31'}
 def statement():response=page.goto(url+'/api/contact-statement-print?'+urllib.parse.urlencode(q),timeout=60000);assert response.status==200;expect(page.locator('h1')).to_be_visible(timeout=60000)
 measure('statement_html',statement);ids=page.locator('tbody tr td:nth-child(2)').all_text_contents();assert len(ids)>=5000
 t=time.monotonic();pdf=fitz.open(stream=page.pdf(print_background=True,prefer_css_page_size=True),filetype='pdf');timings['statement_pdf']=round((time.monotonic()-t)*1000,1);texts=[x.get_text() for x in pdf];full=' '.join(texts);assert all(i in full for i in ids);timings['pdf_pages']=len(pdf);timings['rows']=len(ids);pdf.close();assert not errors,errors;print(json.dumps(timings));b.close()
