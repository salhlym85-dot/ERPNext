"""Synthetic-only fixture for the separate NEXT visual regression project.

Not whitelisted. Never call against an existing installation.
"""
import frappe
from frappe.utils import getdate, nowdate
from frappe.desk.page.setup_wizard.setup_wizard import enable_setup_wizard_complete, disable_future_access

from erpnext.setup.setup_wizard.setup_wizard import setup_complete

COMPANY = "NEXT Visual Test Company"


def initialize():
	if (
		frappe.local.site != "frontend"
		or frappe.conf.get("allow_tests") is not True
		or frappe.conf.get("next_visual_test") is not True
		or frappe.conf.get("mute_emails") is not True
	):
		frappe.throw("Refusing to initialize outside a synthetic visual test site")
	for doctype in ("Company", "Sales Invoice", "Purchase Invoice", "GL Entry", "Stock Ledger Entry"):
		if frappe.db.count(doctype):
			frappe.throw("Refusing to initialize a non-empty site: " + doctype)
	frappe.db.set_single_value("System Settings", "enable_telemetry", 0)
	year = getdate(nowdate()).year
	setup_complete(
		frappe._dict(
			company_name=COMPANY,
			company_abbr="NVT",
			currency="SAR",
			country="Saudi Arabia",
			chart_of_accounts="Standard",
			domain="Services",
			fy_start_date=f"{year}-01-01",
			fy_end_date=f"{year}-12-31",
			bank_account="NEXT Test Bank",
		)
	)
	# The test site is deliberately seeded using native setup operations.
	# Do not execute the production setup wizard's persona/telemetry hook.
	for app in ("frappe", "erpnext"):
		enable_setup_wizard_complete(app)
	disable_future_access()
	if not frappe.is_setup_complete():
		frappe.throw("Native setup completion did not persist")
	frappe.db.set_single_value("System Settings", "language", "en")
	frappe.db.set_default("company", COMPANY)
	customer = frappe.get_doc(
		{"doctype": "Customer", "customer_name": "NEXT Visual Test Customer", "customer_type": "Company", "customer_group": "Commercial", "territory": "Saudi Arabia"}
	).insert()
	supplier = frappe.get_doc(
		{"doctype": "Supplier", "supplier_name": "NEXT Visual Test Supplier", "supplier_type": "Company", "supplier_group": "Services"}
	).insert()
	item = frappe.get_doc(
		{
			"doctype": "Item",
			"item_code": "NEXT-VISUAL-SERVICE",
			"item_name": "NEXT Visual Test Service",
			"is_stock_item": 0,
			"stock_uom": "Nos",
			"item_group": "Services",
		}
	).insert()
	frappe.db.commit()
	print({"company": COMPANY, "customer": customer.name, "supplier": supplier.name, "item": item.name})
