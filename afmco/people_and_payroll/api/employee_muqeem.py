# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe

HR_ROLES = {"HR User", "HR Manager", "System Manager"}
HR_MANAGER_ROLES = {"HR Manager", "System Manager"}
VISAS_SHOWN = 6

SECTIONS = {
	"insurance": {
		"doctype": "Employee Insurance",
		"roles": None,
		"fields": ["name", "policy_number", "company_name", "start_date", "end_date"],
		"order_by": "end_date desc",
		"limit": 5,
	},
	"visas": {
		"doctype": "Employee Visa",
		"roles": HR_ROLES,
		"fields": [
			"name",
			"visa_number",
			"visa_type",
			"visa_status",
			"visa_issue_date",
			"travel_before",
			"return_before",
			"visa_duration",
		],
		"order_by": "visa_issue_date desc",
		"limit": 0,
	},
	"dependents": {
		"doctype": "Employee Dependent",
		"roles": HR_MANAGER_ROLES,
		"fields": ["name", "full_name", "relationship", "iqama_expiry_date", "status"],
		"order_by": "iqama_expiry_date asc",
		"limit": 0,
	},
}


@frappe.whitelist()
def get_employee_muqeem(employee: str):
	frappe.has_permission("Employee", "read", employee, throw=True)
	roles = set(frappe.get_roles())
	data = {}
	for key, section in SECTIONS.items():
		if section["roles"] and not roles & section["roles"]:
			continue
		if not frappe.has_permission(section["doctype"], "read"):
			continue
		data[key] = frappe.get_list(
			section["doctype"],
			filters={"employee": employee},
			fields=section["fields"],
			order_by=section["order_by"],
			limit=section["limit"],
		)
	if "visas" in data:
		data["visa_count"] = len(data["visas"])
		data["visas"] = data["visas"][:VISAS_SHOWN]
		data["muqeem"] = frappe.db.get_value(
			"Employee",
			employee,
			["muqeem_balance", "muqeem_violations_count", "muqeem_violations_cost"],
			as_dict=True,
		)
	return data
