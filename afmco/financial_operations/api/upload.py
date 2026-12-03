# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe
from frappe.handler import upload_file as frappe_upload_file

from afmco.financial_operations.utils.report_export import short_file_name


@frappe.whitelist(allow_guest=True, methods=["POST"])
def upload_file():
	file = frappe.request.files.get("file")
	if file and file.filename:
		file.filename = short_file_name(file.filename)
	return frappe_upload_file()
