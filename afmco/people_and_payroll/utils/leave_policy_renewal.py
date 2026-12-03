# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

from datetime import date

import frappe
from frappe import _
from frappe.utils import add_days, flt, getdate, today

from afmco.people_and_payroll.employee import (
	FULL_TIME,
	LEAVE_STATUSES,
	annual_leave_policy,
	assign_first_year_policy,
)
from afmco.people_and_payroll.service_calendar import service_span, unpaid_leave

RENEWAL_SETTING = "renew_leave_policy_yearly"
LONG_SERVICE_YEARS = 5
LONG_SERVICE_DAYS = 30
RENEWAL_TIMEOUT = 3600


def renew_on_schedule():
	if frappe.db.get_single_value("HR Settings", RENEWAL_SETTING):
		frappe.enqueue(renew, queue="long", timeout=RENEWAL_TIMEOUT, year=getdate(today()).year, dry_run=False)


def renew(year, dry_run=True):
	first_day, last_day = date(year, 1, 1), date(year, 12, 31)
	employees = [
		employee
		for employee in frappe.get_all(
			"Employee",
			filters={"status": ["in", LEAVE_STATUSES], "employment_type": FULL_TIME},
			fields=["name", "company", "date_of_joining", "number_of_vacation_days_per_year"],
		)
		if flt(employee.number_of_vacation_days_per_year)
	]
	assigned = set(
		frappe.get_all(
			"Leave Policy Assignment",
			filters={"docstatus": 1, "effective_from": ["<=", last_day], "effective_to": [">=", first_day]},
			pluck="employee",
		)
	)
	counts = {"year": year, "total_active": len(employees), "create_21": 0, "create_30": 0, "skip_existing": 0, "errors": 0}
	failed = []
	for employee in employees:
		if employee.name in assigned:
			counts["skip_existing"] += 1
			continue
		frappe.db.savepoint("leave_policy_renewal")
		try:
			days = renewal_days(employee, first_day)
			annual_leave_policy(days)
			if not dry_run:
				assign_first_year_policy(employee, days, first_day)
			key = f"create_{int(days)}"
			counts[key] = counts.get(key, 0) + 1
		except Exception:
			frappe.db.rollback(save_point="leave_policy_renewal")
			counts["errors"] += 1
			failed.append(employee.name)
			if not dry_run:
				frappe.log_error(
					title=_("Leave policy renewal failed"), reference_doctype="Employee", reference_name=employee.name
				)
	return {**counts, "failed": failed}


def renewal_days(employee, first_day):
	years = service_span(employee.date_of_joining, add_days(first_day, -1), unpaid_leave(employee.name))[0]
	days = flt(employee.number_of_vacation_days_per_year)
	return max(days, LONG_SERVICE_DAYS) if years >= LONG_SERVICE_YEARS else days
