# NEXT ERP — functional integration gate, phase 1

## Design and architecture

- Base: `sumou-custom` at `36f3d03540398e20a58741e885c1b9f38965c4fa`, ERPNext v16.63.0, dependency Frappe >=16.60,<17. Actual installed applications and exact Frappe version must still be recorded on the preview host.
- The approved beige/brown reference is a visual skin only. This phase changes no accounting, stock, tax, pricing, posting, permissions, document printing, database schema or production data. Do not use the static mock HTML as transactional code.
- Frappe v16.60.0 source (`bf9581a7c1c8c373c2ab514a404e9094609381ee`) explicitly makes `Workspace Sidebar` an archive. Actual navigation comes from the native `Sidebar` resolver; it deduplicates using `filters` as a destination identity and applies module and item permissions before custom layers. Use native `Sidebar` definitions under `erpnext/<module>/sidebar/*`, not old workspace-sidebar JSON or a parallel navigation engine. Sources: [archive](https://github.com/frappe/frappe/blob/bf9581a7c1c8c373c2ab514a404e9094609381ee/frappe/desk/doctype/workspace_sidebar/workspace_sidebar.py), [resolver](https://github.com/frappe/frappe/blob/bf9581a7c1c8c373c2ab514a404e9094609381ee/frappe/desk/doctype/sidebar/sidebar.py). Native document and page permission checks remain authoritative.

## Phase 1 functional access

| Scope | Native targets | Evidence |
|---|---|---|
| Sales | Opportunity, Quotation, Sales Order, Delivery Note, Sales Invoice, sales credit/debit notes and receipts | `Selling` sidebar; exact Sales Invoice flags and Payment Entry direction verified against source metadata |
| Buying | Purchase Material Request, RFQ, Supplier Quotation, Purchase Order, Purchase Receipt, Purchase Invoice, purchase return, outgoing payments and subcontracting | `Buying` sidebar, existing native DocTypes; filtered destination identity |
| Treasury/accounting | Separate Receive / Pay / Internal Transfer, credit/debit note lists, Bank Reconciliation Tool, Payment Reconciliation, Payment Request, Unreconcile Payment, Subscription and Dunning | `Accounts` sidebar; all target definitions present. Cash movement is not an expense. |
| Retail | Point of Sale, POS Profile, Opening Entry, POS Invoice, Closing Entry, Merge Log | Retain native Retail domain and Page roles. POS Register report was retired earlier; not restored by these links. |
| Manufacturing/quality/support | Expose retained native shells using existing module permissions | Remove the prior code-only navigation suppression for these three modules; no new roles granted |
| Settings / printing / approvals | Native print/letterhead settings, user/role permissions, module settings, Role Profile, Workflow, Assignment Rule, Notification and Notification Settings | Frappe native DocType metadata at the pinned official reference; no custom entitlement or automatic notification rule |

The default Sales Invoice and Purchase Invoice lists remain unfiltered for full history. The dedicated note lists use existing native flags; this is not proof that any particular fiscal authority accepts these documents. All forms use existing Create/Submit/Cancel/Amend/Print actions and controllers.

## Regression and acceptance

- `python3 deploy/audit/test_native_capabilities.py` verifies eight source contracts for existing endpoints, filters, optional shells, setting routes, duplicates and 55 available upstream DocType test suites. This does not run Frappe.
- `erpnext.tests.test_next_native_capabilities` runs four real-site tests for resolved native routes, optional module visibility and actual native permission filtering. `deploy/audit/Test-Core.ps1` invokes it before the 55 selected native DocType suites. Use a fresh disposable site only. Review actual tests executed, skipped/failed cases, and logs; no mock success is a runtime pass.
- No Windows/Docker site was available while writing this phase. Actual Frappe runtime tests, browser actions and print output are **NOT VERIFIED**. No deployment or production activation. Before preview upgrade, validate compose resource isolation (containers, ports, volumes, networks, binds and candidate), recovery of a complete test backup, then run fresh site and upgrade tests. Never migrate the original port 8080.

## Remaining gates (not represented as implemented)

1. Review prior retired source components (telephony, appointment booking, email campaigns, analytics and POS Register): restore exact compatible native capabilities when needed; do not silently recreate deleted historical data or remove more code. Review migration and external integration/security requirements.
2. Real end-to-end sales, purchases, stock valuation/serial batches, VAT categories, debt/advance/partial payment, returns/cancellations, subscription, POS, rental/supplier-based projects, subcontracting and manufacturing. Reconcile GL, AR/AP, stock ledger, cost, tax and reports on synthetic data. Separate native financial calculations from onboarding/compliance with Saudi ZATCA; no production submissions.
3. Verify installed HRMS/Frappe HR version and compatibility before linking employees, payroll, attendance, advances, leave, expense claims, settlement and their accounting. No fake native routes or duplicate payroll. Supplier bills remain Purchase Invoice; employee reimbursement is Expense Claim when HRMS is installed; private HR records require proper permissions.
4. Native print/PDF format render (Arabic/English, short/large multi-page docs, QR only where applicable), workflow approvals, role and company isolation, data import/export, recurring document and background jobs, contextual user notification deduplication; verify notification events actually exist before enabling. No global alert clutter, no accidental auto-mails.
5. Apply beige visual skin and native component tokens only after functional mapping; preserve keyboard, RTL/LTR, list virtualization, accessibility, user customizations and permissions; render and test all principal workflow screens with realistic data in isolated runtime. Do not assert zero defects; report measured results and limitations.
