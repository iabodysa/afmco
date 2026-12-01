# Copyright (c) 2026, AFMCO and contributors

from datetime import timedelta

import frappe
from dateutil.relativedelta import relativedelta
from frappe import _
from frappe.query_builder.functions import Max
from frappe.utils import add_days, cint, cstr, flt, get_first_day, getdate, today
from hrms.hr.doctype.leave_application.leave_application import get_leave_balance_on

from afmco.people_and_payroll.advance_leave_salary import (
	ADVANCE_LEAVE_SALARY,
	PERIOD_DOCTYPE,
	balance_ledger,
	before_records,
	entitlement,
	leave_day_kinds,
	settled_names,
)
from afmco.people_and_payroll.service_calendar import ABSENT, DEBIT, DRAW, UNPAID

SETTINGS = "Leave Setup Settings"
ASSIGNMENT = "Leave Policy Assignment"
ALLOCATION = "Leave Allocation"
ADJUSTMENT = "Leave Adjustment"
STATUSES = ("Active", "On Leave")
ANNUAL_DAYS = (21, 30)
TRIGGER_FIELDS = ("status", "date_of_joining", "number_of_vacation_days_per_year")
OPENING_REASON = "afmco opening balance"
ONE_DAY = timedelta(days=1)
JOB = "afmco.people_and_payroll.leave_setup.run_for_employee"


def settings():
	return frappe.get_cached_doc(SETTINGS)


def eligible(employee) -> bool:
	return (
		employee.status in STATUSES
		and bool(employee.date_of_joining)
		and flt(employee.number_of_vacation_days_per_year) in ANNUAL_DAYS
	)


def queue_leave_setup(employee):
	try:
		if not settings().enabled or not eligible(employee):
			return
		before = employee.get_doc_before_save()
		if before and all(cstr(before.get(field)) == cstr(employee.get(field)) for field in TRIGGER_FIELDS):
			return
		enqueue(employee.name, "leave_setup")
	except Exception:
		frappe.log_error(
			title=_("Leave setup could not be queued"),
			reference_doctype="Employee",
			reference_name=employee.name,
		)


def enqueue(employee, prefix):
	frappe.enqueue(
		JOB,
		queue="long",
		timeout=600,
		enqueue_after_commit=True,
		job_id=f"{prefix}:{employee}",
		deduplicate=True,
		employee=employee,
	)


def renew_due():
	if not settings().enabled:
		return
	for employee in due_employees():
		enqueue(employee, "leave_renew")


def eligible_employees(start=0, page_length=None) -> list[str]:
	return frappe.get_all(
		"Employee",
		filters={
			"status": ["in", STATUSES],
			"date_of_joining": ["is", "set"],
			"number_of_vacation_days_per_year": ["in", [str(days) for days in ANNUAL_DAYS]],
		},
		pluck="name",
		order_by="name",
		start=start,
		page_length=page_length or 0,
	)


def due_employees() -> list[str]:
	employee = frappe.qb.DocType("Employee")
	assignment = frappe.qb.DocType(ASSIGNMENT)
	return (
		frappe.qb.from_(assignment)
		.join(employee)
		.on(employee.name == assignment.employee)
		.select(assignment.employee)
		.where(
			(assignment.docstatus == 1)
			& employee.status.isin(STATUSES)
			& employee.date_of_joining.isnotnull()
			& employee.number_of_vacation_days_per_year.isin([str(days) for days in ANNUAL_DAYS])
		)
		.groupby(assignment.employee)
		.having(Max(assignment.effective_to) < getdate(today()))
		.run(pluck=True)
	)


def run_for_employee(employee, as_of=None):
	frappe.set_user("Administrator")
	setup = settings()
	if setup.dry_run:
		return preview(employee, as_of)["rows"]
	frappe.db.savepoint("leave_setup")
	try:
		rows = set_up(employee, as_of, setup)
	except Exception:
		frappe.db.rollback(save_point="leave_setup")
		frappe.log_error(title=_("Leave setup failed"), reference_doctype="Employee", reference_name=employee)
		frappe.get_doc("Employee", employee).add_comment("Comment", _("Leave setup failed, see Error Log."))
		return
	for skipped in (row for row in rows if row.get("skipped")):
		frappe.log_error(
			title=_("Hajj leave allocation skipped"),
			message=skipped["skipped"],
			reference_doctype="Employee",
			reference_name=employee,
		)
	return rows


def preview(employee=None, as_of=None, start=0, page_length=None):
	frappe.flags.mute_emails = True
	setup = settings()
	rows = []
	for name in [employee] if employee else eligible_employees(start, page_length):
		frappe.db.savepoint("leave_setup_preview")
		try:
			rows.extend(set_up(name, as_of, setup))
		except Exception as error:
			rows.append({"employee": name, "error": cstr(error)})
		frappe.db.rollback(save_point="leave_setup_preview")
	frappe.db.rollback()
	counts = {}
	for line in rows:
		key = "error" if line.get("error") else f"{line['doctype']}{' skipped' if line.get('skipped') else ''}"
		counts[key] = counts.get(key, 0) + 1
	return {"counts": counts, "rows": rows}


def set_up(name, as_of, setup) -> list[dict]:
	employee = frappe.get_doc("Employee", name)
	if not eligible(employee):
		return []
	day = getdate(as_of or today())
	year = balance_ledger(ledger_doc(employee, day))[0][-1]
	annual = 30 if flt(employee.number_of_vacation_days_per_year) >= 30 or year.k >= 6 else 21
	policy = setup.policy_30 if annual == 30 else setup.policy_21
	if not policy:
		frappe.throw(_("Set the leave policy for {0} days in Leave Setup Settings.").format(annual))
	if not setup.leave_type:
		frappe.throw(_("Set the annual leave type in Leave Setup Settings."))
	first = not frappe.db.exists(ASSIGNMENT, {"employee": name, "docstatus": 1})
	rows = []
	assignment = assign_policy(employee, year, policy, setup.leave_type)
	if assignment:
		rows.append(
			row(assignment, policy=policy, effective_from=assignment.effective_from, effective_to=assignment.effective_to)
		)
	if assignment and first and getdate(employee.date_of_joining) < get_first_day(day):
		adjustment = post_opening(employee, setup.leave_type, year, day)
		if adjustment:
			rows.append(
				row(adjustment, adjustment_type=adjustment.adjustment_type, leaves=adjustment.leaves_to_adjust)
			)
	if setup.hajj_leave_type:
		rows.extend(allocate_hajj(employee, setup))
	return rows


def row(doc, **values):
	return {"employee": doc.employee, "doctype": doc.doctype, "name": doc.name, **values}


def allocate_hajj(employee, setup) -> list[dict]:
	start = add_days(getdate(employee.date_of_joining), cint(setup.hajj_after_days))
	end = getdate(setup.hajj_to_date)
	existing = frappe.get_all(
		ALLOCATION,
		filters={
			"employee": employee.name,
			"leave_type": setup.hajj_leave_type,
			"docstatus": 1,
			"from_date": ["<=", end],
			"to_date": [">=", start],
		},
		fields=["name", "from_date", "to_date"],
	)
	if any(getdate(found.from_date) == start and getdate(found.to_date) == end for found in existing):
		return []
	hajj = {"employee": employee.name, "doctype": ALLOCATION, "leave_type": setup.hajj_leave_type}
	if existing:
		return [{**hajj, "skipped": _("Overlaps {0}").format(", ".join(found.name for found in existing))}]
	frappe.db.savepoint("leave_setup_hajj")
	try:
		doc = frappe.get_doc(
			doctype=ALLOCATION,
			employee=employee.name,
			leave_type=setup.hajj_leave_type,
			from_date=start,
			to_date=end,
			new_leaves_allocated=flt(setup.hajj_days),
			carry_forward=0,
		)
		doc.insert()
		doc.submit()
	except Exception as error:
		frappe.db.rollback(save_point="leave_setup_hajj")
		return [{**hajj, "skipped": cstr(error)}]
	return [{**hajj, "name": doc.name, "from_date": doc.from_date, "to_date": doc.to_date, "leaves": doc.new_leaves_allocated}]


def ledger_doc(employee, day):
	return frappe._dict(
		employee=employee.name,
		name=None,
		date_1=employee.date_of_joining,
		date_2=day,
		vacation_days_per_year=employee.number_of_vacation_days_per_year,
		before_2024_leave=None,
		flags=frappe._dict(),
	)


def assignment_start(employee, leave_type, start, end):
	ends = frappe.get_all(
		ASSIGNMENT,
		filters={"employee": employee, "docstatus": 1, "effective_from": ["<=", end], "effective_to": [">=", start]},
		pluck="effective_to",
	) + frappe.get_all(
		ALLOCATION,
		filters={
			"employee": employee,
			"leave_type": leave_type,
			"docstatus": 1,
			"from_date": ["<=", end],
			"to_date": [">=", start],
		},
		pluck="to_date",
	)
	return max([getdate(start)] + [getdate(day) + ONE_DAY for day in ends])


def assign_policy(employee, year, policy, leave_type):
	start = assignment_start(employee.name, leave_type, year.start, year.end)
	if start > getdate(year.end):
		return None
	doc = frappe.get_doc(
		doctype=ASSIGNMENT,
		employee=employee.name,
		company=employee.company,
		leave_policy=policy,
		assignment_based_on="",
		effective_from=start,
		effective_to=year.end,
		carry_forward=1,
	)
	doc.insert()
	doc.submit()
	return doc


def last_settlement(employee):
	doc = frappe._dict(employee=employee.name, name=None, flags=frappe._dict())
	names = settled_names(ADVANCE_LEAVE_SALARY, doc, include_cancelled=False)
	best = None
	for advance in frappe.get_all(ADVANCE_LEAVE_SALARY, filters={"name": ["in", names or [""]], "docstatus": 1}, pluck="name"):
		ends = [
			getdate(end)
			for end in frappe.get_all(
				PERIOD_DOCTYPE,
				filters={"parent": advance, "parenttype": ADVANCE_LEAVE_SALARY},
				pluck="contract_end_date",
			)
			if end
		]
		if ends and (not best or max(ends) > best[0]):
			best = (max(ends), advance)
	return best


def simulate(employee, settled_on, year_start, cut):
	doc = ledger_doc(employee, cut)
	kinds = leave_day_kinds(employee.name)
	cleared = before_records(doc, None)[0]
	anchor = getdate(employee.date_of_joining)
	balance = accrued = taken = current = 0.0
	shift, k, start = timedelta(), 1, anchor
	while start <= cut:
		nominal_end = anchor + relativedelta(years=k) - ONE_DAY + shift
		end = nominal_end
		rate = 0 if cleared and cleared(k, start, end) else flt(entitlement(doc, k)) / ((nominal_end - start).days + 1)
		day = start
		while day <= end and day <= cut:
			kind = kinds.get(day)
			paid = not (kind in (UNPAID, ABSENT) or (kind == DRAW and balance + rate < 1))
			if paid:
				balance += rate
				if not settled_on or day > settled_on:
					accrued += rate
				if day >= year_start:
					current += rate
			if kind == DEBIT or (kind == DRAW and paid):
				balance -= 1
				if not settled_on or day > settled_on:
					taken += 1
			if not paid:
				end += ONE_DAY
			if settled_on and day == settled_on:
				balance = 0.0
			day += ONE_DAY
		shift += end - nominal_end
		start = end + ONE_DAY
		k += 1
	return frappe._dict(opening=flt(balance, 3), accrued=flt(accrued, 3), taken=taken, current=flt(current, 3))


def post_opening(employee, leave_type, year, day):
	if frappe.db.exists(
		ADJUSTMENT,
		{
			"employee": employee.name,
			"leave_type": leave_type,
			"docstatus": 1,
			"reason_for_adjustment": ["like", OPENING_REASON + "%"],
		},
	):
		return None
	allocation = frappe.db.get_value(
		ALLOCATION,
		{
			"employee": employee.name,
			"leave_type": leave_type,
			"docstatus": 1,
			"from_date": ["<=", day],
			"to_date": [">=", day],
		},
		["name", "new_leaves_allocated"],
		as_dict=True,
	)
	if not allocation or frappe.db.exists(ADJUSTMENT, {"leave_allocation": allocation.name, "docstatus": 1}):
		return None
	cut = day - ONE_DAY
	settled = last_settlement(employee)
	result = simulate(employee, settled[0] if settled else None, getdate(year.start), cut)
	target = flt(result.opening + flt(allocation.new_leaves_allocated) - result.current, 3)
	gap = flt(target - get_leave_balance_on(employee.name, leave_type, day), 3)
	if abs(gap) < 0.001:
		return None
	doc = frappe.get_doc(
		doctype=ADJUSTMENT,
		employee=employee.name,
		company=employee.company,
		leave_type=leave_type,
		leave_allocation=allocation.name,
		posting_date=day,
		adjustment_type="Allocate" if gap > 0 else "Reduce",
		leaves_to_adjust=abs(gap),
		reason_for_adjustment=(
			f"{OPENING_REASON} {cut}: settled {settled[1] if settled else 'none'} "
			f"to {settled[0] if settled else 'joining'}, accrued {result.accrued}, taken {result.taken}"
		),
	)
	doc.insert()
	doc.submit()
	return doc
