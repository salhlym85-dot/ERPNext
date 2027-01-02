import os,sys,json,time,tempfile,subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox']);ctx=b.new_context(viewport={'width':1440,'height':950});page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(url+'/login');page.locator('#login').fill('posperf');page.locator('#key').fill(os.environ['NEXT_POS_PERF_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk',timeout=30000)
 page.locator('.modulegrid [data-view=pos]').click();expect(page.get_by_role('heading',name='نقطة البيع',exact=True)).to_be_visible(timeout=30000);page.locator('.pos-table.available').click();expect(page.locator('.pos-product')).to_have_count(36,timeout=30000)
 customer=page.locator('select[name=customer]');page.get_by_role('searchbox',name='بحث عن عميل نقطة البيع').fill('عميل ٤٩٩٩');expect(customer.locator('option[value="C-04999"]')).to_have_count(1,timeout=30000);customer.select_option('C-04999')
 page.locator('.pos-product-pager').get_by_role('button',name='التالي').click();expect(page.locator('.pos-product-pager')).to_contain_text('2 / 56',timeout=30000)
 find=page.get_by_role('searchbox',name='بحث عن صنف أو رمز');t=time.monotonic();find.fill('صنف ١٩٩٩');expect(page.locator('.pos-product')).to_have_count(1,timeout=30000);expect(page.locator('.pos-product')).to_contain_text('P-01999');timing=round((time.monotonic()-t)*1000,1)
 find.fill('BAR-1999');find.press('Enter');expect(page.locator('.pos-table.occupied')).to_have_count(1,timeout=30000);expect(page.get_by_role('heading',name='الطلب · POS-D-',exact=False)).to_be_visible();expect(page.get_by_text('صنف 1999',exact=True).last).to_be_visible()
 page.locator('select[name=first]').select_option('CASH');page.locator('input[name=cash]').fill('23')
 with ctx.expect_page() as pop:page.get_by_role('button',name='اعتماد الدفع وطباعة الإيصال',exact=True).click()
 receipt=pop.value;receipt.wait_for_url('**/api/print/POS-X-*',timeout=30000)
 with tempfile.TemporaryDirectory() as d:
  path=str(Path(d)/'receipt.pdf');receipt.pdf(path=path,prefer_css_page_size=True);text=subprocess.check_output(['pdftotext',path,'-'],text=True);assert '23.00' in text or '23' in text
 receipt.close();expect(page.locator('.pos-table.available')).to_have_count(1,timeout=30000)
 recent=page.evaluate("""async()=>{const r=await fetch('/api/pos-screen',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({page:1,mode:'history'})});if(!r.ok)throw Error(r.status);return r.json()}""");assert json.loads(recent['pos']['sales'][0]['input'])['customer']=='C-04999'
 page.get_by_role('button',name='إعداد نقطة البيع',exact=True).click();expect(page.get_by_role('heading',name='تصنيفات الأصناف والباركود')).to_be_visible()
 panel=page.locator('#screen .workspace-panel').filter(has=page.get_by_role('heading',name='تصنيفات الأصناف والباركود',exact=True));panel.get_by_role('searchbox',name='بحث عن صنف للتصنيف').fill('P-04999');pick=panel.locator('select[name=item]');expect(pick.locator('option[value="P-04999"]')).to_have_count(1,timeout=30000);pick.select_option('P-04999');panel.locator('[name=category]').fill('منتجات جديدة');panel.locator('[name=barcode]').fill('BAR-4999');panel.get_by_role('button',name='حفظ التصنيف والباركود').click();expect(page.get_by_text('تم الحفظ بنجاح',exact=True)).to_be_visible(timeout=30000)
 price=page.locator('#screen .workspace-panel').filter(has=page.get_by_role('heading',name='تعيين سعر صنف',exact=True));price.get_by_role('searchbox',name='بحث عن صنف لتعيين السعر').fill('P-04999');pick=price.locator('select[name=item]');expect(pick.locator('option[value="P-04999"]')).to_have_count(1,timeout=30000);pick.select_option('P-04999');price.locator('[name=date]').fill('2027-01-02');price.locator('[name=price]').fill('12.00');price.get_by_role('button',name='حفظ السعر').click();expect(page.get_by_text('تم الحفظ بنجاح',exact=True)).to_be_visible(timeout=30000)
 page.get_by_role('button',name='الكاشير والطاولات',exact=True).click();page.locator('.pos-table.available').click();expect(page.locator('.pos-product')).to_have_count(36,timeout=30000);find=page.get_by_role('searchbox',name='بحث عن صنف أو رمز');find.fill('BAR-4999');
 with page.expect_response(lambda r:'/api/pos-products' in r.url and r.request.post_data_json.get('exact') is True) as response:find.press('Enter')
 scan=response.value;assert scan.ok,(scan.status, scan.text());assert scan.json()['rows'] and scan.json()['rows'][0]['code']=='P-04999' and scan.json()['rows'][0]['priceMinor']==1200,scan.json()
 expect(page.locator('.pos-table.occupied')).to_have_count(1,timeout=30000)
 expect(page.get_by_text('صنف 4999',exact=True).last).to_be_visible()
 expect(page.get_by_text('فرق التقريب',exact=True)).to_be_visible()
 page.locator('select[name=first]').select_option('CASH');page.locator('input[name=cash]').fill('12')
 with ctx.expect_page() as pop:page.get_by_role('button',name='اعتماد الدفع وطباعة الإيصال',exact=True).click()
 roundedReceipt=pop.value;roundedReceipt.wait_for_url('**/api/print/POS-X-*',timeout=30000);expect(roundedReceipt.get_by_text('12.00',exact=False).first).to_be_visible();expect(roundedReceipt.get_by_text('فرق التقريب',exact=False)).to_have_count(0)
 with tempfile.TemporaryDirectory() as d:
  path=str(Path(d)/'rounded.pdf');roundedReceipt.pdf(path=path,prefer_css_page_size=True);assert '12.00' in subprocess.check_output(['pdftotext',path,'-'],text=True)
 sale=roundedReceipt.url.rsplit('/',1)[-1];roundedReceipt.close();expect(page.locator('.pos-table.available')).to_have_count(1,timeout=30000)
 proof=page.evaluate("""async sale=>{const post=async(path,input)=>{const r=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});const body=await r.json();if(!r.ok)throw Error(JSON.stringify(body));return body};const till=await post('pos-screen',{page:1,mode:'till'}),shift=till.pos.shifts[0].id,lines=[{originalLineIndex:0,quantity:'1'}],quote=await post('pos-refund-quote',{shift,sale,lines});if(quote.totalMinor!==1200||quote.netMinor!==1043||quote.taxMinor!==157||quote.roundingMinor!==undefined)throw Error(JSON.stringify(quote));const result=await post('pos-refund',{requestId:'rounding-browser-refund',shift,sale,lines,payments:[{method:'CASH',amountMinor:1200}],reason:'Isolated browser rounding refund'});return result.result.id}""",sale)
 refundPage=ctx.new_page();refundPage.goto(url+'/api/print/'+proof);expect(refundPage.get_by_text('12.00',exact=False).first).to_be_visible();expect(refundPage.get_by_text('فرق التقريب',exact=False)).to_have_count(0);refundPage.close()
 page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1');assert not errors,errors;print(json.dumps({'search_ms':timing,'barcode_checkout':True,'receipt_pdf':True,'customer_lookup':True,'settings_lookup':True,'rounded_checkout_refund':True}));b.close()
