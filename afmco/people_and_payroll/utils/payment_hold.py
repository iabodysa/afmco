# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe

PAYMENT_HOLD = "Salary Payment Hold"
ACTIVE = "Active"
RELEASED = "Released"


def active_payment_hold(employee, on_date=None):
	filters = {"employee": employee, "status": ACTIVE}
	if on_date:
		filters["from_date"] = ["<=", on_date]
	return frappe.db.get_value(PAYMENT_HOLD, filters, "name")
