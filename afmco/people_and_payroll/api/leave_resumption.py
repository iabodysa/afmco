# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe


@frappe.whitelist(methods=["POST"])
def create(leave_application: str, resumption_date: str) -> str:
	resumption = frappe.get_doc(
		{
			"doctype": "Leave Resumption",
			"leave_application": leave_application,
			"resumption_date": resumption_date,
		}
	)
	resumption.insert()
	resumption.submit()
	return resumption.name


@frappe.whitelist()
def preview(leave_application: str, resumption_date: str) -> dict:
	leave = frappe.get_doc("Leave Application", leave_application)
	leave.check_permission("read")
	resumption = frappe.new_doc("Leave Resumption")
	resumption.check_permission("create")
	resumption.update(
		{
			"employee": leave.employee,
			"from_date": leave.from_date,
			"to_date": leave.to_date,
			"resumption_date": resumption_date,
		}
	)
	resumption.set_days()
	return {
		field: resumption.get(field)
		for field in (
			"planned_return_date",
			"return_type",
			"days_taken",
			"days_late",
			"working_days_late",
			"days_early",
		)
	}
