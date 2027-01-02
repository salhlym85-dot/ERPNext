import os,sys,time,json,urllib.parse,fitz
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/');times={}
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox']);ctx=b.new_context(ignore_https_errors=True,viewport={'width':1440,'height':950});page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 def measure(name,fn):
  t=time.monotonic();fn();times[name]=round((time.monotonic()-t)*1000,1)
 measure('login_page',lambda:page.goto(url+'/login'));page.locator('#login').fill('performanceowner');page.locator('#key').fill(os.environ['NEXT_PERF_KEY'])
 def login():page.locator('#auth-submit').click();page.wait_for_url('**/desk');expect(page.get_by_role('heading',name='مساحة العمل',exact=True)).to_be_visible(timeout=30000)
 measure('login_to_dashboard',login)
 def sales():page.locator('.modulegrid [data-view=sales]').click();page.locator('[data-stage=sales]').click();expect(page.locator('.commercial-register-table tbody tr').first).to_be_visible(timeout=30000)
 measure('sales_first_page',sales);assert page.locator('.commercial-register-table tbody tr').count()<=100
 def filter_search():page.get_by_role('searchbox',name='بحث برقم المستند، العميل أو مرجع الفاتورة').fill('SI-2026-004999');expect(page.locator('.commercial-register-table')).to_contain_text('SI-2026-004999',timeout=30000)
 measure('sales_text_filter',filter_search)
 def global_search():page.locator('#global-search').fill('SI-2026-004998');expect(page.locator('#search-results')).to_contain_text('SI-2026-004998',timeout=30000)
 measure('global_search',global_search)
 def reload():page.reload();expect(page.get_by_role('heading',name='مساحة العمل',exact=True)).to_be_visible(timeout=30000)
 measure('reload_dashboard',reload)
 q={'id':'sales','query':'','from':'2026-01-01','to':'2026-12-31','selector':'','month':'','status':'All','page':'1'}
 def report():r=page.goto(url+'/api/reports-document?'+urllib.parse.urlencode(q),timeout=60000);assert r.status==200;expect(page.locator('h1')).to_be_visible(timeout=60000)
 measure('large_report_html',report);ids=page.locator('tbody tr td:first-child').all_text_contents();assert len(ids)>=5000
 start=time.monotonic();pdf=fitz.open(stream=page.pdf(print_background=True,prefer_css_page_size=True),filetype='pdf');times['large_report_pdf']=round((time.monotonic()-start)*1000,1)
 texts=[x.get_text() for x in pdf];assert all(x.strip() for x in texts);full=' '.join(texts);assert all(i in full for i in ids);times['pdf_pages']=len(pdf);times['report_rows']=len(ids);pdf.close();assert not errors,errors;print(json.dumps(times));b.close()
