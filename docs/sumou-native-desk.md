# SUMOU native Desk redesign

Replaces the discarded parallel sumou-workspace page. The original Frappe Desk, forms, lists, routing, server-side validations, workflow actions, reports and permissions remain the only operating interface. The new app_include_js and app_include_css are direct, non-bundled Desk assets. They style existing native lists and forms and add a small navigational workflow strip to supported native document views. The strip does not indicate completion or create transactions. Use the document's existing Create action to map related documents.

The v16 Sidebar records (not only the older Workspace Sidebar records) are now edited in place. Sales and Buying follow document order; Inventory follows receipts/movements/delivery/counting. CRM campaign/appointment links, POS group, supplier scorecard and telephone setup links are removed from these menus. The code_only_modules hook removes dedicated navigation shells for Manufacturing, Support, Quality Management and Portal; underlying modules, permissions, reports and shared validators remain intact. Subcontracting routes through Buying, maintenance through Assets/CRM. This is not yet an extraction of backend modules. The previously introduced page source and shortcuts are deleted, and an explicit migration removes only that Page from the preview database.

## Update the running local preview

    git -C "D:\ERPNext-Custom" pull --ff-only origin sumou-custom
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File "D:\ERPNext-Custom\deploy\preview\Update-Preview.ps1"

The updater requires an existing healthy preview on port 8081 and site frontend. It rebuilds the overlay from the original installed image, backs up and migrates only the preview, verifies the unbundled assets, and restarts preview services. This is a development preview, not a production deployment. No full bundle build is needed for these direct assets; future bundled code changes require a full custom image.

Open the existing URL http://localhost:8081/desk/accounts/sales-invoice and hard refresh (Ctrl+F5). Check Sales, Buying, Stock, and existing forms; test native Create conversions and all accounting controls. Check Network for CSS and JS returning 200, verify the old page is no longer accessible, and validate original port 8080 remains unchanged. JS syntax was parsed; Docker migration, browser appearance, permissions and accounting regression tests still require runtime verification.
