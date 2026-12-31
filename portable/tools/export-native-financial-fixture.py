"""Read-only synthetic restored reference, not production."""
from decimal import Decimal
import frappe,json
from erpnext.accounts.report.trial_balance.trial_balance import execute as tb
from erpnext.accounts.report.general_ledger.general_ledger import execute as gl
from erpnext.accounts.report.accounts_receivable.accounts_receivable import execute as ar
from erpnext.accounts.report.accounts_payable.accounts_payable import execute as ap
from erpnext.stock.report.stock_ledger.stock_ledger import execute as sl
from erpnext.stock.report.stock_balance.stock_balance import execute as sb
C="NEXT Visual Test Company";F="2026-01-01";T="2026-12-31";ITEM="NEXT-PORTABLE-STOCK-TEST";WH="Stores - NVT"
def minor(n):
 d=Decimal(str(n or 0))*100;assert d==d.to_integral_value();return int(d)
def qty(n):
 d=Decimal(str(n or 0));assert d==d.to_integral_value();return int(d)
def gle(r):
 return {"type":r.voucher_type,"id":r.voucher_no,"account":r.account,"date":str(r.posting_date),"debit":minor(r.debit),"credit":minor(r.credit)}
def sle(r):
 return {"type":r.voucher_type,"id":r.voucher_no,"item":r.item_code,"warehouse":r.warehouse,"date":str(r.posting_date),"quantity":qty(r.actual_qty),"balanceQty":qty(r.qty_after_transaction),"rateMinor":minor(r.valuation_rate),"valueMinor":minor(r.stock_value),"valueDiffMinor":minor(r.stock_value_difference)}
frappe.init(site="frontend",sites_path="sites");frappe.connect()
try:
 assert frappe.get_all("Company",pluck="name")==[C] and frappe.db.count("Sales Invoice")==4 and frappe.db.count("Purchase Invoice")==3
 docs=[]
 for kind in ("Sales Invoice","Purchase Invoice","Quotation"):
  for name in frappe.get_all(kind,filters={"company":C,"docstatus":1},pluck="name",order_by="name"):
   x=frappe.get_doc(kind,name)
   docs.append({"type":kind,"id":name,"date":str(x.get("posting_date") or x.get("transaction_date")),"due":str(x.due_date) if x.get("due_date") else None,"currency":x.currency,"netMinor":minor(x.net_total),"taxMinor":minor(x.total_taxes_and_charges),"totalMinor":minor(x.grand_total),"discountMinor":minor(x.discount_amount),"stock":bool(x.get("update_stock")),"lines":[{"item":y.item_code,"qty":str(y.qty),"rateMinor":minor(y.rate),"netMinor":minor(y.net_amount)} for y in x.items],"taxes":[{"account":y.account_head,"rate":str(y.rate),"amountMinor":minor(y.tax_amount_after_discount_amount)} for y in x.taxes]})
 payments=[]
 for row in frappe.get_all("Payment Entry",filters={"company":C,"docstatus":1},pluck="name"):
  p=frappe.get_doc("Payment Entry",row)
  payments.append({"id":p.name,"date":str(p.posting_date),"type":p.payment_type,"paidMinor":minor(p.paid_amount),"receivedMinor":minor(p.received_amount),"references":[{"type":r.reference_doctype,"id":r.reference_name,"allocatedMinor":minor(r.allocated_amount)} for r in p.references]})
 chart=frappe.get_all("Account",filters={"company":C},fields=["name","parent_account","root_type","account_type","is_group"],order_by="lft asc")
 ledger=[gle(r) for r in frappe.get_all("GL Entry",filters={"company":C,"is_cancelled":0},fields=["voucher_type","voucher_no","account","posting_date","debit","credit"],order_by="posting_date asc,account asc,creation asc")]
 ple=[{"accountType":r.account_type,"type":r.voucher_type,"id":r.voucher_no,"againstType":r.against_voucher_type,"againstId":r.against_voucher_no,"date":str(r.posting_date),"due":str(r.due_date) if r.due_date else None,"currency":r.account_currency,"amountMinor":minor(r.amount),"delinked":bool(r.delinked)} for r in frappe.get_all("Payment Ledger Entry",filters={"company":C},fields=["account_type","voucher_type","voucher_no","against_voucher_type","against_voucher_no","posting_date","due_date","account_currency","amount","delinked"],order_by="voucher_no asc")]
 raw_stock=[sle(r) for r in frappe.get_all("Stock Ledger Entry",filters={"company":C,"item_code":ITEM,"is_cancelled":0},fields=["voucher_type","voucher_no","item_code","warehouse","posting_date","actual_qty","qty_after_transaction","valuation_rate","stock_value","stock_value_difference"],order_by="posting_date asc,posting_time asc,creation asc")]
 report=tb(frappe._dict(company=C,fiscal_year="2026",from_date=F,to_date=T,show_zero_values=0,show_unclosed_fy_pl_balances=0,show_opening_entries=1))[1]
 keys={"openingDebit":"opening_debit","openingCredit":"opening_credit","debit":"debit","credit":"credit","closingDebit":"closing_debit","closingCredit":"closing_credit"}
 trial=[{"account":r.get("account"),**{k:minor(r.get(v)) for k,v in keys.items()}} for r in report if r and any(r.get(v) for v in keys.values())]
 general=[gle(r) for r in gl(frappe._dict(company=C,from_date=F,to_date=T,group_by="Group by Voucher (Consolidated)"))[1] if r and r.get("voucher_no")]
 balances={}
 for typ,func in (("Receivable",ar),("Payable",ap)):
  rows=func(frappe._dict(company=C,report_date=T,age_as_on="Report Date",ageing_based_on="Due Date",range="30,60,90,120"))[1]
  balances[typ]=[{"type":r.voucher_type,"id":r.voucher_no,"date":str(r.posting_date),"due":str(r.due_date),"currency":r.currency,"invoicedMinor":minor(r.invoiced),"paidMinor":minor(r.paid),"creditMinor":minor(r.credit_note),"outstandingMinor":minor(r.outstanding)} for r in rows if r and r.get("voucher_no")]
 f=frappe._dict(company=C,from_date=F,to_date=T,item_code=[ITEM],item=[ITEM],warehouse=[WH])
 stock=[sle(r) for r in sl(f.copy())[1] if r.get("voucher_no")]
 stockbalance=[{"item":r.item_code,"warehouse":r.warehouse,"openingQty":qty(r.opening_qty),"openingValueMinor":minor(r.opening_val),"inQty":qty(r.in_qty),"inValueMinor":minor(r.in_val),"outQty":qty(r.out_qty),"outValueMinor":minor(r.out_val),"balanceQty":qty(r.bal_qty),"balanceValueMinor":minor(r.bal_val),"rateMinor":minor(r.val_rate)} for r in sb(f.copy())[1]]
 print(json.dumps({"tenant":"reference-synthetic","company":C,"dateFrom":F,"dateTo":T,"documents":docs,"payments":payments,"chart":chart,"ledger":ledger,"paymentLedger":ple,"stock":raw_stock,"expected":{"trialBalance":trial,"generalLedger":general,"balances":balances,"stockLedger":stock,"stockBalance":stockbalance}},indent=2,default=str,ensure_ascii=True))
finally:frappe.db.rollback();frappe.destroy()
