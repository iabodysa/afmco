# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from afmco.approver_check import ai_reading
from afmco.approver_check.registry import APPROVER_STATES, PAYMENT_REQUISITION
from afmco.financial_operations.utils import accounts_bot_run
from afmco.financial_operations.doctype.payment_requisition.payment_requisition import (
	ACCOUNTS_BOT_ROLE,
	ACCOUNTS_BOT_VIEWER_ROLES,
	ACCOUNTS_ROLES,
	RECEIPT_READ_ROLES,
)


def locked_requisition(name: str):
	requisition = frappe.get_doc("Payment Requisition", name, for_update=True)
	requisition.check_permission("read")
	return requisition
