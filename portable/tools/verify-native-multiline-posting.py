"""Synthetic actual native ERPNext posting fixture; local test site only."""
import frappe,json
from pathlib import Path
import os
from decimal import Decimal
frappe.init(site='next-reference.local',sites_path='.')
frappe.connect()
C='NEXT Synthetic Reference'; CC='Main - NSR'; DATE='2026-12-31'
try:
 frappe.set_user('Administrator')
 assert frappe.conf.mute_emails and frappe.conf.pause_scheduler and frappe.conf.db_host=='127.0.0.1'
 assert frappe.get_all('Company',pluck='name')==[C] and not frappe.db.count('GL Entry') and not frappe.db.count('Stock Ledger Entry')
 def new(doctype,**kw):return frappe.get_doc({'doctype':doctype,**kw}).insert()
 def tax(name,parent):
  return new('Account',company=C,account_name=name,parent_account=parent,account_type='Tax',is_group=0,account_currency='SAR').name
 out=tax('NEXT Output VAT','Duties and Taxes - NSR');inp=tax('NEXT Input VAT','Tax Assets - NSR')
 customer=new('Customer',customer_name='NEXT Reference Customer',customer_type='Company',customer_group='Commercial',territory='Saudi Arabia').name
 supplier=new('Supplier',supplier_name='NEXT Reference Supplier',supplier_type='Company',supplier_group='Local',country='Saudi Arabia').name
 for code,stock,uom in [('STOCK-A',1,'Nos'),('STOCK-B',1,'Nos'),('SERVICE',0,'Hour'),('SERVICE-NOS',0,'Nos')]:
  if not frappe.db.exists('UOM',uom):new('UOM',uom_name=uom,must_be_whole_number=int(uom=='Nos'))
  new('Item',item_code=code,item_name=code,item_group='Products' if stock else 'Services',stock_uom=uom,is_stock_item=stock,valuation_method='FIFO' if stock else None)
 def invoice(label,kind,lines,discount=0,include=False,stock=False,time='12:00:00'):
  purchase=kind=='Purchase Invoice'
  data={'doctype':kind,'company':C,'posting_date':DATE,'set_posting_time':1,'posting_time':time,'due_date':DATE,'currency':'SAR','conversion_rate':1,'remarks':label,'update_stock':int(stock),'disable_rounded_total':1,'apply_discount_on':'Net Total','discount_amount':discount,'ignore_pricing_rule':1}
  data['supplier' if purchase else 'customer']=supplier if purchase else customer
  if purchase:data.update(bill_no=label,bill_date=DATE)
  entries=[]
  for code,q,p,wh in lines:
   line={'item_code':code,'qty':q,'rate':p,'cost_center':CC}
   if wh:line['warehouse']=wh+' - NSR'
   line['expense_account' if purchase else 'income_account']='Cost of Goods Sold - NSR' if purchase else 'Sales - NSR'
   entries.append(line)
  data['items']=entries
  taxrow={'charge_type':'On Net Total','account_head':inp if purchase else out,'description':'Synthetic 15% VAT','rate':15,'cost_center':CC,'included_in_print_rate':int(include)}
  if purchase:taxrow.update(category='Total',add_deduct_tax='Add')
  data['taxes']=[taxrow]
  doc=frappe.get_doc(data).insert();doc.submit();doc.reload()
  detail={i.name:i.idx-1 for i in doc.items}
  gl=frappe.get_all('GL Entry',filters={'voucher_type':kind,'voucher_no':doc.name,'is_cancelled':0},fields=['account','debit','credit','voucher_detail_no','cost_center','party_type','party'])
  sle=frappe.get_all('Stock Ledger Entry',filters={'voucher_type':kind,'voucher_no':doc.name,'is_cancelled':0},fields=['item_code','warehouse','voucher_detail_no','actual_qty','qty_after_transaction','valuation_rate','stock_value','stock_value_difference','stock_queue'],order_by='creation asc')
  for row in sle:
   row['lineIndex']=detail[row.pop('voucher_detail_no')]
   row['stock_queue']=json.loads(row['stock_queue'])
  for row in gl:
   row['lineIndex']=detail.get(row.pop('voucher_detail_no'))
  ple=frappe.get_all('Payment Ledger Entry',filters={'voucher_type':kind,'voucher_no':doc.name,'delinked':0},fields=['account','amount','against_voucher_no','party_type'])
  result={'label':label,'kind':kind,'input':{'lines':lines,'discount':discount,'included':include,'stock':stock},'id':doc.name,'net':doc.net_total,'tax':doc.total_taxes_and_charges,'total':doc.grand_total,'outstanding':doc.outstanding_amount,'items':[{'item':i.item_code,'qty':i.qty,'rate':i.rate,'amount':i.amount,'net_amount':i.net_amount,'net_rate':i.net_rate} for i in doc.items],'gl':gl,'ple':ple,'stock':sle}
  print('POSTED',label,doc.name,doc.net_total,doc.grand_total,'SL',len(sle),'GL',len(gl),flush=True)
  return result
 cases=[]
 cases.append(invoice('service-sales','Sales Invoice',[('SERVICE',2.5,33.37,None),('SERVICE',3.75,17.89,None)],discount=11.23,time='10:00:00'))
 cases.append(invoice('service-purchase','Purchase Invoice',[('SERVICE',1,115,None),('SERVICE',2.5,46,None)],include=True,time='10:01:00'))
 cases.append(invoice('mixed-buy','Purchase Invoice',[('STOCK-A',7,50,'Stores'),('STOCK-A',5,60,'Stores'),('STOCK-B',6,25,'Stores'),('SERVICE-NOS',2,100,None),('STOCK-A',3,55,'Finished Goods')],stock=True,time='10:02:00'))
 cases.append(invoice('mixed-sale','Sales Invoice',[('STOCK-A',4,100,'Stores'),('STOCK-A',4,110,'Stores'),('STOCK-B',2,50,'Stores'),('SERVICE',2.5,33.37,None),('STOCK-A',1,100,'Finished Goods')],discount=10,stock=True,time='10:03:00'))
 if os.environ.get('NEXT_NATIVE_RETURN_PROOF')=='1':
  from erpnext.controllers.sales_and_purchase_return import make_return_doc
  def note(label,kind,original,adjustments,time):
   source=frappe.get_doc(kind,original);source_index={r.name:r.idx-1 for r in source.items}
   d=make_return_doc(kind,original)
   assert d.is_return and d.return_against==original
   buy=kind=='Purchase Invoice';link='purchase_invoice_item' if buy else 'sales_invoice_item'
   wanted=dict(adjustments);selected=[]
   for row in d.items:
    idx=source_index[row.get(link)]
    if idx not in wanted:continue
    row.qty=-wanted[idx]
    if buy:row.received_qty=-wanted[idx];row.rejected_qty=0
    selected.append(row)
   assert len(selected)==len(adjustments)
   d.set('items',selected);d.posting_date=DATE;d.set_posting_time=1;d.posting_time=time;d.due_date=DATE;d.remarks=label
   if buy:d.bill_no=label;d.bill_date=DATE
   d.insert();d.submit();d.reload()
   details={i.name:source_index[i.get(link)] for i in d.items}
   gl=frappe.get_all('GL Entry',filters={'voucher_type':kind,'voucher_no':d.name,'is_cancelled':0},fields=['account','debit','credit','voucher_detail_no'])
   for row in gl:row['originalLineIndex']=details.get(row.pop('voucher_detail_no'))
   sle=frappe.get_all('Stock Ledger Entry',filters={'voucher_type':kind,'voucher_no':d.name,'is_cancelled':0},fields=['item_code','warehouse','voucher_detail_no','actual_qty','qty_after_transaction','valuation_rate','stock_value','stock_value_difference','stock_queue'],order_by='creation asc')
   for row in sle:row['originalLineIndex']=details[row.pop('voucher_detail_no')];row['stock_queue']=json.loads(row['stock_queue'])
   ple=frappe.get_all('Payment Ledger Entry',filters={'voucher_type':kind,'voucher_no':d.name,'delinked':0},fields=['account','amount','against_voucher_no','party_type'])
   print('NOTE',label,d.name,d.grand_total,'GL',len(gl),'SLE',len(sle),flush=True)
   return {'label':label,'kind':kind,'original':original,'adjustments':adjustments,'id':d.name,'net':d.net_total,'tax':d.total_taxes_and_charges,'total':d.grand_total,'discount':d.discount_amount,'updateOutstandingForSelf':bool(d.update_outstanding_for_self),'originalOutstanding':frappe.get_value(kind,original,'outstanding_amount'),'noteOutstanding':d.outstanding_amount,'items':[{'originalLineIndex':source_index[i.get(link)],'item':i.item_code,'qty':i.qty,'rate':i.rate,'amount':i.amount,'net_amount':i.net_amount,'net_rate':i.net_rate,'incoming_rate':i.get('incoming_rate')} for i in d.items],'gl':gl,'ple':ple,'stock':sle}
  notes=[]
  notes.append(note('purchase-return-rate-fallback','Purchase Invoice',cases[2]['id'],[(0,1)],'10:04:00'))
  notes.append(note('sales-return-multi','Sales Invoice',cases[3]['id'],[(1,2),(3,0.5)],'10:05:00'))
  notes.append(note('purchase-return-preferred-rate','Purchase Invoice',cases[2]['id'],[(1,1),(2,1)],'10:06:00'))
  frappe.db.savepoint('excess')
  rejected=None
  try:note('over-return','Sales Invoice',cases[3]['id'],[(1,3)],'10:07:00')
  except Exception as exc:rejected={'name':type(exc).__name__}
  finally:frappe.db.rollback(save_point='excess')
  assert rejected
  output={'source':{'erpnext':'16.63.0','frappe':'16.65.0','database':'MariaDB 11.8.9','synthetic':True},'cases':cases,'notes':notes,'overReturnRejected':rejected}
  Path(os.environ.get('NEXT_SYNTHETIC_OUTPUT','../native-multiline-return-result.json')).write_text(json.dumps(output,indent=2,default=str)+'\n')
  print('NATIVE RETURN PASS',len(notes),'actual linked notes',flush=True)
 else:
  cases.append(invoice('close-stock','Sales Invoice',[('STOCK-A',4,110,'Stores'),('STOCK-B',4,50,'Stores'),('STOCK-A',2,100,'Finished Goods')],stock=True,time='10:04:00'))
  cases.append(invoice('reopen-stock','Purchase Invoice',[('STOCK-A',2,65,'Stores'),('STOCK-A',1,70,'Stores'),('STOCK-B',2,30,'Stores')],stock=True,time='10:05:00'))
  cases.append(invoice('close-mixed-stock','Sales Invoice',[('STOCK-A',3,120,'Stores')],stock=True,time='10:06:00'))
  output={'source':{'erpnext':'16.63.0','frappe':'16.65.0','database':'MariaDB 11.8.9','synthetic':True},'cases':cases}
  Path(os.environ.get('NEXT_SYNTHETIC_OUTPUT','../native-multiline-result.json')).write_text(json.dumps(output,indent=2,default=str)+'\n')
  print('NATIVE MULTILINE PASS',len(cases),'documents and',sum(len(c['stock']) for c in cases),'SLE',flush=True)
finally:
 frappe.db.rollback()
 frappe.destroy()
