"""Synthetic differential fixtures only. Run in the internal restore target,
not in source/native production. One transaction, no network or ZATCA."""
import frappe,json
from erpnext.accounts.doctype.payment_entry.payment_entry import get_payment_entry
frappe.init(site="frontend",sites_path="sites");frappe.connect()
C="NEXT Visual Test Company"; DATE="2026-12-31"; CC="Main - NVT"
assert frappe.get_all("Company",pluck="name")==[C]
assert frappe.db.count("Sales Invoice")==1 and frappe.db.count("Purchase Invoice")==1 and frappe.db.count("GL Entry")==4
frappe.set_user("Administrator")
def tax_account(name,parent):
    assert not frappe.db.exists("Account",{"company":C,"account_name":name})
    doc=frappe.get_doc({"doctype":"Account","company":C,"account_name":name,"parent_account":parent,"account_type":"Tax","is_group":0,"account_currency":"SAR"}).insert()
    return doc.name
def inv(kind, party, code, qty, rate, tax, note, stock=False, discount=0):
    purchase=kind=="Purchase Invoice"
    data={"doctype":kind,"company":C,"posting_date":DATE,"set_posting_time":1,"posting_time":"16:00:00","due_date":DATE,"currency":"SAR","conversion_rate":1,"remarks":note,"update_stock":int(stock),"disable_rounded_total":1}
    data["supplier" if purchase else "customer"]=party
    if purchase:data.update({"bill_no":note,"bill_date":DATE})
    if discount:data.update({"apply_discount_on":"Net Total","discount_amount":discount})
    line={"item_code":code,"qty":qty,"rate":rate,"cost_center":CC}
    if stock:line["warehouse"]="Stores - NVT"
    if purchase:line["expense_account"]="Cost of Goods Sold - NVT"
    else:line["income_account"]="Sales - NVT"
    data["items"]=[line]
    row={"charge_type":"On Net Total","account_head":tax,"description":"Synthetic 15% VAT fixture","rate":15,"cost_center":CC}
    if purchase:row.update({"category":"Total","add_deduct_tax":"Add"})
    data["taxes"]=[row]
    doc=frappe.get_doc(data).insert()
    doc.submit()
    return doc
try:
    output=tax_account("NEXT Fixture Output VAT","Duties and Taxes - NVT")
    input_tax=tax_account("NEXT Fixture Input VAT","Tax Assets - NVT")
    cases=[]
    customer="NEXT Visual Test Customer";supplier="NEXT Visual Test Supplier"
    cases.append(inv("Sales Invoice",customer,"NEXT-VISUAL-SERVICE",1,85000,output,"NEXT-FIXTURE-SERVICE-85000"))
    cases.append(inv("Purchase Invoice",supplier,"NEXT-VISUAL-SERVICE",1,1000,input_tax,"NEXT-FIXTURE-PURCHASE-1000"))
    discounted=inv("Sales Invoice",customer,"NEXT-VISUAL-SERVICE",2,500,output,"NEXT-FIXTURE-DISCOUNT-PARTIAL",discount=100)
    cases.append(discounted)
    pe=get_payment_entry("Sales Invoice",discounted.name)
    pe.posting_date=DATE;pe.reference_date=DATE;pe.reference_no="NEXT-FIXTURE-PARTIAL";pe.paid_to="Cash - NVT";pe.paid_amount=300;pe.received_amount=300
    assert len(pe.references)==1
    pe.references[0].allocated_amount=300
    pe.insert();pe.submit()
    item=frappe.get_doc({"doctype":"Item","item_code":"NEXT-PORTABLE-STOCK-TEST","item_name":"NEXT Portable Synthetic Stock Test","item_group":"Products","stock_uom":"Nos","is_stock_item":1,"valuation_rate":50}).insert()
    stock_buy=inv("Purchase Invoice",supplier,item.name,10,50,input_tax,"NEXT-FIXTURE-STOCK-PURCHASE",stock=True)
    cases.append(stock_buy)
    stock_sale=inv("Sales Invoice",customer,item.name,3,100,output,"NEXT-FIXTURE-STOCK-SALE",stock=True)
    cases.append(stock_sale)
    rows=[]
    for doc in cases:
        doc.reload()
        ledger=frappe.get_all("GL Entry",filters={"voucher_type":doc.doctype,"voucher_no":doc.name,"is_cancelled":0},fields=["account","debit","credit"])
        rows.append({"type":doc.doctype,"id":doc.name,"remarks":doc.remarks,"net":doc.net_total,"tax":doc.total_taxes_and_charges,"total":doc.grand_total,"outstanding":doc.outstanding_amount,"gl":ledger})
    print(json.dumps({"cases":rows,"payment":pe.name,"paymentGL":frappe.get_all("GL Entry",filters={"voucher_type":"Payment Entry","voucher_no":pe.name,"is_cancelled":0},fields=["account","debit","credit"]),"stock":frappe.get_all("Stock Ledger Entry",filters={"item_code":item.name,"is_cancelled":0},fields=["voucher_type","voucher_no","actual_qty","qty_after_transaction","valuation_rate","stock_value","stock_value_difference"],order_by="posting_date asc, posting_time asc, creation asc")},default=str))
    frappe.db.commit()
except Exception:
    frappe.db.rollback()
    raise
finally:
    frappe.destroy()
