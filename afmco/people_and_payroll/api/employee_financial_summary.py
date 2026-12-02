# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.utils import add_days, cint, flt, getdate, today
from hrms.hr.doctype.leave_application.leave_application import get_leave_balance_on

from afmco.people_and_payroll.advance_leave_salary import daily_wage, settlement_award
from afmco.people_and_payroll.leave_application import annual_leave_types
from afmco.people_and_payroll.service_calendar import service_years, unpaid_leave, worked_days

PAGE_SIZE = 5
INSTALLMENTS = 3
EOS_REASON = "1-End of term or mutual agreement"
HAJJ_LEAVE = "Hajj Leave"
LOG_ROWS = 100
EMPTY = {"empty": True}
EMPLOYEE_FIELDS = [
	"name",
	"employee_name",
	"employee_number",
	"corporation",
	"nationality",
	"date_of_birth",
	"iqama_expiration_date",
	"designation",
	"department",
	"branch",
	"status",
	"date_of_joining",
	"relieving_date",
]
STRUCTURE_FIELDS = [
	"name",
	"salary_structure",
	"from_date",
	"base",
	"housing",
	"housing_allowance",
	"transportation_allowance",
	"food_allowance",
	"supervisor_allowance",
	"attendance_allowance",
]
SLIP_FIELDS = ["name", "start_date", "gross_pay", "total_deduction", "net_pay"]
LOAN_FIELDS = ["name", "posting_date", "status", "loan_product", "loan_amount"]
DISBURSEMENT_FIELDS = ["against_loan", "disbursement_date", "disbursed_amount"]
REPAYMENT_FIELDS = ["against_loan", "posting_date", "principal_amount_paid"]
SCHEDULE_FIELDS = ["name", "loan", "status"]
INSTALLMENT_FIELDS = ["parent", "payment_date", "total_payment"]
ADVANCE_FIELDS = [
	"name",
	"posting_date",
	"status",
	"advance_amount",
	"paid_amount",
	"claimed_amount",
	"return_amount",
]
ALLOCATION_FIELDS = ["leave_type", "from_date", "to_date", "total_leaves_allocated"]
LEDGER_FIELDS = ["leave_type", "leaves", "from_date", "to_date"]
APPLICATION_FIELDS = ["name", "leave_type", "from_date", "to_date", "total_leave_days", "status"]
VACATION_FIELDS = ["name", "date_1", "date_2", "amount", "workflow_state"]
SERVICE_FIELDS = ["date_of_joining", "relieving_date", "basic_wage"]
EOS_RECORD_FIELDS = [
	"name",
	"date_1",
	"date_2",
	"total_eos",
	"amount",
	"workflow_state",
	"end_of_service_reason",
]


@frappe.whitelist()
def get_employee_financial_summary(employee, as_of=None, section=None, offset=0):
	if not frappe.db.exists("Employee", employee):
		frappe.throw(_("Employee {0} not found").format(employee), frappe.DoesNotExistError)
	frappe.has_permission("Employee", "read", employee, throw=True)
	ctx = frappe._dict(employee=employee, as_of=min(getdate(as_of or today()), getdate(today())))
	if section:
		if section not in SECTIONS or not SECTIONS[section][2]:
			frappe.throw(_("Unknown section {0}").format(section))
		return {section: build_section(section, ctx, max(cint(offset), 0))}
	summary = {
		"as_of": ctx.as_of,
		"page_size": PAGE_SIZE,
		"employee": employee_card(employee),
	}
	for key in SECTIONS:
		part = build_section(key, ctx)
		if part is not None:
			summary[key] = part
	frappe.get_doc("Employee", employee).add_viewed(force=True)
	return summary


def employee_card(employee):
	card = frappe.get_list("Employee", filters={"name": employee}, fields=EMPLOYEE_FIELDS)[0]
	if card.department and frappe.has_permission("Department", "read", card.department):
		card.department = frappe.db.get_value("Department", card.department, "department_name")
	return card


@frappe.whitelist()
def get_view_log(employee=None, user=None, from_date=None, to_date=None):
	filters = [["reference_doctype", "=", "Employee"]]
	if employee:
		filters.append(["reference_name", "=", employee])
	if user:
		filters.append(["viewed_by", "=", user])
	if from_date:
		filters.append(["creation", ">=", getdate(from_date)])
	if to_date:
		filters.append(["creation", "<", add_days(getdate(to_date), 1)])
	return frappe.get_list(
		"View Log",
		filters=filters,
		fields=["reference_name", "viewed_by", "creation"],
		order_by="creation desc",
		limit_page_length=LOG_ROWS,
	)


def build_section(key, ctx, offset=None):
	gates, builder, pager = SECTIONS[key]
	if not all(can_read(*gate) for gate in gates):
		return None
	try:
		return builder(ctx) if offset is None else pager(ctx, offset)
	except frappe.PermissionError:
		return None
	except (frappe.ValidationError, TypeError, ValueError, KeyError, AttributeError, ZeroDivisionError):
		frappe.log_error(
			title=f"Employee Financial Summary: {key}",
			reference_doctype="Employee",
			reference_name=ctx.employee,
		)
		return None


def can_read(doctype, fields, parenttype=None):
	if not frappe.has_permission(doctype, "read", parent_doctype=parenttype):
		return False
	meta = frappe.get_meta(doctype)
	levels = meta.get_permlevel_access("read", parenttype)
	return all(meta.get_field(field).permlevel in levels for field in fields if meta.get_field(field))


def is_whole(doctype, filters):
	visible = frappe.get_list(doctype, filters=filters, fields=[{"COUNT": "*", "as": "visible"}])[0].visible
	return cint(visible) == frappe.db.count(doctype, filters)


def check_whole(doctype, filters):
	if not is_whole(doctype, filters):
		raise frappe.PermissionError


def paged(doctype, filters, fields, order_by, offset):
	check_whole(doctype, filters)
	rows = frappe.get_list(
		doctype,
		filters=filters,
		fields=fields,
		order_by=order_by,
		limit_start=offset,
		limit_page_length=PAGE_SIZE + 1,
	)
	return {"rows": rows[:PAGE_SIZE], "has_more": len(rows) > PAGE_SIZE, "offset": offset}


def salary_section(ctx):
	filters = {"employee": ctx.employee, "docstatus": 1, "from_date": ["<=", ctx.as_of]}
	check_whole("Salary Structure Assignment", filters)
	assignments = frappe.get_list(
		"Salary Structure Assignment",
		filters=filters,
		fields=STRUCTURE_FIELDS,
		order_by="from_date desc",
		limit_page_length=1,
	)
	slips = slips_page(ctx, 0)
	if not assignments and not slips["rows"]:
		return EMPTY
	out = {"list": slips}
	if assignments:
		out["structure"] = structure(assignments[0])
	return out


def structure(assignment):
	parts = [
		["Basic Wage", flt(assignment.base)],
		["Housing", flt(assignment.housing_allowance) or flt(assignment.housing)],
		["Transportation", flt(assignment.transportation_allowance)],
		["Food", flt(assignment.food_allowance)],
		["Supervisor", flt(assignment.supervisor_allowance)],
		["Attendance", flt(assignment.attendance_allowance)],
	]
	return {
		"name": assignment.name,
		"salary_structure": assignment.salary_structure,
		"from_date": assignment.from_date,
		"parts": [part for part in parts if part[1]],
		"wage": sum(part[1] for part in parts),
	}


def slips_page(ctx, offset):
	return paged(
		"Salary Slip",
		{"employee": ctx.employee, "docstatus": 1, "start_date": ["<=", ctx.as_of]},
		SLIP_FIELDS,
		"start_date desc",
		offset,
	)


def loans_section(ctx):
	filters = {
		"applicant_type": "Employee",
		"applicant": ctx.employee,
		"docstatus": 1,
		"posting_date": ["<=", ctx.as_of],
	}
	check_whole("Loan", filters)
	loans = frappe.get_list(
		"Loan", filters=filters, fields=LOAN_FIELDS, order_by="posting_date desc", limit_page_length=0
	)
	if not loans:
		return EMPTY
	names = [loan.name for loan in loans]
	disbursed = loan_totals(
		"Loan Disbursement",
		"disbursed_amount",
		{"against_loan": ["in", names], "docstatus": 1, "disbursement_date": ["<=", ctx.as_of]},
	)
	repaid = loan_totals(
		"Loan Repayment",
		"principal_amount_paid",
		{"against_loan": ["in", names], "docstatus": 1, "posting_date": ["<", add_days(ctx.as_of, 1)]},
	)
	for loan in loans:
		loan.disbursed = disbursed.get(loan.name, 0)
		loan.repaid = repaid.get(loan.name, 0)
		loan.balance = loan.disbursed - loan.repaid
	out = {
		"rows": loans,
		"balance": sum(loan.balance for loan in loans),
		"open": sum(1 for loan in loans if loan.balance > 0.005),
	}
	installments = next_installments(ctx, names)
	if installments is not None:
		out["installments"] = installments
	return out


def loan_totals(doctype, field, filters):
	check_whole(doctype, filters)
	rows = frappe.get_list(
		doctype,
		filters=filters,
		fields=["against_loan", {"SUM": field, "as": "total"}],
		group_by="against_loan",
		limit_page_length=0,
	)
	return {row.against_loan: flt(row.total) for row in rows}


def next_installments(ctx, names):
	if not (
		can_read("Loan Repayment Schedule", SCHEDULE_FIELDS)
		and can_read("Repayment Schedule", INSTALLMENT_FIELDS, "Loan Repayment Schedule")
	):
		return None
	filters = {"loan": ["in", names], "docstatus": 1, "status": "Active"}
	if not is_whole("Loan Repayment Schedule", filters):
		return None
	schedules = {
		row.name: row.loan
		for row in frappe.get_list("Loan Repayment Schedule", filters=filters, fields=SCHEDULE_FIELDS)
	}
	if not schedules:
		return []
	rows = frappe.get_list(
		"Repayment Schedule",
		filters={
			"parent": ["in", list(schedules)],
			"parenttype": "Loan Repayment Schedule",
			"payment_date": [">", ctx.as_of],
		},
		fields=INSTALLMENT_FIELDS,
		order_by="payment_date asc",
		parent_doctype="Loan Repayment Schedule",
		limit_page_length=INSTALLMENTS,
	)
	return [
		{"loan": schedules[row.parent], "payment_date": row.payment_date, "amount": row.total_payment}
		for row in rows
	]


def advance_filters(ctx):
	return {"employee": ctx.employee, "docstatus": 1, "posting_date": ["<=", ctx.as_of]}


def advances_section(ctx):
	advances = advances_page(ctx, 0)
	if not advances["rows"]:
		return EMPTY
	totals = frappe.get_list(
		"Employee Advance",
		filters=advance_filters(ctx),
		fields=[
			{"COUNT": "*", "as": "count"},
			{"SUM": "paid_amount", "as": "paid"},
			{"SUM": "claimed_amount", "as": "claimed"},
			{"SUM": "return_amount", "as": "returned"},
		],
	)[0]
	return {
		"list": advances,
		"count": cint(totals.count),
		"balance": flt(totals.paid) - flt(totals.claimed) - flt(totals.returned),
	}


def advances_page(ctx, offset):
	out = paged("Employee Advance", advance_filters(ctx), ADVANCE_FIELDS, "posting_date desc", offset)
	for advance in out["rows"]:
		advance.balance = flt(advance.paid_amount) - flt(advance.claimed_amount) - flt(advance.return_amount)
	return out


def leave_section(ctx):
	filters = {
		"employee": ctx.employee,
		"docstatus": 1,
		"from_date": ["<=", ctx.as_of],
		"to_date": [">=", ctx.as_of],
		"leave_type": ["!=", HAJJ_LEAVE],
	}
	check_whole("Leave Allocation", filters)
	check_whole("Leave Ledger Entry", {"employee": ctx.employee})
	allocations = frappe.get_list(
		"Leave Allocation",
		filters=filters,
		fields=ALLOCATION_FIELDS,
		order_by="leave_type asc",
		limit_page_length=0,
	)
	if not allocations:
		return EMPTY
	rows = [
		{
			"leave_type": allocation.leave_type,
			"allocated": flt(allocation.total_leaves_allocated),
			"balance": flt(
				get_leave_balance_on(ctx.employee, allocation.leave_type, ctx.as_of, to_date=ctx.as_of)
			),
			"to_date": allocation.to_date,
		}
		for allocation in allocations
	]
	annual_types = set(annual_leave_types())
	annual = [row for row in rows if row["leave_type"] in annual_types]
	return {"rows": rows, "annual": annual and {"balance": sum(row["balance"] for row in annual)}}


def hajj_section(ctx):
	allocation_filters = {
		"employee": ctx.employee,
		"leave_type": HAJJ_LEAVE,
		"docstatus": 1,
		"from_date": ["<=", ctx.as_of],
	}
	application_filters = {
		"employee": ctx.employee,
		"leave_type": HAJJ_LEAVE,
		"docstatus": 1,
		"status": "Approved",
		"from_date": ["<=", ctx.as_of],
	}
	check_whole("Leave Allocation", allocation_filters)
	check_whole("Leave Application", application_filters)
	allocated = frappe.get_list(
		"Leave Allocation",
		filters=allocation_filters,
		fields=[{"SUM": "total_leaves_allocated", "as": "days"}],
	)[0].days
	trips = frappe.get_list(
		"Leave Application",
		filters=application_filters,
		fields=APPLICATION_FIELDS,
		order_by="from_date desc",
		limit_page_length=0,
	)
	if not (allocated or trips):
		return EMPTY
	return {
		"allocated": flt(allocated),
		"taken": sum(flt(trip.total_leave_days) for trip in trips),
		"rows": trips,
	}


def vacation_section(ctx):
	records = vacation_page(ctx, 0)
	return {"list": records} if records["rows"] else EMPTY


def vacation_page(ctx, offset):
	return paged(
		"Advance Leave Salary",
		{"employee": ctx.employee, "docstatus": ["<", 2], "date_2": ["<=", ctx.as_of]},
		VACATION_FIELDS,
		"date_2 desc",
		offset,
	)


def eos_section(ctx):
	check_whole("Leave Application", {"employee": ctx.employee, "docstatus": 1})
	source = frappe.get_list("Employee", filters={"name": ctx.employee}, fields=SERVICE_FIELDS)[0]
	records = eos_page(ctx, 0)
	estimate = eos_estimate(ctx, source)
	if not estimate and not records["rows"]:
		return EMPTY
	out = {"list": records}
	if estimate:
		out["estimate"] = estimate
	return out


def eos_estimate(ctx, source):
	wage = flt(source.basic_wage)
	if not (source.date_of_joining and wage):
		return None
	end = min(getdate(source.relieving_date), ctx.as_of) if source.relieving_date else ctx.as_of
	if end < getdate(source.date_of_joining):
		return None
	per_day = daily_wage(wage)
	unpaid = [span for span in unpaid_leave(ctx.employee) if span[0] <= end]
	span, eos_days, amount = settlement_award(EOS_REASON, source.date_of_joining, end, per_day, unpaid=unpaid)
	return {
		"years": round(service_years(*span), 2),
		"service_days": worked_days(source.date_of_joining, end, unpaid),
		"eos_days": round(eos_days, 2),
		"wage": wage,
		"per_day": per_day,
		"amount": amount,
		"end": end,
	}


def eos_page(ctx, offset):
	return paged(
		"End of Service Settlement",
		{"employee": ctx.employee, "docstatus": ["<", 2], "date_2": ["<=", ctx.as_of]},
		EOS_RECORD_FIELDS,
		"date_2 desc",
		offset,
	)


SECTIONS = {
	"salary": (
		[("Salary Structure Assignment", STRUCTURE_FIELDS), ("Salary Slip", SLIP_FIELDS)],
		salary_section,
		slips_page,
	),
	"loans": (
		[
			("Loan", LOAN_FIELDS),
			("Loan Disbursement", DISBURSEMENT_FIELDS),
			("Loan Repayment", REPAYMENT_FIELDS),
		],
		loans_section,
		None,
	),
	"advances": ([("Employee Advance", ADVANCE_FIELDS)], advances_section, advances_page),
	"leave": (
		[("Leave Allocation", ALLOCATION_FIELDS), ("Leave Ledger Entry", LEDGER_FIELDS)],
		leave_section,
		None,
	),
	"hajj": (
		[("Leave Allocation", ALLOCATION_FIELDS), ("Leave Application", APPLICATION_FIELDS)],
		hajj_section,
		None,
	),
	"advance_leave_salary": ([("Advance Leave Salary", VACATION_FIELDS)], vacation_section, vacation_page),
	"eos": (
		[
			("Employee", SERVICE_FIELDS),
			("Leave Application", ["employee", "leave_type", "from_date", "to_date", "status"]),
			("End of Service Settlement", EOS_RECORD_FIELDS),
		],
		eos_section,
		eos_page,
	),
}
