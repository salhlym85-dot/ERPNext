import os,sys,time,json
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/');timings={}
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox']);ctx=b.new_context(ignore_https_errors=True,viewport={'width':1440,'height':950});page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(url+'/login');page.locator('#login').fill('inventoryperf');page.locator('#key').fill(os.environ['NEXT_INVENTORY_PERF_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk')
 def measure(name,fn):t=time.monotonic();fn();timings[name]=round((time.monotonic()-t)*1000,1)
 def inventory():page.locator('.modulegrid [data-view=inventory]').click();expect(page.get_by_role('heading',name='المخزون والجرد',exact=True)).to_be_visible(timeout=30000);page.get_by_role('button',name='دليل الأصناف',exact=True).click();expect(page.locator('#screen tbody tr')).to_have_count(25);expect(page.locator('#screen tbody')).to_contain_text('ITEM-00000')
 measure('catalog',inventory)
 def search():page.get_by_role('searchbox',name='بحث بالرمز أو الاسم أو المستند').fill('ITEM-04999');expect(page.locator('#screen tbody tr')).to_have_count(1,timeout=30000);expect(page.locator('#screen tbody tr')).to_contain_text('ITEM-04999')
 measure('search_last_item',search)
 page.get_by_role('button',name='مسح التصفية',exact=True).click();expect(page.locator('#screen tbody tr')).to_have_count(25)
 # Exact page-one CSV is the entire filtered register; no UI page truncation.
 csv=page.evaluate("""async()=>{const r=await fetch('/api/inventory-export',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tab:'catalog',query:'',warehouse:'',status:'All',page:1})});if(!r.ok)throw Error(r.status);return await r.text()}""");assert 'ITEM-04999' in csv and len(csv.splitlines())>=5001
 page.get_by_role('button',name='الحركات',exact=True).click();expect(page.locator('#screen tbody tr')).to_have_count(25,timeout=30000)
 def history_search():
  page.get_by_role('searchbox',name='بحث بالرمز أو الاسم أو المستند').fill('ITEM-00999');expect(page.locator('#screen tbody tr')).to_have_count(3,timeout=30000)
 measure('history_filter',history_search)
 csv2=page.evaluate("""async()=>{const r=await fetch('/api/inventory-export',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tab:'entries',query:'',warehouse:'',status:'All',page:1})});if(!r.ok)throw Error(r.status);return await r.text()}""");assert len(csv2.splitlines())==3001
 timings['entry_csv_rows']=len(csv2.splitlines())-1
 assert not errors,errors;timings['csv_rows']=len(csv.splitlines())-1;print(json.dumps(timings));b.close()
