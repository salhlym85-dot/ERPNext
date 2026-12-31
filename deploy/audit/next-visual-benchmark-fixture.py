import frappe
from frappe.utils import now_datetime
frappe.init(site='frontend',sites_path='sites')
frappe.connect()
try:
 assert frappe.conf.get('allow_tests') is True and frappe.conf.get('next_visual_test') is True and frappe.conf.get('mute_emails') is True
 assert frappe.get_all('Company',pluck='name')==['NEXT Visual Test Company']
 frappe.set_user('Administrator')
 prefix='NEXT-VISUAL-BENCH-'
 assert frappe.db.count('Item',{'name':['like',prefix+'%']})==0
 previous={dt:frappe.db.count(dt) for dt in ('Sales Invoice','Purchase Invoice','GL Entry','Stock Ledger Entry')}
 original=frappe.db.get_value('Item','NEXT-VISUAL-SERVICE','*',as_dict=True)
 assert original and original.is_stock_item==0
 fields=list(original.keys())
 rows=[]
 for i in range(1,2501):
  name=prefix+f'{i:04d}'
  record=dict(original)
  record.update(name=name,item_code=name,item_name='NEXT Synthetic '+f'{i:04d}',description='Synthetic performance fixture only',creation=now_datetime(),modified=now_datetime())
  rows.append(tuple(record[k] for k in fields))
 frappe.db.bulk_insert('Item',fields,rows,chunk_size=250)
 assert frappe.db.count('Item',{'name':['like',prefix+'%']})==2500
 assert previous=={dt:frappe.db.count(dt) for dt in previous}
 frappe.db.commit()
 print('SYNTHETIC 2500 ITEM PERFORMANCE ROWS VERIFIED, NO FINANCIAL CHANGES')
except:
 frappe.db.rollback()
 raise
finally:
 frappe.destroy()
