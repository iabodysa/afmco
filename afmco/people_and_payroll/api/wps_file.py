# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe

from afmco.people_and_payroll.utils.wps_file import (
	DEFAULT_BANK_FORMAT,
	build_file,
	check_access,
	email_body,
	get_file_groups,
	get_problems,
	get_warnings,
	get_slips,
	issuable_slips,
)


@frappe.whitelist(methods=["GET"])
def preview(company, payroll_entry=None):
	check_access()
	slips = get_slips(company, payroll_entry)
	return {
		"rows": slips,
		"problems": get_problems(slips),
		"warnings": get_warnings(slips),
		"groups": get_file_groups(slips),
	}


@frappe.whitelist(methods=["GET", "POST"])
def download(company, payroll_entry=None, file_format=DEFAULT_BANK_FORMAT, contents="both"):
	check_access()
	return build_file(
		issuable_slips(company, payroll_entry), file_format, contents, f"WPS_Report_{payroll_entry}"
	)


@frappe.whitelist(methods=["GET"])
def email(company, payroll_entry=None, payment_requisition=None):
	check_access()
	return email_body(company, payroll_entry, payment_requisition)
