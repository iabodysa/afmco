# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import base64
import csv
import io
import re
import zipfile
from collections import Counter
from datetime import datetime

import frappe
from frappe import _
from frappe.core.utils import html2text
from frappe.utils import cstr, flt, get_url, md_to_html

from afmco.people_and_payroll.utils.iban import BANK_CODES, SAUDI_IBAN, mod97_valid, recorded_swift_codes

PAGE = "wps-file"
FILE_FIELDS = (
	"bank_name",
	"bank_account_no",
	"net_pay",
	"remark",
	"employee_name",
	"employee",
	"branch",
	"basic33",
	"housing33",
	"other_allowance33",
	"deduction33",
)
SUBMITTED_FIELDS = (
	"name",
	"employee",
	"employee_name",
	"iban_holder_name",
	"payroll_entry",
	"labor_office_file_number",
	"corporation",
	"bank_name",
	"bank_account_no",
	"basic33",
	"housing33",
	"other_allowance33",
	"deduction33",
	"remark",
	"net_pay",
	"start_date",
	"end_date",
	"company",
	"cost_center",
)
NUMBER_FIELDS = ("net_pay", "rounded_total", "basic33", "housing33", "other_allowance33", "deduction33")
NATIONAL_ID = re.compile(r"^[12][0-9]{9}$")
ARABIC_LETTER = re.compile(r"[\u0600-\u06FF]")
DEFAULT_ADDRESS = "RUH"
BANK_FORMATS = ("NCBK", "SIBC")
DEFAULT_BANK_FORMAT = BANK_FORMATS[0]
SAIB_FORMAT = BANK_FORMATS[1]
FILE_EXTENSIONS = {"CSV": "csv", "Excel": "xlsx"}
BANK_FILE_TYPES = {SAIB_FORMAT: "Excel"}
FILE_CONTENTS = ("both", "cmd", "files")
BAT_NAME = "generate_wps_files.bat"
EMP_HEADERS_NCBK = [
	"Bank",
	"Account Number",
	"Total Salary",
	"Transaction Reference",
	"Employee Name",
	"National ID/Iqama ID",
	"Employee Address",
	"Basic Salary",
	"Housing Allowance",
	"Other Earnings",
	"Deductions",
]
SAIB_HEADERS = [
	"Net Salary",
	"Beneficiary Account",
	"Beneficiary Name ",
	"Beneficiary Address 1",
	"Beneficiary Address 2",
	"Beneficiary Address 3",
	"Beneficiary Bank",
	"Payment Description (Optional)",
	"Basic Salary",
	"Housing Allowance",
	"Other Earnings",
	"Deductions",
	"Beneficiary ID",
]
SAIB_SHEET = "Sheet1"
SAIB_AMOUNT_COLUMNS = (0, 8, 9, 10, 11)
SAIB_TEXT_COLUMNS = (1, 12)
SAIB_CELL_FORMATS = [{"num_format": "General"}, {"num_format": "@"}]
SAIB_DESCRIPTION = "Salary %b %y"
NO_OFFICE_GROUP = "NO_LABOR_OFFICE"
EMPLOYEE_NUMBERS = ("labor_office_file_number", "corporation")
SLIP_BATCH = 1_000
PAYROLL_SETTINGS = "Payroll Settings"
EMAIL_TEMPLATE = "afmco/templates/emails/wps_file_email.html"
EMAIL_LOGO = "/assets/afmco/images/afmco-logo.png"


def check_access():
	if not frappe.get_cached_doc("Page", PAGE).is_permitted():
		raise frappe.PermissionError
	frappe.has_permission("Salary Slip", "report", throw=True)


def get_slips(company, payroll_entry):
	if not payroll_entry:
		frappe.throw(_("Select a Payroll Entry", context="WPS File"))
	filters = {"docstatus": ["!=", 2], "company": company, "payroll_entry": payroll_entry, "payment_hold": 0, "hold": 0}
	slips = frappe.get_list(
		"Salary Slip",
		filters=filters,
		fields=[
			"name",
			"payroll_entry",
			"iban_holder_name",
			"labor_office_file_number",
			"corporation",
			"end_date",
			"rounded_total",
			"cost_center",
			*FILE_FIELDS,
		],
		order_by="name asc",
	)
	cost_centers = dict(
		frappe.get_all(
			"Payroll Entry",
			filters={"name": ["in", list({slip.payroll_entry for slip in slips if slip.payroll_entry})]},
			fields=["name", "cost_center"],
			as_list=True,
		)
	)
	for slip in slips:
		slip.cost_center = slip.cost_center or cost_centers.get(slip.payroll_entry) or ""
		for field in NUMBER_FIELDS:
			slip[field] = flt(slip[field])
	return slips


def issuable_slips(company, payroll_entry):
	slips = get_slips(company, payroll_entry)
	if not slips:
		frappe.throw(_("No salary slips match these filters", context="WPS File"))
	if problems := get_problems(slips):
		frappe.throw(
			_("Resolve the {0} open checks before issuing the file", context="WPS File").format(len(problems))
		)
	return slips


def get_problems(slips):
	per_employee = Counter(slip.employee for slip in slips)
	foreign = recorded_swift_codes(slip.bank_account_no for slip in slips)
	problems = []

	def add(slip, check, message):
		problems.append(
			{
				"check": check,
				"salary_slip": slip.name,
				"employee": slip.employee,
				"employee_name": slip.employee_name,
				"message": message,
			}
		)

	for slip in slips:
		if not cstr(slip.bank_account_no).strip():
			add(slip, "iban", _("IBAN is missing", context="WPS File"))
		elif slip.bank_account_no in foreign:
			add(slip, "iban", _("Account is outside Saudi Arabia", context="WPS File"))
		if not cstr(slip.bank_name).strip():
			add(slip, "bank", _("Bank is missing", context="WPS File"))
		if not NATIONAL_ID.match(cstr(slip.employee)):
			add(slip, "id", _("ID is not a 10-digit national or iqama number", context="WPS File"))
		if slip.net_pay <= 0:
			add(slip, "net_pay", _("Net pay is zero or negative", context="WPS File"))
		if per_employee[slip.employee] > 1:
			add(
				slip,
				"duplicate",
				_("Employee has {0} salary slips in this selection", context="WPS File").format(
					per_employee[slip.employee]
				),
			)
	return problems


def get_warnings(slips):
	foreign = recorded_swift_codes(slip.bank_account_no for slip in slips)
	warnings = []
	for slip in slips:
		iban = cstr(slip.bank_account_no).strip()
		if not iban or iban in foreign:
			continue
		if not SAUDI_IBAN.fullmatch(iban):
			message = _("IBAN is not SA followed by 22 digits", context="WPS File")
		elif not mod97_valid(iban):
			message = _("IBAN check digits are wrong", context="WPS File")
		else:
			continue
		warnings.append(
			{
				"salary_slip": slip.name,
				"employee": slip.employee,
				"employee_name": slip.employee_name,
				"field": _("IBAN", context="WPS File"),
				"value": iban,
				"message": message,
			}
		)
	return warnings


def unified_numbers(corporations):
	names = list({corporation for corporation in corporations if corporation})
	if not names:
		return {}
	return dict(
		frappe.get_all(
			"Corporation", filters={"name": ["in", names]}, fields=["name", "unified_number"], as_list=True
		)
	)


def get_file_groups(slips):
	grouped = group_by_labor_office(slips)
	numbers = unified_numbers(corporation for corporation, office in grouped)
	files = [
		{
			"labor_office_file_number": "" if office == NO_OFFICE_GROUP else office,
			"corporation": corporation,
			"unified_number": numbers.get(corporation) or "",
			"employees_count": len(rows),
			"total_net_pay": flt(sum(row.net_pay for row in rows), 2),
			"rounded_total": flt(sum(row.rounded_total for row in rows), 2),
		}
		for (corporation, office), rows in grouped.items()
	]
	return {
		"files": files,
		"employees_count": sum(file["employees_count"] for file in files),
		"total_net_pay": flt(sum(file["total_net_pay"] for file in files), 2),
		"rounded_total": flt(sum(file["rounded_total"] for file in files), 2),
	}


def build_file(slips, file_format, contents, archive_name):
	if (
		file_format not in BANK_FORMATS
		or contents not in FILE_CONTENTS
		or (file_format in BANK_FILE_TYPES and contents != "files")
	):
		frappe.throw(_("Unknown file format {0}", context="WPS File").format(f"{file_format} {contents}"))
	files, bat_script = bank_files(slips, file_format, "CSV", [])
	if contents == "cmd":
		filename, content = BAT_NAME, bat_script.encode("utf-8")
	else:
		filename, content = zip_files(files, bat_script if contents == "both" else None, archive_name)
	return {"filename": filename, "content": base64.b64encode(content).decode("ascii")}


def fill_empty_office_numbers(slips):
	empty = [
		slip
		for slip in slips
		if flt(slip.get("net_pay")) > 0 and not all(slip.get(field) for field in EMPLOYEE_NUMBERS)
	]
	if not empty:
		return
	employees = {
		employee.name: employee
		for employee in frappe.get_all(
			"Employee",
			filters={"name": ["in", list({slip.get("employee") for slip in empty})]},
			fields=["name", *EMPLOYEE_NUMBERS],
		)
	}
	filled = {}
	for slip in empty:
		employee = employees.get(slip.get("employee")) or {}
		for field in EMPLOYEE_NUMBERS:
			if not slip.get(field) and (value := employee.get(field)):
				slip[field] = value
				filled.setdefault((field, value), []).append(slip.get("name"))
	for (field, value), names in filled.items():
		frappe.db.set_value("Salary Slip", {"name": ["in", names], field: ["is", "not set"]}, field, value)


def bank_files(slips, bank_format, file_type, payroll_entries):
	fill_empty_office_numbers(slips)
	files, bat_blocks = build_bank_files(
		group_by_labor_office(slips), bank_format, BANK_FILE_TYPES.get(bank_format, file_type)
	)
	if not files:
		frappe.throw(_("No salary slips with net pay in this payroll entry", context="WPS File"))
	return files, build_bat_script(bat_blocks, payroll_entries) if bat_blocks else None


def build_payroll_entry_file(payroll_entry, bank_format, file_type):
	if bank_format not in BANK_FORMATS or file_type not in FILE_EXTENSIONS:
		frappe.throw(_("Unknown file format {0}", context="WPS File").format(f"{bank_format} {file_type}"))
	return package_files(
		fetch_submitted_slips(payroll_entry), bank_format, file_type, [payroll_entry], f"WPS_Report_{payroll_entry}"
	)


def package_files(slips, bank_format, file_type, payroll_entries, archive_name):
	files, bat_script = bank_files(slips, bank_format, file_type, payroll_entries)
	if len(files) == 1 and file_type == "CSV":
		content = files[0]["content"]
		return files[0]["filename"], content.encode("utf-8") if isinstance(content, str) else content
	return zip_files(files, bat_script, archive_name)


def zip_files(files, bat_script, archive_name):
	buffer = io.BytesIO()
	with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
		for file in files:
			archive.writestr(file["filename"], file["content"])
		if bat_script:
			archive.writestr(BAT_NAME, bat_script.encode("utf-8"))
	return f"{archive_name}_{datetime.now().strftime('%Y%m%d_%H%M%S')}.zip", buffer.getvalue()


def fetch_submitted_slips(payroll_entry):
	cost_center = frappe.get_doc("Payroll Entry", payroll_entry).get("cost_center", "")
	results = []
	start = 0
	while True:
		batch = frappe.get_all(
			"Salary Slip",
			filters={"payroll_entry": payroll_entry, "docstatus": 1, "payment_hold": 0, "hold": 0},
			fields=list(SUBMITTED_FIELDS),
			order_by="name asc",
			limit_start=start,
			limit_page_length=SLIP_BATCH,
		)
		for slip in batch:
			slip["cost_center"] = slip.get("cost_center") or cost_center
		results.extend(batch)
		if len(batch) < SLIP_BATCH:
			break
		start += SLIP_BATCH
	return results


def email_body(company, payroll_entry, payment_requisition=None):
	groups = get_file_groups(get_slips(company, payroll_entry))
	html = frappe.render_template(
		EMAIL_TEMPLATE,
		{
			"logo": get_url(EMAIL_LOGO),
			"payroll_entry": payroll_entry,
			"payment_requisition": payment_requisition,
			"files": [
				{
					"mol": f"1 - {file['labor_office_file_number']}" if file["labor_office_file_number"] else "N/A",
					"cr": file["unified_number"] or "-",
					"count": file["employees_count"],
					"total": f"{file['total_net_pay']:,.2f}",
					"rounded": f"{file['rounded_total']:,.0f}",
				}
				for file in groups["files"]
			],
			"grand": {
				"files": len(groups["files"]),
				"count": groups["employees_count"],
				"total": f"{groups['total_net_pay']:,.2f}",
				"rounded": f"{groups['rounded_total']:,.0f}",
			},
			"notes": md_to_html(email_setting("wps_email_notes")),
			"closing": md_to_html(email_setting("wps_email_closing")),
		},
	)
	return {"html": html, "text": html2text(html)}


def email_setting(fieldname):
	return frappe.db.get_single_value(PAYROLL_SETTINGS, fieldname) or (
		frappe.get_meta(PAYROLL_SETTINGS).get_field(fieldname).default
	)


def group_by_labor_office(slips):
	grouped = {}
	for slip in slips:
		if not slip.get("net_pay") or slip["net_pay"] <= 0:
			continue
		key = (slip.get("corporation") or "", slip.get("labor_office_file_number") or NO_OFFICE_GROUP)
		grouped.setdefault(key, []).append(slip)
	return grouped


def build_bank_files(grouped, bank_format, file_type):
	files, bat_blocks = [], []
	numbers = unified_numbers(corporation for corporation, office in grouped)
	for (corporation, office), slips in grouped.items():
		slips = [slip for slip in slips if slip.get("net_pay") and slip["net_pay"] > 0]
		if not slips:
			continue
		total_net = flt(sum(slip.get("net_pay", 0) for slip in slips), 2)
		unified_number = numbers.get(corporation) or ""
		filename = bank_file_name(office, unified_number, slips, total_net, file_type)
		headers, rows = bank_rows(slips, bank_format)
		if bank_format == SAIB_FORMAT:
			content = make_saib_xlsx(rows)
		elif file_type == "CSV":
			content = make_csv(headers, rows)
		else:
			content = make_xlsx(headers, rows)
		files.append(
			{
				"filename": filename,
				"content": content,
				"labor_office_file_number": office,
				"employees_count": len(slips),
				"total_net_pay": total_net,
				"corporation": corporation,
				"unified_number": unified_number,
				"rows": rows,
			}
		)
		if bank_format not in BANK_FILE_TYPES:
			bat_blocks.append(bat_block(filename, rows))
	return files, bat_blocks


def bank_file_name(office, unified_number, slips, total_net, file_type):
	extension = FILE_EXTENSIONS[file_type]
	end_date = slips_end_date(slips)
	riyals, halalas = divmod(round(total_net * 100), 100)
	month_abbr = end_date.strftime("%b").upper()
	year_two_digit = end_date.strftime("%y")
	cost_center = majority_cost_center(slips)
	project_name = " - ".join(
		[part.strip() for part in cost_center.split("-") if not ARABIC_LETTER.search(part)][:2]
	)
	return f"{office} {unified_number} {len(slips)} {riyals} {halalas:02d} {project_name} {month_abbr} {year_two_digit}.{extension}"


def slips_end_date(slips):
	end_date = slips[0].get("end_date") if slips else datetime.now()
	if isinstance(end_date, str):
		return datetime.strptime(end_date, "%Y-%m-%d")
	return end_date or datetime.now()


def majority_cost_center(slips):
	counts = Counter(slip.get("cost_center") for slip in slips if slip.get("cost_center"))
	return max(counts, key=counts.get) if counts else ""


def bank_rows(slips, bank_format):
	if bank_format == "NCBK":
		addresses = {
			employee: city.strip()
			for employee, city in frappe.get_all(
				"Employee",
				filters={"name": ["in", list({slip.get("employee") for slip in slips})], "city": ["is", "set"]},
				fields=["name", "city"],
				as_list=True,
			)
			if city.strip() and not ARABIC_LETTER.search(city)
		}
		return EMP_HEADERS_NCBK, [
			[
				slip.get("bank_name", ""),
				slip.get("bank_account_no", ""),
				slip.get("net_pay", ""),
				slip.get("remark", ""),
				slip.get("iban_holder_name") or slip.get("employee_name", ""),
				slip.get("employee", ""),
				addresses.get(slip.get("employee")) or DEFAULT_ADDRESS,
				slip.get("basic33", ""),
				slip.get("housing33", ""),
				slip.get("other_allowance33", ""),
				slip.get("deduction33", ""),
			]
			for slip in slips
		]
	description = slips_end_date(slips).strftime(SAIB_DESCRIPTION)
	rows = []
	for slip in slips:
		iban = cstr(slip.get("bank_account_no")).strip()
		net = int(flt(slip.get("net_pay"), 2))
		basic = int(flt(slip.get("basic33"), 2))
		housing = int(flt(slip.get("housing33"), 2))
		deduction = int(flt(slip.get("deduction33"), 2))
		rows.append(
			[
				net,
				iban,
				" ".join(cstr(slip.get("iban_holder_name") or slip.get("employee_name")).split()) or "-",
				"",
				"",
				"",
				(BANK_CODES.get(iban[4:6], "") if SAUDI_IBAN.fullmatch(iban) else ""),
				description,
				basic,
				housing,
				net - basic - housing + deduction,
				deduction,
				cstr(slip.get("employee")).strip(),
			]
		)
	return SAIB_HEADERS, rows


def make_csv(headers, rows):
	buffer = io.StringIO()
	csv.writer(buffer).writerows([headers, *rows])
	return buffer.getvalue().encode("utf-8-sig")


def make_xlsx(headers, rows):
	from frappe.utils.xlsxutils import make_xlsx as frappe_make_xlsx

	return frappe_make_xlsx([headers, *rows], "WPS").getvalue()


def make_saib_xlsx(rows):
	from frappe.utils.xlsxutils import make_xlsx as frappe_make_xlsx

	cell_styles = {
		(row, column): [style]
		for row in range(1, len(rows) + 1)
		for style, columns in enumerate((SAIB_AMOUNT_COLUMNS, SAIB_TEXT_COLUMNS))
		for column in columns
	}
	return frappe_make_xlsx(
		[SAIB_HEADERS, *rows], SAIB_SHEET, styles={"styles": SAIB_CELL_FORMATS, "cell_styles": cell_styles}
	).getvalue()


def bat_block(filename, rows):
	commands = [
		f'echo Creating file: "%dir_name%\\{filename}"',
		f'echo {",".join(EMP_HEADERS_NCBK)} > "%dir_name%\\{filename}"',
	]
	for row in rows:
		line = ",".join(f'"{value}"' for value in row)
		commands.append(f'echo {line} >> "%dir_name%\\{filename}"')
	return "\n".join(commands)


def build_bat_script(blocks, payroll_entries):
	lines = [
		"@echo off",
		"setlocal enabledelayedexpansion",
		"",
		'set "dir_name=%~dp0\\%DATE:~0,4%%DATE:~5,2%%DATE:~8,2%_%TIME:~0,2%%TIME:~3,2%%TIME:~6,2%"',
		'if not exist "%dir_name%" mkdir "%dir_name%"',
		"",
		*blocks,
		"",
		":: Copy generated files to each Payroll Entry folder",
	]
	for payroll_entry in payroll_entries:
		lines.append(f'if not exist "%~dp0\\{payroll_entry}" mkdir "%~dp0\\{payroll_entry}"')
		lines.append(f'xcopy "%dir_name%\\*" "%~dp0\\{payroll_entry}\\" /Y >nul')
	lines.extend(["", "echo Done!", "pause"])
	return "\r\n".join(lines)
