# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe

from afmco.financial_operations.doctype.payment_approver.payment_approver import employee_department


@frappe.whitelist()
@frappe.validate_and_sanitize_search_inputs
def active_approvers(doctype, txt, searchfield, start, page_len, filters):
	scope = {"active": 1}
	department = employee_department(frappe.session.user)
	if department and frappe.db.exists("Payment Approver", {"department": department, "active": 1}):
		scope["department"] = department
	return frappe.get_list(
		"Payment Approver",
		filters=scope,
		or_filters={field: ("like", f"%{txt}%") for field in ("name", "name1", "department")},
		fields=["name", "name1", "department"],
		order_by="name",
		offset=start,
		limit=page_len,
		as_list=True,
		ignore_user_permissions=True,
	)
