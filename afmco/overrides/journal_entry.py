# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.utils import cint, get_link_to_form

from afmco.financial_operations.utils import journal_entry_dossier
DRAFT_LIMIT_FIELD = "afmco_journal_entry_draft_limit"
DRAFT_LIMIT_EXEMPT_ROLE_FIELD = "afmco_journal_entry_draft_limit_exempt_role"
SINGLE_ACTIVE_LINK_FIELDS = ("jv_based_on_submitted_si_cf",)


class AfmcoJournalEntry:
	def before_insert(self):
		super().before_insert()
		if frappe.flags.in_install or frappe.flags.in_migrate:
			return
		if self.is_new():
			limit = cint(frappe.db.get_single_value("Accounts Settings", DRAFT_LIMIT_FIELD))
			if not limit:
				return
			exempt_role = frappe.db.get_single_value("Accounts Settings", DRAFT_LIMIT_EXEMPT_ROLE_FIELD)
			if exempt_role and exempt_role in frappe.get_roles():
				return
			count = frappe.db.count(
				self.doctype,
				filters={
					"owner": frappe.session.user,
					"docstatus": 0,
				},
			)
			if count >= limit:
				frappe.throw(
					_("You cannot create more than {0} drafts. Submit or delete one of your current drafts.").format(limit)
				)

	def before_submit(self):
		super().before_submit()
		if frappe.flags.in_install or frappe.flags.in_migrate:
			return
		if (
			self.expense_request_cf
			and frappe.db.get_value("Payment Requisition", self.expense_request_cf, "workflow_state") != "Paid"
		):
			frappe.throw(
				_("Journal Entry cannot be submitted until Payment Requisition {0} is Paid.").format(
					frappe.bold(self.expense_request_cf)
				)
			)
		attachments = frappe.get_all(
			"File",
			filters={
				"attached_to_doctype": self.doctype,
				"attached_to_name": self.name,
			},
			limit=1,
		)
		if not attachments and not any(
			(row.reference_type == "Payroll Entry" and row.reference_name) or row.salary_slip
			for row in self.accounts
		):
			frappe.throw(_("The document cannot be approved before the required documents are attached."))
		self.validate_held_salary_slips_unpaid()

	def held_salary_slips(self):
		return list({row.salary_slip for row in self.accounts if row.salary_slip})

	def validate_held_salary_slips_unpaid(self):
		slips = self.held_salary_slips()
		paid = slips and frappe.get_all(
			"Salary Slip",
			filters={"name": ["in", slips], "payment_release_entry": ["is", "set"]},
			fields=["name", "payment_release_entry"],
			limit=1,
		)
		if paid:
			frappe.throw(
				_("Salary Slip {0} is already paid by Journal Entry {1}.").format(
					frappe.bold(paid[0].name), get_link_to_form(self.doctype, paid[0].payment_release_entry)
				)
			)

	def validate(self):
		super().validate()
		if not frappe.flags.in_import:
			self.validate_total_debit_and_credit()
		self.validate_single_active_links()
		if not self.expense_request_cf:
			return
		frappe.db.set_value("Payment Requisition", self.expense_request_cf, "jv_status", "JV Created")
		frappe.msgprint(
			_("Payment Requisition {0}: JV status set to {1}.").format(
				frappe.bold(get_link_to_form("Payment Requisition", self.expense_request_cf)),
				frappe.bold(_("JV Created")),
			),
			title=_("Expense Request"),
			alert=1,
		)

	def validate_single_active_links(self):
		if self.expense_request_cf and (
			other := frappe.db.get_value(
				self.doctype,
				{"expense_request_cf": self.expense_request_cf, "docstatus": ["<", 2], "name": ["!=", self.name]},
				"name",
			)
		):
			frappe.msgprint(
				_("Payment Requisition {0} is already linked to Journal Entry {1}.").format(
					frappe.bold(self.expense_request_cf), get_link_to_form(self.doctype, other)
				),
				indicator="orange",
				alert=1,
			)
		for fieldname in SINGLE_ACTIVE_LINK_FIELDS:
			value = self.get(fieldname)
			if value and frappe.db.exists(
				self.doctype, {fieldname: value, "docstatus": ["<", 2], "name": ["!=", self.name]}
			):
				frappe.throw(
					_("{0} must be unique").format(_(self.meta.get_label(fieldname))), frappe.UniqueValidationError
				)

	def on_submit(self):
		super().on_submit()
		if slips := self.held_salary_slips():
			frappe.db.set_value("Salary Slip", {"name": ["in", slips]}, "payment_release_entry", self.name)
		if frappe.flags.in_install or frappe.flags.in_migrate:
			return
		frappe.enqueue(
			"afmco.financial_operations.utils.journal_entry_dossier.build",
			queue="long",
			job_id=f"je-dossier::{self.name}",
			deduplicate=True,
			enqueue_after_commit=True,
			journal_entry=self.name,
		)

	def copy_attachments_from_amended_from(self):
		for file in journal_entry_dossier.split(self.amended_from)[0]:
			frappe.get_doc(
				{
					"doctype": "File",
					"file_url": file.file_url,
					"file_name": file.file_name,
					"attached_to_name": self.name,
					"attached_to_doctype": self.doctype,
					"folder": "Home/Attachments",
					"is_private": file.is_private,
				}
			).save()

	def on_cancel(self):
		super().on_cancel()
		if slips := self.held_salary_slips():
			frappe.db.set_value(
				"Salary Slip", {"name": ["in", slips], "payment_release_entry": self.name}, "payment_release_entry", None
			)
		self.mark_expense_request_jv_not_created()

	def on_trash(self):
		super().on_trash()
		self.mark_expense_request_jv_not_created()

	def mark_expense_request_jv_not_created(self):
		if not self.expense_request_cf or frappe.db.exists(
			self.doctype,
			{"expense_request_cf": self.expense_request_cf, "docstatus": ["<", 2], "name": ["!=", self.name]},
		):
			return
		frappe.db.set_value("Payment Requisition", self.expense_request_cf, "jv_status", "JV Not Created")
		frappe.msgprint(
			_("Payment Requisition {0}: JV status set to {1}.").format(
				frappe.bold(get_link_to_form("Payment Requisition", self.expense_request_cf)),
				frappe.bold(_("JV Not Created")),
			),
			title=_("Expense Request"),
			alert=1,
		)
