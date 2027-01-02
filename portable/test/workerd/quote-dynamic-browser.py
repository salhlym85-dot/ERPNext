import os,sys,pathlib
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/');out=pathlib.Path(os.environ.get('NEXT_QUOTE_OUTPUT','/tmp/next-quote-dynamic'));out.mkdir(exist_ok=True)
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox']);page=browser.new_page(viewport={'width':1440,'height':950});errs=[];page.on('pageerror',lambda e:errs.append(str(e)));page.on('dialog',lambda d:d.accept())
 page.goto(url+'/login');page.locator('#login').fill('quoteowner');page.locator('#key').fill(os.environ['NEXT_QUOTE_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk');page.locator('.modulegrid [data-view=sales]').click();page.locator('[data-stage=quotes]').click();page.get_by_role('button',name='عرض سعر جديد',exact=True).click();f=page.locator('#screen form')
 expect(f.locator('[name=item]')).to_have_count(0);expect(f.locator('[name=equipment]')).to_have_count(0);expect(f.get_by_role('button',name='حفظ المستند')).to_be_disabled();page.screenshot(path=str(out/'empty-ar.png'),full_page=True)
 f.locator('[name=party]').select_option('C')
 f.get_by_role('button',name='إضافة منتج').click();f.locator('[name=item]').select_option('PRODUCT');f.locator('[name=quantity]').fill('2');f.locator('[name=unitPrice]').fill('100')
 f.get_by_role('button',name='إضافة قسم').click();f.locator('.quote-layout-section input').fill('Equipment package')
 f.get_by_role('button',name='إضافة معدة').click();f.locator('[name=equipment]').select_option(os.environ['NEXT_QUOTE_EQUIPMENT']);f.locator('[name=quantity]').nth(1).fill('3');f.locator('[name=unitPrice]').nth(1).fill('50')
 f.get_by_role('button',name='إضافة ملاحظة').click();f.locator('.quote-layout-note textarea').fill('Customer approved display note')
 f.locator('.quote-layout-section').get_by_role('button',name='نقل لأعلى').click();expect(f.locator('.quote-layout-table tbody tr').first).to_have_class('quote-layout-section')
 for w in [1440,1024,390,320]:
  page.set_viewport_size({'width':w,'height':950});page.evaluate('window.scrollTo(0,0)');assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),w;page.screenshot(path=str(out/f'form-ar-{w}.png'),full_page=True)
 page.locator('#language-toggle').click();expect(f.get_by_role('button',name='Add product')).to_be_visible();expect(f.get_by_role('button',name='Add equipment')).to_be_visible();expect(f.locator('.quote-layout-section input')).to_have_value('Equipment package')
 for w in [1440,390,320]:
  page.set_viewport_size({'width':w,'height':950});page.evaluate('window.scrollTo(0,0)');assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),w;page.screenshot(path=str(out/f'form-en-{w}.png'),full_page=True)
 page.set_viewport_size({'width':1440,'height':950});page.locator('#language-toggle').click();f.get_by_role('button',name='حفظ المستند').click();expect(page.get_by_text('تم الحفظ بنجاح',exact=True)).to_be_visible();assert not errs,errs
 browser.close();print('CHROMIUM PASS: empty quote, actual product/equipment and display rows, row ordering, bilingual responsive view, posting')
