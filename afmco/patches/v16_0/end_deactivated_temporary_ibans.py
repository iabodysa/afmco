import json

import frappe
from frappe.utils import add_days, cint, getdate, nowdate

DOCTYPE = "Temporary IBAN"


def execute():
	if not frappe.db.has_column(DOCTYPE, "active"):
		return
	table = frappe.qb.DocType(DOCTYPE)
	today = getdate(nowdate())
	records = (
		frappe.qb.from_(table)
		.select(table.name, table.modified)
		.where(table.docstatus == 1)
		.where(table.active == 0)
		.where(table.valid_until.isnull() | (table.valid_until >= today))
		.run(as_dict=True)
	)
	for record in records:
		valid_until = add_days(getdate(deactivated_on(record.name) or record.modified), -1)
		frappe.db.set_value(DOCTYPE, record.name, "valid_until", valid_until, update_modified=False)
	print(f"{DOCTYPE}: valid_until set on {len(records)} deactivated record(s)")


def deactivated_on(name):
	for version in frappe.get_all(
		"Version",
		filters={"ref_doctype": DOCTYPE, "docname": name},
		fields=["data", "creation"],
		order_by="creation desc",
	):
		changed = json.loads(version.data or "{}").get("changed") or []
		if any(row[0] == "active" and not cint(row[2]) for row in changed):
			return version.creation
