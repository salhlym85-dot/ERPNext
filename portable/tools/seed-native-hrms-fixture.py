"""HRMS/project fixture, intended ONLY for independently restored synthetic site."""
import frappe,json
from hrms.payroll.doctype.salary_structure.salary_structure import make_salary_slip
C="NEXT Visual Test Company";DATE="2026-12-31";CC="Main - NVT"
frappe.init(site="frontend",sites_path="sites");frappe.connect()
assert frappe.get_all("Company",pluck="name")==[C] and frappe.db.count("Employee")==1 and frappe.db.count("Salary Slip")==0
assert frappe.db.count("Expense Claim")==0 and frappe.db.count("Timesheet")==0 and frappe.db.count("Attendance")==0
frappe.set_user("Administrator")
def insert(kind,**values):return frappe.get_doc({"doctype":kind,**values}).insert()
try:
    payable=insert("Account",company=C,account_name="NEXT Fixture Employee Payable",parent_account="Accounts Payable - NVT",account_type="Payable",is_group=0,account_currency="SAR").name
    holiday=insert("Holiday List",holiday_list_name="NEXT Fixture Holidays 2026",from_date="2026-01-01",to_date=DATE,holidays=[{"holiday_date":"2026-12-25","description":"Synthetic day off"}])
    e=insert("Employee",first_name="NEXT Fixture",last_name="Employee",gender="Male",date_of_birth="1990-01-01",date_of_joining="2026-01-01",company=C,status="Active",holiday_list=holiday.name)
    insert("Holiday List Assignment",applicable_for="Employee",assigned_to=e.name,holiday_list=holiday.name,from_date="2026-01-01").submit()
    for day,status in (("2026-12-29","Present"),("2026-12-30","Absent"),("2026-12-31","Present")):
        insert("Attendance",employee=e.name,attendance_date=day,status=status,company=C).submit()
    project=insert("Project",project_name="NEXT Fixture Project",company=C,status="Open",expected_start_date="2026-12-01",expected_end_date=DATE)
    task=insert("Task",subject="NEXT Fixture Task",project=project.name,status="Open",exp_start_date="2026-12-01",exp_end_date=DATE)
    activity=insert("Activity Type",activity_type="NEXT Fixture Engineering",costing_rate=40,billing_rate=100)
    ts=insert("Timesheet",employee=e.name,company=C,time_logs=[{"activity_type":activity.name,"from_time":"2026-12-29 08:00:00","to_time":"2026-12-29 13:00:00","hours":5,"project":project.name,"task":task.name,"is_billable":1,"billing_rate":100,"costing_rate":40}])
    ts.submit()
    exp_type=insert("Expense Claim Type",expense_type="NEXT Fixture Travel",accounts=[{"company":C,"default_account":"Travel Expenses - NVT"}])
    claim=insert("Expense Claim",employee=e.name,company=C,posting_date=DATE,payable_account=payable,approval_status="Approved",currency="SAR",exchange_rate=1,project=project.name,expenses=[{"expense_date":"2026-12-29","expense_type":exp_type.name,"default_account":"Travel Expenses - NVT","amount":300,"sanctioned_amount":250,"currency":"SAR","cost_center":CC}])
    claim.submit()
    for name,abbr,typ,account in (("NEXT Fixture Basic","NXB","Earning","Salary - NVT"),("NEXT Fixture Allowance","NXA","Earning","Salary - NVT"),("NEXT Fixture Deduction","NXD","Deduction",payable)):
        insert("Salary Component",salary_component=name,salary_component_abbr=abbr,type=typ,depends_on_payment_days=0,accounts=[{"company":C,"account":account}])
    structure=insert("Salary Structure",name="NEXT Fixture Monthly",company=C,currency="SAR",is_active="Yes",payroll_frequency="Monthly",payment_account="Cash - NVT",earnings=[{"salary_component":"NEXT Fixture Basic","amount":3000},{"salary_component":"NEXT Fixture Allowance","amount":500}],deductions=[{"salary_component":"NEXT Fixture Deduction","amount":200}])
    structure.submit()
    assignment=insert("Salary Structure Assignment",employee=e.name,salary_structure=structure.name,company=C,currency="SAR",from_date="2026-12-01",base=3000,payroll_payable_account=payable)
    assignment.submit()
    slip=make_salary_slip(structure.name,employee=e.name,posting_date=DATE)
    slip.start_date="2026-12-01";slip.end_date=DATE;slip.posting_date=DATE
    slip.insert();slip.submit()
    slip.reload();claim.reload();ts.reload()
    print("HRMS native synthetic fixtures",json.dumps({"employee":e.name,"salary":slip.name,"gross":slip.gross_pay,"deductions":slip.total_deduction,"net":slip.net_pay,"expense":claim.name,"sanctioned":claim.total_sanctioned_amount,"timesheet":ts.name,"hours":ts.total_hours,"billable":ts.total_billable_amount,"cost":ts.total_costing_amount,"project":project.name},default=str))
    frappe.db.commit()
except Exception:
    frappe.db.rollback();raise
finally:frappe.destroy()
