"""Remove six obsolete standard analytics definitions, never transaction DocTypes."""
from pathlib import Path

import frappe

TARGETS = (
    ("Report", "POS Register", "Accounts", "accounts/report/pos_register"),
    ("Report", "Campaign Efficiency", "CRM", "crm/report/campaign_efficiency"),
    ("Report", "Lead Owner Efficiency", "CRM", "crm/report/lead_owner_efficiency"),
    ("Report", "Prospects Engaged But Not Converted", "CRM", "crm/report/prospects_engaged_but_not_converted"),
    ("Page", "sales-funnel", "Selling", "selling/page/sales_funnel"),
    ("Report", "Customer Acquisition and Loyalty", "Selling", "selling/report/customer_acquisition_and_loyalty"),
)


def execute():
    # The source definitions are already absent. Delete metadata only for the
    # exact standard records shipped by ERPNext; never remove custom replacements.
    for doctype, name, module, _folder in TARGETS:
        if not frappe.db.exists(doctype, name):
            continue
        doc = frappe.get_doc(doctype, name)
        standard = doc.get("is_standard" if doctype == "Report" else "standard")
        if doc.module != module or standard != "Yes":
            frappe.throw(f"Unexpected custom {doctype}: {name}. Review before migration.")
        frappe.delete_doc(doctype, name, ignore_permissions=True, force=True)


def verify():
    """Read-only deployment gate: exact files and retired metadata must be absent."""
    root = Path(frappe.get_app_path("erpnext"))
    failures = []
    for doctype, name, _module, folder in TARGETS:
        if (root / folder).exists():
            failures.append(f"Source still exists: {folder}")
        if frappe.db.exists(doctype, name):
            failures.append(f"Metadata still exists: {doctype} {name}")
    if failures:
        frappe.throw("\n".join(failures))
    return {"removed_analytics_verified": len(TARGETS)}
