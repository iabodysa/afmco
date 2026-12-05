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
from afmco.people_and_payroll.utils.payment_hold import ACTIVE, PAYMENT_HOLD, RELEASED
from afmco.people_and_payroll.utils.payroll_requisition import existing_requisition, make_requisition
from afmco.people_and_payroll.utils.wps_file import (
	DEFAULT_BANK_FORMAT,
	SUBMITTED_FIELDS,
	group_by_labor_office,
	package_files,
)

BANK_ACCOUNT_TYPES = ("Bank", "Cash")


class SalaryPaymentHold(Document):
	def onload(self):
		self.set_onload(
			"employee_on_hold", frappe.db.get_value("Employee", self.employee, "status") == HOLD_STATUS
		)
		self.set_onload("unpaid_held_slips", len(unpaid_held_slips([self.employee])))

	def validate(self):
		if self.status != ACTIVE:
			return
		other = frappe.db.exists(
			self.doctype, {"employee": self.employee, "status": ACTIVE, "name": ["!=", self.name]}
		)
		if other:
			frappe.throw(
				_("Employee {0} already has an active Salary Payment Hold {1}.").format(
					frappe.bold(self.employee), get_link_to_form(self.doctype, other)
				)
			)


def unpaid_held_slips(employees):
	slips = frappe.get_all(
		"Salary Slip",
		filters={
			"employee": ["in", employees],
			"docstatus": 1,
			"payment_hold": 1,
			"hold": 0,
			"net_pay": [">", 0],
			"payroll_entry": ["is", "set"],
		},
		fields=[*SUBMITTED_FIELDS, "cost_center"],
		order_by="end_date asc, name asc",
	)
	if not slips:
		return []
	in_entries = set(
		frappe.get_all(
			"Journal Entry Account",
			filters={"salary_slip": ["in", [slip.name for slip in slips]], "docstatus": ["<", 2]},
			pluck="salary_slip",
		)
	)
	return [slip for slip in slips if slip.name not in in_entries]


def pay_held_salaries(names):
	holds = [frappe.get_doc(PAYMENT_HOLD, name) for name in names]
	for hold in holds:
		hold.check_permission("write")
	slips = unpaid_held_slips([hold.employee for hold in holds])
	for hold in holds:
		if hold.status == ACTIVE:
			hold.update({"status": RELEASED, "released_by": frappe.session.user, "released_on": now_datetime()})
			hold.save()
	if not slips:
		return None
	entries = {name: frappe.get_doc("Payroll Entry", name) for name in {slip.payroll_entry for slip in slips}}
	journal_entry = build_release_entry(holds, slips, entries)
	journal_entry.insert()
	file_name, content = package_files(
		[{**slip, "cost_center": entries[slip.payroll_entry].cost_center or ""} for slip in slips],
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
	for office, file_slips in group_by_labor_office(slips).items():
		for slip in file_slips:
			entry = entries[slip.payroll_entry]
			key = (entry.payment_account, entry.bank_account, entry.cost_center, office)
			credits.setdefault(key, []).append(slip)
	precision = journal_entry.accounts[0].precision("credit")
	for (account, bank_account, cost_center, office), file_slips in credits.items():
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
