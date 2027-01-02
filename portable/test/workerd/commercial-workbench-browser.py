from ui_nav import open_rail_module
import os,sys,io,subprocess,fitz,urllib.parse
from pathlib import Path
from PIL import Image,ImageDraw
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/');out=Path(os.environ['NEXT_WORKBENCH_OUTPUT']);out.mkdir(parents=True,exist_ok=True);date=os.environ['NEXT_WORKBENCH_DATE']
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox','--disable-dev-shm-usage'])
 ctx=browser.new_context(viewport={'width':1440,'height':950},ignore_https_errors=True)
 page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(url+'/login');page.locator('#login').fill('workbenchowner');page.locator('#key').fill(os.environ['NEXT_WORKBENCH_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk')
 expect(page.locator('.modulegrid [data-view=quotes]')).to_have_count(0)
 expect(page.locator('#screen .home-dashboard,#screen .fiscal-due-banner,#screen .home-recent')).to_have_count(0)
 page.locator('#notice-button').click();expect(page.locator('#notice-panel .notice-reminders')).to_be_visible();expect(page.locator('#notice-panel').get_by_text('النسخ الاحتياطي الشهري غير مفعّل',exact=False)).to_be_visible();page.locator('#notice-panel').get_by_role('button',name='إغلاق',exact=True).click()
 page.locator('.modulegrid [data-view=sales]').click();expect(page.locator('[data-stage=salesOverview]')).to_have_attribute('aria-current','page');expect(page.locator('.commercial-overview-kpis .commercial-kpi')).to_have_count(4);expect(page.locator('.commercial-register-table')).to_have_count(0)
 page.locator('.wordmark').click();expect(page.locator('.modulegrid')).to_be_visible()
 page.locator('.modulegrid [data-view=settings]').click()
 page.locator('.settings-navigation').get_by_role('button',name='هوية المنشأة والمطبوعات',exact=True).click()
 panel=page.locator('.workspace-panel').filter(has=page.get_by_role('heading',name='هوية المنشأة والمطبوعات',exact=True))
 f=panel.locator('form');expect(f).to_be_visible()
 for k,v in {'nameAr':'شركة الاختبار التجارية','nameEn':'Example Trading Ltd','commercialId':'7000123456','address':'شارع المنشأة التجريبي، الخبر','phone':'0500000000','email':'office@example.invalid','website':'example.invalid','contactName':'مسؤول التواصل التجريبي','contactTitle':'مدير المبيعات','contactEmail':'sales@example.invalid','footer':'تذييل المنشأة'}.items():f.locator('[name="'+k+'"]').fill(v)
 image=Image.new('RGB',(180,60),'white');draw=ImageDraw.Draw(image);draw.rectangle((10,10,170,50),fill='#825133');draw.text((40,22),'EXAMPLE',fill='white');buf=io.BytesIO();image.save(buf,format='PNG')
 f.get_by_label('شعار المنشأة',exact=True).set_input_files({'name':'synthetic-logo.png','mimeType':'image/png','buffer':buf.getvalue()});expect(f.locator('.print-logo-settings img')).to_be_visible()
 expect(f.locator('.print-letterhead-preview .letterhead-sample-watermark')).to_be_visible()
 expect(f.get_by_role('button',name='حفظ هوية المطبوعات')).to_be_enabled()
 for label,size in [('هيدر المنشأة',(1000,160)),('فوتر المنشأة',(1000,80))]:
  image=Image.new('RGB',size,'white');d=ImageDraw.Draw(image);d.rectangle((10,10,size[0]-10,size[1]-10),fill='#123e70');d.rectangle((30,20,180,size[1]-20),fill='#e57913');d.text((220,30),'Example corporate letterhead',fill='white');b=io.BytesIO();image.save(b,format='PNG')
  f.get_by_label(label,exact=True).set_input_files({'name':'synthetic-letterhead.png','mimeType':'image/png','buffer':b.getvalue()});expect(f.get_by_role('button',name='حفظ هوية المطبوعات')).to_be_enabled()
 expect(f.locator('.letterhead-sample-top img')).to_be_visible();expect(f.locator('.letterhead-sample-bottom img')).to_be_visible()
 assert all(abs(int(f.locator('[name=accent]').input_value()[i:i+2],16)-v)<16 for i,v in zip((1,3,5),(18,62,112))), f.locator('[name=accent]').input_value()
 f.locator('[name=unifiedNumber]').fill('7001112223')

 expect(f.locator('.print-default-terms')).to_have_count(1);expect(f.locator('[name=quotation_attention],[name=quotation_reference],[name=purchaseOrder_conditions],[name=invoice_paymentTerms]')).to_have_count(0)
 f.get_by_text('الشروط الافتراضية · عرض السعر',exact=True).click();f.locator('[name=quoteValidityDays]').fill('30');f.locator('[name=quotation_paymentDays]').fill('45');f.locator('[name=quotation_paymentTerms]').fill('45 يومًا من تاريخ الفاتورة');f.locator('[name=quotation_deliveryTerms]').fill('ثلاثة أيام بعد أمر الشراء');f.locator('[name=quotation_intro]').fill('يسرنا تقديم عرضنا التجاري وفق المواصفات المطلوبة.')
 f.locator('[name=quotation_conditions]').fill('\n'.join([f'شرط تجريبي {i+1}: حسب الاتفاق المعتمد.' for i in range(11)]));page.evaluate('scrollTo(0,0)');page.screenshot(path=str(out/'sales-default-terms-settings.png'),full_page=True)
 f.get_by_role('button',name='حفظ هوية المطبوعات').click();expect(panel.get_by_text('تم حفظ هوية المطبوعات.',exact=True)).to_be_visible()
 open_rail_module(page,"sales");expect(page.locator('.rail [data-view=quotes]')).to_have_count(0)
 page.locator('[data-stage=sales-physical]').click();expect(page.locator('select[name=kind]')).to_have_value('Physical');expect(page.locator('[data-stage=sales-physical]')).to_have_attribute('aria-current','page')
 page.locator('[data-stage=sales-adjustments]').click();expect(page.locator('select[name=kind]')).to_have_value('Adjustments')
 page.locator('[data-stage=quotes]').click();expect(page.locator('[data-stage=quotes]')).to_have_attribute('aria-current','page')
 page.get_by_role('button',name='عرض سعر جديد').click();page.locator('[data-activity=Services]').click();page.get_by_role('button',name='إضافة خدمة').click();form=page.locator('#screen form');form.locator('select[name=party]').select_option('C')
 for i in range(5):
  if i:form.get_by_role('button',name='إضافة خدمة').click()
  form.locator('select[name=item]').nth(i).select_option('S'+str(i+1));form.locator('select[name=billingUnit]').nth(i).select_option(['hour','day','week','month','trip'][i]);form.locator('input[name=quantity]').nth(i).fill('1');form.locator('input[name=unitPrice]').nth(i).fill(str(100*(i+1)))
 form.locator('.commercial-print-fields summary').click()
 expect(form.locator('[name=printValidUntil]')).not_to_have_value('')
 expect(form.locator('[name=printPaymentDays]')).to_have_value('45')
 expect(form.locator('[name=print_paymentTerms]')).to_have_value('45 يومًا من تاريخ الفاتورة')
 form.locator('[name=print_attention]').fill('مهندس العميل التجريبي');form.locator('[name=print_reference]').fill('RFQ-TEST-01')
 form.get_by_role('button',name='حفظ المستند').click();expect(page.locator('#screen tbody tr')).to_have_count(1)
 expect(page.locator('.rail [data-rail-domain]')).to_have_count(6)
 expect(page.locator('.domain-menu:visible')).to_have_count(0)
 page.evaluate('scrollTo(0,0)');page.screenshot(path=str(out/'sales-register-layout.png'),full_page=True)
 row=page.locator('.commercial-register-table tbody tr').first
 original=row.get_attribute('data-record-id');expect(row.locator('button')).to_have_count(1);expect(page.locator('.commercial-register-table iframe')).to_have_count(0);expect(row.get_by_role('button',name='معاينة',exact=True)).to_have_count(0)
 with page.expect_download() as exported:page.get_by_role('button',name='تصدير CSV',exact=True).click()
 path=out/'exported-quotes.csv';exported.value.save_as(path);assert original in path.read_text(encoding='utf-8-sig')
 row.locator('td').nth(2).click()
 expect(page.locator('.document-workbench')).to_have_attribute('data-document-id',original)
 page.get_by_role('button',name='تعديل عرض السعر',exact=True).click()
 form=page.locator('#screen form');expect(form.locator('input[name=unitPrice]').first).to_have_value('100');form.locator('input[name=unitPrice]').first.fill('101');form.locator('[name=revisionNo]').fill('01')
 form.get_by_role('button',name='حفظ المستند').click();expect(page.locator('.document-workbench')).to_have_attribute('data-document-id',original);expect(page.get_by_text('Revise no 01',exact=True).first).to_be_visible()
 page.get_by_role('button',name='رجوع',exact=True).click();expect(page.locator('.commercial-register-table tbody tr')).to_have_count(1);page.locator('[data-record-id="'+original+'"]').locator('.sales-doc-link').press('Enter')

 wb=page.locator('.document-workbench');expect(wb).to_be_visible();qid=wb.get_attribute('data-document-id');expect(wb.locator('.document-preview-name')).to_have_text(qid)
 frame=page.frame_locator('.document-preview-area iframe');expect(frame.get_by_text('شركة الاختبار التجارية',exact=True)).to_be_visible();expect(frame.get_by_text('45 يومًا من تاريخ الفاتورة',exact=True)).to_be_visible();expect(frame.locator('.next-sheet-header-image')).to_be_visible();expect(frame.locator('.next-sheet-watermark')).to_be_visible();expect(frame.locator('.next-sheet-brand-footer img')).to_be_visible();expect(frame.get_by_text('45 يوم / days',exact=True)).to_be_visible()
 assert frame.locator('body').evaluate('(b)=>b.ownerDocument.documentElement.scrollWidth<=b.ownerDocument.documentElement.clientWidth')
 orig_width=wb.locator('.document-preview-area iframe').evaluate('(e)=>e.getBoundingClientRect().width')
 wb.get_by_role('button',name='+',exact=True).click();expect(wb.locator('.preview-zoom-label')).to_have_text('125%')
 assert abs(wb.locator('.document-preview-area iframe').evaluate('(e)=>e.getBoundingClientRect().width')/orig_width-1.25)<0.02
 wb.get_by_role('button',name='ملاءمة',exact=True).click();expect(wb.locator('.preview-zoom-label')).to_have_text('100%')
 wb.get_by_role('button',name='−',exact=True).click();expect(wb.locator('.preview-zoom-label')).to_have_text('75%')
 assert abs(wb.locator('.document-preview-area iframe').evaluate('(e)=>e.getBoundingClientRect().width')/orig_width-0.75)<0.02
 wb.get_by_role('button',name='ملاءمة',exact=True).click()

 wb.get_by_role('button',name='توسيع',exact=True).click();expect(wb.locator('.document-preview-card')).to_have_class(__import__('re').compile(r'(?=.*preview-expanded).*'))
 page.keyboard.press('Escape');expect(wb.locator('.document-preview-card')).not_to_have_class(__import__('re').compile(r'(?=.*preview-expanded).*'))

 page.screenshot(path=str(out/'quote-workbench-1440.png'),full_page=True)
 with ctx.expect_page() as popup:page.get_by_role('button',name='معاينة وطباعة',exact=True).click()
 pdf=popup.value;pdf.wait_for_load_state();assert 'INTERNAL DOCUMENT' not in pdf.locator('body').inner_text();expect(pdf.get_by_text('مهندس العميل التجريبي',exact=True)).to_be_visible();expect(pdf.get_by_text('RFQ-TEST-01',exact=True)).to_be_visible();expect(pdf.get_by_text('رقم المراجعة / Revise no',exact=True)).to_be_visible();pdf.pdf(path=str(out/'quote-short.pdf'),prefer_css_page_size=True,print_background=False);pdf.close()
 info=subprocess.check_output(['pdfinfo',str(out/'quote-short.pdf')],text=True);assert 'Pages:           1' in info,info
 shortpdf=fitz.open(out/'quote-short.pdf');assert qid in shortpdf[0].get_text() and '1 / 1' in shortpdf[0].get_text();assert len(shortpdf[0].get_image_info())==3,'letterhead images must print even without background graphics';shortpdf[0].get_pixmap().save(str(out/'quote-short-printed.png'));shortpdf.close()
 page.locator('[name=customerPO]').fill('CUSTOMER-PO-77');page.once('dialog',lambda d:d.accept());page.get_by_role('button',name='تحويل إلى أمر بيع',exact=True).click()
 order=wb.locator('.document-related tbody tr').filter(has_text='أمر بيع');expect(order).to_have_count(1);expect(page.get_by_role('button',name='تعديل عرض السعر',exact=True)).to_have_count(0);oid=order.locator('[data-preview-record]').inner_text();order.locator('[data-preview-record]').click()
 expect(wb.locator('.document-preview-name')).to_have_text(oid);expect(wb).to_have_attribute('data-document-id',qid)
 expect(page.frame_locator('.document-preview-area iframe').get_by_text('أمر بيع',exact=True).first).to_be_visible();expect(page.frame_locator('.document-preview-area iframe').get_by_text('CUSTOMER-PO-77',exact=True)).to_be_visible();expect(page.frame_locator('.document-preview-area iframe').get_by_text('RFQ-TEST-01',exact=True)).to_have_count(0)
 order.get_by_role('button',name='فتح',exact=True).click();expect(wb).to_have_attribute('data-document-id',oid)
 page.locator('form').filter(has=page.get_by_role('button',name='ترحيل فاتورة الخدمة',exact=True)).locator('[name=reference]').fill('Customer signed service acceptance');page.once('dialog',lambda d:d.accept());page.get_by_role('button',name='ترحيل فاتورة الخدمة',exact=True).click()
 inv=wb.locator('.document-related tbody tr').filter(has_text='فاتورة مبيعات');expect(inv).to_have_count(1);iid=inv.locator('[data-preview-record]').inner_text();inv.locator('[data-preview-record]').click()
 expect(page.frame_locator('.document-preview-area iframe').get_by_text('NOT A TAX INVOICE',exact=False)).to_be_visible();expect(page.frame_locator('.document-preview-area iframe').get_by_text('45 يومًا من تاريخ الفاتورة',exact=True)).to_be_visible();expect(page.frame_locator('.document-preview-area iframe').get_by_text('شرط تجريبي 1:',exact=False)).to_have_count(0)
 expect(wb.locator('.document-related tbody tr').filter(has_text='فاتورة مبيعات')).to_have_count(1)
 expect(page.frame_locator('.document-preview-area iframe').locator('.next-sheet-tax-ids')).to_contain_text('7001112223')
 expect(page.frame_locator('.document-preview-area iframe').locator('.next-sheet-tax-ids')).to_contain_text('7000123456')
 page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 expect(page.frame_locator('.document-preview-area iframe').get_by_text('NOT A TAX INVOICE',exact=False)).to_be_visible()
 assert page.locator('.document-related tbody td:nth-child(2)').first.evaluate('(e)=>e.getBoundingClientRect().width>90')
 page.evaluate('scrollTo(0,0)');page.screenshot(path=str(out/'order-workbench-390.png'),full_page=True)
 page.locator('#menu').click();expect(page.locator('.rail')).to_be_visible();expect(page.locator('#scrim')).to_be_visible()
 open_rail_module(page,'sales');expect(page.locator('.rail')).to_be_hidden();expect(page.locator('#scrim')).to_be_hidden()
 expect(page.locator('.commercial-register-table')).to_be_visible();assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 page.set_viewport_size({'width':1440,'height':950})
 open_rail_module(page,'sales',overview=True);expect(page.locator('[data-stage=salesOverview]')).to_have_attribute('aria-current','page');expect(page.locator('.commercial-pipeline .commercial-stage-card')).to_have_count(3);expect(page.locator('.overview-recent-row').filter(has_text=qid)).to_be_visible()
 page.locator('select[name=dashboardScope]').select_option('today');expect(page.locator('.commercial-overview-head p')).to_contain_text(date);expect(page.locator('.overview-recent-row').filter(has_text=qid)).to_be_visible()
 for width in (1440,390,320):
  page.set_viewport_size({'width':width,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),width;page.screenshot(path=str(out/f'sales-overview-{width}.png'),full_page=True)
 page.set_viewport_size({'width':1440,'height':950});open_rail_module(page,'purchases',overview=True);expect(page.locator('[data-stage=purchaseOverview]')).to_have_attribute('aria-current','page');expect(page.locator('.commercial-pipeline .commercial-stage-card')).to_have_count(2)
 page.locator('[data-stage=purchaseOrders]').click();expect(page.get_by_role('heading',name='أوامر الشراء',exact=True)).to_be_visible()
 page.get_by_role('button',name='أمر شراء جديد').click();poform=page.locator('#screen form');poform.locator('[name=party]').select_option('S');poform.locator('[name=item]').select_option('S1');poform.locator('[name=quantity]').fill('2');poform.locator('[name=unitPrice]').fill('90');poform.locator('.commercial-print-fields summary').click();expect(poform.locator('[name=print_conditions]')).to_have_count(0);expect(poform.locator('[name=printPaymentDays]')).to_have_value('');expect(poform.locator('[name=print_paymentTerms]')).to_have_value('');expect(poform.locator('[name=print_deliveryTerms]')).to_have_value('');poform.locator('[name=print_reference]').fill('VENDOR-QUOTE-88');poform.locator('[name=print_deliveryTerms]').fill('بوابة الاستلام المطلوبة');poform.locator('[name=print_intro]').fill('طلب توريد خدمة');page.screenshot(path=str(out/'purchase-order-fields.png'),full_page=True);poform.get_by_role('button',name='حفظ المستند').click();expect(page.locator('.commercial-register-table tbody tr')).to_have_count(1);page.locator('.commercial-register-table tbody tr').first.locator('.sales-doc-link').click();wb=page.locator('.document-workbench');expect(wb).to_be_visible();expect(wb.get_by_text('بيانات طلب الشراء',exact=True)).to_be_visible();pf=page.frame_locator('.document-preview-area iframe');expect(pf.get_by_text('المنشأة طالبة الشراء / Buyer',exact=True)).to_be_visible();expect(pf.get_by_text('VENDOR-QUOTE-88',exact=True)).to_be_visible();expect(pf.get_by_text('بوابة الاستلام المطلوبة',exact=True)).to_be_visible();expect(pf.get_by_text('45 يومًا من تاريخ الفاتورة',exact=True)).to_have_count(0)
 page.locator('[name=billingReference]').first.fill('SUP-INVOICE-44');page.locator('[name=billingPaymentDays]').first.fill('60');page.locator('[name=billingPaymentTerms]').first.fill('شروط المورد الفعلية');page.once('dialog',lambda d:d.accept());page.get_by_role('button',name='ترحيل فاتورة كاملة',exact=True).click();vendor=wb.locator('.document-related tbody tr').filter(has_text='فاتورة مشتريات');expect(vendor).to_have_count(1);vendor.locator('[data-preview-record]').click();vf=page.frame_locator('.document-preview-area iframe');expect(vf.get_by_text('سجل داخلي لفاتورة المورد / INTERNAL SUPPLIER INVOICE RECORD',exact=True)).to_be_visible();expect(vf.get_by_text('SUP-INVOICE-44',exact=True)).to_be_visible();expect(vf.get_by_text('شروط المورد الفعلية',exact=True)).to_be_visible();expect(vf.get_by_text('بوابة الاستلام المطلوبة',exact=True)).to_have_count(0);expect(vf.get_by_text('45 يومًا من تاريخ الفاتورة',exact=True)).to_have_count(0);page.screenshot(path=str(out/'supplier-invoice-preview.png'),full_page=True)
 long=page.evaluate('''async date=>{const r=await fetch('/api/trade',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'Quotation',requestId:'long-quote',date,party:'C',discount:'0',included:false,original:null,lines:Array.from({length:50},()=>({item:'S1',quantity:'1',unitPrice:'100'}))})});if(!r.ok)throw Error(await r.text());return (await r.json()).result.id}''',date)
 longpage=ctx.new_page();longpage.goto(url+'/api/print/'+long);longpage.pdf(path=str(out/'quote-long.pdf'),prefer_css_page_size=True,print_background=True);longpage.close()
 info=subprocess.check_output(['pdfinfo',str(out/'quote-long.pdf')],text=True);pg=int(next(l.split(':')[1].strip() for l in info.splitlines() if l.startswith('Pages:')));assert pg>1,info
 longpdf=fitz.open(out/'quote-long.pdf');assert len(longpdf)==pg
 for i,pdfpage in enumerate(longpdf,1):
  txt=pdfpage.get_text();assert long in txt and f'{pg} / {i}' in txt,(i,pg,txt[:100])
  imgs=pdfpage.get_image_info();assert len(imgs)==3,(i,imgs);assert min(im['bbox'][1] for im in imgs)<100 and max(im['bbox'][3] for im in imgs)>pdfpage.rect.height-80
 longpdf.close()
 # Authoritative report route (not a mock). Verify identity and no tax-ID
 # heading for ordinary reports, with all raster layers in native PDF print.
 report=ctx.new_page();q={'id':'trial','from':date[:4]+'-01-01','to':date,'query':'','selector':'','month':'','status':'All','page':1}
 response=report.goto(url+'/api/reports-document?'+urllib.parse.urlencode(q));assert response.status==200
 expect(report.locator('.next-sheet-header-image')).to_be_visible();expect(report.locator('.next-sheet-brand-footer img')).to_be_visible();expect(report.locator('.next-sheet-tax-ids')).to_have_count(0)
 report.pdf(path=str(out/'trial-letterhead.pdf'),prefer_css_page_size=True,print_background=False);report.close()
 rd=fitz.open(out/'trial-letterhead.pdf');assert all(len(p.get_image_info())>=3 for p in rd);rd[0].get_pixmap().save(str(out/'trial-letterhead.png'));rd.close()

 # Actual user workflow: cancel and delete the unconverted long quote;
 # released external number must not resolve the old internal URL.
 open_rail_module(page,'sales');page.locator('[data-stage=quotes]').click()
 row=page.locator('[data-record-id="'+long+'"]');expect(row).to_be_visible();row.locator('.sales-doc-link').click()
 expect(page.get_by_role('button',name='إلغاء عرض السعر',exact=True)).to_be_visible()
 page.once('dialog',lambda d:d.accept());page.get_by_role('button',name='إلغاء عرض السعر',exact=True).click()
 expect(page.locator('[data-record-id="'+long+'"]')).to_contain_text('ملغى');page.locator('[data-record-id="'+long+'"] .sales-doc-link').click()
 expect(page.get_by_role('button',name='تعديل عرض السعر',exact=True)).to_have_count(0)
 expect(page.get_by_role('button',name='تحويل إلى أمر بيع',exact=True)).to_have_count(0)
 expect(page.locator('.document-preview-area iframe')).to_have_count(0)
 page.once('dialog',lambda d:d.accept());page.get_by_role('button',name='حذف عرض السعر',exact=True).click()
 expect(page.locator('[data-record-id="'+long+'"]')).to_have_count(0)
 active=page.evaluate('async id=>(await fetch("/api/print/"+id)).status',qid);assert active==200,active;status=page.evaluate('async id=>(await fetch("/api/print/"+id)).status',long);assert status in [403,404,409],status
 page.get_by_role('button',name='عرض سعر جديد').click();page.locator('[data-activity=Services]').click();page.get_by_role('button',name='إضافة خدمة').click();f=page.locator('#screen form');f.locator('select[name=party]').select_option('C');f.locator('select[name=item]').select_option('S1');f.locator('input[name=quantity]').fill('1');f.locator('input[name=unitPrice]').fill('19');f.get_by_role('button',name='حفظ المستند').click()
 new=page.locator('.commercial-register-table tbody tr').first;expect(new.locator('.sales-doc-link')).to_have_text(long);replacement=new.get_attribute('data-record-id');assert replacement!=long
 new.locator('.sales-doc-link').click();expect(page.locator('.document-context-id')).to_have_text(long);expect(page.locator('.document-workbench')).to_have_attribute('data-document-id',replacement);expect(page.frame_locator('.document-preview-area iframe').get_by_text(long,exact=False).first).to_be_visible()
 page.screenshot(path=str(out/'quotation-number-reused.png'),full_page=True)
 print('CHROMIUM PASS: cancellation then deletion, old ID blocked, reallocated printed number has different internal identity')
 assert not errors,errors;browser.close();print('CHROMIUM PASS: domain rail, row open, scoped CSV download, same-number quotation revision and conversion lock, record-only preview/zoom/expanded view; actual company form + logo + 45 payment days + five selectable units, 5 lines and 11 terms one A4 page, 50 lines paginate, linked order/invoice same workspace, mobile without overflow')
