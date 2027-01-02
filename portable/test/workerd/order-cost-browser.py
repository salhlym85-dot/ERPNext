import os,sys
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/');order=os.environ['NEXT_ORDER_ID'];cost=os.environ['NEXT_ORDER_COST']
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox']);ctx=browser.new_context(viewport={'width':1440,'height':950});page=ctx.new_page();errs=[];page.on('pageerror',lambda e:(errs.append(str(e)),print('PAGEERROR',str(e),flush=True)));page.on('console',lambda m:print('CONSOLE',m.type,m.text,flush=True) if m.type=='error' else None);page.on('response',lambda r:print('HTTP',r.status,r.url,flush=True) if r.status>=400 else None);page.on('dialog',lambda d:d.accept())
 page.goto(url+'/login');page.locator('#login').fill('ordercostowner');page.locator('#key').fill(os.environ['NEXT_ORDER_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk')
 page.locator('.modulegrid [data-view=sales]').click();page.locator('[data-stage=salesOrders]').click();expect(page.get_by_role('heading',name='أوامر البيع',exact=True)).to_be_visible();page.get_by_role('button',name=order,exact=True).click()
 profit=page.locator('.order-profitability');expect(profit.get_by_role('heading',name='الربحية والتدفقات الفعلية لأمر البيع')).to_be_visible();expect(profit.get_by_text('SAR 600.00',exact=True).first).to_be_visible()
 profit.locator('details summary').click();profit.get_by_role('button',name='تكاليف فعلية متاحة للتخصيص').click();expect(profit.get_by_text(cost,exact=True)).to_be_visible()
 profit.locator('tbody tr').filter(has_text=cost).get_by_role('button',name='تخصيص',exact=True).click()
 f=profit.locator('form');f.locator('[name=amount]').fill('25');f.locator('[name=reason]').fill('Verified order cost');page.locator('#language-toggle').click();expect(f.get_by_role('button',name='Confirm allocation')).to_be_visible();expect(f.locator('[name=amount]')).to_have_value('25');expect(f.locator('[name=reason]')).to_have_value('Verified order cost');f.get_by_role('button',name='Confirm allocation').click()
 expect(profit.get_by_role('heading',name='Sales order profitability and actual flows')).to_be_visible();expect(profit.get_by_text('SAR 25.00',exact=True).first).to_be_visible();expect(profit.get_by_text('SAR 575.00',exact=True).first).to_be_visible()
 page.screenshot(path='/tmp/next-order-profit-screen.png',full_page=True)
 profit.locator('details summary').click();expect(profit.get_by_text(cost,exact=True)).to_be_visible();profit.locator('tbody tr').filter(has_text=cost).get_by_role('button',name='Cancel allocation',exact=True).click();f=profit.locator('form');f.locator('[name=reason]').fill('Correct analytical attribution');f.get_by_role('button',name='Cancel allocation').click()
 expect(profit.get_by_text('SAR 600.00',exact=True).first).to_be_visible()
 page.locator('[data-stage=quotes]').click();page.get_by_role('button',name=os.environ['NEXT_ORDER_QUOTE'],exact=True).click();expect(profit.get_by_text('Read-only results from linked Sales Order',exact=False)).to_be_visible();expect(profit.locator('details')).to_have_count(0);expect(profit.get_by_text('SAR 600.00',exact=True).first).to_be_visible()
 page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1');assert not errs,errs
 browser.close();print('CHROMIUM PASS: Sales Order open, actual financial summary, explicit attribution/release, bilingual draft preserved, mobile')
