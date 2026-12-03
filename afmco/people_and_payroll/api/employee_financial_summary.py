# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.utils import add_days, cint, getdate, today

from afmco.people_and_payroll.utils.employee_financial_summary import (
	PAGE_SIZE,
	SECTIONS,
	build_section,
	employee_card,
)

LOG_ROWS = 100


@frappe.whitelist()
def get_employee_financial_summary(employee, as_of=None, section=None, offset=0):
	if not frappe.db.exists("Employee", employee):
		frappe.throw(_("Employee {0} not found").format(employee), frappe.DoesNotExistError)
	frappe.has_permission("Employee", "read", employee, throw=True)
	ctx = frappe._dict(employee=employee, as_of=min(getdate(as_of or today()), getdate(today())))
	if section:
		if section not in SECTIONS or not SECTIONS[section][2]:
			frappe.throw(_("Unknown section {0}").format(section))
		return {section: build_section(section, ctx, max(cint(offset), 0))}
	summary = {
		"as_of": ctx.as_of,
		"page_size": PAGE_SIZE,
		"employee": employee_card(employee),
	}
	for key in SECTIONS:
		part = build_section(key, ctx)
		if part is not None:
			summary[key] = part
	frappe.get_doc("Employee", employee).add_viewed(force=True)
	return summary


@frappe.whitelist()
def get_view_log(employee=None, user=None, from_date=None, to_date=None):
	filters = [["reference_doctype", "=", "Employee"]]
	if employee:
		filters.append(["reference_name", "=", employee])
	if user:
		filters.append(["viewed_by", "=", user])
	if from_date:
		filters.append(["creation", ">=", getdate(from_date)])
	if to_date:
		filters.append(["creation", "<", add_days(getdate(to_date), 1)])
	return frappe.get_list(
		"View Log",
		filters=filters,
		fields=["reference_name", "viewed_by", "creation"],
		order_by="creation desc",
		limit_page_length=LOG_ROWS,
	)
