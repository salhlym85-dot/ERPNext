import frappe,json
frappe.init(site="frontend",sites_path="sites");frappe.connect()
C="NEXT Visual Test Company";DATE="2026-12-31";ITEM="NEXT-PORTABLE-STOCK-TEST";CC="Main - NVT"
assert frappe.get_all("Company",pluck="name")==[C] and frappe.db.count("Sales Invoice")==4 and frappe.db.count("Purchase Invoice")==3
assert frappe.db.get_single_value("Stock Settings","valuation_method")=="FIFO"
frappe.set_user("Administrator")
def fixture(kind,qty,rate,time):
 buy=kind=="Purchase Invoice"
 data={"doctype":kind,"company":C,"posting_date":DATE,"set_posting_time":1,"posting_time":time,"due_date":DATE,"currency":"SAR","conversion_rate":1,"update_stock":1,"disable_rounded_total":1,"items":[{"item_code":ITEM,"qty":qty,"rate":rate,"warehouse":"Stores - NVT","cost_center":CC}],"taxes":[{"charge_type":"On Net Total","account_head":"NEXT Fixture Input VAT - NVT" if buy else "NEXT Fixture Output VAT - NVT","description":"Synthetic 15% VAT","rate":15,"cost_center":CC}]}
 if buy:data.update({"supplier":"NEXT Visual Test Supplier","bill_no":"NEXT-FIFO-MIX","bill_date":DATE});data["taxes"][0].update({"category":"Total","add_deduct_tax":"Add"});data["items"][0]["expense_account"]="Cost of Goods Sold - NVT"
 else:data["customer"]="NEXT Visual Test Customer";data["items"][0]["income_account"]="Sales - NVT"
 d=frappe.get_doc(data).insert();d.submit();return d
try:
 out=[]
 for kind,q,r,t in (("Purchase Invoice",5,60,"18:00:00"),("Sales Invoice",8,100,"18:01:00")):
  d=fixture(kind,q,r,t)
  out.append({"type":kind,"id":d.name,"quantity":q,"rate":r,"net":d.net_total,"tax":d.total_taxes_and_charges,"total":d.grand_total,"gl":frappe.get_all("GL Entry",filters={"voucher_type":kind,"voucher_no":d.name,"is_cancelled":0},fields=["account","debit","credit"]),"stock":frappe.get_all("Stock Ledger Entry",filters={"voucher_type":kind,"voucher_no":d.name,"is_cancelled":0},fields=["actual_qty","qty_after_transaction","valuation_rate","stock_value","stock_value_difference","stock_queue"])})
 print(json.dumps(out,indent=2,default=str))
finally:frappe.db.rollback();frappe.destroy()
