import json

import frappe

PAYROLL_ENTRY_COLUMNS = [
	{"fieldname": "name", "label": "ID", "width": 205},
	{"fieldname": "status_field", "label": "Status", "width": 90},
	{"fieldname": "posting_date", "label": "Posting Date", "width": 90},
	{"fieldname": "start_date", "label": "Start Date", "width": 90},
	{"fieldname": "end_date", "label": "End Date", "width": 90},
	{"fieldname": "number_of_employees", "label": "Number Of Employees", "width": 100},
	{"fieldname": "cost_center", "label": "Cost Center", "width": 205},
]


def seed_list_view_settings():
	if frappe.db.exists("List View Settings", "Payroll Entry"):
		return
	doc = frappe.new_doc("List View Settings")
	doc.name = "Payroll Entry"
	doc.fields = json.dumps(PAYROLL_ENTRY_COLUMNS)
	doc.insert(ignore_permissions=True)
