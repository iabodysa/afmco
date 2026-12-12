# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt, get_link_to_form, now_datetime, today

from afmco.overrides.employee import HOLD_STATUS
from afmco.overrides.payroll_entry import (
	append_account_row,
	clearing_account,
	refuse_if_missing,
	round_off_difference,
)
from afmco.people_and_payroll.utils.payment_hold import PAYMENT_HOLD
from afmco.people_and_payroll.utils.payroll_requisition import existing_requisition, make_requisition
from afmco.people_and_payroll.utils.wps_file import (
	DEFAULT_BANK_FORMAT,
	SUBMITTED_FIELDS,
	fill_empty_office_numbers,
	group_by_labor_office,
	package_files,
)

BANK_ACCOUNT_TYPES = ("Bank", "Cash")


class SalaryPaymentHold(Document):
	def onload(self):
		self.set_onload(
			"employee_on_hold", frappe.db.get_value("Employee", self.employee, "status") == HOLD_STATUS
		)
		self.set_onload("unpaid_held_slips", len(unpaid_held_slips([self])))

	def validate(self):
		if self.to_date and self.is_active:
			frappe.throw(
				_(
					"A closed Salary Payment Hold cannot be activated again. A new hold requires a new Salary Payment Hold."
				)
			)
		if not self.is_active and not self.to_date:
			self.update(
				{"to_date": today(), "released_by": frappe.session.user, "released_on": now_datetime()}
			)
		filters = {"employee": self.employee, "name": ["!=", self.name]}
		if self.to_date:
			filters["from_date"] = ["<=", self.to_date]
		other = frappe.get_all(
			self.doctype,
			filters=filters,
			or_filters=[["to_date", "is", "not set"], ["to_date", ">=", self.from_date]],
			pluck="name",
			limit=1,
		)
		if other:
			frappe.throw(
				_("Salary Payment Hold {0} of employee {1} covers part of this period.").format(
					get_link_to_form(self.doctype, other[0]), frappe.bold(self.employee)
				)
			)


def unpaid_held_slips(holds):
	slips = {}
	for hold in holds:
		period = [">=", hold.from_date]
		if hold.to_date:
			period = ["between", [hold.from_date, hold.to_date]]
		for slip in frappe.get_all(
			"Salary Slip",
			filters={
				"employee": hold.employee,
				"end_date": period,
				"docstatus": 1,
				"payment_hold": 1,
				"hold": 0,
				"net_pay": [">", 0],
				"payroll_entry": ["is", "set"],
			},
			fields=[*SUBMITTED_FIELDS, "cost_center"],
		):
			slips[slip.name] = slip
	if not slips:
		return []
	in_entries = set(
		frappe.get_all(
			"Journal Entry Account",
			filters={"salary_slip": ["in", list(slips)], "docstatus": ["<", 2]},
			pluck="salary_slip",
		)
	)
	return sorted(
		(slip for name, slip in slips.items() if name not in in_entries),
		key=lambda slip: (slip.end_date, slip.name),
	)


def pay_held_salaries(names):
	holds = [frappe.get_doc(PAYMENT_HOLD, name) for name in names]
	for hold in holds:
		hold.check_permission("write")
	slips = unpaid_held_slips(holds)
	if not slips:
		return None
	entries = {name: frappe.get_doc("Payroll Entry", name) for name in {slip.payroll_entry for slip in slips}}
	fill_empty_office_numbers(slips)
	journal_entry = build_release_entry(holds, slips, entries)
	journal_entry.insert()
	file_name, content = package_files(
		[
			{**slip, "cost_center": slip.cost_center or entries[slip.payroll_entry].cost_center or ""}
			for slip in slips
		],
		DEFAULT_BANK_FORMAT,
		"CSV",
		[],
		f"WPS_Held_Salaries_{journal_entry.name}",
	)
	frappe.get_doc(
		{
			"doctype": "File",
			"file_name": file_name,
			"attached_to_doctype": journal_entry.doctype,
			"attached_to_name": journal_entry.name,
			"is_private": 1,
			"content": content,
		}
	).save()
	return journal_entry.name


def build_release_entry(holds, slips, entries):
	companies = {slip.company for slip in slips}
	if len(companies) > 1:
		frappe.throw(_("Select holds of one company."))
	company = companies.pop()
	missing = []
	for entry in entries.values():
		if not clearing_account(entry):
			missing.append(_("Please set the Payroll Clearing Account."))
		if not entry.payment_account:
			missing.append(_("Please set the Payment Account."))
	refuse_if_missing(company, missing)

	journal_entry = frappe.new_doc("Journal Entry")
	journal_entry.update(
		{
			"voucher_type": "Bank Entry",
			"posting_date": today(),
			"company": company,
			"cheque_no": holds[0].name,
			"cheque_date": today(),
			"user_remark": f"Held salary payment: {', '.join(hold.name for hold in holds)}",
		}
	)
	for slip in slips:
		entry = entries[slip.payroll_entry]
		append_account_row(
			journal_entry,
			{
				"account": clearing_account(entry),
				"debit_in_account_currency": slip.net_pay,
				"cost_center": slip.cost_center or entry.cost_center,
				"user_remark": slip.remark or "",
				"salary_slip": slip.name,
			},
			party=slip.employee,
		)

	credits = {}
	for (corporation, office), file_slips in group_by_labor_office(slips).items():
		for slip in file_slips:
			entry = entries[slip.payroll_entry]
			key = (entry.payment_account, entry.bank_account, entry.cost_center, corporation, office)
			credits.setdefault(key, []).append(slip)
	precision = journal_entry.accounts[0].precision("credit")
	for (account, bank_account, cost_center, corporation, office), file_slips in credits.items():
		append_account_row(
			journal_entry,
			{
				"account": account,
				"bank_account": bank_account,
				"credit_in_account_currency": flt(sum(slip.net_pay for slip in file_slips), precision),
				"cost_center": cost_center,
				"user_remark": _("WPS Salary File {0} - {1} employees").format(office, len(file_slips)),
			},
		)
	round_off_difference(journal_entry, company)
	return journal_entry


def release_requisition(name):
	journal_entry = frappe.get_doc("Journal Entry", name)
	journal_entry.check_permission("read")
	slips = [row.salary_slip for row in journal_entry.accounts if row.salary_slip]
	if journal_entry.docstatus != 1 or not slips:
		frappe.throw(_("This journal entry does not pay held salaries."))
	if requisition := existing_requisition(name):
		return {"name": requisition}
	bank_rows = [
		row
		for row in journal_entry.accounts
		if frappe.get_cached_value("Account", row.account, "account_type") in BANK_ACCOUNT_TYPES
	]
	files = frappe.get_all(
		"File",
		filters={"attached_to_doctype": journal_entry.doctype, "attached_to_name": name},
		fields=["file_name", "file_url"],
	)
	return {
		"name": make_requisition(
			name,
			f"Held Salaries {name} ({len(slips)} Emps)",
			len(slips),
			flt(sum(row.credit_in_account_currency for row in bank_rows), 2),
			bank_rows[0].cost_center if bank_rows else None,
			files,
		)
	}
