import frappe,json
from decimal import Decimal
frappe.init(site="frontend",sites_path="sites");frappe.connect()
C="NEXT Visual Test Company";DATE="2026-12-31";CC="Main - NVT"
assert frappe.get_all("Company",pluck="name")==[C] and frappe.db.count("Sales Invoice")==4 and frappe.db.count("Purchase Invoice")==3
try:
 specs=[
 {"label":"fractional-two-lines","uom":"Hour","lines":[("2.5","33.37"),("3.75","17.89")],"discount":0,"included":False},
 {"label":"fractional-doc-discount","uom":"Hour","lines":[("2.5","33.37"),("3.75","17.89")],"discount":11.23,"included":False},
 {"label":"tax-inclusive-price","uom":"Hour","lines":[("1","115.00"),("2.5","46.00")],"discount":0,"included":True},
 {"label":"two-lines-short-cent","uom":"Nos","lines":[("1","0.03"),("1","0.03")],"discount":0,"included":False},
 {"label":"whole-unit-fraction-denial","uom":"Nos","lines":[("2.5","33.37")],"discount":0,"included":False}
 ]
 result=[]
 for spec in specs:
    uom=spec["uom"]
    code="NEXT-VISUAL-SERVICE"
    if uom=="Hour":
      code=frappe.get_doc({"doctype":"Item","item_code":"NEXT-FRACTIONAL-CALC","item_name":"NEXT Synthetic Fractional Hour","item_group":"Services","stock_uom":"Hour","is_stock_item":0}).insert().name
    data={"doctype":"Sales Invoice","customer":"NEXT Visual Test Customer","company":C,"posting_date":DATE,"set_posting_time":1,"posting_time":"15:00:00","due_date":DATE,"currency":"SAR","conversion_rate":1,"disable_rounded_total":1,"update_stock":0,"remarks":"NEXT-CALC-"+spec["label"],"items":[{"item_code":code,"qty":q,"rate":r,"cost_center":CC,"income_account":"Sales - NVT"} for q,r in spec["lines"]],"taxes":[{"charge_type":"On Net Total","account_head":"NEXT Fixture Output VAT - NVT","description":"Synthetic 15% VAT fixture","rate":15,"included_in_print_rate":int(spec["included"]),"cost_center":CC}]}
    if spec["discount"]:data.update({"apply_discount_on":"Net Total","discount_amount":spec["discount"]})
    try:
      d=frappe.get_doc(data).insert()
      facts={"input":spec,"total":str(d.total),"net_total":str(d.net_total),"tax":str(d.total_taxes_and_charges),"grand":str(d.grand_total),"items":[{"amount":str(r.amount),"net_amount":str(r.net_amount),"net_rate":str(r.net_rate),"rate":str(r.rate),"qty":str(r.qty)} for r in d.items],"tax_rows":[{"amount":str(r.tax_amount),"after_discount":str(r.tax_amount_after_discount_amount)} for r in d.taxes]}
      result.append(facts)
    except Exception as e:
      result.append({"input":spec,"error":type(e).__name__,"message":str(e)})
    finally:
      frappe.db.rollback()
 print(json.dumps(result,indent=2))
finally:frappe.db.rollback();frappe.destroy()
