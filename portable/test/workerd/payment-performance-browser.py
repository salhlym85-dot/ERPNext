import os,sys,time,json,csv,io,tempfile,subprocess,unicodedata,re
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/');timings={}
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox'])
 ctx=b.new_context(viewport={'width':1440,'height':950});page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 def measure(name,fn):
  t=time.monotonic();v=fn();timings[name]=round((time.monotonic()-t)*1000,1);return v
 def login():
  page.goto(url+'/login');page.locator('#login').fill('paymentperf');page.locator('#key').fill(os.environ['NEXT_PAYMENT_PERF_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk',timeout=30000)
 measure('login',login)
 panel=page.locator('#screen .workspace-panel').filter(has=page.get_by_role('heading',name='السندات',exact=True))
 def open_payments():
  page.locator('.modulegrid [data-view=payments]').click();expect(page.get_by_role('heading',name='المدفوعات',exact=True)).to_be_visible(timeout=30000);expect(panel.locator('tbody tr')).to_have_count(50,timeout=30000);expect(page.locator('.pagination')).to_contain_text('3300 سجل')
 measure('history_first',open_payments)
 def next_page():
  page.get_by_role('button',name='التالي',exact=True).click();expect(page.locator('.pagination')).to_contain_text('2 / 66',timeout=30000)
 measure('history_next',next_page)
 def search():
  page.locator('input[name=query]').fill('قبض');page.get_by_role('button',name='عرض',exact=True).click();expect(page.locator('.pagination')).to_contain_text('3000 سجل',timeout=30000)
 measure('filter_arabic',search)
 page.locator('input[name=query]').fill('');page.get_by_role('button',name='عرض',exact=True).click();expect(page.locator('.pagination')).to_contain_text('3300 سجل',timeout=30000)
 def export():
  content=page.evaluate("""async()=>{const body={from:'2026-01-01',to:'2026-12-31',asOf:'2026-12-31',tab:'history',side:'All',query:'',party:'',page:1,status:'All'};const r=await fetch('/api/payment-export',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(!r.ok)throw Error(r.status);return await r.text()}""")
  rows=list(csv.reader(io.StringIO(content.lstrip('\ufeff'))));ids=[r[0] for r in rows[1:3301]];assert len(ids)==3300 and len(set(ids))==3300;return ids
 ids=measure('full_csv',export)
 def print_pdf():
  page.locator('.payment-register-tools summary').click()
  with ctx.expect_page() as popup:page.get_by_role('button',name='طباعة النتائج').click()
  printed=popup.value;printed.wait_for_load_state('load',timeout=60000);expect(printed.locator('table').first.locator('tbody tr')).to_have_count(3300,timeout=60000)
  with tempfile.TemporaryDirectory() as d:
   pdf=str(Path(d)/'payments.pdf');printed.pdf(path=pdf,prefer_css_page_size=True);info=subprocess.check_output(['pdfinfo',pdf],text=True);pages=int(re.search(r'^Pages:\s+(\d+)',info,re.M).group(1));text=subprocess.check_output(['pdftotext',pdf,'-'],text=True);text=''.join(c for c in text if unicodedata.category(c)!='Cf');missing=[i for i in ids if i not in text];assert not missing,missing[:5];timings['pdf_pages']=pages
  printed.close()
 measure('full_pdf',print_pdf)
 page.get_by_role('button',name='الذمم وأعمارها').click();expect(page.get_by_role('heading',name='الأرصدة حسب المستند')).to_be_visible(timeout=30000)
 page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
 assert not errors,errors;timings['exported_ids']=len(ids);print(json.dumps(timings));b.close()
