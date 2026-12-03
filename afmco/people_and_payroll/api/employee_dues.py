# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe
from afmco.people_and_payroll.utils.employee_dues import employee_advance_balance, employee_monthly_salary


@frappe.whitelist()
def get_employee_dues(employee):
	frappe.only_for("General Manager")
	frappe.has_permission("Employee", "read", employee, throw=True)
	company = frappe.db.get_value("Employee", employee, "company")
	return {
		"advance_balance": employee_advance_balance(employee, company),
		"monthly_salary": employee_monthly_salary(employee),
	}
