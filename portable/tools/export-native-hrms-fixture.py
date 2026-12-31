"""Export synthetic native HRMS and projects report goldens. No real workers."""
import frappe,json
from decimal import Decimal
C="NEXT Visual Test Company";F="2026-12-29";T="2026-12-31"
def money(v):
 d=Decimal(str(v or 0))*100;assert d==d.to_integral_value();return int(d)
frappe.init(site="frontend",sites_path="sites");frappe.connect()
from hrms.payroll.report.salary_register.salary_register import execute as salary
from hrms.hr.report.monthly_attendance_sheet.monthly_attendance_sheet import execute as attendance
from hrms.hr.report.unpaid_expense_claim.unpaid_expense_claim import execute as expense
from erpnext.projects.report.daily_timesheet_summary.daily_timesheet_summary import execute as timesheet
from erpnext.projects.report.project_summary.project_summary import execute as project_summary
try:
 assert frappe.get_all("Company",pluck="name")==[C]
 e=frappe.get_value("Employee",{"first_name":"NEXT Fixture","last_name":"Employee"},"name");assert e
 emp=frappe.get_doc("Employee",e)
 assert emp.employee_name=="NEXT Fixture Employee"
 s=frappe.get_doc("Salary Slip",frappe.get_value("Salary Slip",{"employee":e,"docstatus":1},"name"))
 raw_salary={"id":s.name,"employee":e,"dateFrom":str(s.start_date),"dateTo":str(s.end_date),"currency":s.currency,"paymentDays":float(s.payment_days),"grossMinor":money(s.gross_pay),"deductionsMinor":money(s.total_deduction),"netMinor":money(s.net_pay),"loanMinor":money(s.get("total_loan_repayment")),"earnings":[{"component":r.salary_component,"amountMinor":money(r.amount)} for r in s.earnings],"deductions":[{"component":r.salary_component,"amountMinor":money(r.amount)} for r in s.deductions]}
 raw_att=[{"employee":x.employee,"date":str(x.attendance_date),"status":x.status} for x in frappe.get_all("Attendance",filters={"employee":e,"docstatus":1},fields=["employee","attendance_date","status"],order_by="attendance_date asc")]
 claim=frappe.get_doc("Expense Claim",frappe.get_value("Expense Claim",{"employee":e,"docstatus":1},"name"))
 raw_exp={"id":claim.name,"employee":e,"date":str(claim.posting_date),"claimedMinor":money(claim.total_claimed_amount),"sanctionedMinor":money(claim.total_sanctioned_amount),"reimbursedMinor":money(claim.total_amount_reimbursed),"isPaid":bool(claim.is_paid),"ple":[{"type":r.voucher_type,"id":r.voucher_no,"againstType":r.against_voucher_type,"againstId":r.against_voucher_no,"minor":money(r.amount),"delinked":bool(r.delinked)} for r in frappe.get_all("Payment Ledger Entry",filters={"company":C,"against_voucher_type":"Expense Claim","against_voucher_no":claim.name},fields=["voucher_type","voucher_no","against_voucher_type","against_voucher_no","amount","delinked"])]}
 ts=frappe.get_doc("Timesheet",frappe.get_value("Timesheet",{"employee":e,"docstatus":1},"name"))
 raw_ts={"id":ts.name,"employee":e,"status":ts.status,"hours":float(ts.total_hours),"billableMinor":money(ts.total_billable_amount),"costMinor":money(ts.total_costing_amount),"lines":[{"from":str(r.from_time),"to":str(r.to_time),"hours":float(r.hours),"activity":r.activity_type,"task":r.task,"project":r.project,"billableMinor":money(r.billing_amount),"costMinor":money(r.costing_amount)} for r in ts.time_logs]}
 p=frappe.get_doc("Project",ts.time_logs[0].project)
 raw_project={"id":p.name,"name":p.project_name,"status":p.status,"complete":float(p.percent_complete),"start":str(p.expected_start_date),"end":str(p.expected_end_date),"projectType":p.project_type,"tasks":[{"id":r.name,"status":r.status} for r in frappe.get_all("Task",filters={"project":p.name},fields=["name","status"])]}
 sr=salary(frappe._dict(company=C,employee=e,from_date="2026-12-01",to_date=T,docstatus="Submitted",currency="SAR"))[1]
 ar=attendance(frappe._dict(company=C,employee=e,filter_based_on="Date Range",start_date=F,end_date=T,summarized_view=1))[1]
 er=expense(frappe._dict(company=C,employee=e))[1]
 tr=timesheet(frappe._dict(employee=e,from_date=F,to_date=T))[1]
 pr=project_summary(frappe._dict(company=C))[1]
 assert len(sr)==len(ar)==len(er)==len(tr)==len(pr)==1
 expected={
  "salary":[{"id":r["salary_slip_id"],"employee":r["employee"],"paymentDays":float(r["payment_days"]),"grossMinor":money(r["gross_pay"]),"deductionMinor":money(r["total_deduction"]),"netMinor":money(r["net_pay"]),"basicMinor":money(r["next_fixture_basic"]),"allowanceMinor":money(r["next_fixture_allowance"]),"fixtureDeductionMinor":money(r["next_fixture_deduction"])} for r in sr],
  "attendance":[{"employee":r["employee"],"present":float(r["total_present"]),"absent":float(r["total_absent"]),"leaves":float(r["total_leaves"]),"holiday":float(r["total_holidays"]),"unmarked":float(r["unmarked_days"])} for r in ar],
  "expense":[{"id":r["name"],"employee":r["employee"],"sanctionedMinor":money(r["total_sanctioned_amount"]),"reimbursedMinor":money(r["total_amount_reimbursed"]),"outstandingMinor":money(r["outstanding_amt"])} for r in er],
  "timesheet":[{"id":r[0],"employee":r[1],"from":str(r[3]),"to":str(r[4]),"hours":float(r[5]),"activity":r[6],"task":r[7],"project":r[8],"status":r[9]} for r in tr],
  "project":[{"id":r["name"],"name":r["project_name"],"status":r["status"],"complete":float(r["percent_complete"]),"start":str(r["expected_start_date"]),"end":str(r["expected_end_date"]),"projectType":r["project_type"],"totalTasks":r["total_tasks"],"completedTasks":r["completed_tasks"],"overdueTasks":r["overdue_tasks"]} for r in pr]
 }
 print(json.dumps({"tenant":"reference-hrms-synthetic","company":C,"rangeFrom":F,"rangeTo":T,"employee":{"id":e,"name":emp.employee_name},"salary":raw_salary,"attendance":raw_att,"expense":raw_exp,"timesheet":raw_ts,"project":raw_project,"expected":expected},indent=2,ensure_ascii=True))
finally:frappe.db.rollback();frappe.destroy()
