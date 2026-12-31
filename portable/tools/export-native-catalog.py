import frappe,json
frappe.init(site="frontend",sites_path="sites");frappe.connect()
try:
    assert frappe.get_all("Company",pluck="name")==["NEXT Visual Test Company"]
    items=frappe.get_all("Item",fields=["item_code","item_name","item_group","disabled"],order_by="item_code asc")
    assert len(items)==2501
    assert all(row.item_code.startswith("NEXT-VISUAL-BENCH-") or row.item_code=="NEXT-VISUAL-SERVICE" for row in items)
    print(json.dumps({"tenant":"reference-synthetic","source":"6728cdf253f547742f09a40c1e6166d7900a9cb9","items":[{"code":row.item_code,"label":row.item_name,"group":row.item_group,"disabled":bool(row.disabled)} for row in items]},indent=2,ensure_ascii=True))
finally:
    frappe.db.rollback();frappe.destroy()
