# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe

from afmco.financial_operations.doctype.payment_approver.payment_approver import (
	approver_usage,
	employee_department,
)


@frappe.whitelist()
@frappe.validate_and_sanitize_search_inputs
def active_approvers(doctype, txt, searchfield, start, page_len, filters):
	usage = approver_usage(frappe.session.user)
	scope = {"active": 1}
	department = employee_department(frappe.session.user)
	if department:
		allowed = frappe.get_all(
			"Payment Approver", filters={"department": department, "active": 1}, pluck="name"
		)
		if allowed:
			scope["name"] = ("in", allowed + usage)
	rows = frappe.get_list(
		"Payment Approver",
		filters=scope,
		or_filters={field: ("like", f"%{txt}%") for field in ("name", "name1", "department")},
		fields=["name", "name1", "department"],
		order_by="name",
		as_list=True,
		ignore_user_permissions=True,
	)
	rank = {approver: position for position, approver in enumerate(usage)}
	rows = sorted(rows, key=lambda row: rank.get(row[0], len(rank)))
	return rows[start : start + page_len]
