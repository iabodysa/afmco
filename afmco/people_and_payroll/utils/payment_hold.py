# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe

PAYMENT_HOLD = "Salary Payment Hold"


def active_payment_hold(employee):
	return frappe.db.get_value(PAYMENT_HOLD, {"employee": employee, "is_active": 1}, "name")


def payment_hold_covering(employee, on_date):
	holds = frappe.get_all(
		PAYMENT_HOLD,
		filters={"employee": employee, "from_date": ["<=", on_date]},
		or_filters=[["to_date", "is", "not set"], ["to_date", ">=", on_date]],
		pluck="name",
		limit=1,
	)
	return holds[0] if holds else None
