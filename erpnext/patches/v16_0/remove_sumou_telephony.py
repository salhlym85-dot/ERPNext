"""Retire unused ERPNext calling integration, preserving contacts and communications."""
import json
from pathlib import Path

import frappe

TARGETS = (
    "Call Log",
    "Incoming Call Settings",
    "Incoming Call Handling Schedule",
    "Telephony Call Type",
    "Voice Call Settings",
)
SOURCE_PATHS = (
    "telephony",
    "public/js/call_popup",
    "public/js/telephony.js",
    "public/js/templates/call_link.html",
    "public/scss/call_popup.scss",
)


def preflight():
    names = list(TARGETS)
    for name in names:
        if not frappe.db.exists("DocType", name):
            continue
        meta = frappe.get_doc("DocType", name)
        if meta.custom or meta.module != "Telephony":
            frappe.throw(f"Unexpected custom DocType: {name}")
        if meta.issingle or (frappe.db.table_exists(name) and frappe.db.count(name)):
            frappe.throw(f"Telephony retirement blocked: {name} contains configuration or records.")
    if frappe.db.exists("DocType", {"module": "Telephony", "name": ["not in", names]}):
        frappe.throw("Telephony retirement blocked: additional DocTypes are installed.")
    if frappe.db.exists("Custom Field", {"options": ["in", names]}) or frappe.db.exists(
        "Custom Field", {"dt": ["in", names]}
    ):
        frappe.throw("Telephony retirement blocked: custom fields refer to the feature.")
    if frappe.db.exists("DocField", {"options": ["in", names], "parent": ["not in", names]}):
        frappe.throw("Telephony retirement blocked: external DocFields refer to the feature.")
    if frappe.db.exists("Property Setter", {"doc_type": ["in", names]}):
        frappe.throw("Telephony retirement blocked: the feature has site-specific property setters.")
    return {"telephony_preflight": "clear"}


def execute():
    preflight()
    for name in TARGETS:
        if frappe.db.exists("DocType", name):
            frappe.delete_doc("DocType", name, force=True, ignore_permissions=True)


def verify():
    root = Path(frappe.get_app_path("erpnext"))
    for path in SOURCE_PATHS:
        if (root / path).exists():
            frappe.throw(f"Telephony source remains: {path}")
    for name in TARGETS:
        if frappe.db.exists("DocType", name):
            frappe.throw(f"Telephony metadata remains: {name}")
    for name in ("Contact", "Lead", "Customer", "Supplier", "Communication"):
        if not frappe.db.exists("DocType", name):
            frappe.throw(f"Required DocType missing: {name}")
    assets = Path(frappe.utils.get_bench_path()) / "sites" / "assets"
    manifest = json.loads((assets / "assets.json").read_text(encoding="utf-8"))
    bundle_url = manifest["erpnext.bundle.js"]
    if not bundle_url.startswith("/assets/erpnext/"):
        frappe.throw("Unexpected ERPNext bundle location.")
    bundle = assets / bundle_url.removeprefix("/assets/")
    source = bundle.read_text(encoding="utf-8")
    if not source or "erpnext.telephony." in source or "show_call_popup" in source:
        frappe.throw("ERPNext bundle still includes retired calling code or is empty.")
    return {"removed_telephony_doctypes_verified": len(TARGETS), "rebuilt_desk_bundle": True}
