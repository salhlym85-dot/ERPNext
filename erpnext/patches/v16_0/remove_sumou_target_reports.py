"""Retire three sales target analytics, preserving Target Detail and its validation."""
from pathlib import Path

import frappe

TARGETS = (
    ("Sales Partner Target Variance based on Item Group", "selling/report/sales_partner_target_variance_based_on_item_group"),
    ("Sales Person Target Variance Based On Item Group", "selling/report/sales_person_target_variance_based_on_item_group"),
    ("Territory Target Variance Based On Item Group", "selling/report/territory_target_variance_based_on_item_group"),
)


def execute():
    for name, _folder in TARGETS:
        if not frappe.db.exists("Report", name):
            continue
        doc = frappe.get_doc("Report", name)
        if doc.module != "Selling" or doc.is_standard != "Yes":
            frappe.throw(f"Unexpected custom Report: {name}. Review before migration.")
        frappe.delete_doc("Report", name, ignore_permissions=True, force=True)


def verify():
    root = Path(frappe.get_app_path("erpnext"))
    failures = []
    for name, folder in TARGETS:
        if (root / folder).exists():
            failures.append(f"Source still exists: {folder}")
        if frappe.db.exists("Report", name):
            failures.append(f"Metadata still exists: Report {name}")
    if not frappe.db.exists("DocType", "Target Detail"):
        failures.append("Target Detail must remain installed")
    if failures:
        frappe.throw("\n".join(failures))
    return {"removed_target_reports_verified": len(TARGETS)}
