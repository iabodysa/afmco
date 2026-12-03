# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

from datetime import date
import frappe
from erpnext import get_default_company
from frappe import _
from frappe.model.workflow import get_workflow_name
from frappe.utils import (
	add_days,
	add_months,
	cint,
	cstr,
	flt,
	get_first_day,
	get_last_day,
	getdate,
	today,
)
from afmco.financial_operations.doctype.payment_requisition.payment_requisition import set_sadad_bill


GROUP = "SADAD Batch"


LINE = "SADAD Batch Item"


SETUP = "SADAD Setup"


RENEWAL_TRACKING = "Iqama Renewal Tracking"


CONTEXT = "SADAD Bulk"


SINGLE_PERIOD_TYPE = "Change of profession"


RENEWAL_TYPE = "Issue or renew residence permit"


RENEWAL_CLOSED = ("Renewed", "Rejected")


BANK_ACCOUNT_NUMBER = "122001"


HEAD_OFFICE_SUFFIX = " - Head Office - AF"


BLOCKING = frozenset({"unknown_employee", "duplicate_in_batch", "past_year", "no_account"})


def _setup_rows():
	frappe.has_permission(SETUP, "read", throw=True)
	return frappe.get_single(SETUP).get("sadad_type") or []


def _compose(fee_type, period, bank_payment_date, employees, sadad_invoice_number, pairs, batch):
	if not fee_type or not bank_payment_date:
		frappe.throw(_("Please set type, period and bank payment date first.", context=CONTEXT))
	period = 1 if fee_type == SINGLE_PERIOD_TYPE else cint(period)
	matches = [row for row in _setup_rows() if row.types_english == fee_type and cint(row.period) == period]
	if len(matches) != 1:
		frappe.throw(
			_(
				"SADAD Setup holds {0} rows for {1} with period {2}; exactly one is required.",
				context=CONTEXT,
			).format(len(matches), fee_type, period)
		)
	setup = matches[0]
	ids, repeated = _parse_ids(employees)
	if not ids:
		frappe.throw(_("No data in employeelist.", context=CONTEXT))
	company = _company()
	head_office = _head_office_cost_center(company)
	bank_gl = _bank_gl_account(company)
	start = getdate(bank_payment_date)
	end = getdate(add_months(start, period))
	current_year = getdate(today()).year
	amount = flt(setup.amounts, 2)
	invoice = cstr(sadad_invoice_number).strip() or None
	known = {
		row.name: row
		for row in frappe.get_all(
			"Employee",
			filters={"name": ["in", ids]},
			fields=["name", "employee_name", "payroll_cost_center"],
		)
	}
	elsewhere = _open_elsewhere(ids, fee_type, batch)
	renewals = _open_renewals(ids) if fee_type == RENEWAL_TYPE else {}
	issues = []
	lines = []
	added = 0

	def issue(employee, code, message):
		issues.append(
			{
				"employee": employee,
				"code": code,
				"blocking": code in BLOCKING,
				"message": message,
			}
		)

	for employee in repeated:
		issue(
			employee,
			"repeated",
			_("Listed more than once; added once.", context=CONTEXT),
		)
	if renewals is None:
		issue(
			"",
			"renewal_check_skipped",
			_("No read access to Iqama Renewal Tracking.", context=CONTEXT),
		)
	for employee in ids:
		record = known.get(employee)
		if not record:
			issue(employee, "unknown_employee", _("Employee not found.", context=CONTEXT))
			continue
		if (employee, fee_type) in pairs:
			issue(
				employee,
				"duplicate_in_batch",
				_("Already has {0} lines in this batch.", context=CONTEXT).format(fee_type),
			)
			continue
		if elsewhere.get(employee):
			issue(
				employee,
				"open_elsewhere",
				_("Also in open draft {0}.", context=CONTEXT).format(", ".join(sorted(elsewhere[employee]))),
			)
		if renewals and renewals.get(employee):
			issue(
				employee,
				"open_renewal",
				_("Open iqama renewal {0}.", context=CONTEXT).format(", ".join(renewals[employee])),
			)
		cost_center = record.payroll_cost_center
		if not cost_center:
			issue(
				employee,
				"no_cost_center",
				_("Employee has no payroll cost center.", context=CONTEXT),
			)
		if not setup.biller or not setup.service_codes:
			issue(
				employee,
				"not_in_bank_file",
				_(
					"No biller or service code; excluded from the bank file.",
					context=CONTEXT,
				),
			)
		common = {
			"employee": employee,
			"employee_name": record.employee_name,
			"cost_center": cost_center,
			"type": fee_type,
			"types_arabic": setup.types_arabic,
			"period": cstr(period),
			"biller": setup.biller,
			"service_codes": setup.service_codes,
		}
		segments = _segments(start, end, amount)
		if any(segment_start.year < current_year for segment_start, _end, _share in segments):
			issue(
				employee,
				"past_year",
				_("A segment falls in a past year.", context=CONTEXT),
			)
		for segment_start, segment_end, share in segments:
			year = segment_start.year
			if year > current_year:
				account = setup.advanced_expenses
			elif cost_center == head_office:
				account = setup.account_head_office
			else:
				account = setup.account_other
			if year >= current_year and not account:
				issue(
					employee,
					"no_account",
					_("SADAD Setup has no account for {0}.", context=CONTEXT).format(year),
				)
			lines.append(
				dict(
					common,
					date=segment_start,
					enddate=segment_end,
					year=cstr(year),
					debit=share,
					credit=0,
					account=account if year >= current_year else None,
				)
			)
		lines.append(
			dict(
				common,
				date=start,
				enddate=end,
				year=cstr(start.year),
				debit=0,
				credit=amount,
				account=bank_gl,
				sadad_invoice_number=invoice,
			)
		)
		added += 1
	return {
		"setup": {
			"type": fee_type,
			"types_arabic": setup.types_arabic,
			"period": period,
			"period_unit": setup.period_unit,
			"amount": amount,
			"biller": setup.biller,
			"service_codes": setup.service_codes,
		},
		"start": start,
		"end": end,
		"lines": lines,
		"issues": issues,
		"employees": added,
		"total": flt(amount * added, 2),
		"blocking": any(item["blocking"] for item in issues),
	}


def _segments(start, end, amount):
	total = (end - start).days
	if end.year == start.year or total <= 0:
		return [(start, end, amount)]
	spans = []
	cursor = start
	while cursor < end:
		next_year = date(cursor.year + 1, 1, 1)
		spans.append(
			(
				cursor,
				min(date(cursor.year, 12, 31), end),
				(min(next_year, end) - cursor).days,
			)
		)
		cursor = next_year
	segments = []
	allocated = 0.0
	for index, (segment_start, segment_end, days) in enumerate(spans):
		share = flt(amount - allocated, 2) if index == len(spans) - 1 else flt(amount * days / total, 2)
		allocated = flt(allocated + share, 2)
		segments.append((segment_start, segment_end, share))
	return segments


def _parse_ids(employees):
	seen = set()
	ids = []
	repeated = []
	for raw in cstr(employees).splitlines():
		value = raw.strip()
		if not value:
			continue
		if value in seen:
			repeated.append(value)
			continue
		seen.add(value)
		ids.append(value)
	return ids, repeated


def _pairs(doc):
	return {(row.employee, row.type) for row in doc.get("item")}


def _open_elsewhere(ids, fee_type, batch):
	parents = {}
	for row in frappe.get_all(
		LINE,
		filters={
			"parenttype": GROUP,
			"parentfield": "item",
			"employee": ["in", ids],
			"type": fee_type,
		},
		fields=["parent", "employee"],
	):
		if row.parent != batch:
			parents.setdefault(row.parent, set()).add(row.employee)
	if not parents:
		return {}
	drafts = frappe.get_list(
		GROUP,
		filters={"name": ["in", list(parents)], "docstatus": 0},
		pluck="name",
		limit_page_length=0,
	)
	found = {}
	for name in drafts:
		for employee in parents[name]:
			found.setdefault(employee, set()).add(name)
	return found


def _open_renewals(ids):
	if not frappe.has_permission(RENEWAL_TRACKING, "read"):
		return None
	found = {}
	for row in frappe.get_list(
		RENEWAL_TRACKING,
		filters={"employee": ["in", ids], "status": ["not in", RENEWAL_CLOSED]},
		fields=["name", "employee"],
		limit_page_length=0,
	):
		found.setdefault(row.employee, []).append(row.name)
	return found


def _locked(batch, ptype, docstatus=None):
	latest = frappe.db.get_value(GROUP, batch, ["modified", "docstatus"], as_dict=True, for_update=True)
	if not latest:
		frappe.throw(
			_("Batch {0} not found.", context=CONTEXT).format(batch),
			frappe.DoesNotExistError,
		)
	doc = frappe.get_doc(GROUP, batch)
	doc.check_permission(ptype)
	if cstr(doc.modified) != cstr(latest.modified):
		frappe.throw(
			_(
				"Batch {0} changed in another session. Reload and try again.",
				context=CONTEXT,
			).format(batch)
		)
	if docstatus is not None and doc.docstatus != docstatus:
		frappe.throw(_("Batch {0} is not in the state this action needs.", context=CONTEXT).format(batch))
	return doc


def _linked(doctype, fieldname, names, fields):
	if not names or not frappe.has_permission(doctype, "read"):
		return None
	found = {}
	for row in frappe.get_list(
		doctype,
		filters={fieldname: ["in", names], "docstatus": ["<", 2]},
		fields=["name", "docstatus", fieldname, *fields],
		limit_page_length=0,
	):
		found.setdefault(row.get(fieldname), []).append(row)
	return found


def _reverse(doctype, name):
	record = frappe.get_doc(doctype, name)
	if record.docstatus == 0:
		frappe.delete_doc(doctype, name)
		return {"doctype": doctype, "name": name, "result": "deleted"}
	if get_workflow_name(doctype):
		frappe.throw(_("Cancel {0} {1} through its workflow.", context=CONTEXT).format(doctype, name))
	record.cancel()
	return {"doctype": doctype, "name": name, "result": "cancelled"}


def _state(docstatus, payment_requests, journal_entries):
	if docstatus == 2:
		return "cancelled"
	if journal_entries:
		return "journal_entry"
	if payment_requests:
		return "payment_request"
	return "submitted" if docstatus == 1 else "draft"


def _totals(doc):
	debit = flt(sum(flt(row.debit) for row in doc.get("item")), 2)
	credit = flt(sum(flt(row.credit) for row in doc.get("item")), 2)
	return debit, credit


def _company():
	company = get_default_company()
	if not company:
		frappe.throw(_("Set a default company first.", context=CONTEXT))
	return company


def _only(doctype, filters, label):
	names = frappe.get_all(doctype, filters=filters, pluck="name")
	if len(names) != 1:
		frappe.throw(
			_("Expected exactly one {0} for {1}; found {2}.", context=CONTEXT).format(
				doctype, label, len(names)
			)
		)
	return names[0]


def _bank_gl_account(company):
	return _only(
		"Account",
		{"account_number": BANK_ACCOUNT_NUMBER, "company": company, "is_group": 0},
		BANK_ACCOUNT_NUMBER,
	)


def _head_office_cost_center(company):
	return _only(
		"Cost Center",
		{"name": ["like", f"%{HEAD_OFFICE_SUFFIX}"], "company": company, "is_group": 0},
		HEAD_OFFICE_SUFFIX,
	)


def _payment_request_remark(row):
	parts = [
		("Employee", row.employee),
		("Employee Name", row.employee_name),
		("Type", row.types_arabic),
		("Period", row.period),
		("Amount", _plain_number(row.credit)),
		("Cost Center", row.cost_center),
		("Invoice Number", row.sadad_invoice_number),
	]
	return "".join(f"{label}: {value}\n" for label, value in parts if value) + "------------------------\n"


def _journal_remark(row):
	remark = f"Type: {row.type}\nID: {row.employee}\nArabic Type: {row.types_arabic}\n"
	if row.sadad_invoice_number:
		remark += f"Invoice Number: {row.sadad_invoice_number}\n"
	return remark


def _plain_number(value):
	value = flt(value)
	return cstr(int(value)) if value == int(value) else repr(value)
