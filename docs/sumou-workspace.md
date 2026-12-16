# SUMOU workflow workspace: development preview

New standard Frappe Page: /desk/sumou-workspace. Uses the server-loaded Page JS and CSS (no new bundle). The page includes sales, purchases, inventory, accounting, expenses, projects and assets, real permission-filtered document lists, company scope where supported, document-ID search and pagination, native forms/create actions, reports and Arabic/English interface labels.

This first implementation does not replace native forms, create new document-mapping logic, enforce a universal linear workflow, implement HRMS, or remove backend modules. Customer enquiries use Opportunity, while supplier RFQs use Request for Quotation. Expense navigation is a view over existing financial records, not an expense claim feature. Document transformations, submission, cancellation and posting remain in ERPNext; permissions are enforced by Frappe. Report access is checked by the native report on opening.

## Existing preview update

From Windows PowerShell:

    git -C "D:\ERPNext-Custom" pull --ff-only origin sumou-custom
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File "D:\ERPNext-Custom\deploy\preview\Update-Preview.ps1"

Requires the running sumou-preview stack created by Start-Preview.ps1 and the frontend site. Uses the cached v16.63.0 image, copies phase 1 JSON plus new standard page assets, validates Compose, backs up the existing preview site, migrates and recreates only preview app services. It does not reset volumes or affect the original port 8080 project. Never run against real production data. On failure preserve the backup and inspect logs; do not run down -v. The script is deliberately restricted to JSON and this server-loaded page's JS/CSS; future bundled or backend changes need a full build.

Open http://localhost:8081/desk/sumou-workspace. If needed, sign in and hard refresh. Verify each application, document list, company filter, new document routing, pagination, permissions, and native conversions (quotation to order, order to delivery/invoice, invoice to payment; material request to PO/receipt/bill/payment) on sample transactions. Confirm GL and stock ledger balances and verify that the original site still works. Browser and accounting integration tests are pending.
