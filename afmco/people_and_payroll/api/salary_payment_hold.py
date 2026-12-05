# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe

from afmco.people_and_payroll.doctype.salary_payment_hold import salary_payment_hold


@frappe.whitelist(methods=["POST"])
def pay_held_salaries(holds):
	frappe.has_permission("Salary Slip", "read", throw=True)
	return salary_payment_hold.pay_held_salaries(frappe.parse_json(holds))


@frappe.whitelist(methods=["POST"])
def create_payment_requisition(journal_entry):
	return salary_payment_hold.release_requisition(journal_entry)
