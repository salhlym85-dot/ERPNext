// A scoped projection of the actual append-only accounting audit events.
// No simulated before/after values: source documents are immutable and
// corrections are independent events on the existing audit chain.
const ok=(v,m)=>{if(!v)throw Error(m);};
const actionLabels=Object.freeze({
 'invoice.post':'ترحيل فاتورة','receipt.post':'ترحيل سند قبض','supplier.payment':'ترحيل سند صرف','return.post':'ترحيل مرتجع','price-note.post':'ترحيل إشعار مالي','progress.post':'ترحيل مستخلص','journal.post':'ترحيل قيد يومية','stock.post':'ترحيل حركة مخزون','stock.count':'اعتماد الجرد','fulfillment.post':'ترحيل حركة تسليم أو استلام','fulfillment.bill':'فوترة مستند تنفيذ','fulfillment.credit':'اعتماد إشعار دائن','fulfillment.return':'اعتماد مرتجع حركة','payment.allocate':'تخصيص دفعة','credit.allocate':'تسوية رصيد دائن','credit.refund':'صرف رصيد دائن','advance.post':'دفعة مقدمة','payment.reverse':'عكس سند','expense.post':'ترحيل مصروف','expense.reverse':'عكس مصروف','bank.import':'استيراد كشف البنك','bank.allocate':'مطابقة مصرفية','bank.release':'إلغاء مطابقة','bank.balance':'توثيق رصيد كشف','account.create':'إنشاء حساب','account.group':'تعديل مجموعة حسابات','account.assign':'تصنيف حساب','account.reporting':'سياسة العرض المالي','account.budget':'تعديل موازنة مالية','fiscal.period':'تغيير أو إقفال فترة مالية','account.clearing':'تسوية حساب','pos.sale':'بيع نقطة البيع','pos.refund':'مرتجع نقطة البيع','pos.close':'إقفال وردية','pos.drawer':'حركة صندوق','pos.settlement':'تسوية نقطة البيع'
});
const actionList=Object.keys(actionLabels);
const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString().slice(0,10)===v;
export function financialAuditPage(db,a,v,all=false){
 ok(v&&validDate(v.from)&&validDate(v.to)&&v.from<=v.to&&typeof v.query==='string'&&v.query.length<=120&&Number.isSafeInteger(v.page)&&v.page>=1,'Invalid financial audit query');
 const start=new Date(Date.parse(v.from)-10800000).toISOString(),end=v.to==='9999-12-31'?'9999-12-31T23:59:59.999Z':new Date(Date.parse(v.to)+86400000-10800000).toISOString(),q=v.query.trim().toLowerCase(),actions=actionList.map(()=>'?').join(',');
 let where='e.tenant=? AND e.created>=? AND e.created<? AND e.action IN('+actions+')';const args=[a.tenant,start,end,...actionList];
 if(q){const matches=actionList.filter(k=>actionLabels[k].toLowerCase().includes(q));where+=" AND (instr(lower(e.actor),?)>0 OR instr(lower(e.entity),?)>0 OR instr(lower(e.action),?)>0"+(matches.length?' OR e.action IN('+matches.map(()=>'?').join(',')+')':'')+')';args.push(q,q,q,...matches);}
 const count=db.rows('SELECT COUNT(*) n FROM w_audit e WHERE '+where,...args)[0].n,pages=Math.max(1,Math.ceil(count/50)),page=Math.min(v.page,pages);
 const rows=db.rows("SELECT e.seq,e.actor,e.action,e.entity,e.created,CASE WHEN p.id IS NOT NULL THEN 'P' WHEN g.id IS NOT NULL THEN 'G' END source,COALESCE(p.date,g.date) document_date FROM w_audit e LEFT JOIN p_doc p ON p.tenant=e.tenant AND p.id=e.entity AND p.sealed=1 LEFT JOIN g_journal g ON g.tenant=e.tenant AND g.id=e.entity AND g.sealed=1 WHERE "+where+" ORDER BY e.seq DESC"+(all?'':' LIMIT 50 OFFSET ?'),...args,...(all?[]:[(page-1)*50])).map(r=>({...r,actionLabel:actionLabels[r.action],localTime:new Date(Date.parse(r.created)+10800000).toISOString().slice(0,19).replace('T',' ')}));
 return {rows,count,page,pages};
}
