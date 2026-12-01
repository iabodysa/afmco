# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe


@frappe.whitelist(methods=["POST"])
def create(leave_application: str, resumption_date: str, late_treatment: str | None = None) -> str:
	resumption = frappe.get_doc(
		{
			"doctype": "Leave Resumption",
			"leave_application": leave_application,
			"resumption_date": resumption_date,
			"late_treatment": late_treatment,
		}
	)
	resumption.insert()
	resumption.submit()
	return resumption.name
