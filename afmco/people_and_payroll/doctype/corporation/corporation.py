# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import re

import frappe
from frappe import _
from frappe.utils import cstr
from frappe.utils.nestedset import NestedSet

from afmco.overrides.employee import LEAVE_STATUSES
from afmco.people_and_payroll.utils.establishment import is_unified_number, normalise_number

NUMBER_RULES = (
	("cr", 10, 10, False),
	("establishment_number", 6, 7, True),
	("gosi", 9, 9, True),
)


class Corporation(NestedSet):
	def before_naming(self):
		self.unified_number = re.sub(r"\s+", "", cstr(self.unified_number))

	def before_rename(self, old, new, merge=False):
		validate_unified_number(new)

	def validate(self):
		if self.is_new():
			validate_unified_number(self.name)
		enabled_now = not self.disabled and self.has_value_changed("disabled")
		for fieldname, low, high, unique in NUMBER_RULES:
			changed = normalise_number(self, fieldname, low, high)
			if unique and (changed or enabled_now):
				self.validate_unique(fieldname)
		self.is_group = 0 if self.parent_company else 1
		if self.parent_company and self.has_value_changed("parent_company"):
			self.validate_parent()
		if self.disabled and self.has_value_changed("disabled"):
			self.validate_disable()

	def validate_unique(self, fieldname):
		value = self.get(fieldname)
		if not value or self.disabled:
			return
		holder = frappe.db.get_value(
			"Corporation", {fieldname: value, "disabled": 0, "name": ("!=", self.name)}
		)
		if holder:
			frappe.throw(
				_("{0} {1} is already held by the enabled Corporation {2}.").format(
					_(self.meta.get_label(fieldname)), value, holder
				)
			)

	def validate_parent(self):
		parent = frappe.db.get_value(
			"Corporation", self.parent_company, ["disabled", "parent_company"], as_dict=True
		)
		if parent.disabled:
			frappe.throw(_("Main establishment {0} is disabled.").format(self.parent_company))
		if parent.parent_company:
			frappe.throw(
				_("Corporation {0} is a branch of {1}. A branch cannot hold branches.").format(
					self.parent_company, parent.parent_company
				)
			)
		if frappe.db.exists("Corporation", {"parent_company": self.name}):
			frappe.throw(_("Corporation {0} has branches and cannot become a branch.").format(self.name))

	def validate_disable(self):
		employees = frappe.db.count("Employee", {"corporation": self.name, "status": ("in", LEAVE_STATUSES)})
		branches = frappe.db.count("Corporation", {"parent_company": self.name, "disabled": 0})
		if employees or branches:
			frappe.throw(
				_("Corporation {0} cannot be disabled. Active employees: {1}. Enabled branches: {2}.").format(
					self.name, employees, branches
				)
			)


def validate_unified_number(name):
	if not is_unified_number(name):
		frappe.throw(_("Unified Number {0} is not valid. It must contain 10 digits starting with 7.").format(name))
