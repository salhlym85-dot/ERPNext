"""Export the isolated synthetic reference only. No live or customer company.
Native reports are executed independently of the portable read model.
"""
from decimal import Decimal
import frappe,json
from erpnext.accounts.report.trial_balance.trial_balance import execute as trial_balance
from erpnext.accounts.report.general_ledger.general_ledger import execute as general_ledger
from erpnext.accounts.report.accounts_receivable.accounts_receivable import execute as ar
from erpnext.accounts.report.accounts_payable.accounts_payable import execute as ap

COMPANY="NEXT Visual Test Company"
DATE_FROM="2026-01-01"
DATE_TO="2026-12-31"
def minor(amount):
    value=Decimal(str(amount or 0))*100
    assert value==value.to_integral_value()
    return int(value)
frappe.init(site="frontend",sites_path="sites");frappe.connect()
try:
    assert frappe.get_all("Company",pluck="name")==[COMPANY]
    docs=[]
    for kind in ("Sales Invoice","Purchase Invoice","Quotation"):
        for name in frappe.get_all(kind,filters={"company":COMPANY,"docstatus":1},pluck="name",order_by="name"):
            d=frappe.get_doc(kind,name)
            docs.append({"type":kind,"id":name,"docstatus":d.docstatus,"currency":d.currency,"date":str(d.get("posting_date") or d.get("transaction_date")),"dueDate":str(d.get("due_date")) if d.get("due_date") else None,"netMinor":minor(d.net_total),"totalMinor":minor(d.grand_total),"lines":[{"item":r.item_name,"qty":str(r.qty),"unitMinor":minor(r.rate),"amountMinor":minor(r.amount),"netMinor":minor(r.net_amount)} for r in d.items]})
    ledger=[]
    for row in frappe.get_all("GL Entry",filters={"company":COMPANY,"is_cancelled":0},fields=["voucher_type","voucher_no","account","debit","credit","posting_date"],order_by="voucher_no asc, account asc"):
        ledger.append({"type":row.voucher_type,"id":row.voucher_no,"account":row.account,"date":str(row.posting_date),"debit":minor(row.debit),"credit":minor(row.credit)})
    ple=[]
    for row in frappe.get_all("Payment Ledger Entry",filters={"company":COMPANY},fields=["account_type","voucher_type","voucher_no","against_voucher_type","against_voucher_no","posting_date","due_date","amount","account_currency","delinked"],order_by="voucher_no asc"):
        ple.append({"accountType":row.account_type,"type":row.voucher_type,"id":row.voucher_no,"againstType":row.against_voucher_type,"againstId":row.against_voucher_no,"date":str(row.posting_date),"dueDate":str(row.due_date),"amountMinor":minor(row.amount),"currency":row.account_currency,"delinked":bool(row.delinked)})
    tb=trial_balance(frappe._dict(company=COMPANY,fiscal_year="2026",from_date=DATE_FROM,to_date=DATE_TO,show_zero_values=0,show_unclosed_fy_pl_balances=0,show_opening_entries=1))[1]
    expected_tb=[]
    keys={"openingDebit":"opening_debit","openingCredit":"opening_credit","debit":"debit","credit":"credit","closingDebit":"closing_debit","closingCredit":"closing_credit"}
    for row in tb:
        if row and any(row.get(k) for k in keys.values()):
            expected_tb.append({"account":row.get("account"),**{k:minor(row.get(v)) for k,v in keys.items()}})
    expected_ledger=[]
    for row in general_ledger(frappe._dict(company=COMPANY,from_date=DATE_FROM,to_date=DATE_TO,group_by="Group by Voucher (Consolidated)"))[1]:
        if row and row.get("voucher_no"):
            expected_ledger.append({"type":row.voucher_type,"id":row.voucher_no,"account":row.account,"date":str(row.posting_date),"debit":minor(row.debit),"credit":minor(row.credit)})
    balances={}
    for name,func in (("Receivable",ar),("Payable",ap)):
        result=func(frappe._dict(company=COMPANY,report_date=DATE_TO,age_as_on="Report Date",ageing_based_on="Due Date",range="30,60,90,120"))
        balances[name]=[{"type":r.voucher_type,"id":r.voucher_no,"invoicedMinor":minor(r.invoiced),"paidMinor":minor(r.paid),"creditMinor":minor(r.credit_note),"outstandingMinor":minor(r.outstanding),"currency":r.currency,"date":str(r.posting_date),"dueDate":str(r.due_date)} for r in result[1] if r and r.get("voucher_no")]
    print(json.dumps({"source":"6728cdf253f547742f09a40c1e6166d7900a9cb9","tenant":"reference-synthetic","company":COMPANY,"dateFrom":DATE_FROM,"dateTo":DATE_TO,"chart":frappe.get_all("Account",filters={"company":COMPANY},fields=["name","lft","rgt","parent_account","root_type","account_type","is_group"],order_by="lft asc"),"documents":docs,"ledger":ledger,"paymentLedger":ple,"expected":{"trialBalance":expected_tb,"generalLedger":expected_ledger,"balances":balances}},indent=2,ensure_ascii=True))
finally:
    frappe.db.rollback();frappe.destroy()
