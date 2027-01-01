import os,sys
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox'])
 page=b.new_context(viewport={'width':1440,'height':950},ignore_https_errors=True).new_page();page.on('dialog',lambda d:d.accept())
 page.goto(url+'/login');page.locator('#login').fill('approvalowner');page.locator('#key').fill(os.environ['NEXT_APPROVAL_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk');page.locator('.modulegrid [data-view=approvals]').click()
 expect(page.get_by_role('heading',name='مركز الموافقات',exact=True)).to_be_visible()
 queue=page.locator('.inventory-detail-center')
 first=queue.get_by_role('row').nth(1);ref1=first.locator('td').nth(4).inner_text();first.get_by_role('checkbox').check();expect(page.get_by_role('heading',name='المطالبات المحددة للمراجعة')).to_be_visible()
 queue.get_by_role('button',name='التالي',exact=True).click();second=queue.get_by_role('row').nth(1);expect(second).not_to_contain_text(ref1);ref2=second.locator('td').nth(4).inner_text();assert ref1!=ref2
 second.get_by_role('checkbox').check();panel=page.locator('section').filter(has=page.get_by_role('heading',name='المطالبات المحددة للمراجعة',exact=True));expect(panel).to_contain_text(ref1);expect(panel).to_contain_text(ref2)
 page.screenshot(path='/tmp/next-approval-batch-desktop.png',full_page=True)
 f=panel.locator('form');f.locator('[name=date]').fill('2026-12-31');f.locator('[name=kind]').select_option('Reject');f.locator('[name=reason]').fill('Synthetic batch review')
 f.get_by_role('button',name='تنفيذ القرار الجماعي').click();expect(page.locator('#status')).to_have_text('تم الحفظ بنجاح',timeout=15000);expect(page.get_by_role('heading',name='المطالبات المحددة للمراجعة')).to_have_count(0)
 print('PASS: actual cross-page approval selection and atomic two-claim rejection from the central queue')
 b.close()
