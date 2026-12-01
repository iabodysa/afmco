# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import add_days, date_diff, getdate, today
from hrms.hr.doctype.leave_application.leave_application import get_leave_balance_on
from hrms.hr.utils import get_holiday_dates_for_employee

from afmco.people_and_payroll.employee import ON_LEAVE_STATUS
from afmco.people_and_payroll.salary_slip import ACTIVE_STATUS

ON_TIME = "On Time"
EARLY = "Early"
LATE = "Late"
APPROVED = "Approved"


class LeaveResumption(Document):
	def validate(self):
		self.validate_leave_application()
		self.set_days()
		self.advance_leave_salary = frappe.db.get_value(
			"Advance Leave Salary",
			{"employee": self.employee, "docstatus": 1},
			"name",
			order_by="creation desc",
		)

	def validate_leave_application(self):
		leave = frappe.db.get_value(
			"Leave Application", self.leave_application, ["docstatus", "status"], as_dict=True
		)
		if leave.docstatus != 1 or leave.status != APPROVED:
			frappe.throw(_("Leave Application {0} is not approved").format(self.leave_application))
		resumption = getdate(self.resumption_date)
		if resumption > getdate(today()):
			frappe.throw(_("Resumption Date cannot be in the future"))
		if resumption <= getdate(self.from_date):
			frappe.throw(_("Resumption Date must be after the leave start date"))
		recorded = frappe.get_all(
			"Leave Resumption",
			filters={"docstatus": 1, "name": ("!=", self.name)},
			or_filters={
				"leave_application": self.leave_application,
				"amended_leave_application": self.leave_application,
			},
			pluck="name",
			limit=1,
		)
		if recorded:
			frappe.throw(_("Leave Resumption {0} already records this leave").format(recorded[0]))

	def set_days(self):
		resumption = getdate(self.resumption_date)
		planned = getdate(add_days(self.to_date, 1))
		self.planned_return_date = planned
		self.days_taken = date_diff(min(resumption, planned), self.from_date)
		self.days_early = max(date_diff(planned, resumption), 0)
		self.days_late = max(date_diff(resumption, planned), 0)
		self.working_days_late = len(self.late_working_dates())
		if self.days_early:
			self.return_type = EARLY
		elif self.working_days_late:
			self.return_type = LATE
		else:
			self.return_type = ON_TIME

	def late_dates(self):
		return add_days(self.to_date, 1), add_days(self.resumption_date, -1)

	def late_working_dates(self):
		start, end = self.late_dates()
		if getdate(start) > getdate(end):
			return []
		holidays = set(get_holiday_dates_for_employee(self.employee, start, end))
		return [
			day
			for day in (add_days(start, offset) for offset in range(date_diff(end, start) + 1))
			if str(day) not in holidays
		]

	def on_submit(self):
		if self.return_type == EARLY:
			self.shorten_leave()
		self.db_set("leave_balance_after", self.leave_balance())
		self.set_leave_rejoining_date(self.resumption_date)
		self.set_employee_status(ACTIVE_STATUS, self.resumption_date)
		frappe.get_doc("Employee", self.employee).add_comment(
			"Info", _("Employee rejoined after leave on {0}").format(self.resumption_date)
		)

	def before_cancel(self):
		if self.return_type == EARLY:
			frappe.throw(
				_("An early resumption cannot be cancelled. Amend Leave Application {0} instead.").format(
					self.amended_leave_application
				)
			)

	def on_cancel(self):
		self.set_leave_rejoining_date(None)
		self.set_employee_status(ON_LEAVE_STATUS, None)

	def shorten_leave(self):
		leave = frappe.get_doc("Leave Application", self.leave_application)
		cancel_linked("Leave Application", leave.name)
		shortened = frappe.copy_doc(leave)
		shortened.amended_from = leave.name
		shortened.status = APPROVED
		shortened.to_date = add_days(self.resumption_date, -1)
		shortened.insert()
		shortened.submit()
		self.db_set("amended_leave_application", shortened.name)

	def leave_balance(self):
		if frappe.db.get_value("Leave Type", self.leave_type, "is_lwp"):
			return 0
		return get_leave_balance_on(
			self.employee,
			self.leave_type,
			self.resumption_date,
			leave_application=self.amended_leave_application or self.leave_application,
		)

	def set_leave_rejoining_date(self, value):
		frappe.db.set_value(
			"Leave Application",
			self.amended_leave_application or self.leave_application,
			"date_of_rejoing",
			value,
		)

	def set_employee_status(self, status, rejoining_date):
		employee = frappe.get_doc("Employee", self.employee)
		employee.status = status
		if rejoining_date:
			employee.date_of_rejoining = rejoining_date
		employee.save()


def cancel_linked(doctype, name):
	doc = frappe.get_doc(doctype, name)
	if doc.docstatus != 1:
		return
	doc.flags.ignore_links = True
	doc.cancel()
