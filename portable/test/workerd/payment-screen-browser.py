import os,sys
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/');key=os.environ['NEXT_PAYMENT_KEY'];sale=os.environ['NEXT_PAYMENT_SALE'];sale2=os.environ['NEXT_PAYMENT_SALE2'];purchase=os.environ['NEXT_PAYMENT_PURCHASE']
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox'])
 ctx=browser.new_context(ignore_https_errors=url.startswith('https://127.0.0.1:'),viewport={'width':1440,'height':950})
 page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
 page.goto(url+'/login');page.locator('#login').fill('paymentowner');page.locator('#key').fill(key);page.locator('#auth-submit').click();page.wait_for_url('**/desk')
 page.locator('.modulegrid [data-view=payments]').click();expect(page.get_by_role('heading',name='المدفوعات',exact=True)).to_be_visible()
 page.get_by_role('button',name='قبض وصرف وتسوية',exact=True).click();expect(page.get_by_role('heading',name='اختيار الجهة')).to_be_visible()
 page.locator('select[name=party]').select_option('C');page.get_by_role('button',name='فتح التسويات').click();expect(page.locator('.payment-operation')).to_be_visible()
 f=page.locator('.payment-operation');f.locator('select[name=account]').select_option('1105');f.get_by_role('textbox',name='المبلغ المخصص '+sale,exact=True).fill('10');f.get_by_role('textbox',name='المبلغ المخصص '+sale2,exact=True).fill('20');f.get_by_role('button',name='اعتماد وترحيل').click();expect(page.get_by_text('تم الحفظ بنجاح',exact=True)).to_be_visible()
 page.get_by_role('button',name='دفعة مقدمة',exact=True).click();f=page.locator('.payment-operation');f.locator('select[name=account]').select_option('1102');f.locator('select[name=branch]').select_option('MAIN');f.locator('input[name=amount]').fill('20')
 def lost_advance(route):
  r=route.fetch();assert r.status==200;route.abort()
 page.route('**/api/advance',lost_advance);f.get_by_role('button',name='اعتماد وترحيل').click();expect(page.locator('#status')).to_contain_text('لم تتأكد نتيجة إرسال العملية');page.unroute('**/api/advance');page.locator('#status').get_by_role('button',name='التحقق من نفس العملية').click();expect(page.get_by_text('تم الحفظ بنجاح',exact=True)).to_be_visible();assert page.evaluate("async()=> (await (await fetch('/api/state')).json()).documents.filter(d=>d.kind==='Customer Advance').length")==1
 page.get_by_role('button',name='تخصيص رصيد دائن',exact=True).click();f=page.locator('.payment-operation');f.get_by_role('button',name='اختيار',exact=True).first.click();f.get_by_role('textbox',name='المبلغ المخصص '+sale,exact=True).fill('10');f.get_by_role('button',name='اعتماد وترحيل').click();expect(page.get_by_text('تم الحفظ بنجاح',exact=True)).to_be_visible()
 page.get_by_role('button',name='رد رصيد للعميل',exact=True).click();f=page.locator('.payment-operation');f.locator('select[name=account]').select_option('1102');f.locator('input[name^=amount-]').fill('5');f.get_by_role('button',name='اعتماد وترحيل').click();expect(page.get_by_text('تم الحفظ بنجاح',exact=True)).to_be_visible()
 page.locator('select[name=side]').select_option('Supplier');page.locator('select[name=party]').select_option('S');page.get_by_role('button',name='فتح التسويات').click();expect(page.get_by_role('button',name='سند صرف موزع',exact=True)).to_be_visible()
 page.get_by_role('button',name='سند صرف موزع',exact=True).click();f=page.locator('.payment-operation');f.locator('select[name=account]').select_option('1105');f.get_by_role('textbox',name='المبلغ المخصص '+purchase,exact=True).fill('10');f.get_by_role('button',name='اعتماد وترحيل').click();expect(page.get_by_text('تم الحفظ بنجاح',exact=True)).to_be_visible()
 page.get_by_role('button',name='سجل السندات',exact=True).click();page.locator('select[name=side]').select_option('All');page.get_by_role('button',name='عرض',exact=True).click();expect(page.locator('#screen .workspace-panel').filter(has=page.get_by_role('heading',name='السندات',exact=True)).locator('tbody tr')).to_have_count(5)
 page.get_by_role('button',name='فتح',exact=True).first.click();expect(page.get_by_role('heading',name='تفاصيل السند',exact=False)).to_be_visible()
 with ctx.expect_page() as popup:page.get_by_role('button',name='طباعة السند',exact=True).click()
 printed=popup.value;printed.wait_for_load_state();printed.pdf(path='/tmp/next-payment-voucher.pdf',prefer_css_page_size=True);printed.close()
 page.get_by_role('button',name='إغلاق التفاصيل').click();page.get_by_role('button',name='الذمم وأعمارها').click();expect(page.get_by_role('heading',name='أعمار الذمم حسب تاريخ المستند')).to_be_visible()
 with ctx.expect_page() as popup:page.get_by_role('button',name='طباعة النتائج').click()
 printed=popup.value;printed.wait_for_load_state();printed.pdf(path='/tmp/next-payment-aging.pdf',prefer_css_page_size=True);printed.close()
 expect(page.locator('#screen .insights')).to_have_count(1);page.screenshot(path='/tmp/next-payment-desktop.png',full_page=True);page.set_viewport_size({'width':390,'height':844});page.screenshot(path='/tmp/next-payment-mobile.png',full_page=True);assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
 assert not errors,errors
 browser.close();print('CHROMIUM PASS: multi-invoice cash collection, advance, credit allocation, refund, supplier disbursement, history, aging, actual PDF and mobile')
