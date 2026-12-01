# Copyright (c) 2026, AFMCO and contributors

import frappe
from frappe import _
from frappe.utils import flt, today

COMPENSATORY_LEAVE = "Compensatory Leave"
OPEN_END = "2099-12-31"


@frappe.whitelist(methods=["POST"])
def add_compensatory_leave(employee, days, reason):
	days = flt(days)
	if days <= 0:
		frappe.throw(_("Days must be more than zero"))
	day = today()
	name = frappe.db.get_value(
		"Leave Allocation",
		{
			"employee": employee,
			"leave_type": COMPENSATORY_LEAVE,
			"docstatus": 1,
			"from_date": ("<=", day),
			"to_date": (">=", day),
		},
	)
	if name:
		allocation = frappe.get_doc("Leave Allocation", name)
		allocation.new_leaves_allocated = flt(allocation.new_leaves_allocated) + days
		allocation.save()
	else:
		allocation = frappe.get_doc(
			doctype="Leave Allocation",
			employee=employee,
			leave_type=COMPENSATORY_LEAVE,
			from_date=day,
			to_date=OPEN_END,
			new_leaves_allocated=days,
		)
		allocation.insert()
		allocation.submit()
	text = _("({0}) days of compensatory leave added, reason:", lang="ar").format(f"{days:g}") + f"\n{reason}"
	allocation.add_comment("Comment", text)
	frappe.get_doc("Employee", employee).add_comment("Comment", text)
	return allocation.name
