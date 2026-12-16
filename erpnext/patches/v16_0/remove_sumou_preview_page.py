"""Remove only the abandoned custom preview Page, not any ERPNext business record."""
import frappe

def execute():
    name = "sumou-workspace"
    if frappe.db.exists("Page", name):
        frappe.delete_doc("Page", name, force=True, ignore_permissions=True)
