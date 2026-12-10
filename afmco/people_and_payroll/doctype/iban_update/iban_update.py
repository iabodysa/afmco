# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import re

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import add_days, format_date, getdate, nowdate

from afmco.people_and_payroll.utils.iban import (
	BANK_CODES,
	INTERNATIONAL,
	bank_country,
	get_current_temporary_ibans,
	refresh_draft_slips,
	strip_bank_numbers,
	validate_international_account,
)

APPROVED = "Approved"
ANOTHER_PERSON = "Another person"
TEMPORARY = "Temporary"


def validate_saudi_iban(iban):
	if not iban:
		frappe.throw(_("IBAN is missing"))
	if not iban.startswith("SA"):
		frappe.throw(_("IBAN number must start with 'SA'."))
	if len(iban) != 24:
		frappe.throw(_("IBAN No. must be exactly 24 digits. Current length: {0}").format(len(iban)))
	if not re.fullmatch(r"\d+", iban[2:]):
		frappe.throw(_("The IBAN number must have 22 digits following 'SA'."))
	bank_code = iban[4:6]
	if bank_code not in BANK_CODES:
		frappe.throw(_("Invalid bank code: {0}").format(bank_code))
	return BANK_CODES[bank_code]


class IBANUpdate(Document):
	def validate(self):
		if frappe.flags.in_install or frappe.flags.in_migrate:
			return
		strip_bank_numbers(self)
		if self.account_type == INTERNATIONAL:
			validate_international_account(self)
			self.bank_name = None
		else:
			self.swift_code = None
			self.bank_name = validate_saudi_iban(self.iban)
		if (
			self.duration == TEMPORARY
			and self.valid_from
			and self.valid_until
			and getdate(self.valid_until) < getdate(self.valid_from)
		):
			frappe.throw(_("The end date cannot be before the start date."))

	def before_submit(self):
		if frappe.flags.in_install or frappe.flags.in_migrate or self.workflow_state != APPROVED:
			return
		end_current_temporary_iban(self.employee, getdate(nowdate()))
		if self.account_holder == ANOTHER_PERSON or self.duration == TEMPORARY:
			self.open_temporary_iban()
		else:
			self.update_employee_bank_details()

	def on_submit(self):
		if self.workflow_state == APPROVED:
			refresh_draft_slips(self.employee)

	def on_cancel(self):
		before = self.get_doc_before_save()
		if not before or before.workflow_state != APPROVED:
			return
		if self.temporary_iban:
			temporary_iban = frappe.get_doc("Temporary IBAN", self.temporary_iban)
			if temporary_iban.docstatus == 1:
				temporary_iban.flags.ignore_permissions = True
				temporary_iban.cancel()
		else:
			self.restore_employee_bank_details()
		refresh_draft_slips(self.employee)

	def open_temporary_iban(self):
		period = self.duration == TEMPORARY
		reason = self.note
		if not reason and period:
			reason = _("Temporary account from {0} to {1}").format(
				format_date(self.valid_from), format_date(self.valid_until)
			)
		temporary_iban = frappe.get_doc(
			{
				"doctype": "Temporary IBAN",
				"employee": self.employee,
				"account_type": self.account_type,
				"iban": self.iban,
				"swift_code": self.swift_code,
				"iban_holder_name": self.account_holder_name,
				"reason": reason,
				"iban_update": self.name,
				"valid_from": self.valid_from if period else nowdate(),
				"valid_until": self.valid_until if period else None,
			}
		)
		temporary_iban.insert(ignore_permissions=True)
		temporary_iban.submit()
		self.temporary_iban = temporary_iban.name

	def update_employee_bank_details(self):
		employee = frappe.get_doc("Employee", self.employee)
		self.previous_iban = employee.bank_ac_no
		self.previous_bank_name = employee.bank_name
		self.previous_holder = employee.iban_holder_name
		self.previous_swift_code = employee.swift_code
		employee.bank_ac_no = self.iban
		employee.bank_name = self.bank_name or self.swift_code[:4]
		employee.swift_code = self.swift_code
		employee.bank_country = bank_country(self.swift_code)
		employee.iban_holder_name = self.account_holder_name
		employee.iban_verified = 1
		employee.save(ignore_permissions=True)
		employee.add_comment(
			"Info", _("IBAN and Bank Name updated via IBAN Update document {0}.").format(self.name)
		)

	def restore_employee_bank_details(self):
		employee = frappe.get_doc("Employee", self.employee)
		if employee.bank_ac_no != self.iban or not self.previous_iban:
			employee.add_comment(
				"Info", _("IBAN Update {0} was cancelled and the bank details were kept.").format(self.name)
			)
			return
		employee.bank_ac_no = self.previous_iban
		employee.bank_name = self.previous_bank_name
		employee.iban_holder_name = self.previous_holder
		employee.swift_code = self.previous_swift_code
		employee.bank_country = bank_country(self.previous_swift_code)
		employee.save(ignore_permissions=True)
		employee.add_comment(
			"Info", _("Bank details restored after IBAN Update {0} was cancelled.").format(self.name)
		)


def end_current_temporary_iban(employee, on_date):
	current = get_current_temporary_ibans([employee], on_date).get(employee)
	if not current or (current.valid_from and getdate(current.valid_from) >= on_date):
		return
	temporary_iban = frappe.get_doc("Temporary IBAN", current.name)
	temporary_iban.valid_until = add_days(on_date, -1)
	temporary_iban.save(ignore_permissions=True)
