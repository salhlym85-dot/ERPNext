// Apply pagination only to the trusted server-rendered A4 documents.
// Do not alter source rows, authoritative totals, existing margins or thermal paper.
export function paginateA4Document(html,reference=''){
 if(typeof html!=='string'||!/@page\s*\{[^}]*\bsize\s*:\s*A4\b/i.test(html)||!/<\/head>/i.test(html)||html.includes('data-next-page-numbers'))return html;
 const ref=typeof reference==='string'&&/^[A-Za-z0-9:_-]{1,100}$/.test(reference)?reference:'';
 const hasBrandedFooter=html.includes('data-next-printed-footer');
 if(hasBrandedFooter)html=html.replace('/*next-sheet-reference*/',ref?'"'+ref+' · " ':'');
 const style='<style data-next-page-numbers>@font-face{font-family:NextPageArabic;src:url(/NotoSansArabic-Regular.ttf);font-weight:400;font-display:swap}@page{'+(hasBrandedFooter?'':'@bottom-center{content:"صفحة " counter(page) " / " counter(pages);font:9px NextPageArabic,Segoe UI,Arial,sans-serif;color:#6d5949}')+(ref&&!hasBrandedFooter?'@bottom-left{content:"'+ref+'";font:9px Segoe UI,Arial,sans-serif;color:#6d5949;white-space:nowrap}':'')+'}</style>';
 return html.replace(/<\/head>/i,()=>style+'</head>');
}
