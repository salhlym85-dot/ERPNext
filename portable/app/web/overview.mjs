// Only aggregate the records already visible in the current workspace projection.
export const tradeTypes = Object.freeze({
  quotes: 'Quotation', salesOrders: 'Sales Order', purchaseOrders: 'Purchase Order'
});
export const modules = [
 ['sales','المبيعات',0],['pos','نقطة البيع',12],['quotes','عروض الأسعار',10],['salesOrders','أوامر البيع',6],
 ['purchases','المشتريات',3],['purchaseOrders','أوامر الشراء',7],
 ['inventory','المخزون',2],['contacts','العملاء والموردون',4],['payments','المدفوعات',1],
 ['accounting','المحاسبة',9],['expenses','المصروفات',8],['hr','الموارد البشرية',5],['payroll','الرواتب',20],['projects','المشاريع',13],['assets','الأصول الثابتة',14],['rental','تأجير المعدات',15],['manufacturing','التصنيع والإنتاج',16],['approvals','الموافقات والمراجعة',17],['documents','مركز المستندات',18],['reports','مركز التقارير',19],['settings','الإعدادات',11]
];
export function tradeStatus(row){
 if(row.kind==='Quotation')return row.quoteState==='Cancelled'?'ملغى':row.linkedOrder?'تم التحويل':'غير محوّل';
 if(row.serviceState==='Close'||row.serviceLifecycle?.closed)return 'مقفل';if(row.serviceState==='Return'||row.serviceLifecycle?.returned)return 'تم إرجاع المعدة';if(row.serviceState==='Handover'||row.serviceLifecycle?.handover)return 'قيد التنفيذ';
 if(row.linkedInvoice||row.billingComplete)return 'تمت الفوترة';
 if(row.progressStatus)return row.progressStatus==='Complete'?'تمت فوترة المستخلصات':row.progressStatus==='ServiceComplete'?'تمت فوترة الخدمات':'فوترة مرحلية';
 if(row.progress?.length)return row.progress.at(-1).result.remaining.every(n=>n===0)?(row.lines?.some(l=>l.warehouse)?'تمت فوترة الخدمات':'تمت فوترة المستخلصات'):'فوترة مرحلية';
 return row.fulfillment?.length||row.fulfillmentCount?'تنفيذ مرتبط':'بانتظار التنفيذ';
}
function sum(rows,get){
 let value=0;
 for(const row of rows){
  const n=get(row);
  if(!Number.isSafeInteger(n)||!Number.isSafeInteger(value+n))return null;
  value+=n;
 }
 return value;
}
const total=r=>r.calculation?.totalMinor;
export function overview(view,s,money){
 const docs=k=>s.documents.filter(d=>d.kind===k&&(view!=='sales'||d.channel!=='POS'));
 const amount=(rows,key)=>money(sum(rows,key));
 if(view==='reports'){const items=s.reportDirectory?.items??[];return [['التقارير المتاحة',items.length],['المجموعات',new Set(items.map(r=>r.group)).size],['قابلة للطباعة',items.filter(r=>r.canPrint).length],['قابلة للتصدير',items.filter(r=>r.canExport).length]];}
 if(view==='documents'){const q=s.documentRegister;return [['المستندات المطابقة',q?.count??0],['مجموعات متاحة',q?.available?.length??0],['قابلة للطباعة',q?.printableCount??0],['ملفات قابلة للتنزيل',q?.fileCount??0]];}
 if(view==='approvals'){const q=s.approvals?.counts??{};return [['المطالبات',q.claims??0],['الإجازات',q.leave??0],['المسيرات',q.payroll??0],['الإقفال',q.fiscal??0]];}
 if(view==='manufacturing'){const q=s.manufacturing?.summary??{};return [['قوائم المواد',q.boms??0],['أوامر قيد التنفيذ',q.inProgress??0],['مكتملة',q.completed??0],['التكلفة الفعلية',money(q.productionValueMinor??0)]];}
 if(view==='rental'){const q=s.rental?.summary??{};return [['المعدات',q.units??0],['العقود النشطة',q.dispatched??0],['بانتظار الفوترة',q.unbilled??0],['الفواتير',money(q.invoicedMinor??0)]];}
 if(view==='assets'){const q=s.assets?.summary??{};return [['الأصول النشطة',q.active??0],['الإهلاك المستحق',q.due??0],['الأصول المستبعدة',q.disposed??0],['القيمة الدفترية',money(q.bookMinor??0)]];}
 if(view==='projects'){const q=s.projects?.summary??{};return [['المشاريع المفتوحة',q.open??0],['المشاريع المغلقة',q.closed??0],['ميزانيات التكلفة',money(q.budgetMinor??0)],['الهامش الفعلي',q.marginMinor===undefined?'—':money(q.marginMinor)]];}
 if(view==='pos'){
  const shifts=(s.pos?.shifts??[]).filter(x=>!x.close);return [['الورديات المفتوحة',shifts.length],['مبيعات الورديات',amount(shifts,x=>x.summary.salesMinor)],['صافي الورديات',amount(shifts,x=>x.summary.netSalesMinor)],['الطاولات المشغولة',(s.pos?.tables??[]).filter(t=>t.occupied).length]];
 }
 if(view==='sales'||view==='purchases'){
  const prefix=view==='sales'?'Sales':'Purchase',invoices=docs(prefix+' Invoice'),returns=docs(prefix+' Return');
  const due=invoices.filter(r=>r.outstanding>0);
  return [['عدد الفواتير',invoices.length],['إجمالي الفواتير',amount(invoices,total)],
    ['المرتجعات ('+returns.length+')',amount(returns,r=>total(r)==null?null:Math.abs(total(r)))],
    ['رصيد الفواتير المفتوحة ('+due.length+')',amount(due,r=>r.outstanding)]];
 }
 if(tradeTypes[view]){
  if(s.tradePage){const m=s.tradePage.metrics,q=view==='quotes';return [[q?'عدد العروض':'عدد الأوامر',m.count],['القيمة الإجمالية',money(m.totalMinor)],[q?'تحوّلت إلى أوامر':'مكتملة الفوترة',m.linked],[q?'عروض غير محوّلة':'لم تكتمل الفوترة',m.unlinked]];}
  const rows=s.commercial.filter(d=>d.kind===tradeTypes[view]),q=view==='quotes';
  const linked=rows.filter(r=>q?r.linkedOrder:r.linkedInvoice);
  return [[q?'عدد العروض':'عدد الأوامر',rows.length],['القيمة الإجمالية',amount(rows,total)],
   [q?'تحوّلت إلى أوامر':'بفاتورة مباشرة',linked.length],
   [q?'عروض غير محوّلة':'دون فاتورة مباشرة',rows.length-linked.length]];
 }
 if(view==='inventory'){
  const stock=s.items.filter(i=>i.stock);
  return [['أصناف مخزنية',stock.length],['خدمات',s.items.length-stock.length],
   ['المستودعات',s.warehouses.length],['أرصدة محجوزة',s.stocks.filter(r=>r.reserved>0).length]];
 }
 if(view==='contacts'){
  const customers=s.parties.filter(p=>p.kind==='Customer').length;
  return [['الجهات',s.parties.length],['العملاء',customers],['الموردون',s.parties.length-customers],
   ['لديهم رقم ضريبي',s.parties.filter(p=>p.vat).length]];
 }
 if(view==='payments'){
  const rows=docs('Payment Entry'),received=rows.filter(r=>r.paymentType==='Receive'),paid=rows.filter(r=>r.paymentType==='Pay');
  return [['سندات القبض',received.length],['إجمالي القبض',amount(received,r=>r.amountMinor)],
   ['سندات الصرف',paid.length],['إجمالي الصرف',amount(paid,r=>r.amountMinor)]];
 }
 if(view==='accounting'){
  const dr=sum(s.ledger,l=>l.debit),cr=sum(s.ledger,l=>l.credit);
  return [['حسابات بحركة',s.ledger.length],['إجمالي المدين',money(dr)],['إجمالي الدائن',money(cr)],
   ['الفرق',dr===null||cr===null?'—':dr===cr?'متوازن':money(dr-cr)]];
 }
 if(view==='hr'){const m=s.hr?.summary;return [['الموظفون',m?.total??0],['على رأس العمل',m?.active??0],['منتهية الخدمة',m?.inactive??0],['الأقسام',m?.departments??0]];}
 if(view==='expenses'){
  const m=s.expenses?.summary;return [['صافي المصروفات',money(m?.expenseNet??0)],['المصروف المباشر',money(m?.directNet??0)],['مطالبات مستحقة',m?.claimsVisible?money(m.claimsOutstanding):'—'],['سداد المطالبات',m?.claimsVisible?money(m.reimbursements):'—']];
 }
 if(view==='payroll'){const p=s.payroll?.summary;return [['المسيرات المعتمدة',p?.runs??0],['صافي الرواتب',money(p?.netMinor??0)],['المسدد',money(p?.paidMinor??0)],['المتبقي',money(p?.remainingMinor??0)]];}
 if(view==='settings')return [['المنشأة',s.company.name],['بداية الفترة',s.company.open_from],
  ['نهاية الفترة',s.company.open_to],['الضريبة العامة',s.company.tax_bps/100+'%']];
 return [];
}
