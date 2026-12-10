# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import getdate, nowdate, validate_iban

from afmco.people_and_payroll.doctype.iban_update.iban_update import validate_saudi_iban
from afmco.people_and_payroll.utils.iban import (
	INTERNATIONAL,
	get_current_temporary_ibans,
	is_current,
	refresh_draft_slips,
	strip_bank_numbers,
	validate_international_account,
)

PR_CREATED = "PR Created"
PAYMENT_DOCTYPES = ("Advance Leave Salary", "End of Service Settlement")


class TemporaryIBAN(Document):
	@property
	def active(self):
		return int(self.docstatus == 1 and is_current(self, getdate(nowdate())))

	def validate(self):
		strip_bank_numbers(self)
		self.validate_period()
		if self.account_type == INTERNATIONAL:
			self.bank_name = validate_international_account(self)
			return
		self.swift_code = None
		self.bank_name = validate_saudi_iban(self.iban)
		validate_iban(self.iban, throw=True)

	def before_submit(self):
		self.validate_no_overlap()

	def before_update_after_submit(self):
		self.validate_period()
		self.validate_no_overlap()

	def on_submit(self):
		refresh_draft_slips(self.employee)
		refresh_open_payments(self.employee)

	def on_update_after_submit(self):
		refresh_draft_slips(self.employee)
		refresh_open_payments(self.employee)

	def on_cancel(self):
		refresh_draft_slips(self.employee)
		refresh_open_payments(self.employee)

	def validate_period(self):
		if self.valid_from and self.valid_until and getdate(self.valid_until) < getdate(self.valid_from):
			frappe.throw(_("The end date cannot be before the start date."))

	def validate_no_overlap(self):
		for other in frappe.get_all(
			"Temporary IBAN",
			filters={"employee": self.employee, "docstatus": 1, "name": ("!=", self.name)},
			fields=["name", "valid_from", "valid_until"],
		):
			if periods_overlap(self, other):
				frappe.throw(
					_("Employee {0} already has Temporary IBAN {1} for an overlapping period").format(
						self.employee, other.name
					)
				)


def periods_overlap(first, second):
	return starts_before_end(first, second) and starts_before_end(second, first)


def starts_before_end(first, second):
	if not first.valid_from or not second.valid_until:
		return True
	return getdate(first.valid_from) <= getdate(second.valid_until)


def get_payment_bank(employee, on_date):
	temporary_iban = get_current_temporary_ibans([employee], on_date).get(employee)
	if temporary_iban:
		return frappe._dict(
			account_no=temporary_iban.iban,
			temporary_iban=temporary_iban.name,
			iban_holder_name=temporary_iban.iban_holder_name,
			bank_name=temporary_iban.bank_name,
		)
	bank = frappe.get_cached_value("Employee", employee, ["bank_ac_no", "iban_holder_name", "bank_name"], as_dict=True)
	return frappe._dict(
		account_no=bank and bank.bank_ac_no,
		temporary_iban=None,
		iban_holder_name=bank and bank.iban_holder_name,
		bank_name=bank and bank.bank_name,
	)


def set_payment_bank(doc):
	if not doc.employee or doc.pr_status == PR_CREATED:
		return
	bank = get_payment_bank(doc.employee, nowdate())
	doc.account_no = bank.account_no
	doc.temporary_iban = bank.temporary_iban


def refresh_open_payments(employee):
	for doctype in PAYMENT_DOCTYPES:
		for name in frappe.get_all(doctype, filters={"employee": employee, "docstatus": ("<", 2)}, pluck="name"):
			doc = frappe.get_doc(doctype, name)
			if doc.pr_status == PR_CREATED:
				continue
			set_payment_bank(doc)
			doc.db_set({"account_no": doc.account_no, "temporary_iban": doc.temporary_iban})
