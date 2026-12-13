app_name = "afmco"
app_title = "AFMCO"
app_publisher = "AFMCO"
app_description = "Customization for AFMCO"
app_icon = "octicon octicon-file-directory"
app_color = "grey"
app_email = "afm@afmcoltd.com"
app_license = "MIT"
required_apps = ["erpnext", "hrms", "lending"]

add_to_apps_screen = [
	{
		"name": app_name,
		"logo": "/assets/afmco/images/afmco-app-icon.svg",
		"title": app_title,
		"route": "/desk/people-and-payroll",
	}
]

before_request = [
	"afmco.utils.desk_host.redirect_desk_to_app_host",
]

page_renderer = [
	"afmco.overrides.doctype_case_page.DocTypeCaseNotFoundPage",
]

app_include_css = [
	"afmco_form_grid.bundle.css",
	"afmco_theme.bundle.css",
	"desk_home.bundle.css",
]

app_include_js = [
	"accounts_bot_choice.bundle.js",
	"list_column_width.bundle.js",
	"afmco_theme.bundle.js",
	"desk_home.bundle.js",
]

web_include_css = "afmco_login.bundle.css"

website_redirects = [
	{
		"source": r"/job_application(/.*)?",
		"target": "/careers",
		"redirect_http_status": 302,
		"forward_query_parameters": True,
	},
	{"source": r"/job(/.*)?", "target": "/careers", "redirect_http_status": 302},
	{
		"source": r"/jobs/(.+)",
		"target": r"/careers?job_route=jobs/\1",
		"redirect_http_status": 302,
	},
	{"source": r"/jobs", "target": "/careers", "redirect_http_status": 302},
	{"source": r"/iban-update(/.*)?", "target": "/iban", "redirect_http_status": 302},
]

doctype_js = {
	"Additional Salary": "public/js/hrms/additional_salary.js",
	"Employee": "public/js/erpnext/employee.js",
	"Employee Checkin": "public/js/hrms/employee_checkin.js",
	"Journal Entry": "public/js/erpnext/journal_entry.js",
	"Leave Application": "public/js/hrms/leave_application.js",
	"Loan": "public/js/lending/loan.js",
	"Loan Application": "public/js/lending/loan_application.js",
	"Loan Demand": "public/js/lending/loan_demand.js",
	"Loan Disbursement": "public/js/lending/loan_disbursement.js",
	"Loan Repayment": "public/js/lending/loan_repayment.js",
	"Loan Restructure": "public/js/lending/loan_restructure.js",
	"Payroll Entry": "public/js/hrms/payroll_entry.js",
	"Sales Invoice": "public/js/erpnext/sales_invoice_form.js",
}
doctype_list_js = {
	"Employee": "public/js/erpnext/employee_list.js",
	"Salary Component": "public/js/hrms/salary_component_list.js",
	"Salary Slip": "public/js/hrms/salary_slip_list.js",
	"Salary Structure": "public/js/hrms/salary_structure_list.js",
}

after_install = "afmco.install.after_install"
after_migrate = "afmco.people_and_payroll.utils.list_view_settings.seed_list_view_settings"
after_app_uninstall = "afmco.overrides.flow_agent.bind_writer"

flow_agents = ["afmco.overrides.flow_agent.flow_agents"]

permission_query_conditions = {
	"Payment Requisition": "afmco.financial_operations.doctype.payment_requisition.payment_requisition.get_permission_query_conditions",
	"Workflow Action": "afmco.my_tasks.utils.workflow_action.get_permission_query_conditions",
}

has_permission = {
	"File": "afmco.financial_operations.utils.journal_entry_dossier.file_permission",
}

override_doctype_dashboards = {
	"Loan": "afmco.overrides.loan_dashboard.hide_connections",
	"Loan Application": "afmco.overrides.loan_dashboard.hide_connections",
	"Loan Demand": "afmco.overrides.loan_dashboard.hide_connections",
	"Loan Disbursement": "afmco.overrides.loan_dashboard.hide_connections",
	"Loan Product": "afmco.overrides.loan_dashboard.hide_connections",
	"Loan Repayment Schedule": "afmco.overrides.loan_dashboard.hide_connections",
	"Loan Restructure": "afmco.overrides.loan_dashboard.hide_connections",
}

extend_doctype_class = {
	"Additional Salary": "afmco.overrides.employee.AfmcoHoldGuard",
	"Comment": "afmco.overrides.comment.AfmcoComment",
	"Data Import": "afmco.overrides.data_import.AfmcoDataImport",
	"Employee": "afmco.overrides.employee.AfmcoEmployee",
	"Employee Advance": "afmco.overrides.employee.AfmcoHoldGuard",
	"Employee Incentive": "afmco.overrides.employee.AfmcoHoldGuard",
	"Expense Claim": "afmco.overrides.employee.AfmcoHoldGuard",
	"File": "afmco.overrides.file.AfmcoFile",
	"Flow Agent": "afmco.overrides.flow_agent.AfmcoFlowAgent",
	"Flow Model": "afmco.overrides.flow_agent.AfmcoFlowModel",
	"Flow Session": "afmco.overrides.flow_session.AfmcoFlowSession",
	"Flow Skill": "afmco.overrides.flow_agent.AfmcoFlowSkill",
	"Journal Entry": "afmco.overrides.journal_entry.AfmcoJournalEntry",
	"Leave Application": "afmco.overrides.leave_application.AfmcoLeaveApplication",
	"Leave Encashment": "afmco.overrides.employee.AfmcoHoldGuard",
	"Loan": "afmco.overrides.loan.AfmcoLoan",
	"Loan Disbursement": "afmco.overrides.employee.AfmcoHoldGuard",
	"Loan Repayment Schedule": "afmco.overrides.loan_repayment_schedule.AfmcoLoanRepaymentSchedule",
	"Payroll Entry": "afmco.overrides.payroll_entry.AfmcoPayrollEntry",
	"Prepared Report": "afmco.overrides.general_ledger_filter.AfmcoPreparedReport",
	"Report": "afmco.overrides.general_ledger_filter.AfmcoReport",
	"Retention Bonus": "afmco.overrides.employee.AfmcoHoldGuard",
	"Salary Slip": "afmco.overrides.salary_slip.AfmcoSalarySlip",
	"Salary Structure Assignment": "afmco.overrides.salary_structure_assignment.AfmcoSalaryStructureAssignment",
	"Sales Invoice": "afmco.overrides.sales_invoice.AfmcoSalesInvoice",
	"Shift Type": "afmco.overrides.shift_type.AfmcoShiftType",
}

scheduler_events = {
	"cron": {
		"0 7 1-15 1,2 *": [
			"afmco.overrides.leave_application.cut_unpaid_days",
		],
		"0 2 1 1 *": [
			"afmco.people_and_payroll.utils.leave_policy_renewal.renew_on_schedule",
		],
	},
	"daily": [
		"afmco.people_and_payroll.doctype.iqama_renewal_tracking.iqama_renewal_tracking.reschedule_due_trackings",
		"afmco.people_and_payroll.doctype.end_of_service_settlement.end_of_service_settlement.update_employee_status_for_settlements",
		"afmco.people_and_payroll.doctype.iqama_renewal_fee_tracking.iqama_renewal_fee_tracking.check_iqama_renewal_fee",
		"afmco.people_and_payroll.doctype.iqama_renewal_tracking.iqama_renewal_tracking.check_iqama_renewal",
		"afmco.overrides.leave_application.set_employees_on_leave",
	],
	"hourly": [
		"afmco.people_and_payroll.utils.iqama.check_iqama_expiration",
	],
	"weekly": [
		"afmco.people_and_payroll.doctype.end_of_service_settlement.end_of_service_settlement.mark_paid_settlements",
	],
	"monthly": [
		"afmco.people_and_payroll.utils.payroll.deactivate_employees_without_salary_slip",
	],
}

after_request = ["afmco.utils.seo.add_robots_header"]

pdf_body_html = "afmco.overrides.draft_watermark.pdf_body_html"

jinja = {
	"methods": [
		"afmco.financial_operations.utils.asset_label.asset_qr_data_uri",
		"afmco.financial_operations.utils.saudi_riyal.saudi_riyal_font_face",
		"afmco.financial_operations.utils.saudi_riyal.currency_mark",
		"afmco.financial_operations.utils.saudi_riyal.riyal_words",
		"afmco.financial_operations.utils.saudi_riyal.arabic_money_words",
		"afmco.financial_operations.utils.saudi_riyal.arabic_in_words",
		"afmco.financial_operations.utils.journal_entry_print.journal_entry_trail",
		"afmco.financial_operations.utils.journal_entry_print.money_words",
	],
}

override_whitelisted_methods = {
	"frappe.flow.api.attach_file": "afmco.overrides.api.flow_attachment.attach_file",
	"upload_file": "afmco.financial_operations.api.upload.upload_file",
	"frappe.handler.upload_file": "afmco.financial_operations.api.upload.upload_file",
	"toggle_archive_view": "afmco.financial_operations.api.expense_request.toggle_archive_view",
	"frappe.desk.reportview.export_query": "afmco.people_and_payroll.api.report_view.export_query",
	"frappe.desk.query_report.get_script": "afmco.people_and_payroll.api.query_report.get_script",
	"hrms.overrides.employee_overview.get_employee_overview": "afmco.people_and_payroll.api.employee_overview.get_employee_overview",
	"hrms.overrides.employee_overview.get_employee_transactions": "afmco.people_and_payroll.api.employee_overview.get_employee_transactions",
	"hrms.hr.page.employee_profile.employee_profile.get_profile": "afmco.people_and_payroll.api.employee_profile.get_profile",
	"hrms.hr.page.employee_profile.employee_profile.get_bank_number": "afmco.people_and_payroll.api.employee_profile.get_bank_number",
	"hrms.hr.page.employee_profile.employee_profile.save_details": "afmco.people_and_payroll.api.employee_profile.save_details",
	"hrms.hr.page.employee_profile.employee_profile.request_bank_details_change": "afmco.people_and_payroll.api.employee_profile.request_bank_details_change",
	"hrms.hr.page.employee_profile.employee_profile.request_asset": "afmco.people_and_payroll.api.employee_profile.request_asset",
	"hrms.hr.page.employee_profile.employee_profile.withdraw_request": "afmco.people_and_payroll.api.employee_profile.withdraw_request",
	"hrms.hr.page.employee_profile.employee_profile.review_request": "afmco.people_and_payroll.api.employee_profile.review_request",
	"hrms.hr.page.employee_profile.employee_profile.upload_document": "afmco.people_and_payroll.api.employee_profile.upload_document",
	"hrms.hr.page.employee_profile.employee_profile.review_document": "afmco.people_and_payroll.api.employee_profile.review_document",
	"hrms.hr.page.employee_profile.employee_profile.request_document": "afmco.people_and_payroll.api.employee_profile.request_document",
	"hrms.hr.page.employee_profile.employee_profile.remove_document": "afmco.people_and_payroll.api.employee_profile.remove_document",
}

regional_overrides = {
	"Saudi Arabia": {
		"erpnext.controllers.taxes_and_totals.update_itemised_tax_data": "afmco.financial_operations.utils.itemised_tax.update_itemised_tax_data",
	},
}
