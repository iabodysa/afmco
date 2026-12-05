# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe

from afmco.people_and_payroll.utils.advance_leave_salary import daily_wage


class AfmcoSalaryStructureAssignment:
	def validate(self):
		super().validate()
		self.leave_encashment_amount_per_day = daily_wage(self.base)

	def before_update_after_submit(self):
		if frappe.flags.in_install or frappe.flags.in_migrate:
			return
		self.housing_allowance = self.housing
