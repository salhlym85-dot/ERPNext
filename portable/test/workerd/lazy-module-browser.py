import os,sys,json,time,urllib.parse
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/')
modules={'reports':'reports-screen.mjs','documents':'documents-screen.mjs','approvals':'approvals-screen.mjs','manufacturing':'manufacturing-screen.mjs','rental':'rental-screen.mjs','assets':'asset-screen.mjs','projects':'project-screen.mjs','settings':'settings-screen.mjs','payroll':'payroll-screen.mjs','hr':'hr-screen.mjs','expenses':'expense-screen.mjs','payments':'payment-screen.mjs','accounting':'accounting-screen.mjs','pos':'pos-screen.mjs','inventory':'inventory-screen.mjs'}
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox']);ctx=b.new_context(ignore_https_errors=True,viewport={'width':1440,'height':950});page=ctx.new_page();requests=[];errors=[];page.on('request',lambda r:requests.append(urllib.parse.urlparse(r.url).path.rsplit('/',1)[-1]));page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(url+'/login');page.locator('#login').fill('lazyowner');page.locator('#key').fill(os.environ['NEXT_LAZY_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk');expect(page.get_by_role('heading',name='مساحة العمل',exact=True)).to_be_visible();assert not (set(modules.values())|{'commercial-list-view.mjs','document-workbench.mjs','print-settings.mjs'})&set(requests),requests
 initial=list(requests)
 def home():page.locator('.wordmark').click();expect(page.get_by_role('heading',name='مساحة العمل',exact=True)).to_be_visible(timeout=30000)
 # A failed import must leave the launcher intact and retry on a fresh URL.
 failed=[]
 def fail(route):
  if not failed:failed.append(True);route.abort()
  else:route.continue_()
 page.route('**/expense-screen.mjs*',fail);page.locator('.modulegrid [data-view=expenses]').click();expect(page.locator('#screen')).to_have_attribute('aria-busy','false',timeout=30000);expect(page.get_by_role('heading',name='مساحة العمل',exact=True)).to_be_visible()
 page.locator('.modulegrid [data-view=expenses]').click();expect(page.locator('#screen')).to_have_attribute('aria-busy','false',timeout=30000);expect(page.get_by_role('heading',name='المصروفات',exact=True)).to_be_visible(timeout=30000);page.unroute('**/expense-screen.mjs*',fail);home()
 seen={'expenses'}
 for view,file in modules.items():
  if view=='expenses':continue
  before=len(requests);page.locator('.modulegrid [data-view='+view+']').click();expect(page.locator('#screen')).to_have_attribute('aria-busy','false',timeout=30000);expect(page.get_by_role('heading',name='مساحة العمل',exact=True)).to_have_count(0);assert file in requests[before:],(view,requests[before:])
  seen.add(view);remaining=set(modules.values())-{modules[k] for k in seen};assert not remaining.intersection(requests),(view,remaining.intersection(requests))
  home();before=requests.count(file);page.locator('.modulegrid [data-view='+view+']').click();expect(page.locator('#screen')).to_have_attribute('aria-busy','false',timeout=30000);assert requests.count(file)==before;home()
 assert 'print-settings.mjs' in requests and 'commercial-list-view.mjs' not in requests and 'document-workbench.mjs' not in requests
 page.locator('.modulegrid [data-view=sales]').click();page.locator('[data-stage=sales]').click();expect(page.locator('#screen')).to_have_attribute('aria-busy','false',timeout=30000);assert 'commercial-list-view.mjs' in requests and 'document-workbench.mjs' in requests;home()
 assert not errors,errors;print(json.dumps({'initialModuleRequests':len(set(modules.values())&set(initial)),'modulesOpened':len(seen),'retry':bool(failed),'uniqueInitialRequests':len(set(initial))}));b.close()
