import frappe


def execute():
	stock_closing_entry = frappe.qb.DocType("Stock Closing Entry")

	# updating stock closing entry status to cancelled from canceled
	(
		frappe.qb.update(stock_closing_entry)
		.set(stock_closing_entry.status, "Cancelled")
		.where(stock_closing_entry.status == "Canceled")
	).run()

	# The optional telephony feature is not installed on new Sumou sites.
	if frappe.db.exists("DocType", "Call Log"):
		call_log = frappe.qb.DocType("Call Log")
		(frappe.qb.update(call_log).set(call_log.status, "Cancelled").where(call_log.status == "Canceled")).run()
