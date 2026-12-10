# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe
from frappe import _


class AfmcoLoanRepaymentSchedule:
	def before_submit(self):
		if not self.loan_disbursement:
			return
		if frappe.db.get_value("Loan Disbursement", self.loan_disbursement, "docstatus") != 1:
			frappe.throw(
				_("Loan Disbursement {0} must be submitted first; it submits this schedule.").format(
					frappe.bold(self.loan_disbursement)
				)
			)
