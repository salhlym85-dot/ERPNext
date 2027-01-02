// Small, consistent line icons complement (never replace) the existing Arabic labels.
const paths={
 reverse:"M4 10h10a6 6 0 0 1 0 12h-3M9 5l-5 5 5 5",draft:"M14 2H5v20h14v-8M9 15l1-4 8-8 3 3-8 8-4 1Z",
 add:'M12 5v14M5 12h14',open:'M5 12h14m-6-6 6 6-6 6',back:'M19 12H5m6-6-6 6 6 6',
 print:'M7 8V3h10v5M7 17H4V9h16v8h-3M7 14h10v7H7zM17 11h.01',
 export:'M12 3v12m-4-4 4 4 4-4M5 16v5h14v-5',edit:'m4 16 12-12 4 4-12 12H4zM13 7l4 4',
 check:'m5 12 4 4L19 6',search:'M15 15l5 5M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0',
 reset:'M3 8a9 9 0 1 1 0 8M3 3v5h5',close:'m6 6 12 12M18 6 6 18',
 link:'M10 13a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2m2 6a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l2-2',
 history:'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l3 2',
 trash:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
};
export function actionKind(label){
 if(String(label)==="عكس القيد")return "reverse";
 if(String(label)==="إرجاع لمسودة")return "draft";
 if(/طباعة|^طباعة|معاينة وطباعة/.test(label))return 'print';
 if(/تصدير|تنزيل/.test(label))return 'export';
 if(/^(إضافة|إنشاء) | جديد(?:ة)?$/.test(label))return 'add';
 if(/^(رجوع|العودة)/.test(label))return 'back';
 if(/^(إلغاء|إغلاق)/.test(label))return 'close';
 if(/^تعديل/.test(label))return 'edit';
 if(/^(ترحيل|اعتماد|حفظ|تأكيد)/.test(label))return 'check';
 if(/^(بحث|عرض النتائج|بحث وتصفية)$/.test(label))return 'search';
 if(/^(مسح التصفية|إعادة ضبط|إعادة الفحص|تحديث)$/.test(label))return 'reset';
 if(/^(حذف|إزالة)$/.test(label))return 'trash';
 if(/^(فتح|فتح القيد|فتح المصدر|فتح القسم|عرض المستند|معاينة)$/.test(label))return 'open';
 if(/^(فتح ملف الجهة|فتح القيد المحاسبي|فتح المستند التشغيلي|عرض المستند المرتبط|فتح المستند المرتبط|ملاحظة على المستند)/.test(label))return 'link';
 if(/^عرض (الإصدار|السجل)/.test(label))return 'history';
 return null;
}
export function decorateAction(button,label){
 const kind=actionKind(label);if(!kind)return button;
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS(svg.namespaceURI,'path');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('width','16');svg.setAttribute('height','16');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.7');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');svg.classList.add('action-icon');if(kind==='back'||kind==='open')svg.classList.add('directional-icon');
 path.setAttribute('d',paths[kind]);svg.append(path);button.prepend(svg);button.classList.add('with-icon');return button;
}
