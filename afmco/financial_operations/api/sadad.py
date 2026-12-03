# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt


import frappe
from frappe import _
from frappe.model.workflow import get_workflow_name
from frappe.utils import (
	add_days,
	cint,
	cstr,
	flt,
	get_first_day,
	get_last_day,
	getdate,
	today,
)

from afmco.financial_operations.doctype.payment_requisition.payment_requisition import set_sadad_bill
from afmco.financial_operations.utils.sadad import (
	CONTEXT,
	GROUP,
	LINE,
	_bank_gl_account,
	_company,
	_compose,
	_head_office_cost_center,
	_journal_remark,
	_linked,
	_locked,
	_pairs,
	_payment_request_remark,
	_plain_number,
	_reverse,
	_setup_rows,
	_state,
	_totals,
)

PAYMENT_REQUEST = "Payment Requisition"
JOURNAL_ENTRY = "Journal Entry"
JOURNAL_ENTRY_ACCOUNT = "Journal Entry Account"
GROUP_SERIES = "SADAD-B-.YYYY.-"
PAYMENT_REQUEST_SERIES = "PR-.YYYY.-"
TYPE_PLACEHOLDER = "--- Select ---"
BENEFICIARY = "Payment of MOI - Expatriates"
SADAD_PAYMENT = "SADAD Payment"
JV_CREATED = "JV Created"
JV_NOT_CREATED = "JV Not Created"
PAID_STATE = "Paid"
CSV_HEADER = "Biller,Service,Iqama ID,Iqama Duration in Years,Credit"


@frappe.whitelist(methods=["GET"])
def get_setup():
	return [
		{
			"types_english": row.types_english,
			"types_arabic": row.types_arabic,
			"period": cint(row.period),
			"period_unit": row.period_unit,
			"biller": row.biller,
			"service_codes": row.service_codes,
			"amounts": flt(row.amounts, 2),
			"has_advanced_account": bool(row.advanced_expenses),
		}
		for row in _setup_rows()
	]


@frappe.whitelist(methods=["GET"])
def list_batches(docstatus=None, search=None, from_date=None, to_date=None, start=0, page_length=50):
	frappe.has_permission(GROUP, "read", throw=True)
	filters = []
	if cstr(docstatus) != "":
		filters.append(["docstatus", "=", cint(docstatus)])
	if from_date:
		filters.append(["creation", ">=", getdate(from_date)])
	if to_date:
		filters.append(["creation", "<", add_days(getdate(to_date), 1)])
	search = cstr(search).strip()
	if search:
		parents = set(
			frappe.get_all(
				LINE,
				filters={
					"parenttype": GROUP,
					"parentfield": "item",
					"employee": search,
				},
				pluck="parent",
			)
		)
		parents |= set(
			frappe.get_all(
				LINE,
				filters={
					"parenttype": GROUP,
					"parentfield": "item",
					"sadad_invoice_number": search,
				},
				pluck="parent",
			)
		)
		named = frappe.get_list(
			GROUP,
			filters=[["name", "like", f"%{search}%"]],
			pluck="name",
			limit_page_length=0,
		)
		filters.append(["name", "in", sorted(parents.union(named)) or [""]])
	rows = frappe.get_list(
		GROUP,
		filters=filters,
		fields=["name", "creation", "docstatus", "total_amount", "jv_status", "owner"],
		order_by="creation desc",
		limit_start=cint(start),
		limit_page_length=cint(page_length) or 50,
	)
	names = [row.name for row in rows]
	employees = {}
	for line in frappe.get_all(
		LINE,
		filters={
			"parenttype": GROUP,
			"parentfield": "item",
			"parent": ["in", names or [""]],
			"credit": [">", 0],
		},
		fields=["parent", "employee"],
	):
		employees.setdefault(line.parent, set()).add(line.employee)
	payment_requests = _linked(PAYMENT_REQUEST, "tax_invoice_number", names, ["workflow_state"])
	journal_entries = _linked(JOURNAL_ENTRY, "user_remark", names, [])
	for row in rows:
		row.employees = len(employees.get(row.name, ()))
		row.payment_requests = None if payment_requests is None else payment_requests.get(row.name, [])
		row.journal_entries = None if journal_entries is None else journal_entries.get(row.name, [])
		row.state = _state(row.docstatus, row.payment_requests, row.journal_entries)
	return {"rows": rows, "start": cint(start), "page_length": cint(page_length) or 50}


@frappe.whitelist(methods=["GET"])
def get_batch(name):
	doc = frappe.get_doc(GROUP, name)
	doc.check_permission("read")
	groups = {}
	for row in doc.get("item"):
		key = (row.employee, row.type)
		group = groups.setdefault(
			key,
			{
				"employee": row.employee,
				"employee_name": row.employee_name,
				"cost_center": row.cost_center,
				"type": row.type,
				"types_arabic": row.types_arabic,
				"period": row.period,
				"biller": row.biller,
				"service_codes": row.service_codes,
				"debit": 0.0,
				"credit": 0.0,
				"sadad_invoice_number": None,
				"segments": [],
				"bank_account": None,
			},
		)
		if flt(row.credit):
			group["credit"] = flt(group["credit"] + flt(row.credit), 2)
			group["sadad_invoice_number"] = row.sadad_invoice_number or group["sadad_invoice_number"]
			group["bank_account"] = row.account
		if flt(row.debit):
			group["debit"] = flt(group["debit"] + flt(row.debit), 2)
			group["segments"].append(
				{
					"date": row.date,
					"enddate": row.enddate,
					"year": row.year,
					"debit": flt(row.debit, 2),
					"account": row.account,
				}
			)
	for group in groups.values():
		group["balanced"] = group["debit"] == group["credit"]
		group["missing_account"] = not group["bank_account"] or any(
			not s["account"] for s in group["segments"]
		)
	legacy = frappe.get_all(
		JOURNAL_ENTRY_ACCOUNT,
		filters={"parenttype": GROUP, "parent": doc.name},
		fields=[
			"parentfield",
			"account",
			"cost_center",
			"debit_in_account_currency",
			"credit_in_account_currency",
		],
		order_by="idx asc",
	)
	payment_requests = _linked(
		PAYMENT_REQUEST, "tax_invoice_number", [doc.name], ["workflow_state", "jv_status"]
	)
	journal_entries = _linked(JOURNAL_ENTRY, "user_remark", [doc.name], [])
	prs = None if payment_requests is None else payment_requests.get(doc.name, [])
	jes = None if journal_entries is None else journal_entries.get(doc.name, [])
	debit, credit = _totals(doc)
	has_credit = credit > 0
	return {
		"name": doc.name,
		"docstatus": doc.docstatus,
		"creation": doc.creation,
		"owner": doc.owner,
		"type": doc.type,
		"total_amount": flt(doc.total_amount, 2),
		"jv_status": doc.jv_status,
		"sadad_invoice_number": doc.sadad_invoice_number,
		"debit": debit,
		"credit": credit,
		"balanced": debit == credit,
		"groups": list(groups.values()),
		"legacy": legacy,
		"payment_requests": prs,
		"journal_entries": jes,
		"state": _state(doc.docstatus, prs, jes),
		"actions": {
			"csv": has_credit,
			"payment_request": doc.docstatus < 2
			and has_credit
			and prs == []
			and frappe.has_permission(PAYMENT_REQUEST, "create"),
			"submit": doc.docstatus == 0 and has_credit and bool(frappe.has_permission(GROUP, "submit", doc)),
			"journal_entry": doc.docstatus == 1
			and jes == []
			and prs is not None
			and len(prs) == 1
			and prs[0].docstatus == 1
			and prs[0].jv_status != JV_CREATED
			and frappe.has_permission(JOURNAL_ENTRY, "create"),
			"edit": doc.docstatus == 0 and bool(frappe.has_permission(GROUP, "write", doc)),
			"cancel": (doc.docstatus == 1 or bool(prs) or bool(jes))
			and doc.docstatus < 2
			and bool(frappe.has_permission(GROUP, "cancel" if doc.docstatus == 1 else "write", doc)),
		},
	}


@frappe.whitelist(methods=["POST"])
def preview_lines(
	fee_type,
	period,
	bank_payment_date,
	employees,
	sadad_invoice_number=None,
	batch=None,
):
	if batch:
		doc = frappe.get_doc(GROUP, batch)
		doc.check_permission("write")
		pairs = _pairs(doc)
	else:
		frappe.has_permission(GROUP, "create", throw=True)
		pairs = set()
	return _compose(
		fee_type,
		period,
		bank_payment_date,
		employees,
		sadad_invoice_number,
		pairs,
		batch,
	)


@frappe.whitelist(methods=["POST"])
def add_lines(
	fee_type,
	period,
	bank_payment_date,
	employees,
	sadad_invoice_number=None,
	batch=None,
):
	if batch:
		doc = _locked(batch, "write", 0)
	else:
		frappe.has_permission(GROUP, "create", throw=True)
		doc = frappe.new_doc(GROUP)
		doc.naming_series = GROUP_SERIES
		doc.type = TYPE_PLACEHOLDER
		doc.jv_status = JV_NOT_CREATED
	result = _compose(
		fee_type,
		period,
		bank_payment_date,
		employees,
		sadad_invoice_number,
		_pairs(doc),
		batch,
	)
	blocking = [issue for issue in result["issues"] if issue["blocking"]]
	if blocking:
		frappe.throw(
			"<br>".join(f"{frappe.bold(issue['employee'])}: {issue['message']}" for issue in blocking),
			title=_("Lines not added", context=CONTEXT),
		)
	if not result["lines"]:
		frappe.throw(_("No employee lines to add.", context=CONTEXT))
	for line in result["lines"]:
		doc.append("item", line)
	doc.total_amount = _totals(doc)[1]
	doc.save()
	return {
		"name": doc.name,
		"employees": result["employees"],
		"total": result["total"],
	}


@frappe.whitelist(methods=["POST"])
def remove_line_group(batch, employee, fee_type):
	doc = _locked(batch, "write", 0)
	keep = [row for row in doc.get("item") if (row.employee, row.type) != (employee, fee_type)]
	if len(keep) == len(doc.get("item")):
		frappe.throw(
			_("Employee {0} has no {1} lines in this batch.", context=CONTEXT).format(employee, fee_type)
		)
	doc.set("item", keep)
	doc.total_amount = _totals(doc)[1]
	doc.save()
	return {"name": doc.name}


@frappe.whitelist(methods=["GET"])
def bank_csv(batch):
	doc = frappe.get_doc(GROUP, batch)
	doc.check_permission("read")
	rows = [row for row in doc.get("item") if flt(row.credit) > 0]
	if not rows:
		frappe.throw(_("No data with credit to export", context=CONTEXT))
	lines = [CSV_HEADER]
	lines.extend(
		",".join(
			(
				cstr(row.biller),
				cstr(row.service_codes),
				cstr(row.employee),
				cstr(row.period),
				_plain_number(row.credit),
			)
		)
		for row in rows
	)
	return {"filename": f"{doc.name}-Bank.csv", "content": "\n".join(lines) + "\n"}


@frappe.whitelist(methods=["POST"])
def create_payment_request(batch):
	frappe.has_permission(PAYMENT_REQUEST, "create", throw=True)
	doc = _locked(batch, "read")
	if doc.docstatus == 2:
		frappe.throw(_("Batch {0} is cancelled.", context=CONTEXT).format(doc.name))
	existing = frappe.db.get_value(
		PAYMENT_REQUEST,
		{"tax_invoice_number": doc.name, "docstatus": ["<", 2]},
		"name",
		for_update=True,
	)
	if existing:
		return {"name": existing, "existing": True}
	rows = [row for row in doc.get("item") if flt(row.credit) > 0]
	if not rows:
		frappe.throw(_("No data with credit to export", context=CONTEXT))
	head_office = _head_office_cost_center(_company())
	payment_request = frappe.get_doc(
		{
			"doctype": PAYMENT_REQUEST,
			"naming_series": PAYMENT_REQUEST_SERIES,
			"tax_invoice_number": doc.name,
			"beneficiary_name": BENEFICIARY,
			"amount": _totals(doc)[1],
			"remark": "".join(_payment_request_remark(row) for row in rows),
			"mode_of_payment": SADAD_PAYMENT,
			"payment_type": SADAD_PAYMENT,
			"jv_status": JV_NOT_CREATED,
			"project": head_office,
			"cost_center": head_office,
		}
	)
	set_sadad_bill(payment_request, cstr(rows[0].biller).strip(), sorted({cstr(row.employee).strip() for row in rows}))
	payment_request.insert()
	return {"name": payment_request.name, "existing": False}


@frappe.whitelist(methods=["POST"])
def submit_batch(batch):
	doc = _locked(batch, "submit", 0)
	if not doc.get("item"):
		frappe.throw(_("The batch has no lines.", context=CONTEXT))
	missing = [cstr(row.idx) for row in doc.get("item") if not row.account]
	if missing:
		frappe.throw(_("Rows without an account: {0}", context=CONTEXT).format(", ".join(missing)))
	sums = {}
	for row in doc.get("item"):
		entry = sums.setdefault((row.employee, row.type), [0.0, 0.0])
		entry[0] = flt(entry[0] + flt(row.debit), 2)
		entry[1] = flt(entry[1] + flt(row.credit), 2)
	unbalanced = [f"{employee} ({fee_type})" for (employee, fee_type), (d, c) in sums.items() if d != c]
	if unbalanced:
		frappe.throw(_("Debit does not equal credit for: {0}", context=CONTEXT).format(", ".join(unbalanced)))
	doc.total_amount = _totals(doc)[1]
	doc.jv_status = JV_CREATED
	doc.submit()
	return {"name": doc.name}


@frappe.whitelist(methods=["POST"])
def create_journal_entry(batch):
	frappe.has_permission(JOURNAL_ENTRY, "create", throw=True)
	doc = _locked(batch, "read", 1)
	payment_requests = frappe.get_all(
		PAYMENT_REQUEST,
		filters={"tax_invoice_number": doc.name, "docstatus": ["<", 2]},
		fields=["name", "docstatus", "jv_status", "bank_payment_date"],
	)
	if len(payment_requests) != 1:
		frappe.throw(
			_("Batch {0} needs exactly one payment request; found {1}.", context=CONTEXT).format(
				doc.name, len(payment_requests)
			)
		)
	payment_request = payment_requests[0]
	existing = frappe.db.get_value(
		JOURNAL_ENTRY,
		{"expense_request_cf": payment_request.name, "docstatus": ["<", 2]},
		"name",
		for_update=True,
	)
	if existing:
		return {"name": existing, "existing": True}
	if payment_request.docstatus != 1:
		frappe.throw(
			_(
				"Payment request {0} must be submitted through its approval before its journal entry.",
				context=CONTEXT,
			).format(payment_request.name)
		)
	if payment_request.jv_status == JV_CREATED:
		frappe.throw(
			_("Payment request {0} already records a journal entry.", context=CONTEXT).format(
				payment_request.name
			)
		)
	company = _company()
	bank_gl = _bank_gl_account(company)
	bank_accounts = frappe.get_all(
		"Bank Account",
		filters={"account": bank_gl, "is_company_account": 1},
		pluck="name",
	)
	accounts = []
	for row in doc.get("item"):
		if not flt(row.debit) and not flt(row.credit):
			continue
		entry = {
			"account": row.account,
			"debit_in_account_currency": flt(row.debit, 2),
			"credit_in_account_currency": flt(row.credit, 2),
			"user_remark": _journal_remark(row),
		}
		if flt(row.debit):
			entry["employee"] = row.employee
			if row.cost_center:
				entry["cost_center"] = row.cost_center
		if row.account == bank_gl and len(bank_accounts) == 1:
			entry["bank_account"] = bank_accounts[0]
		accounts.append(entry)
	journal_entry = frappe.get_doc(
		{
			"doctype": JOURNAL_ENTRY,
			"voucher_type": "Journal Entry",
			"company": company,
			"posting_date": payment_request.bank_payment_date or today(),
			"user_remark": doc.name,
			"expense_request_cf": payment_request.name,
			"accounts": accounts,
		}
	)
	journal_entry.insert()
	return {"name": journal_entry.name, "existing": False}


@frappe.whitelist(methods=["POST"])
def cancel_batch(batch):
	doc = _locked(batch, "read")
	if doc.docstatus == 2:
		frappe.throw(_("Batch {0} is cancelled.", context=CONTEXT).format(doc.name))
	doc.check_permission("cancel" if doc.docstatus == 1 else "write")
	payment_requests = frappe.get_all(
		PAYMENT_REQUEST,
		filters={"tax_invoice_number": doc.name, "docstatus": ["<", 2]},
		fields=["name", "docstatus"],
	)
	journal_entries = frappe.get_all(
		JOURNAL_ENTRY,
		filters={"user_remark": doc.name, "docstatus": ["<", 2]},
		pluck="name",
		order_by="name asc",
	)
	documents = [_reverse(JOURNAL_ENTRY, name) for name in journal_entries]
	for row in payment_requests:
		if row.docstatus == 0:
			documents.append(_reverse(PAYMENT_REQUEST, row.name))
		else:
			documents.append({"doctype": PAYMENT_REQUEST, "name": row.name, "result": "kept"})
	if doc.docstatus == 1:
		if get_workflow_name(GROUP):
			frappe.throw(_("Cancel {0} {1} through its workflow.", context=CONTEXT).format(GROUP, doc.name))
		doc.cancel()
	return {"name": doc.name, "docstatus": doc.docstatus, "documents": documents}


@frappe.whitelist(methods=["GET"])
def overview():
	frappe.has_permission(GROUP, "read", throw=True)
	drafts = frappe.get_list(GROUP, filters={"docstatus": 0}, fields=["total_amount"], limit_page_length=0)
	submitted = frappe.get_list(
		GROUP,
		filters={"docstatus": 1},
		fields=["name", "creation", "total_amount"],
		order_by="creation desc",
		limit_page_length=0,
	)
	journal_entries = _linked(JOURNAL_ENTRY, "user_remark", [row.name for row in submitted], [])
	queue = (
		None if journal_entries is None else [row for row in submitted if not journal_entries.get(row.name)]
	)
	paid = None
	if frappe.has_permission(PAYMENT_REQUEST, "read"):
		paid = len(
			frappe.get_list(
				PAYMENT_REQUEST,
				filters={
					"payment_type": SADAD_PAYMENT,
					"workflow_state": PAID_STATE,
					"creation": [
						"between",
						[get_first_day(today()), get_last_day(today())],
					],
				},
				pluck="name",
				limit_page_length=0,
			)
		)
	return {
		"open_drafts": len(drafts),
		"pending_credit": flt(sum(flt(row.total_amount) for row in drafts), 2),
		"submitted_without_je": None if queue is None else len(queue),
		"paid_this_month": paid,
		"queue": None if queue is None else queue[:20],
	}
