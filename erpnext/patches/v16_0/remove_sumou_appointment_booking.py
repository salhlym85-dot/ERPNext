"""Retire the optional appointment booking feature, never delete business records."""
from pathlib import Path

import frappe

TARGETS = (
    ("Appointment", "crm/doctype/appointment"),
    ("Appointment Booking Settings", "crm/doctype/appointment_booking_settings"),
    ("Appointment Booking Slots", "crm/doctype/appointment_booking_slots"),
    ("Availability Of Slots", "crm/doctype/availability_of_slots"),
)
EXTRA_PATHS = (
    "www/book_appointment",
    "templates/emails/appointment_confirmed.html",
    "templates/emails/confirm_appointment.html",
)


def preflight():
    """Refuse retirement if the existing site uses appointment data or custom links."""
    names = [name for name, _ in TARGETS]
    for name in names:
        if not frappe.db.exists("DocType", name):
            continue
        meta = frappe.get_doc("DocType", name)
        if meta.custom or meta.module != "CRM":
            frappe.throw(f"Unexpected custom DocType: {name}")
        if not meta.issingle and frappe.db.table_exists(name) and frappe.db.count(name):
            frappe.throw(f"Appointment retirement blocked: {name} contains records.")
    flags = frappe.db.sql(
        """select field, value from tabSingles
        where doctype = %s and field in ('enable_scheduling', 'enable_appointment_portal')""",
        ("Appointment Booking Settings",),
    )
    if any(str(value).strip().lower() in ("1", "true", "yes") for _, value in flags):
        frappe.throw("Appointment retirement blocked: scheduling or portal is enabled.")
    if frappe.db.table_exists("Assignment Rule User") and frappe.db.count(
        "Assignment Rule User", {"parenttype": "Appointment Booking Settings"}
    ):
        frappe.throw("Appointment retirement blocked: agents are configured.")
    if frappe.db.exists("Custom Field", {"options": ["in", names]}):
        frappe.throw("Appointment retirement blocked: a Custom Field refers to the feature.")
    if frappe.db.exists("DocField", {"options": ["in", names], "parent": ["not in", names]}):
        frappe.throw("Appointment retirement blocked: an external DocField refers to the feature.")
    return {"appointment_preflight": "clear"}


def execute():
    preflight()
    for name, _ in TARGETS:
        if frappe.db.exists("DocType", name):
            # Standard Frappe DocType retirement; do not drop physical tables.
            frappe.delete_doc("DocType", name, force=True, ignore_permissions=True)


def verify():
    root = Path(frappe.get_app_path("erpnext"))
    for name, folder in TARGETS:
        if (root / folder).exists() or frappe.db.exists("DocType", name):
            frappe.throw(f"Appointment retirement incomplete: {name}")
    for path in EXTRA_PATHS:
        if (root / path).exists():
            frappe.throw(f"Appointment source remains: {path}")
    for name in ("Lead", "Opportunity", "Customer", "CRM Settings"):
        if not frappe.db.exists("DocType", name):
            frappe.throw(f"Required CRM DocType missing: {name}")
    return {"removed_appointment_doctypes_verified": len(TARGETS)}
