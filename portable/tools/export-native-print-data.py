import frappe,json
from decimal import Decimal
frappe.init(site="frontend",sites_path="sites");frappe.connect()
C="NEXT Visual Test Company"
def minor(v):
 d=Decimal(str(v or 0))*100;assert d==d.to_integral_value();return int(d)
try:
 assert frappe.get_all("Company",pluck="name")==[C] and frappe.db.count("Sales Invoice")==4 and frappe.db.count("Purchase Invoice")==3
 result=[]
 for typ in ("Sales Invoice","Purchase Invoice","Quotation"):
  for name in frappe.get_all(typ,filters={"company":C,"docstatus":1},pluck="name",order_by="name"):
   d=frappe.get_doc(typ,name)
   party=d.get("customer_name") or d.get("supplier_name") or d.get("party_name")
   assert party and "NEXT Visual Test" in party
   result.append({"tenant":"reference-synthetic","company":C,"type":typ,"id":name,"party":party,"date":str(d.get("posting_date") or d.get("transaction_date")),"currency":d.currency,"subtotalMinor":minor(d.total),"discountMinor":minor(d.discount_amount),"netMinor":minor(d.net_total),"taxMinor":minor(d.total_taxes_and_charges),"totalMinor":minor(d.grand_total),"lines":[{"code":r.item_code,"name":r.item_name,"qty":str(r.qty),"uom":r.uom,"unitMinor":minor(r.rate),"amountMinor":minor(r.amount),"netMinor":minor(r.net_amount)} for r in d.items]})
 print(json.dumps(result,indent=2,ensure_ascii=True))
finally:frappe.db.rollback();frappe.destroy()
