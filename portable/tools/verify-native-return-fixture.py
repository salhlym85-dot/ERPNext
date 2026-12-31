import frappe,json
from erpnext.controllers.sales_and_purchase_return import make_return_doc
frappe.init(site="frontend",sites_path="sites");frappe.connect()
C="NEXT Visual Test Company";DATE="2026-12-31"
assert frappe.get_all("Company",pluck="name")==[C] and frappe.db.count("Sales Invoice")==4 and frappe.db.count("Purchase Invoice")==3
frappe.set_user("Administrator")
def make_return(kind,original,qty,time):
 d=make_return_doc(kind,original)
 assert d.company==C and d.is_return and d.return_against==original and len(d.items)==1
 d.posting_date=DATE;d.set_posting_time=1;d.posting_time=time;d.due_date=DATE
 d.items[0].qty=-qty
 if kind=="Purchase Invoice":
  d.bill_no="NEXT-RETURN-FIXTURE-"+original
  d.items[0].received_qty=-qty
  d.items[0].rejected_qty=0
 d.remarks="NEXT-SYNTHETIC-RETURN-"+original
 d.insert();d.submit();d.reload()
 return d
try:
 result=[]
 specs=[("Sales Invoice","ACC-SINV-2026-00004",1,"17:00:00"),("Purchase Invoice","ACC-PINV-2026-00003",2,"17:01:00"),("Sales Invoice","ACC-SINV-2026-00003",1,"17:02:00")]
 for kind,original,qty,time in specs:
  d=make_return(kind,original,qty,time)
  result.append({"type":kind,"original":original,"id":d.name,"qty":qty,"stock":bool(d.update_stock),"net":d.net_total,"tax":d.total_taxes_and_charges,"total":d.grand_total,"discount":d.discount_amount,"remaining":frappe.get_value(kind,original,"outstanding_amount"),"lines":[{"qty":x.qty,"rate":x.rate,"amount":x.amount,"net_amount":x.net_amount} for x in d.items],"ledger":frappe.get_all("GL Entry",filters={"voucher_type":kind,"voucher_no":d.name,"is_cancelled":0},fields=["account","debit","credit"]),"ple":frappe.get_all("Payment Ledger Entry",filters={"voucher_type":kind,"voucher_no":d.name,"delinked":0},fields=["account_type","against_voucher_no","amount","voucher_no","against_voucher_type"]),"stock_ledger":frappe.get_all("Stock Ledger Entry",filters={"voucher_type":kind,"voucher_no":d.name,"is_cancelled":0},fields=["actual_qty","qty_after_transaction","valuation_rate","stock_value","stock_value_difference"])})
 frappe.db.savepoint("reject_excess")
 denied=None
 try:make_return("Sales Invoice","ACC-SINV-2026-00004",3,"17:03:00")
 except Exception as exc:denied={"type":type(exc).__name__,"message":str(exc)}
 finally:frappe.db.rollback(save_point="reject_excess")
 assert denied,"Excessive return was accepted"
 print(json.dumps({"cases":result,"overreturnRejected":denied},indent=2,default=str))
finally:
 frappe.db.rollback();frappe.destroy()
