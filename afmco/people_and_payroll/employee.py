# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe
from erpnext.setup.doctype.employee.employee import InactiveEmployeeStatusError
from frappe import _
from frappe.utils import add_days, flt, get_first_day, get_link_to_form, get_year_ending, getdate, today

HOLD_STATUS = "Hold"
ON_LEAVE_STATUS = "On Leave"
CORE_STAND_IN_STATUS = {HOLD_STATUS: "Inactive", ON_LEAVE_STATUS: "Active"}
HOLD_GUARD_FIELDS = {"Loan Disbursement": ("applicant",)}
HAJJ_LEAVE_TYPE = "Hajj Leave"
HAJJ_LEAVE_DAYS = 15
HAJJ_AFTER_DAYS = 730
HAJJ_VALID_UNTIL = "2099-12-31"
FULL_TIME = "Full-Time"
LEAVE_STATUSES = ("Active", ON_LEAVE_STATUS)


class AfmcoEmployee:
	def validate(self):
		self.run_with_core_status(super().validate)

	def after_insert(self):
		super().after_insert()
		if self.date_of_joining and getdate(self.date_of_joining).year >= getdate(today()).year:
			self.set_up_leave(getdate(self.date_of_joining))

	def on_update(self):
		super().on_update()
		before = self.get_doc_before_save()
		if before and before.employment_type != FULL_TIME and self.employment_type == FULL_TIME:
			self.set_up_leave(getdate(today()))

	def set_up_leave(self, start):
		days = flt(self.number_of_vacation_days_per_year)
		if not days or self.employment_type != FULL_TIME or self.status not in LEAVE_STATUSES:
			return
		run_logged(_("First-year leave policy not assigned"), self.name, assign_first_year_policy, self, days, start)
		run_logged(_("Hajj leave not allocated"), self.name, allocate_hajj_leave, self, start)

	def update_user_status(self):
		self.run_with_core_status(super().update_user_status)

	def run_with_core_status(self, method):
		status = self.status
		self.status = CORE_STAND_IN_STATUS.get(status, status)
		try:
			method()
		finally:
			self.status = status


def employees_on_hold(names) -> set[str]:
	names = list(names)
	if not names:
		return set()
	return set(frappe.get_all("Employee", filters={"name": ["in", names], "status": HOLD_STATUS}, pluck="name"))


def validate_not_on_hold(employee: str | None) -> None:
	if employee and frappe.db.get_value("Employee", employee, "status") == HOLD_STATUS:
		frappe.throw(
			_("Transactions cannot be created for an Employee on Hold {0}.").format(
				get_link_to_form("Employee", employee)
			),
			InactiveEmployeeStatusError,
		)


class AfmcoHoldGuard:
	def validate(self):
		super().validate()
		for fieldname in HOLD_GUARD_FIELDS.get(self.doctype, ("employee",)):
			validate_not_on_hold(self.get(fieldname))


def run_logged(title, employee, method, *args):
	frappe.db.savepoint("employee_leave")
	try:
		method(*args)
	except Exception:
		frappe.db.rollback(save_point="employee_leave")
		frappe.log_error(title=title, reference_doctype="Employee", reference_name=employee)


def annual_leave_policy(days):
	policy = frappe.qb.DocType("Leave Policy")
	detail = frappe.qb.DocType("Leave Policy Detail")
	leave_type = frappe.qb.DocType("Leave Type")
	granting = (
		frappe.qb.from_(policy)
		.join(detail)
		.on(detail.parent == policy.name)
		.join(leave_type)
		.on(leave_type.name == detail.leave_type)
		.select(policy.name)
		.where((policy.docstatus == 1) & (leave_type.is_earned_leave == 1) & (detail.annual_allocation == days))
		.run(pluck=True)
	)
	with_hajj = frappe.get_all(
		"Leave Policy Detail",
		filters={"parenttype": "Leave Policy", "leave_type": HAJJ_LEAVE_TYPE},
		pluck="parent",
	)
	names = sorted(set(granting) - set(with_hajj))
	if len(names) != 1:
		frappe.throw(
			_("Expected one submitted Leave Policy without {0} that grants {1} earned leave days, found {2}.").format(
				HAJJ_LEAVE_TYPE, days, len(names)
			)
		)
	return names[0]


def assign_first_year_policy(employee, days, start):
	effective_from, effective_to = get_first_day(start), get_year_ending(start)
	if frappe.db.exists(
		"Leave Policy Assignment",
		{
			"employee": employee.name,
			"docstatus": 1,
			"effective_from": ["<=", effective_to],
			"effective_to": [">=", effective_from],
		},
	):
		return
	doc = frappe.get_doc(
		doctype="Leave Policy Assignment",
		employee=employee.name,
		company=employee.company,
		leave_policy=annual_leave_policy(days),
		assignment_based_on="",
		effective_from=effective_from,
		effective_to=effective_to,
		carry_forward=1,
	)
	doc.insert()
	doc.submit()


def allocate_hajj_leave(employee, start):
	if frappe.db.exists("Leave Allocation", {"employee": employee.name, "leave_type": HAJJ_LEAVE_TYPE, "docstatus": 1}):
		return
	doc = frappe.get_doc(
		doctype="Leave Allocation",
		employee=employee.name,
		leave_type=HAJJ_LEAVE_TYPE,
		from_date=add_days(start, HAJJ_AFTER_DAYS),
		to_date=HAJJ_VALID_UNTIL,
		new_leaves_allocated=HAJJ_LEAVE_DAYS,
		carry_forward=0,
	)
	doc.insert()
	doc.submit()
