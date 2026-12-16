# Source reduction before visual design

Base remotely inventoried: 117e1fafc1526ae8ea6074d640e88975360709a4. Freeze the earlier native skin; no new design work or parallel pages. Standard JSON definitions (not user-visible screen counts):

| Module | DocTypes | Pages | Reports |
|---|---:|---:|---:|
| Accounts | 191 | 0 | 57 |
| Stock | 77 | 3 | 52 |
| Selling | 20 | 2 | 23 |
| Buying | 20 | 0 | 10 |
| Manufacturing | 50 | 3 | 21 |
| CRM | 28 | 0 | 9 |
| Setup | 40 | 0 | 0 |
| Assets | 26 | 0 | 3 |
| Projects | 15 | 0 | 5 |
| Subcontracting | 13 | 0 | 3 |
| Support | 11 | 0 | 4 |
| Quality Management | 16 | 0 | 1 |
| Telephony | 5 | 0 | 0 |

DocTypes include child tables and internal models. Preserve financial, inventory, tax, sales, purchasing, assets, projects, roles, approvals, audit, migrations and shared logic. Keep master data unified.

First candidates: Sales Funnel Page, Campaign Efficiency, Lead Owner Efficiency, Prospects Engaged But Not Converted, Customer Acquisition and Loyalty, three sales target variance reports, POS Register. Review external references and database records before deletion. Do not remove whole POS, manufacturing, support, telephony or subcontracting modules by folder: hooks.py includes global Support validation, manufacturing jobs, telephony contact/lead handlers and portal user hooks; accounts_controller.py references subcontracting.

Run the read-only scan:
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File "D:\ERPNext-Custom\deploy\audit\Audit-Source.ps1"

It writes inventory.csv, summary.txt and references.txt at D:\ERPNext-Custom-audit. It searches committed ERPNext source by candidate name, folder and slug. Zero hits do not prove safety. Dynamic references and site-specific records need further review.

Release gates:
1. Remove verified leaf components with navigation cleanup and idempotent database migrations. Preserve historical migrations/tests and main branch.
2. Build a deletion-aware image; existing overlay updater rejects baseline file deletions.
3. Test fresh install and upgrade: roles, sales and purchase cycles, payments, cancellations, partial transactions, stock valuation, taxes, GL/TB/financial statements, depreciation, projects/timesheets and denied access. Preserve port 8080.
4. Only after tests pass, redesign the native screens to match the supplied Sumou ZIP, with unified navigation, brand, tables and forms, bilingual layout and printing.

Physical deletions and runtime tests remain pending. This change establishes the audit gate, not completed pruning.
