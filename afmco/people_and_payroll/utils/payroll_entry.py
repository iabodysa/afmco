# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe


def readable_payroll_entry(name):
	payroll_entry = frappe.get_doc("Payroll Entry", name)
	payroll_entry.check_permission("read")
	return payroll_entry
