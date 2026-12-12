# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

from collections import Counter, defaultdict

import frappe
from frappe import _

from afmco.overrides.employee import LEAVE_STATUSES
from afmco.people_and_payroll.utils.establishment import is_number, is_unified_number

CORPORATION_FIELDS = ["name", "cr", "establishment_number", "gosi", "parent_company", "is_group", "disabled"]


def execute(filters=None):
	checks = get_checks()
	corporations = frappe.get_list("Corporation", fields=CORPORATION_FIELDS, limit_page_length=0)
	employees = frappe.get_list(
		"Employee",
		filters={"status": ("in", LEAVE_STATUSES)},
		fields=["name", "corporation", "labor_office_file_number"],
		limit_page_length=0,
	)
	findings = [("Corporation", *row) for row in corporation_findings(corporations, employees)]
	findings += [("Employee", *row) for row in employee_findings(corporations, employees)]
	order = list(checks)
	findings.sort(key=lambda row: (order.index(row[2]), row[1]))
	data = [
		{
			"level": level,
			"record": record,
			"check": f"{code} {checks[code][0]}",
			"value": "" if value is None else str(value),
			"suggestion": suggestion or checks[code][1],
		}
		for level, record, code, value, suggestion in findings
	]
	counts = Counter(row[2] for row in findings)
	summary = [
		{
			"value": counts[code],
			"label": f"{code} {label}",
			"datatype": "Int",
			"indicator": "Red" if counts[code] else "Green",
		}
		for code, (label, _suggestion) in checks.items()
	]
	return get_columns(), data, None, None, summary


def get_columns():
	return [
		{"fieldname": "level", "label": _("Level"), "fieldtype": "Link", "options": "DocType", "width": 120},
		{"fieldname": "record", "label": _("Record"), "fieldtype": "Dynamic Link", "options": "level", "width": 160},
		{"fieldname": "check", "label": _("Finding"), "fieldtype": "Data", "width": 360},
		{"fieldname": "value", "label": _("Value"), "fieldtype": "Data", "width": 140},
		{"fieldname": "suggestion", "label": _("Suggestion"), "fieldtype": "Data", "width": 380},
	]


def get_checks():
	return {
		"K1": (
			_("Corporation ID is not a unified number"),
			_("Move the employees to the unified number record, then disable this record."),
		),
		"K2": (
			_("Commercial registration number is empty, equals the ID, or is not 10 digits"),
			_("Enter the 10-digit commercial registration number."),
		),
		"K3": (
			_("Establishment number is empty or is not 6 to 7 digits"),
			_("Enter the establishment number of 6 to 7 digits."),
		),
		"K4": (
			_("Establishment number is held by more than one enabled corporation"),
			_("Keep one enabled record per establishment number and disable the rest."),
		),
		"K5": (
			_("Main establishment with active employees has no GOSI subscription number"),
			_("Enter the GOSI subscription number."),
		),
		"K6": (
			_("GOSI subscription number is held by more than one enabled corporation"),
			_("Keep one enabled record per GOSI subscription number and disable the rest."),
		),
		"K7": (
			_("Main establishment and branch structure is not valid"),
			_("Save the record once to mark it as a main establishment."),
		),
		"K8": (
			_("Disabled corporation has active employees"),
			_("Move the active employees to an enabled main establishment."),
		),
		"K9": (
			_("One enabled unified number record shares the establishment number"),
			_("Move the employees to the record in the value column, then disable this record."),
		),
		"E1": (
			_("Active employee has no corporation"),
			_("Select the main establishment of the employee."),
		),
		"E2": (
			_("Employee corporation is a branch or is disabled"),
			_("Select the enabled main establishment of the employee."),
		),
		"E3": (
			_("Employee corporation is not a unified number record"),
			_("Select the unified number record of the establishment."),
		),
		"E4": (
			_("Labor office file number is empty or is not 6 to 7 digits"),
			_("Update the labor office file number from GOSI."),
		),
		"E5": (
			_("Labor office file number matches no establishment number of the main establishment or its branches"),
			_("Update the labor office file number from GOSI."),
		),
	}


def corporation_findings(corporations, employees):
	by_name = {row.name: row for row in corporations}
	enabled = [row for row in corporations if not row.disabled]
	active = Counter(row.corporation for row in employees if row.corporation)
	held = {field: Counter(row[field] for row in enabled if row[field]) for field in ("establishment_number", "gosi")}
	unified = defaultdict(list)
	for row in enabled:
		if is_unified_number(row.name) and row.establishment_number:
			unified[row.establishment_number].append(row.name)

	for row in corporations:
		if row.disabled:
			if active[row.name]:
				yield row.name, "K8", active[row.name], None
			continue
		if not is_unified_number(row.name):
			yield row.name, "K1", row.name, None
			matches = unified.get(row.establishment_number) or []
			if len(matches) == 1:
				yield row.name, "K9", matches[0], None
		if not is_number(row.cr, 10, 10) or row.cr == row.name:
			yield row.name, "K2", row.cr, None
		if not is_number(row.establishment_number, 6, 7):
			yield row.name, "K3", row.establishment_number, None
		if row.establishment_number and held["establishment_number"][row.establishment_number] > 1:
			yield row.name, "K4", row.establishment_number, None
		if not row.parent_company and active[row.name] and not row.gosi:
			yield row.name, "K5", active[row.name], None
		if row.gosi and held["gosi"][row.gosi] > 1:
			yield row.name, "K6", row.gosi, None
		parent = by_name.get(row.parent_company)
		if not row.parent_company and not row.is_group:
			yield row.name, "K7", None, None
		elif parent and parent.parent_company:
			yield row.name, "K7", parent.name, _("Link the branch to the main establishment {0}.").format(parent.parent_company)
		elif parent and parent.disabled:
			yield row.name, "K7", parent.name, _("Enable the main establishment or link the branch to an enabled main establishment.")


def employee_findings(corporations, employees):
	by_name = {row.name: row for row in corporations}
	family = defaultdict(set)
	for row in corporations:
		if row.establishment_number:
			family[row.parent_company or row.name].add(row.establishment_number)

	for row in employees:
		corporation = by_name.get(row.corporation)
		if not row.corporation:
			yield row.name, "E1", None, None
		elif corporation and (corporation.parent_company or corporation.disabled):
			yield row.name, "E2", row.corporation, None
		if corporation and not is_unified_number(corporation.name):
			yield row.name, "E3", row.corporation, None
		office = row.labor_office_file_number
		if not is_number(office, 6, 7):
			yield row.name, "E4", office, None
		elif corporation and office not in family[corporation.parent_company or corporation.name]:
			yield row.name, "E5", office, None
