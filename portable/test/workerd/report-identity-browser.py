# Synthetic tenant only. Render each actual internal report, not mock HTML.
import json,os,sys,urllib.parse,fitz
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/')
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox'])
    ctx=b.new_context(ignore_https_errors=True,viewport={'width':1280,'height':900})
    page=ctx.new_page()
    page.goto(url+'/login');page.locator('#login').fill('reportowner');page.locator('#key').fill(os.environ['NEXT_REPORT_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk')
    queries=json.loads(os.environ['NEXT_REPORT_QUERIES']);count=0
    for rid,route,q in [(q['id'],'reports-print',q) for q in queries]+[(route,route,q) for route,q in json.loads(os.environ.get('NEXT_DIRECT_PRINTS','[]'))]:
        r=page.goto(url+'/api/'+route+'?'+urllib.parse.urlencode(q));assert r.status==200,(rid,r.status,page.locator('body').inner_text()[:200])
        expect(page.locator('.next-report-letterhead')).to_be_visible()
        if route.endswith('-preview'): assert r.headers['x-frame-options']=='SAMEORIGIN',route
        expect(page.locator('.next-report-footer')).to_contain_text('نموذج تذييل التقرير')
        page.evaluate('document.fonts.ready')
        assert page.evaluate('document.fonts.check("12px NextReportArabic", "شركة")'),rid
        pdf=fitz.open(stream=page.pdf(print_background=True,prefer_css_page_size=True),filetype='pdf')
        assert len(pdf)>=1 and all(x.get_text().strip() for x in pdf),rid
        for pg in pdf:
            w,h=pg.rect.width,pg.rect.height
            assert abs(max(w,h)-841.89)<3 and abs(min(w,h)-595.28)<3,(rid,w,h)
        if rid in ['trial','sales','stock','attendance','payroll','bank','projects','manufacturing','hr-profile-print','payroll-payment-print','documents-print']:
            pdf[0].get_pixmap(matrix=fitz.Matrix(1,1)).save('/tmp/next-print-'+rid+'.png')
        count+=1;pdf.close()
    print(f'PASS: {count} actual A4 internal report and direct print routes, Arabic fonts, company/footer and nonempty PDF pages')
    b.close()
