# Expenses: workflow and accounting boundaries

Reviewed Odoo's official expense workflow documentation:
- [Log expenses](https://www.odoo.com/documentation/saas-20.1/applications/finance/expenses/log_expenses.html)
- [Expense reports](https://www.odoo.com/documentation/saas-20.1/applications/finance/expenses/expense_reports.html)
- [Approve expenses](https://www.odoo.com/documentation/saas-20.1/applications/finance/expenses/approve_expenses.html)
- [Post expenses](https://www.odoo.com/documentation/saas-20.1/applications/finance/expenses/post_expenses.html)
- [Reimburse](https://www.odoo.com/documentation/saas-20.1/applications/finance/expenses/reimburse.html)

NEXT distinguishes company-paid operating expenses (not limited to employees), optional employee attribution for company-paid costs, and employee-paid claims. Existing expense accounting remains gross/no-input-VAT; supplier tax invoices and recoverable input VAT belong to Purchases. An employee claim is unposted at submission; authorized approval posts the existing expense/payable journal; repayment settles the liability, not another expense. The employee cost register references direct and claim GL recognition dates and payroll slips (gross + employer cost, net of reversal) independently; it does not create payroll or expense journals. It excludes costs without a specified employee and respects separate payroll visibility. Formal payroll amounts and obligations must continue to originate in Payroll.

Owner-controlled employee/login binding is a narrow self-service capability, not accounting authorization. A login can be bound to one verified active employee within its tenant, revoked and reactivated with append-only administrative evidence. Immutable identity prevents unsafe login reassignment. Branch-scoped roles are denied the self-service route until explicit branch-aware claim attribution is available. Only the linked employee's records and evidence are accessible through the own-claims page; submitted claims remain immutable, rejected/voided claims may be corrected as linked new claims. Existing manager review and separate reimbursement are retained. The directory credentials/identity binding is not transferred in fiscal workspace archives, consistent with existing workspace recovery policy; owner must rebind after identity recovery or a tenant migration.
Archive schema v78 signals employee attribution in the immutable direct expense input, with attribution also anchored in the sealed journal command. Restore checks employee identity after HR history reconstruction. Existing archives remain valid without this field.

Limits: this is not general accrual-based vendor expense recognition (use Purchases/Accounting); employee cash advances are separate accounting obligations and not reimbursable expense duplicates. The own-claims form is an editable local preparation form, not a server-stored pre-submission draft. No new tax deduction rules or external payment integration is implied.
