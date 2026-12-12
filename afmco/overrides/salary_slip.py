# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe
from frappe import _

from afmco.people_and_payroll.doctype.temporary_iban.temporary_iban import get_payment_bank
from afmco.people_and_payroll.utils.iban import strip_bank_numbers
from afmco.overrides.employee import HOLD_STATUS, validate_not_on_hold
from afmco.people_and_payroll.utils.payment_hold import payment_hold_covering

ACTIVE_STATUS = "Active"
RETURN_TO_ACTIVE_SAVEPOINT = "afmco_return_to_active"


class AfmcoSalarySlip:
	def validate(self):
		strip_bank_numbers(self)
		self.validate_loan_total_payment()
		super().validate()
		if not self.is_payroll_entry_employee():
			validate_not_on_hold(self.employee)
		self.payment_hold = int(bool(payment_hold_covering(self.employee, self.end_date)))
		if frappe.flags.in_install or frappe.flags.in_migrate:
			return
		if self.docstatus == 0 and self.has_value_changed("employee"):
			self.pull_emp_details()
		total = (self.basic33 or 0) + (self.housing33 or 0)
		if self.net_pay > total:
			self.other_allowance33 = self.net_pay - total
		else:
			self.other_allowance33 = 0
		if self.net_pay < total:
			self.deduction33 = total - self.net_pay
		else:
			self.deduction33 = 0
		start_date = frappe.utils.getdate(self.start_date)
		month = frappe.utils.formatdate(start_date, "MMMM")
		year = frappe.utils.formatdate(start_date, "YY")
		self.remark = f"Salary {month} {year}" + "-" + self.employee + "-" + self.employee_name
		for row in self.earnings + self.deductions:
			row.account = frappe.db.get_value(
				"Salary Component Account",
				{"parent": row.salary_component, "company": self.company},
				"account",
				cache=True,
			)

	def validate_loan_total_payment(self):
		for row in self.get("loans", []):
			if row.total_payment in (None, ""):
				frappe.throw(
					_(
						"Row {0}: Total Payment is required for loan {1}. The installment amount or 0 must be entered."
					).format(row.idx, frappe.bold(row.loan))
				)

	def is_payroll_entry_employee(self):
		return bool(
			self.payroll_entry
			and frappe.db.exists(
				"Payroll Employee Detail",
				{"parenttype": "Payroll Entry", "parent": self.payroll_entry, "employee": self.employee},
			)
		)

	def pull_emp_details(self):
		super().pull_emp_details()
		bank = get_payment_bank(self.employee, self.end_date)
		self.temporary_iban = bank.temporary_iban
		self.iban_holder_name = bank.iban_holder_name
		self.bank_account_no = bank.account_no
		self.bank_name = bank.bank_name

	def on_submit(self):
		super().on_submit()
		self.return_held_employee_to_active()

	def return_held_employee_to_active(self):
		if frappe.db.get_value("Employee", self.employee, "status") != HOLD_STATUS:
			return
		frappe.db.savepoint(RETURN_TO_ACTIVE_SAVEPOINT)
		try:
			employee = frappe.get_doc("Employee", self.employee)
			employee.status = ACTIVE_STATUS
			employee.flags.ignore_mandatory = True
			employee.flags.ignore_permissions = True
			employee.save()
			employee.add_comment(
				"Info",
				_("Status returned to {0} by submitted Salary Slip {1} of Payroll Entry {2} by {3}.", lang="ar").format(
					_(ACTIVE_STATUS, lang="ar"), self.name, self.payroll_entry, frappe.session.user
				),
			)
		except Exception:
			frappe.db.rollback(save_point=RETURN_TO_ACTIVE_SAVEPOINT)
			frappe.log_error(
				title=f"Employee {self.employee} stays on {HOLD_STATUS} after Salary Slip {self.name}",
				reference_doctype="Salary Slip",
				reference_name=self.name,
			)
