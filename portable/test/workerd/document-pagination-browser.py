import json,os,sys,fitz
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
url=sys.argv[1].rstrip('/');out=Path(os.environ.get('NEXT_DOCUMENT_PROOF_DIR','/tmp/next-document-pagination'));out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ['NEXT_CHROMIUM_BINARY'],args=['--no-sandbox'])
    page=b.new_context(ignore_https_errors=True,viewport={'width':1280,'height':900}).new_page()
    page.goto(url+'/login');page.locator('#login').fill('reportowner');page.locator('#key').fill(os.environ['NEXT_REPORT_KEY']);page.locator('#auth-submit').click();page.wait_for_url('**/desk')
    count=0
    for name,route,ref in json.loads(os.environ['NEXT_DOCUMENT_PRINTS']):
        response=page.goto(url+'/api/'+route);assert response.status==200,(name,response.status,page.locator('body').inner_text()[:200]);page.evaluate('document.fonts.ready')
        if name in ['claim','rental','bom','production-order','kitchen','pos-receipt','pos-58','pos-58-refund']:
            expect(page.locator('.next-operational-identity')).to_contain_text('شركة اختبار المستندات')
            if name=='pos-receipt':
                expect(page.locator('.next-operational-identity')).not_to_contain_text('شركة اختبار التقارير')
                expect(page.locator('.pos-grand-total')).to_contain_text('11.50')
            else: expect(page.locator('.next-operational-identity')).to_contain_text('شركة اختبار التقارير')
            if name=='pos-58': expect(page.locator('.pos-grand-total')).to_contain_text('23.00')
            if name=='pos-58-refund': expect(page.locator('.pos-grand-total')).to_contain_text('11.50')
        pdf=fitz.open(stream=page.pdf(print_background=True,prefer_css_page_size=True),filetype='pdf')
        assert len(pdf)>=1 and all(x.get_text().strip() for x in pdf),name
        dims=pdf[0].rect
        if abs(min(dims.width,dims.height)-595.28)<3:
            assert page.locator('style[data-next-page-numbers]').count()==1,name
            assert len(pdf)==1,(name,len(pdf))
            assert ref in pdf[0].get_text().replace('\n',''),(name,ref)
        else:
            assert name in ['pos-receipt','kitchen','pos-58','pos-58-refund'],(name,dims)
            assert min(abs(dims.width-58*72/25.4),abs(dims.width-80*72/25.4))<3,(name,dims)
            assert page.locator('style[data-next-page-numbers]').count()==0,name
            if name.startswith('pos-58'): assert abs(dims.width-58*72/25.4)<3 and len(pdf)==1,(name,dims,len(pdf))
        pdf[0].get_pixmap(matrix=fitz.Matrix(1,1)).save(out/(name+'.png'));pdf.close();count+=1
    print(f'PASS: {count} actual A4/thermal fiscal and operational document PDFs, no empty pages; source references and paper preserved')
    b.close()
