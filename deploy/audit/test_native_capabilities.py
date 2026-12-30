"""Source-only checks of NEXT's native Frappe v16 Sidebar destinations.

Run in the checkout with Python 3.11+: python deploy/audit/test_native_capabilities.py.
These checks do not replace a real site, permissions, transaction or print regression.
"""
import ast
import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
APP = ROOT / "erpnext"


def load(path):
    return json.loads(path.read_text(encoding="utf8"))


def sidebar(module, name=None):
    name = name or module
    data = load(APP / module / "sidebar" / name / f"{name}.json")
    assert data["doctype"] == "Sidebar"  # not the archived Workspace Sidebar
    return data["items"]


def by_label(rows, label):
    matches = [row for row in rows if row["type"] == "Link" and row["label"] == label]
    assert len(matches) == 1, (label, matches)
    return matches[0]


def criteria(row):
    return json.loads(row.get("filters") or "[]")


DOCS = {}
for path in APP.glob("*/doctype/*/*.json"):
    data = load(path)
    if isinstance(data, dict) and data.get("doctype") == "DocType" and data.get("name"):
        DOCS[data["name"]] = data


class NativeCapabilities(unittest.TestCase):
    def scoped(self, rows, label, doctype, **filters):
        row = by_label(rows, label)
        self.assertEqual(row["link_to"], doctype)
        self.assertEqual(row["link_type"], "DocType")
        self.assertEqual({(x[0], x[1], x[2], x[3]) for x in criteria(row)},
                         {(doctype, name, "=", value) for name, value in filters.items()})
        self.assertFalse(row.get("route_options"), "Use native v16 filters, not archived route_options")
        fields = {field["fieldname"]: field for field in DOCS[doctype]["fields"] if field.get("fieldname")}
        for name, value in filters.items():
            self.assertIn(name, fields)
            field = fields[name]
            if field["fieldtype"] == "Select":
                self.assertIn(value, field["options"].splitlines())
            elif field["fieldtype"] == "Check":
                self.assertIn(value, (0, 1))

    def test_sales_and_returns(self):
        rows = sidebar("selling")
        flow = [row.get("link_to") for row in rows]
        self.assertLess(flow.index("Quotation"), flow.index("Sales Order"))
        self.assertLess(flow.index("Sales Order"), flow.index("Delivery Note"))
        self.assertLess(flow.index("Delivery Note"), flow.index("Sales Invoice"))
        self.scoped(rows, "Credit Note", "Sales Invoice", is_return=1, is_debit_note=0)
        self.scoped(rows, "Debit Note", "Sales Invoice", is_debit_note=1, is_return=0)
        self.scoped(rows, "Receive", "Payment Entry", payment_type="Receive")

    def test_native_pos(self):
        rows = sidebar("selling")
        pos = by_label(rows, "POS")
        self.assertEqual((pos["link_type"], pos["link_to"]), ("Page", "point-of-sale"))
        page = load(APP / "selling/page/point_of_sale/point_of_sale.json")
        self.assertEqual(page["restrict_to_domain"], "Retail")
        self.assertTrue(page["roles"])
        for name in ["POS Opening Entry", "POS Invoice", "POS Closing Entry", "POS Profile", "POS Invoice Merge Log"]:
            self.assertEqual(by_label(rows, name)["link_to"], name)
            self.assertIn(name, DOCS)

    def test_buying_and_subcontracting(self):
        rows = sidebar("buying")
        self.scoped(rows, "Material Request", "Material Request", material_request_type="Purchase")
        self.scoped(rows, "Pay", "Payment Entry", payment_type="Pay")
        self.scoped(rows, "Debit Note", "Purchase Invoice", is_return=1)
        flow = [row.get("link_to") for row in rows]
        native = ["Material Request", "Request for Quotation", "Supplier Quotation", "Purchase Order", "Purchase Receipt", "Purchase Invoice", "Payment Entry"]
        self.assertEqual([flow.index(n) for n in native], sorted(flow.index(n) for n in native))
        for name in ["Subcontracting Order", "Subcontracting Receipt"]:
            self.assertIn(name, DOCS)
            self.assertEqual(by_label(rows, name)["link_to"], name)

    def test_accounting_payment_directions(self):
        rows = sidebar("accounts")
        self.scoped(rows, "Credit Note", "Sales Invoice", is_return=1, is_debit_note=0)
        self.scoped(rows, "Sales Debit Note", "Sales Invoice", is_debit_note=1, is_return=0)
        self.scoped(rows, "Purchase Debit Note", "Purchase Invoice", is_return=1)
        for label in ["Receive", "Pay", "Internal Transfer"]:
            self.scoped(rows, label, "Payment Entry", payment_type=label)
        for name in ["Bank Reconciliation Tool", "Payment Reconciliation", "Unreconcile Payment", "Payment Request", "Subscription", "Dunning", "Period Closing Voucher"]:
            self.assertIn(name, DOCS)
            self.assertEqual(by_label(rows, name)["link_to"], name)

    def test_settings_preserve_native_permissions(self):
        rows = sidebar("setup")
        for name in ["Workflow", "Assignment Rule", "Notification", "Notification Settings", "Role Profile", "Print Format", "Print Settings", "Letter Head"]:
            self.assertEqual(by_label(rows, name)["link_to"], name)
        for name in ["Accounts Settings", "Selling Settings", "Buying Settings", "Stock Settings", "Projects Settings", "CRM Settings", "Manufacturing Settings", "Support Settings", "Subscription Settings", "POS Profile"]:
            self.assertIn(name, DOCS)
            self.assertEqual(by_label(rows, name)["link_to"], name)
        # No changes to the native permission-manager route.
        self.assertEqual(by_label(rows, "Role Permissions")["link_to"], "permission-manager")

    def test_optional_modules_use_native_shells(self):
        tree = ast.parse((APP / "hooks.py").read_text(encoding="utf8"))
        code_only = next(ast.literal_eval(node.value) for node in tree.body if isinstance(node, ast.Assign)
                         and any(isinstance(target, ast.Name) and target.id == "code_only_modules" for target in node.targets))
        for module, path, dest in [("Manufacturing", "manufacturing", "manufacturing"), ("Quality Management", "quality_management", "quality"), ("Support", "support", "support")]:
            self.assertNotIn(module, code_only)
            icon = load(APP / "desktop_icon" / f"{dest}.json")
            self.assertEqual(icon["hidden"], 0)
            self.assertGreater(len(sidebar(path, dest)), 0)
        self.assertIn("Portal", code_only)

    def test_no_duplicate_link_identity(self):
        for module in ("selling", "buying", "accounts", "setup"):
            identities = set()
            for row in sidebar(module):
                if row["type"] != "Link":
                    continue
                identity = (row.get("link_type"), row.get("link_to"), row.get("url"), row.get("route"),
                            json.dumps(sorted(criteria(row)), sort_keys=True))
                self.assertNotIn(identity, identities, (module, row.get("label")))
                identities.add(identity)

    def test_expanded_regression_runner_resolves_real_test_suites(self):
        script = (ROOT / "deploy/audit/Test-Core.ps1").read_text(encoding="utf8")
        options = re.search(r"\[ValidateSet\((.*?)\)\]\[string\[\]\]\$Suites=@\((.*?)\)", script, re.S)
        self.assertIsNotNone(options)
        allowed, selected = [re.findall(r"'([^']+)'", group) for group in options.groups()]
        self.assertEqual(allowed, selected)
        self.assertEqual(len(selected), len(set(selected)))
        self.assertGreaterEqual(len(selected), 55)
        for name in selected:
            self.assertIn(name, DOCS)
            path = name.replace(" ", "_").lower()
            self.assertTrue(list(APP.glob(f"*/doctype/{path}/test_{path}.py")), name)


if __name__ == "__main__":
    unittest.main(verbosity=2)
