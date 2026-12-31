# Phase 3 HRMS and project read parity (31 Dec 2026)

Native HRMS v16.62.1 source fixture from separately guarded V7 image and site, real independently restored new HRMS site on internal network, no exposed ports, original V7 source mount read-only. No real employee records. Original source site had 1 synthetic employee, no Salary Slip/Expense/Attendance/Project/Timesheet. Backed up database+config+public/private files, verified SHA and restored separate target. No original site alteration beyond backup.

Actual native synthetic transactions created in separate target: one additional employee, 2 present and 1 absent attendance records, project and task, 5 hours native timesheet (SAR 500 billable / SAR 200 costing), employee expense claim SAR 300 requested / 250 approved / 250 unpaid, salary: basic SAR 3,000 + allowance SAR 500, deduction SAR 200, net SAR 3,300. Native salary slip originally rejected missing Holiday List Assignment (HRMS v16 uses separate submitted assignment); the synthetic transaction rolled back, added proper native assignment, retried and passed. No validation bypass. No actual salary payment, government service, real employees or payroll regulatory claim.

Executed native five reports independently: Salary Register, Monthly Attendance Sheet (three days), Unpaid Expense Claim, Daily Timesheet Summary and Project Summary. Portable read adapter verifies cash values, source component totals, attendance coverage, expense PLE, timesheet durations/totals, task links and project counts. Explicit access gates for tenant, authorized employees and projects and separate capabilities; project-only context denied salary, attendance, expense and timesheet. Trusted auth context required; no production session/auth integration or payroll posting in this proof.

- Native source exact output captured by guarded fixture exporter. Native HR data synthetic only.
- 14/14 additional Node tests PASS, all 5 exact native report rows, tampering, authorization and scope. Total portable Node suite **72/72**.
- Real local workerd HTTP `/people-proof`: 5 reports PASS, four restricted domains denied, prior financial proof 6 reports PASS. Local only, stopped after test.
- Next continue with further report/print coverage and native golden cases for real portable workflows; do not claim complete HRMS or payroll engine.
