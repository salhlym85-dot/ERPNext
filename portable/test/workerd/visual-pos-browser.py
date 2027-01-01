import os,sys
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
out=Path(os.environ['NEXT_VISUAL_OUTPUT']);out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox','--disable-dev-shm-usage'])
 ctx=browser.new_context(ignore_https_errors=True,viewport={'width':1440,'height':900});page=ctx.new_page()
 page.goto(sys.argv[1].rstrip('/')+'/login');page.locator('#login').fill('visualowner');page.locator('#key').fill(os.environ['NEXT_VISUAL_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk');page.locator('.modulegrid [data-view=accounting]').click()
 doc=os.environ['NEXT_VISUAL_POS_DOCUMENT'];receipt=os.environ['NEXT_VISUAL_POS_RECEIPT']
 row=page.locator('#screen tbody tr').filter(has_text=doc).first;row.get_by_role('button',name='فتح القيد').click();expect(page.get_by_role('heading',name='القيد · '+doc,exact=True)).to_be_visible()
 page.get_by_role('button',name='فتح المستند التشغيلي').click()
 expect(page.get_by_role('heading',name='نقطة البيع',exact=True)).to_be_visible();expect(page.get_by_text(receipt,exact=False).first).to_be_visible()
 page.screenshot(path=str(out/'pos-linked-desktop.png'),full_page=True)
 page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');page.screenshot(path=str(out/'pos-linked-mobile.png'),full_page=True)
 browser.close()
print('PASS exact accounting-to-POS source; linked receipt visible desktop/mobile')
