from . import __version__ as app_version  # noqa: F401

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
	"afmco.desk_host.redirect_desk_to_app_host",
]

page_renderer = [
	"afmco.doctype_case_page.DocTypeCaseNotFoundPage",
]

# Includes in <head>
# ------------------

# include js, css files in header of desk.html
app_include_css = "afmco_form_grid.bundle.css"

app_include_js = ["accounts_bot_choice.bundle.js", "list_column_width.bundle.js"]

# include js, css files in header of web template
web_include_css = "/assets/afmco/css/login.css"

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
# web_include_js = "/assets/afmco/js/afmco.js"

# include custom scss in every website theme (without file extension ".scss")
# website_theme_scss = "afmco/public/scss/website"

# include js, css files in header of web form
# webform_include_js = {"doctype": "public/js/doctype.js"}
# webform_include_css = {"doctype": "public/css/doctype.css"}

# include js in page
# page_js = {"page" : "public/js/file.js"}

# include js in doctype views
doctype_js = {
	"Additional Salary": "public/js/additional_salary.js",
	"Employee": "public/js/employee.js",
	"Employee Checkin": "public/js/employee_checkin.js",
	"Journal Entry": "public/js/journal_entry.js",
	"Leave Application": "public/js/leave_application.js",
	"Loan Application": "public/js/loan_application.js",
	"Loan Restructure": "public/js/loan_restructure.js",
	"Payroll Entry": "public/js/payroll_entry.js",
	"Sales Invoice": "public/js/sales_invoice_form.js",
}
doctype_list_js = {
	"Employee": "public/js/employee_list.js",
	"Salary Slip": "public/js/salary_slip_list.js",
}
# doctype_tree_js = {"doctype" : "public/js/doctype_tree.js"}
# doctype_calendar_js = {"doctype" : "public/js/doctype_calendar.js"}

# Home Pages
# ----------

# application home page (will override Website Settings)
# home_page = "login"

# website user home page (by Role)
# role_home_page = {
#	"Role": "home_page"
# }

# Generators
# ----------

# automatically create page for each record of this doctype
# website_generators = ["Web Page"]

# Installation
# ------------

# before_install = "afmco.install.before_install"
after_install = "afmco.install.after_install"
after_migrate = [
	"afmco.financial_operations.zatca_workspace.remove_premium_promotion",
	"afmco.vendor_desk_style.fill_empty_vendor_desk_style",
	"afmco.vendor_data_lock.lock_vendor_data_paths",
]

# Uninstallation
# ------------

# before_uninstall = "afmco.uninstall.before_uninstall"
# after_uninstall = "afmco.uninstall.after_uninstall"

# Desk Notifications
# ------------------
# See frappe.core.notifications.get_notification_config

# notification_config = "afmco.notifications.get_notification_config"

# Permissions
# -----------
# Permissions evaluated in scripted ways

permission_query_conditions = {
	"Payment Requisition": "afmco.financial_operations.doctype.payment_requisition.payment_requisition.get_permission_query_conditions",
	"Workflow Action": "afmco.my_tasks.workflow_action.get_permission_query_conditions",
}

has_permission = {
	"File": "afmco.financial_operations.journal_entry_dossier.file_permission",
}

# DocType Class
# ---------------
# Override standard doctype classes

# override_doctype_class = {
#	"ToDo": "custom_app.overrides.CustomToDo"
# }

extend_doctype_class = {
	"Additional Salary": "afmco.people_and_payroll.employee.AfmcoHoldGuard",
	"Comment": "afmco.financial_operations.comment.AfmcoComment",
	"Employee": "afmco.people_and_payroll.employee.AfmcoEmployee",
	"Employee Advance": "afmco.people_and_payroll.employee.AfmcoHoldGuard",
	"Employee Incentive": "afmco.people_and_payroll.employee.AfmcoHoldGuard",
	"Expense Claim": "afmco.people_and_payroll.employee.AfmcoHoldGuard",
	"File": "afmco.financial_operations.file.AfmcoFile",
	"Flow Agent": "afmco.my_tasks.flow_agent.AfmcoFlowAgent",
	"Flow Session": "afmco.my_tasks.flow_session.AfmcoFlowSession",
	"Flow Skill": "afmco.my_tasks.flow_agent.AfmcoFlowSkill",
	"Journal Entry": "afmco.financial_operations.journal_entry.AfmcoJournalEntry",
	"Leave Application": "afmco.people_and_payroll.leave_application.AfmcoLeaveApplication",
	"Leave Encashment": "afmco.people_and_payroll.employee.AfmcoHoldGuard",
	"Loan": "afmco.people_and_payroll.loan.AfmcoLoan",
	"Loan Disbursement": "afmco.people_and_payroll.employee.AfmcoHoldGuard",
	"Payroll Entry": "afmco.people_and_payroll.payroll_entry.AfmcoPayrollEntry",
	"Prepared Report": "afmco.financial_operations.general_ledger_filter.AfmcoPreparedReport",
	"Report": "afmco.financial_operations.general_ledger_filter.AfmcoReport",
	"Retention Bonus": "afmco.people_and_payroll.employee.AfmcoHoldGuard",
	"Salary Slip": "afmco.people_and_payroll.salary_slip.AfmcoSalarySlip",
	"Salary Structure Assignment": "afmco.people_and_payroll.salary_structure_assignment.AfmcoSalaryStructureAssignment",
	"Sales Invoice": "afmco.financial_operations.sales_invoice.AfmcoSalesInvoice",
	"Shift Type": "afmco.people_and_payroll.shift_type.AfmcoShiftType",
}

# Scheduled Tasks
# ---------------

# Each entry replaces a database-owned Server Script of the same cadence. The frequency is the one
# the production record carried, never a fresh choice.
scheduler_events = {
	"cron": {
		"* * * * *": [
			"afmco.financial_operations.accounts_bot_choice.republish_open_choices",
		],
		"0 7 1-15 1,2 *": [
			"afmco.people_and_payroll.leave_application.cut_unpaid_days",
		],
	},
	"daily": [
		"afmco.people_and_payroll.doctype.iqama_renewal_tracking.iqama_renewal_tracking.reschedule_due_trackings",
		"afmco.people_and_payroll.doctype.end_of_service_settlement.end_of_service_settlement.update_employee_status_for_settlements",
		"afmco.people_and_payroll.doctype.iqama_renewal_fee_tracking.iqama_renewal_fee_tracking.check_iqama_renewal_fee",
		"afmco.people_and_payroll.doctype.iqama_renewal_tracking.iqama_renewal_tracking.check_iqama_renewal",
		"afmco.people_and_payroll.leave_application.set_employees_on_leave",
	],
	"hourly": [
		"afmco.people_and_payroll.iqama.check_iqama_expiration",
	],
	"weekly": [
		"afmco.people_and_payroll.doctype.end_of_service_settlement.end_of_service_settlement.mark_paid_settlements",
	],
	"monthly": [
		"afmco.people_and_payroll.payroll.deactivate_employees_without_salary_slip",
	],
	"yearly": [
		"afmco.people_and_payroll.leave_policy_renewal.renew_on_schedule",
	],
}

# Overriding Methods
# ------------------------------
#
after_request = ["afmco.seo.add_robots_header"]

pdf_body_html = "afmco.draft_watermark.pdf_body_html"

doc_events = {
	"File": {
		"before_insert": "afmco.financial_operations.report_export.shorten_file_name",
	},
}

jinja = {
	"methods": [
		"afmco.financial_operations.asset_label.asset_qr_data_uri",
		"afmco.financial_operations.saudi_riyal.saudi_riyal_font_face",
		"afmco.financial_operations.saudi_riyal.currency_mark",
		"afmco.financial_operations.saudi_riyal.riyal_words",
		"afmco.financial_operations.journal_entry_print.journal_entry_trail",
		"afmco.financial_operations.journal_entry_print.money_words",
	],
}

override_whitelisted_methods = {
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
		"erpnext.controllers.taxes_and_totals.update_itemised_tax_data": "afmco.financial_operations.itemised_tax.update_itemised_tax_data",
	},
}
#
# each overriding function accepts a `data` argument;
# generated from the base implementation of the doctype dashboard,
# along with any modifications made in other Frappe apps
# override_doctype_dashboards = {
#	"Task": "afmco.task.get_dashboard_data"
# }

# exempt linked doctypes from being automatically cancelled
#
# auto_cancel_exempted_doctypes = ["Auto Repeat"]


# User Data Protection
# --------------------

user_data_fields = [
	{
		"doctype": "{doctype_1}",
		"filter_by": "{filter_by}",
		"redact_fields": ["{field_1}", "{field_2}"],
		"partial": 1,
	},
	{
		"doctype": "{doctype_2}",
		"filter_by": "{filter_by}",
		"partial": 1,
	},
	{
		"doctype": "{doctype_3}",
		"strict": False,
	},
	{
		"doctype": "{doctype_4}"
	}
]

# Authentication and authorization
# --------------------------------

# auth_hooks = [
#	"afmco.auth.validate"
# ]

