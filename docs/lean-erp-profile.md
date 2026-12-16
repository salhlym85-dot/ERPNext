# Lean ERP profile — phase 1

Base: ERPNext v16.63.0 (316a03a7b660b672b40f23c75c920128a924669e). This is a navigation cleanup for a contracting, equipment rental and materials trading business, not a standalone replacement for Frappe.

## Changes
- Remove nonessential navigation records from selling, buying, CRM and settings (retail POS navigation, promotions, marketing, supplier scorecards, manufacturing settings).
- Remove matching workspace cards and report links; recompute card link counts.
- Hide dedicated Manufacturing, Quality and Support workspaces and manufacturing, subcontracting and quality desktop icons. Preserve maintenance, warranty and stock inspection links.
- Remove technical monitoring cards from the daily home dashboard. Administrative monitoring features remain available through the framework.

## Boundaries
No DocTypes, database tables, migrations, financial logic, hooks, permission checks or test suites are deleted. Hidden navigation is not authorization. This is not yet a complete backend removal.
Do not remove entire modules by deleting their folders: hooks.py registers Support validation for all documents, Telephony handlers on Contact/Lead, Portal hooks on User, and Manufacturing scheduled tasks; accounts_controller.py contains subcontracting validation. Preserve these until dependency analysis and regression tests establish a safe extraction. Regional and EDI support must be reviewed against local tax and integration requirements.
No real company records or credentials belong in this repository.

## Required verification before deployment
Build a custom image from the development branch using a compatible Frappe version; test a fresh site and separately an upgrade of a disposable backup. Verify desktop, workspace and sidebar imports (including existing user customizations), Arabic/English, roles and navigation. Test sales invoice and credit note, purchase invoice and debit note, receipts and payments, journal posting/reversal, bank reconciliation, trial balance, balance sheet, profit and loss, cash flow, stock receipt/issue/reconciliation, valuation and landed cost, fixed asset depreciation, project timesheets and background jobs. Confirm all debit/credit totals and permission boundaries. Do not replace the running local demo until verified.
