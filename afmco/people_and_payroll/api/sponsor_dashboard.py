# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe

from afmco.people_and_payroll.doctype.sponsor.sponsor import dashboard_counts


@frappe.whitelist()
def get_sponsor_dashboard(sponsor: str) -> list:
	frappe.has_permission("Sponsor", "read", doc=sponsor, throw=True)
	return dashboard_counts(sponsor)
