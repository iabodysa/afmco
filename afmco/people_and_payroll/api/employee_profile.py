# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe
from hrms.hr.page.employee_profile import employee_profile as hrms_profile

from afmco.people_and_payroll.utils.employee_profile import without_iban


@frappe.whitelist()
def get_profile(employee: str | None = None) -> dict:
	return without_iban(hrms_profile.get_profile(employee))


@frappe.whitelist()
def get_bank_number(employee: str, request: str | None = None) -> dict:
	return without_iban(hrms_profile.get_bank_number(employee, request))


@frappe.whitelist(methods=["POST"])
def save_details(values: dict | str, employee: str | None = None) -> dict:
	return without_iban(hrms_profile.save_details(values, employee))


@frappe.whitelist(methods=["POST"])
def request_bank_details_change(values: dict | str, name: str | None = None) -> dict:
	return without_iban(hrms_profile.request_bank_details_change(values, name))


@frappe.whitelist(methods=["POST"])
def request_asset(values: dict | str, name: str | None = None) -> dict:
	return without_iban(hrms_profile.request_asset(values, name))


@frappe.whitelist(methods=["POST"])
def withdraw_request(doctype: str, name: str) -> dict:
	return without_iban(hrms_profile.withdraw_request(doctype, name))


@frappe.whitelist(methods=["POST"])
def review_request(doctype: str, name: str, status: str, reason: str | None = None) -> dict:
	return without_iban(hrms_profile.review_request(doctype, name, status, reason))


@frappe.whitelist(methods=["POST"])
def upload_document(
	document_type: str,
	file_url: str,
	document_number: str | None = None,
	expiry_date: str | None = None,
	employee: str | None = None,
) -> dict:
	return without_iban(
		hrms_profile.upload_document(document_type, file_url, document_number, expiry_date, employee)
	)


@frappe.whitelist(methods=["POST"])
def review_document(employee: str, document_type: str, status: str, remarks: str | None = None) -> dict:
	return without_iban(hrms_profile.review_document(employee, document_type, status, remarks))


@frappe.whitelist(methods=["POST"])
def request_document(employee: str, document_type: str, due_date: str | None = None) -> dict:
	return without_iban(hrms_profile.request_document(employee, document_type, due_date))


@frappe.whitelist(methods=["POST"])
def remove_document(document_type: str, employee: str | None = None) -> dict:
	return without_iban(hrms_profile.remove_document(document_type, employee))
