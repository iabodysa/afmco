# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe
from hrms.payroll.doctype.payroll_entry import payroll_entry
from afmco.overrides.employee import HOLD_STATUS
from afmco.overrides.payroll_entry import (
	bank_fee_defaults,
	build_accrual_entry,
	build_bank_entry,
	build_employee_wise_entry,
)


def readable_payroll_entry(name):
	payroll_entry = frappe.get_doc("Payroll Entry", name)
	payroll_entry.check_permission("read")
	return payroll_entry
