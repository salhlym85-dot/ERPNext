import {applyCompanyLetterhead} from '../src/company-letterhead.mjs';
// A presentation envelope around the authoritative native report HTML.
// No totals, columns, filters or rows are recomputed or substituted.
import {REPORT_CATALOG} from './report-catalog.mjs';
import {reportFilters} from './report-preview.mjs';
import {companyPrintProfile,emptyPrintProfile} from './commercial-print-data.mjs';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function reportDocument(db,a,html,preview=false,query={},options={}){
 const english=options.language==='en';
 const profile=companyPrintProfile(db,a.tenant)??emptyPrintProfile(),company=db.rows('SELECT * FROM w_company WHERE tenant=?',a.tenant)[0];
 const name=profile.nameAr||profile.nameEn||company?.legal_name||'',accent=/^#[0-9a-f]{6}$/i.test(profile.accent)?profile.accent:'#825133';
 const logo=profile.logoData&&/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(profile.logoData)?'<img src="'+esc(profile.logoData)+'" alt="">':'';
 const contact=[profile.address||company?.city,profile.commercialId?'CR: '+profile.commercialId:'',company?.vat?'VAT: '+company.vat:'',profile.phone,profile.email,profile.website].filter(Boolean);
 const definition=REPORT_CATALOG.find(r=>r.id===query.id),filter=definition?reportFilters(definition):{},facts=[];
 if(filter.range&&query.from&&query.to)facts.push('الفترة: '+query.from+' — '+query.to);
 else if(filter.asOf&&query.to)facts.push('كما في: '+query.to);
 if(filter.month&&query.month)facts.push('الشهر: '+query.month);
 if(filter.search&&query.query?.trim())facts.push('البحث: '+query.query.trim());
 if(filter.selector&&query.selector)facts.push('المحدد: '+query.selector);
 if(filter.stockItem&&query.item)facts.push('الصنف: '+query.item);
 if(filter.statuses&&query.status&&query.status!=='All')facts.push('الحالة: '+(({Open:'مفتوح / مستحق',Settled:'مسدد',Credit:'رصيد دائن',Physical:'حركة مادية',Posted:'مرحل',Reconciled:'مطابق',Unreconciled:'غير مطابق',Partial:'مطابق جزئيًا',Active:'نشط',Inactive:'غير نشط',Receive:'قبض',Pay:'صرف',Allocation:'تسوية'})[query.status]||query.status));
 if(Array.isArray(a.roleProfile?.branchCodes)&&a.roleProfile.branchCodes.length)facts.push('الفروع: '+a.roleProfile.branchCodes.join('، '));
 else facts.push(english?'Scope: account permissions':'نطاق العرض: حسب صلاحيات الحساب');
 facts.push((english?'Printed: ':'تاريخ الطباعة: ')+new Date(Date.now()+10800000).toISOString().slice(0,10));
 let wide=options.preservePaper===true&&/@page\s*\{[^}]*size\s*:\s*A4\s+landscape/i.test(html);for(const row of html.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)){let columns=0;for(const cell of row[0].matchAll(/<th\b[^>]*>/gi))columns+=Number(/colspan=["']?(\d+)/i.exec(cell[0])?.[1])||1;if(columns>6&&!options.preservePaper){wide=true;break;}}
 const filtersBand='<div class="next-report-filters">'+facts.map(x=>'<bdi>'+esc(x)+'</bdi>').join('')+'</div>';
 const band='<section class="next-report-letterhead">'+logo+'<div><strong dir="auto">'+esc(name)+'</strong>'+(profile.nameEn&&profile.nameEn!==name?'<small dir="ltr">'+esc(profile.nameEn)+'</small>':'')+'<div class="next-report-contact">'+contact.map(x=>'<bdi>'+esc(x)+'</bdi>').join('')+'</div></div></section>'+filtersBand;
 const style='<style data-next-report>@font-face{font-family:NextReportArabic;src:url(/NotoSansArabic-Regular.ttf);font-weight:400;font-display:swap;unicode-range:U+0600-06FF,U+0750-077F,U+0870-089F,U+08A0-08FF,U+FB50-FDFF,U+FE70-FEFF}@font-face{font-family:NextReportArabic;src:url(/NotoSansArabic-Bold.ttf);font-weight:700;font-display:swap;unicode-range:U+0600-06FF,U+0750-077F,U+0870-089F,U+08A0-08FF,U+FB50-FDFF,U+FE70-FEFF}@page{size:A4 '+(wide?'landscape':'portrait')+';margin:11mm 11mm 14mm;@bottom-center{content:"'+(english?'Page ':'صفحة ')+'" counter(page) "'+(english?' of ':' من ')+'" counter(pages);font:9px NextReportArabic,Segoe UI,Arial,sans-serif;color:#6e5849}}.next-report-letterhead{display:flex;align-items:center;gap:12px;margin:0 0 8px;padding:5px 0 9px;border-bottom:2px solid '+accent+';break-inside:avoid}.next-report-letterhead strong{display:block;font:700 17px NextReportArabic,Segoe UI,Arial,sans-serif;color:'+accent+'}.next-report-letterhead small{display:block;font-size:10px}.next-report-letterhead img{max-width:140px;max-height:52px;object-fit:contain}.next-report-contact{display:flex;gap:5px 10px;flex-wrap:wrap;color:#655347;font-size:10px}.next-report-filters{display:flex;gap:4px 12px;flex-wrap:wrap;font-size:10px;color:#685448;margin:0 0 8px;padding:5px;border-bottom:1px solid #d9c6ad}.next-report-footer{border-top:1px solid '+accent+';margin-top:8px;padding-top:5px;font-size:9px;color:#675748;break-inside:avoid}html,body{font-family:NextReportArabic,Segoe UI,Arial,sans-serif;color:#302b25}body{margin:0;line-height:1.45;print-color-adjust:exact;-webkit-print-color-adjust:exact}h1{font-size:18pt;line-height:1.4;color:'+accent+'}h2{font-size:13pt;color:'+accent+'}h1[data-next-native-company]{font-size:10pt;font-weight:400;color:#685448;line-height:1.35;margin:2px 0}h1[data-next-native-company]+h2{font-size:17pt;margin:3px 0 5px;line-height:1.4}@media print{body{width:auto;max-width:none;margin:0}header+.summary{grid-template-columns:repeat('+ (wide?'4':'3') +',minmax(0,1fr));gap:3pt;margin:0 0 6pt}header+.summary div{padding:3pt 5pt}header+.summary b{margin-top:1pt}}table{max-width:100%;border-collapse:collapse}thead{display:table-header-group}thead th{background:#eee5d8;color:#372b22;border-top:1.5px solid '+accent+';border-bottom:1px solid #bdab95;font-weight:700}tbody tr:nth-child(even) td{background-color:#faf7f2}td,th{overflow-wrap:anywhere;vertical-align:top;font-variant-numeric:tabular-nums}tr{break-inside:avoid}h1,h2,h3{break-after:avoid}'+'</style>'+(preview?'<style data-next-preview-only>@media screen{html{background:#e8dfd1}body{box-sizing:border-box;background:#fff;width:'+(wide?1040:720)+'px;max-width:100%;min-height:'+(wide?740:1018)+'px;padding:18px;margin:0 auto;zoom:.35}}@media screen and (min-width:460px){body{zoom:.48}}@media screen and (min-width:650px){body{zoom:.65}}@media screen and (min-width:950px){body{zoom:.9}}</style>':'');
 const footer=profile.footer?'<footer class="next-report-footer">'+esc(profile.footer)+'</footer>':'';
 // A native generator may repeat the legal company as a large heading.
 // Keep that exact legal name but give the actual document title the visual priority.
 let rendered=html.replace(/<h1>([\s\S]*?)<\/h1>(\s*)<h2>/i,(all,title,gap)=>title===esc(company?.legal_name)?'<h1 data-next-native-company>'+title+'</h1>'+gap+'<h2>':all);
 if(/<\/head>/i.test(rendered))rendered=rendered.replace(/<\/head>/i,()=>style+'</head>');
 else if(/<\/style>/i.test(rendered))rendered=rendered.replace(/<\/style>/i,()=>'</style>'+style);
 else rendered=style+rendered;
 if(/<body(?:\s[^>]*)?>/i.test(rendered))rendered=rendered.replace(/<body(?:\s[^>]*)?>/i,m=>m+band);
 else if(/<header(?:\s[^>]*)?>/i.test(rendered))rendered=rendered.replace(/<header(?:\s[^>]*)?>/i,m=>band+m);
 else {const end=rendered.lastIndexOf('</style>');if(end>=0)rendered=rendered.slice(0,end+8)+band+rendered.slice(end+8);}
 // Keep the minus sign in front of the number inside right-to-left text.
 rendered=rendered.replace(/>(-\d[\d,]*(?:\.\d+)?)</g,(all,n)=>'><bdi dir="ltr">'+n+'</bdi><');
 if(footer)rendered=/<\/body>/i.test(rendered)?rendered.replace(/<\/body>/i,()=>footer+'</body>'):rendered.replace(/<\/html>/i,()=>footer+'</html>');
 return applyCompanyLetterhead(rendered,profile);
}
