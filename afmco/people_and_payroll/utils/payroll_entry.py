# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.desk.reportview import _export_query
from frappe.utils import flt, getdate
from frappe.utils.pdf import get_pdf

from afmco.people_and_payroll.utils.payroll_requisition import existing_requisition, make_requisition
from afmco.people_and_payroll.utils.wps_file import (
	DEFAULT_BANK_FORMAT,
	check_access,
	issuable_slips,
	package_files,
)

SALARY_SHEET_FIELDS = (
	"posting_date",
	"department",
	"employee",
	"employee_name",
	"start_date",
	"end_date",
	"gross_pay",
	"total_deduction",
	"total_loan_repayment",
	"net_pay",
	"bank_name",
	"bank_account_no",
)


def readable_payroll_entry(name):
	payroll_entry = frappe.get_doc("Payroll Entry", name)
	payroll_entry.check_permission("read")
	return payroll_entry


def entry_actions(payroll_entry):
	if payroll_entry.docstatus != 1:
		return []
	actions = ["submit_slips"]
	if not payroll_entry.salary_slips_created:
		return actions
	actions += ["print", "payment_requisition"]
	if frappe.has_permission("Journal Entry", "read") and frappe.get_list(
		"Salary Slip", filters={"payroll_entry": payroll_entry.name, "docstatus": 1}, limit=1
	):
		voucher_types = set(
			frappe.get_list(
				"Journal Entry",
				filters={"payroll_entry": payroll_entry.name, "docstatus": ["<", 2]},
				pluck="voucher_type",
			)
		)
		actions += [
			action
			for action, voucher_type in (("accrual", "Payroll Entry"), ("bank", "Bank Entry"))
			if voucher_type not in voucher_types
		]
	return actions


def payroll_entry_requisition(payroll_entry, slips_html):
	if requisition := existing_requisition(payroll_entry.name):
		return {"name": requisition}
	check_access()
	net_pays, basis = payable_net_pays(payroll_entry.name)
	title = requisition_title(payroll_entry, len(net_pays))
	wps_name, wps_content = package_files(
		issuable_slips(payroll_entry.company, payroll_entry.name),
		DEFAULT_BANK_FORMAT,
		"CSV",
		[payroll_entry.name],
		f"WPS_{payroll_entry.name}",
	)
	files = [
		{"file_name": f"Salary Slip - {title}.pdf", "content": get_pdf(slips_html)},
		{"file_name": f"Salary Sheet - {title}.xlsx", "content": salary_sheet(payroll_entry.name, title)},
		{"file_name": wps_name, "content": wps_content},
	]
	requisition = make_requisition(
		payroll_entry.name, title, len(net_pays), flt(sum(net_pays), 2), payroll_entry.cost_center, files
	)
	return {"name": requisition, "basis": basis}


def payable_net_pays(payroll_entry):
	for docstatus, basis in ((1, "submitted"), (0, "draft")):
		net_pays = frappe.get_all(
			"Salary Slip",
			filters={"payroll_entry": payroll_entry, "docstatus": docstatus, "payment_hold": 0},
			pluck="net_pay",
		)
		if net_pays:
			return net_pays, basis
	frappe.throw(_("This payroll entry has no salary slips to pay."))


def requisition_title(payroll_entry, employees):
	cost_center = (
		frappe.db.get_value("Cost Center", payroll_entry.cost_center, "cost_center_name")
		if payroll_entry.cost_center
		else ""
	)
	return f"{cost_center} Salary Month of {getdate(payroll_entry.end_date):%b %Y} ({employees} Emps)".strip()


def salary_sheet(payroll_entry, title):
	meta = frappe.get_meta("Salary Slip")
	return _export_query(
		frappe._dict(
			doctype="Salary Slip",
			fields=["name", *(field for field in SALARY_SHEET_FIELDS if meta.has_field(field))],
			filters={"payroll_entry": payroll_entry, "docstatus": ["!=", 2]},
			order_by="employee_name asc",
			as_list=True,
			limit_page_length=None,
			file_format_type="Excel",
			title=title,
		),
		{},
		populate_response=False,
	)[2]
