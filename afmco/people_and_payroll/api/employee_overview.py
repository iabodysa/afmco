# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe
from hrms.overrides import employee_overview as hrms_overview

from afmco.people_and_payroll.utils.employee_overview import overview, readable, restricted


@frappe.whitelist()
def get_employee_overview(employee: str, period: str = "Current Fiscal Year"):
	if restricted():
		return overview(employee, period)
	return hrms_overview.get_employee_overview(employee, period)


@frappe.whitelist()
def get_employee_transactions(employee: str, doc_type: str = "All", limit: int = 20):
	rows = hrms_overview.get_employee_transactions(employee, doc_type, limit)
	if readable("Salary Slip"):
		return rows
	return [row for row in rows if row["doctype"] != "Salary Slip"]
