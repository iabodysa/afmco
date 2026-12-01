# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import math
from contextlib import contextmanager

import frappe
from frappe import _
from frappe.desk.doctype.notification_log.notification_log import enqueue_create_notification
from frappe.utils import add_days, flt, formatdate, get_fullname, getdate, now_datetime, nowdate
from frappe.utils.user import get_users_with_role
from hrms.hr.doctype.leave_application.leave_application import get_employee_leave_approver, get_leave_balance_on
from hrms.hr.doctype.leave_ledger_entry.leave_ledger_entry import create_leave_ledger_entry

from afmco.people_and_payroll.employee import FULL_TIME, LEAVE_STATUSES, ON_LEAVE_STATUS

NO_SHOW_ALERT_DAYS = 10
NO_SHOW_ALERT_ROLE = "HR Manager"
REJECTION_WINDOW_DAYS = 90
REJECTION_ALERT_SECONDS = 86400
REPEAT_REJECTION_ALERT_METHOD = "repeat_rejection_alert"
UNPAID_DAYS_PER_MONTH = 30
CUT_SUBMITTED = "submitted"
CUT_PENDING = "pending"
LAST_CUT_DAY = (2, 15)


def set_employees_on_leave():
	today = nowdate()
	on_leave_today = frappe.get_all(
		"Leave Application",
		filters={"status": "Approved", "from_date": ("<=", today), "to_date": (">=", today)},
		pluck="employee",
		distinct=True,
	)
	for name in frappe.get_all("Employee", filters={"name": ("in", on_leave_today), "status": "Active"}, pluck="name"):
		frappe.get_doc("Employee", name).db_set("status", ON_LEAVE_STATUS)


def latest_approved_leaves(employees):
	latest = {}
	for row in frappe.get_all(
		"Leave Application",
		filters={"employee": ("in", list(employees)), "docstatus": 1, "status": "Approved"},
		fields=["name", "employee", "employee_name", "to_date"],
		order_by="to_date asc",
	):
		latest[row.employee] = row
	return latest


def employees_not_returned(employees, as_of) -> set[str]:
	employees = list(employees)
	if not employees:
		return set()
	on_leave = frappe.get_all("Employee", filters={"name": ("in", employees), "status": ON_LEAVE_STATUS}, pluck="name")
	if not on_leave:
		return set()
	return {
		employee
		for employee, leave in latest_approved_leaves(on_leave).items()
		if getdate(leave.to_date) < getdate(as_of)
	}


def alert_hr_of_employees_not_returned():
	cutoff = getdate(add_days(nowdate(), -NO_SHOW_ALERT_DAYS))
	on_leave = frappe.get_all("Employee", filters={"status": ON_LEAVE_STATUS}, pluck="name")
	due = [leave for leave in latest_approved_leaves(on_leave).values() if getdate(leave.to_date) <= cutoff]
	users = get_users_with_role(NO_SHOW_ALERT_ROLE) if due else []
	for leave in due if users else []:
		enqueue_create_notification(
			users,
			{
				"type": "Alert",
				"document_type": "Leave Application",
				"document_name": leave.name,
				"subject": _("{0} has not resumed work {1} days after leave ended on {2}").format(
					leave.employee_name, NO_SHOW_ALERT_DAYS, formatdate(leave.to_date)
				),
			},
			dedupe_on=["document_type", "document_name", "subject"],
		)


def annual_leave_types() -> list[str]:
	return frappe.get_all("Leave Type", filters={"is_earned_leave": 1}, pluck="name")


def send_repeat_rejection_alert(leave_application, rejected_by, rejected_on):
	doc = frappe.get_doc("Leave Application", leave_application)
	doc.flags.repeat_rejection = frappe._dict(
		rejected_by=rejected_by, rejected_on=rejected_on, window_days=REJECTION_WINDOW_DAYS
	)
	doc.run_method(REPEAT_REJECTION_ALERT_METHOD)


class AfmcoLeaveApplication:
	def validate(self):
		super().validate()
		if self.status == "Rejected" and self.leave_type in annual_leave_types():
			self.validate_repeat_rejection()
			self.validate_rejection_reason()

	def validate_repeat_rejection(self):
		previous = frappe.get_all(
			"Leave Application",
			filters={
				"employee": self.employee,
				"status": "Rejected",
				"docstatus": 1,
				"name": ("!=", self.name),
				"leave_type": ("in", annual_leave_types()),
				"modified": (">=", add_days(now_datetime(), -REJECTION_WINDOW_DAYS)),
			},
			fields=["modified"],
			order_by="modified desc",
			limit=1,
		)
		if not previous:
			return
		rejected_on = formatdate(previous[0].modified)
		self.alert_repeat_rejection(rejected_on)
		frappe.throw(
			_("{0} was refused annual leave on {1}, within the last {2} days. This request must be approved.").format(
				self.employee_name, rejected_on, REJECTION_WINDOW_DAYS
			),
			title=_("Rejection Not Allowed"),
		)

	def alert_repeat_rejection(self, rejected_on):
		first_attempt = frappe.cache.set(
			frappe.cache.make_key(f"afmco:repeat-rejection-alert:{self.name}"), 1, nx=True, ex=REJECTION_ALERT_SECONDS
		)
		if not first_attempt:
			return
		frappe.enqueue(
			send_repeat_rejection_alert,
			enqueue_after_commit=False,
			leave_application=self.name,
			rejected_by=get_fullname(frappe.session.user),
			rejected_on=rejected_on,
		)

	def validate_rejection_reason(self):
		if not (self.rejection_reason or "").strip():
			frappe.throw(_("Write the reason for rejecting this annual leave."), title=_("Rejection Reason Required"))

	def validate_balance_leaves(self):
		with guest_web_form_balance_read():
			return super().validate_balance_leaves()

	def get_consecutive_leave_details(self) -> dict:
		with guest_web_form_balance_read():
			return super().get_consecutive_leave_details()

	def validate_leave_approver(self):
		if is_guest_web_form() and not self.leave_approver:
			self.leave_approver = get_employee_leave_approver(self.employee)
		return super().validate_leave_approver()


def is_guest_web_form() -> bool:
	return bool(frappe.flags.in_web_form) and frappe.session.user == "Guest"


@contextmanager
def guest_web_form_balance_read():
	if not is_guest_web_form():
		yield
		return
	frappe.session.user = "Administrator"
	try:
		yield
	finally:
		frappe.session.user = "Guest"


def cut_unpaid_days(as_of=None):
	day = getdate(as_of or nowdate())
	year = day.year - 1
	submitted = failed = 0
	pending = []
	for employee in frappe.get_all(
		"Employee", filters={"employment_type": FULL_TIME, "status": ("in", LEAVE_STATUSES)}, pluck="name"
	):
		frappe.db.savepoint("unpaid_days_cut")
		try:
			result = cut_unpaid_days_for(employee, year, day)
			submitted += result == CUT_SUBMITTED
			if result == CUT_PENDING:
				pending.append(employee)
		except Exception:
			frappe.db.rollback(save_point="unpaid_days_cut")
			frappe.log_error(
				title=_("Unpaid days deduction failed"), reference_doctype="Employee", reference_name=employee
			)
			failed += 1
	last_day = (day.month, day.day) >= LAST_CUT_DAY
	users = get_users_with_role(NO_SHOW_ALERT_ROLE) if submitted or failed or (last_day and pending) else []
	if users:
		enqueue_create_notification(
			users,
			{
				"type": "Alert",
				"document_type": "Leave Adjustment",
				"subject": (
					_("Unpaid days deductions for {0}: {1} submitted, {2} failed").format(year, submitted, failed)
					if failed
					else _("Unpaid days deductions for {0}: {1} submitted").format(year, submitted)
				),
				"email_content": (
					_("No leave balance to deduct from for: {0}").format(
						", ".join(
							f"{row.name} {row.employee_name}"
							for row in frappe.get_all(
								"Employee", filters={"name": ("in", pending)}, fields=["name", "employee_name"]
							)
						)
					)
					if last_day and pending
					else ""
				),
			},
		)
	return {"year": year, "submitted": submitted, "failed": failed, "pending": pending}


def cut_unpaid_days_for(employee, year, day) -> str | None:
	allocation = new_year_allocation(employee, getdate(f"{year + 1}-01-01"))
	if not allocation or frappe.db.exists("Leave Adjustment", {"leave_allocation": allocation.name, "docstatus": 1}):
		return None
	leave_days, leaves, absent_days, absences = unpaid_days(employee, getdate(f"{year}-01-01"), getdate(f"{year}-12-31"))
	monthly = flt(
		frappe.db.get_value(
			"Leave Policy Detail",
			{"parent": allocation.leave_policy, "parenttype": "Leave Policy", "leave_type": allocation.leave_type},
			"annual_allocation",
		)
	) / 12
	cut = quarter_ties_down((leave_days + absent_days) / UNPAID_DAYS_PER_MONTH * monthly)
	if not cut:
		return None
	reduce = flt(min(cut, max(flt(get_leave_balance_on(employee, allocation.leave_type, day)), 0)), 3)
	if reduce <= 0:
		return CUT_PENDING
	remainder = flt(cut - reduce, 3)
	text = "\n".join(
		[
			line
			for lang in ("ar", "en")
			for line in (
				_("Automatic deduction by the system", lang=lang),
				_("Unpaid days deduction for {0}: {1} days (unpaid leave {2} days, absence {3} days)", lang=lang).format(
					year, f"{leave_days + absent_days:g}", f"{leave_days:g}", absent_days
				),
				*(
					[
						_("Deducted {0} from balance, remainder {1} posted as negative balance", lang=lang).format(
							f"{reduce:g}", f"{remainder:g}"
						)
					]
					if remainder > 0
					else []
				),
			)
		]
		+ ([f"Leave Application: {', '.join(leaves)}"] if leaves else [])
		+ ([f"Attendance: {', '.join(absences)}"] if absences else [])
	)
	doc = frappe.get_doc(
		doctype="Leave Adjustment",
		employee=employee,
		leave_type=allocation.leave_type,
		leave_allocation=allocation.name,
		posting_date=day,
		adjustment_type="Reduce",
		leaves_to_adjust=reduce,
		reason_for_adjustment=text,
	)
	doc.insert()
	doc.submit()
	if remainder > 0:
		create_leave_ledger_entry(
			doc,
			{
				"leaves": -remainder,
				"from_date": doc.from_date,
				"to_date": doc.to_date,
				"is_lwp": frappe.db.get_value("Leave Type", doc.leave_type, "is_lwp"),
			},
			submit=True,
		)
	doc.add_comment("Comment", text)
	return CUT_SUBMITTED


def new_year_allocation(employee, first_day):
	allocation = frappe.qb.DocType("Leave Allocation")
	assignment = frappe.qb.DocType("Leave Policy Assignment")
	rows = (
		frappe.qb.from_(allocation)
		.join(assignment)
		.on(assignment.name == allocation.leave_policy_assignment)
		.select(allocation.name, allocation.leave_type, assignment.leave_policy)
		.where(
			(allocation.employee == employee)
			& (allocation.docstatus == 1)
			& allocation.leave_type.isin(annual_leave_types() or [""])
			& (allocation.from_date <= first_day)
			& (allocation.to_date >= first_day)
		)
		.run(as_dict=True)
	)
	if len(rows) > 1:
		frappe.throw(_("More than one annual leave allocation covers {0}.").format(formatdate(first_day)))
	return rows[0] if rows else None


def unpaid_days(employee, start, end):
	days, leaves = {}, []
	for row in frappe.get_all(
		"Leave Application",
		filters={
			"employee": employee,
			"docstatus": 1,
			"status": "Approved",
			"leave_type": ("in", frappe.get_all("Leave Type", filters={"is_lwp": 1, "uses_leave_balance": 0}, pluck="name") or [""]),
			"from_date": ("<=", end),
			"to_date": (">=", start),
		},
		fields=["name", "from_date", "to_date", "half_day", "half_day_date"],
		order_by="from_date",
	):
		leaves.append(row.name)
		current, last = max(getdate(row.from_date), start), min(getdate(row.to_date), end)
		while current <= last:
			half = row.half_day and (not row.half_day_date or getdate(row.half_day_date) == current)
			days[current] = max(days.get(current, 0), 0.5 if half else 1)
			current = add_days(current, 1)
	absences = []
	for row in frappe.get_all(
		"Attendance",
		filters={"employee": employee, "docstatus": 1, "status": "Absent", "attendance_date": ("between", [start, end])},
		fields=["name", "attendance_date"],
		order_by="attendance_date",
	):
		if getdate(row.attendance_date) not in days:
			days[getdate(row.attendance_date)] = 0
			absences.append(row.name)
	return flt(sum(days.values())), leaves, len(absences), absences


def quarter_ties_down(value):
	return math.ceil(round(value * 4, 6) - 0.5) / 4
