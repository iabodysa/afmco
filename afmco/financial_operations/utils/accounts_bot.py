# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe


def locked_requisition(name: str):
	requisition = frappe.get_doc("Payment Requisition", name, for_update=True)
	requisition.check_permission("read")
	return requisition
