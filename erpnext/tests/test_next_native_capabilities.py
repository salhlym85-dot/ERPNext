"""Real-site regression for the shipped NEXT native sidebars.

Run only on an isolated site with Frappe's normal test runner.
"""
import json

import frappe
from frappe.desk.doctype.sidebar.sidebar import get_navigable_modules, resolve_sidebar

from erpnext.tests.permission_test_utils import as_user, make_fenced_user
from erpnext.tests.utils import ERPNextTestSuite


class TestNextNativeCapabilities(ERPNextTestSuite):
	def resolved(self, shell, user="Administrator"):
		with as_user(user):
			sidebar = resolve_sidebar(shell, user)
		return sidebar.items if sidebar else []

	def assert_destination(self, rows, doctype, conditions=()):
		wanted = {(doctype, field, "=", value) for field, value in conditions}
		matching = [
			row for row in rows
			if row.get("link_type") == "DocType" and row.get("link_to") == doctype
			and {tuple(x) for x in json.loads(row.get("filters") or "[]")} == wanted
		]
		self.assertEqual(len(matching), 1, (doctype, conditions))

	def test_native_billing_and_payment_routes(self):
		sales = self.resolved("Selling")
		self.assert_destination(sales, "Sales Invoice", (("is_return", 1), ("is_debit_note", 0)))
		self.assert_destination(sales, "Sales Invoice", (("is_debit_note", 1), ("is_return", 0)))
		self.assert_destination(sales, "Payment Entry", (("payment_type", "Receive"),))
		buying = self.resolved("Buying")
		self.assert_destination(buying, "Material Request", (("material_request_type", "Purchase"),))
		self.assert_destination(buying, "Purchase Invoice", (("is_return", 1),))
		self.assert_destination(buying, "Payment Entry", (("payment_type", "Pay"),))
		accounts = self.resolved("Accounts")
		for direction in ["Receive", "Pay", "Internal Transfer"]:
			self.assert_destination(accounts, "Payment Entry", (("payment_type", direction),))

	def test_native_optional_modules_visible(self):
		with as_user("Administrator"):
			modules = get_navigable_modules()
			for module in ("Manufacturing", "Quality Management", "Support"):
				self.assertIn(module, modules)

	def test_native_permissions_still_filter_restricted_user(self):
		user = make_fenced_user("_test_next_sidebar_support@example.com", ["Support Team"])
		with as_user(user):
			self.assertFalse(frappe.has_permission("Sales Invoice", "read", user=user))
			self.assertFalse(frappe.has_permission("Notification", "read", user=user))
			for shell in ("Selling", "Accounts", "Setup"):
				for row in self.resolved(shell, user):
					self.assertNotIn(row.get("link_to"), {"Sales Invoice", "Notification"})
			with self.assertRaises(frappe.PermissionError):
				frappe.get_list("Sales Invoice", pluck="name")

	def test_system_manager_settings_use_native_documents(self):
		rows = self.resolved("Setup")
		for doctype in ("Notification", "Workflow", "Assignment Rule", "Print Settings", "Print Format", "Role Profile"):
			self.assert_destination(rows, doctype)
