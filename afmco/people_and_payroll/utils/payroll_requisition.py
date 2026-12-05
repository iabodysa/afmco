# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe
from frappe.utils import fmt_money

REQUISITION = "Payment Requisition"
PAYROLL_PAYMENT_TYPE = "Payroll (Salary)"
REJECTED = "Rejected"


def existing_requisition(reference):
	return frappe.db.get_value(
		REQUISITION,
		{
			"payment_type": PAYROLL_PAYMENT_TYPE,
			"tax_invoice_number": reference,
			"docstatus": ["!=", 2],
			"workflow_state": ["!=", REJECTED],
		},
		"name",
	)


def last_payroll_approver():
	approver = frappe.db.get_value(
		REQUISITION,
		{"payment_type": PAYROLL_PAYMENT_TYPE, "payment_approver": ["is", "set"]},
		"payment_approver",
		order_by="creation desc",
	)
	if approver and frappe.db.get_value("Payment Approver", approver, "active"):
		return approver


def make_requisition(reference, title, employees, amount, cost_center, files):
	requisition = frappe.get_doc(
		{
			"doctype": REQUISITION,
			"payment_type": PAYROLL_PAYMENT_TYPE,
			"tax_invoice_number": reference,
			"multiple_beneficiaries": 1,
			"beneficiary_name": title,
			"amount": amount,
			"project": cost_center,
			"cost_center": cost_center,
			"payment_approver": last_payroll_approver(),
			"remark": "\n".join(
				(title, f"Total Emps ({employees}) Only", "", f"{fmt_money(amount, 2)} SAR", "Files as attached")
			),
		}
	).insert()
	for file in files:
		frappe.get_doc(
			{
				"doctype": "File",
				"attached_to_doctype": REQUISITION,
				"attached_to_name": requisition.name,
				"is_private": 1,
				**file,
			}
		).save()
	return requisition.name
