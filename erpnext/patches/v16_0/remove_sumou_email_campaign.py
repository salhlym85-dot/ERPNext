"""Remove automated marketing email scheduling, retaining transactional email and Campaign/UTM."""
from pathlib import Path

import frappe

TARGETS = (
    ("Email Campaign", "crm/doctype/email_campaign"),
    ("Campaign Email Schedule", "crm/doctype/campaign_email_schedule"),
)


def preflight():
    names = [name for name, _ in TARGETS]
    for name in names:
        if not frappe.db.exists("DocType", name):
            continue
        meta = frappe.get_doc("DocType", name)
        if meta.custom or meta.module != "CRM":
            frappe.throw(f"Unexpected custom DocType: {name}")
        if frappe.db.table_exists(name) and frappe.db.count(name):
            frappe.throw(f"Email campaign retirement blocked: {name} contains records.")
    if frappe.db.exists("Custom Field", {"options": ["in", names]}):
        frappe.throw("Email campaign retirement blocked: a Custom Field refers to the feature.")
    for field in frappe.get_all(
        "DocField", filters={"options": ["in", names], "parent": ["not in", names]},
        fields=["parent", "fieldname"],
    ):
        # The sole expected old schema link is removed by model sync.
        if (field.parent, field.fieldname) != ("Campaign", "campaign_schedules"):
            frappe.throw(f"Email campaign retirement blocked: external field {field.parent}.{field.fieldname}")
    for doctype, fieldname in (
        ("Communication", "reference_doctype"),
        ("Email Queue", "reference_doctype"),
        ("Email Unsubscribe", "reference_doctype"),
        ("ToDo", "reference_type"),
    ):
        if frappe.db.table_exists(doctype) and frappe.db.has_column(doctype, fieldname):
            if frappe.db.exists(doctype, {fieldname: ["in", names]}):
                frappe.throw(f"Email campaign retirement blocked: {doctype} has campaign references.")
    return {"email_campaign_preflight": "clear"}


def execute():
    preflight()
    for name, _ in TARGETS:
        if frappe.db.exists("DocType", name):
            frappe.delete_doc("DocType", name, force=True, ignore_permissions=True)


def verify():
    root = Path(frappe.get_app_path("erpnext"))
    for name, folder in TARGETS:
        if (root / folder).exists() or frappe.db.exists("DocType", name):
            frappe.throw(f"Email campaign retirement incomplete: {name}")
    for name in ("Campaign", "UTM Campaign", "Email Template", "Communication", "Email Queue", "Lead", "Customer"):
        if not frappe.db.exists("DocType", name):
            frappe.throw(f"Required DocType missing: {name}")
    if frappe.get_meta("Campaign").has_field("campaign_schedules"):
        frappe.throw("Retired campaign schedule still present in Campaign metadata.")
    methods = frappe.get_all("Scheduled Job Type", pluck="method")
    if any(method.startswith("erpnext.crm.doctype.email_campaign.") for method in methods):
        frappe.throw("Retired email campaign scheduler remains registered.")
    return {"removed_email_campaign_doctypes_verified": len(TARGETS)}
