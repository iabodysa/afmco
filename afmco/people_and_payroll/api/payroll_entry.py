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
from afmco.people_and_payroll.utils.payroll_entry import (
	entry_actions,
	payroll_entry_requisition,
	readable_payroll_entry,
)


@frappe.whitelist()
@frappe.validate_and_sanitize_search_inputs
def employee_query(doctype, txt, searchfield, start, page_len, filters):
	filters = frappe._dict(filters)
	filters.employees = [
		*(filters.employees or []),
		*frappe.get_all("Employee", filters={"status": HOLD_STATUS}, pluck="name"),
	]
	return payroll_entry.employee_query(doctype, txt, searchfield, start, page_len, filters)


@frappe.whitelist()
def make_accrual_entry(source_name):
	return build_accrual_entry(readable_payroll_entry(source_name))


@frappe.whitelist()
def get_bank_fee_defaults(payroll_entry):
	return bank_fee_defaults(readable_payroll_entry(payroll_entry))


@frappe.whitelist()
def make_bank_entry(source_name):
	return build_bank_entry(readable_payroll_entry(source_name), frappe.flags.args or {})


@frappe.whitelist(methods=["POST"])
def make_employee_wise_journal_entry(payroll_entry, salary_slips):
	journal_entry = build_employee_wise_entry(
		readable_payroll_entry(payroll_entry), frappe.parse_json(salary_slips)
	)
	if journal_entry:
		return frappe.get_doc(journal_entry).insert().name


@frappe.whitelist()
def payroll_entry_actions(payroll_entry):
	return entry_actions(readable_payroll_entry(payroll_entry))


@frappe.whitelist(methods=["POST"])
def create_payment_requisition(payroll_entry, slips_html):
	return payroll_entry_requisition(readable_payroll_entry(payroll_entry), slips_html)
