import os,sys,json,time,re
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox']);ctx=b.new_context(viewport={'width':1440,'height':950});page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(url+'/login');page.locator('#login').fill('lookupowner');page.locator('#key').fill(os.environ['NEXT_LOOKUP_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk',timeout=30000)
 page.locator('.modulegrid [data-view=payments]').click();expect(page.get_by_role('heading',name='المدفوعات',exact=True)).to_be_visible(timeout=30000)
 page.get_by_role('button',name='قبض وصرف وتسوية',exact=True).click();expect(page.get_by_role('heading',name='اختيار الجهة')).to_be_visible(timeout=30000)
 picker=page.locator('select[name=party]');search=page.get_by_role('searchbox',name='بحث عن جهة');expect(search).to_be_visible();expect(picker.locator('option')).to_have_count(51,timeout=30000)
 t=time.monotonic();search.fill('عميل ٤٩٩٩');expect(picker.locator('option[value="SYN-04999"]')).to_have_count(1,timeout=30000);expect(picker.locator('option')).to_have_count(2);elapsed=round((time.monotonic()-t)*1000,1)
 picker.select_option('SYN-04999');page.get_by_role('button',name='فتح التسويات').click();expect(page.get_by_role('heading',name=re.compile('عميل 4999'))).to_be_visible(timeout=30000);expect(picker).to_have_value('SYN-04999')
 page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
 assert not errors,errors;print(json.dumps({'lookup_ms':elapsed,'initial_options':51,'selected':'SYN-04999'}));b.close()
