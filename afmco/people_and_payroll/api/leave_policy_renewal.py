# Copyright (c) 2026, AFMCO and contributors

import frappe
from frappe.utils import cint

from afmco.people_and_payroll.utils.leave_policy_renewal import RENEWAL_TIMEOUT, renew


@frappe.whitelist(methods=["POST"])
def renew_leave_policies(year, dry_run=1):
	frappe.only_for("HR Manager")
	if cint(dry_run):
		return renew(cint(year))
	frappe.enqueue(renew, queue="long", timeout=RENEWAL_TIMEOUT, year=cint(year), dry_run=False)
