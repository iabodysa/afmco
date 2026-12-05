# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import re

import frappe
from frappe.utils import cint

from afmco.financial_operations.utils import accounts_bot_choice
from afmco.financial_operations.utils.journal_entry_dossier import dossier_file_name
from afmco.financial_operations.utils.requisition_pack import is_generated

SETTINGS = "Accountant Bot Settings"
SEND_PAID_FIELD = "send_paid_requisitions"
SERVER_RUN_FIELD = "enabled"
PAYMENT_REQUISITION = accounts_bot_choice.PAYMENT_REQUISITION
BANK_RECEIPT = re.compile(r"ACCOUNT_STATEMENT_DETAILS|_(MOIPAYMENT|BILLPAYMENT|NCBTRANSFER|LOCALTRANSFER)_")
FILE_ATTACHED = "file_attached"


def signals_on() -> bool:
	return bool(cint(frappe.db.get_single_value(SETTINGS, SEND_PAID_FIELD)))


def send_paid_on() -> bool:
	return signals_on() and not cint(frappe.db.get_single_value(SETTINGS, SERVER_RUN_FIELD))


def has_bank_receipt(requisition: str) -> bool:
	return any(
		BANK_RECEIPT.search(file_name or "")
		for file_name in frappe.get_all(
			"File",
			filters={"attached_to_doctype": PAYMENT_REQUISITION, "attached_to_name": requisition, "is_folder": 0},
			pluck="file_name",
		)
	)


def send_paid(requisition: str) -> bool:
	if not send_paid_on():
		return False
	doc = frappe.get_doc(PAYMENT_REQUISITION, requisition, for_update=True)
	if (
		doc.docstatus != 1
		or doc.accounts_bot_cf
		or doc.request_pending()
		or doc.accounts_bot_refusal()
		or not has_bank_receipt(doc.name)
	):
		return False
	return doc.queue_for_accounts_bot() == "queued"


def enqueue_send_paid(requisition: str) -> None:
	if frappe.flags.in_install or frappe.flags.in_migrate or frappe.flags.in_import or not send_paid_on():
		return
	frappe.enqueue(
		"afmco.financial_operations.utils.accounts_bot_signals.send_paid",
		queue="short",
		job_id=f"accounts-bot-send-paid::{requisition}",
		deduplicate=True,
		enqueue_after_commit=True,
		requisition=requisition,
	)


def journal_entry_pdf(file) -> bool:
	return any(
		is_generated(file.file_name, dossier_file_name(journal_entry))
		for journal_entry in frappe.get_all(
			"Journal Entry", filters={"expense_request_cf": file.attached_to_name}, pluck="name"
		)
	)


def file_attached(file) -> None:
	if file.attached_to_doctype != PAYMENT_REQUISITION or file.is_folder or not signals_on():
		return
	requisition = frappe.db.get_value(
		PAYMENT_REQUISITION, file.attached_to_name, ["docstatus", "accounts_bot_cf"], as_dict=True
	)
	if (
		not requisition
		or requisition.docstatus != 1
		or file.owner in accounts_bot_choice.bot_users()
		or journal_entry_pdf(file)
	):
		return
	if requisition.accounts_bot_cf or (
		BANK_RECEIPT.search(file.file_name or "") and send_paid(file.attached_to_name)
	):
		frappe.publish_realtime(
			"list_update",
			{
				"doctype": PAYMENT_REQUISITION,
				"name": file.attached_to_name,
				"user": frappe.session.user,
				"reason": FILE_ATTACHED,
				"file": file.name,
			},
			doctype=PAYMENT_REQUISITION,
			after_commit=True,
		)
