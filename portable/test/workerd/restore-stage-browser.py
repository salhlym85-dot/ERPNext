"""Recover a real encrypted archive larger than the old UI limit in Chromium."""
import os,sys
from playwright.sync_api import sync_playwright,expect
url,archive,expected=sys.argv[1:];url=url.rstrip('/')
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox','--disable-dev-shm-usage']);ctx=browser.new_context(viewport={'width':390,'height':844});page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(url+'/login');page.locator('#switch').click();page.locator('#login').fill('stagebrowser');page.locator('#auth-submit').click();expect(page.locator('#generated')).to_be_visible();page.locator('#key-saved').check();page.locator('#continue').click();page.wait_for_url('**/desk');panel=page.locator('.workspace-panel').filter(has=page.get_by_role('heading',name='استعادة نسخة محفوظة'));expect(panel).to_be_visible();panel.locator('input[name=archive]').set_input_files(archive);panel.locator('input[name=passphrase]').fill('isolated-stage-test-phrase');panel.get_by_role('button',name='استعادة والتحقق').click();expect(page.get_by_role('heading',name='مساحة العمل',exact=True)).to_be_visible(timeout=90000)
 result=page.evaluate("async()=>{const s=await (await fetch('/api/state')).json();return {count:s.documents.length,balance:s.ledger.reduce((n,l)=>n+l.debit-l.credit,0)}}");assert result=={'count':int(expected),'balance':0},result;assert not errors,errors;print('CHROMIUM large encrypted restore PASS: '+str(result));browser.close()
