# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import re

import frappe
from frappe.model import get_permitted_fields
from frappe.model.document import Document
from frappe.utils import add_days, getdate

STATUS_GROUP = {
	"Active": "active",
	"On Leave": "away",
	"Hold": "away",
	"Suspended": "away",
	"Left": "left",
	"Inactive": "inactive",
}
TOP_DEPARTMENTS = 5
LABEL_LIMIT = 24
ARABIC = re.compile("[؀-ۿ]")


class Sponsor(Document):
	pass


def count_by(filters, field):
	rows = frappe.get_list(
		"Employee",
		filters={**filters, field: ["is", "set"]},
		fields=[field, {"COUNT": "*", "as": "n"}],
		group_by=field,
	)
	return [(row[field], row.n) for row in rows]


def department_label(department):
	parts = (frappe.get_cached_value("Department", department, "department_name") or department).split(" - ")
	arabic = [part for part in parts if ARABIC.search(part)]
	other = [part for part in parts if not ARABIC.search(part)]
	label = " - ".join((arabic if frappe.local.lang == "ar" else other) or parts).strip()
	return label if len(label) <= LABEL_LIMIT else label[: LABEL_LIMIT - 1].rstrip() + "…"


def top_departments(rows):
	totals = {}
	for department, n in rows:
		label = department_label(department)
		totals[label] = totals.get(label, 0) + n
	ranked = sorted(totals.items(), key=lambda item: item[1], reverse=True)
	top = [list(item) for item in ranked[:TOP_DEPARTMENTS]]
	rest = sum(n for _, n in ranked[TOP_DEPARTMENTS:])
	if rest:
		top.append([frappe._("Other departments", context="Sponsor"), rest])
	return top


def dashboard_counts(sponsor):
	if "ajeer_from" not in get_permitted_fields("Employee"):
		return {}
	base = {"ajeer_from": sponsor}
	status = {}
	for value, n in count_by(base, "status"):
		if group := STATUS_GROUP.get(value):
			status[group] = status.get(group, 0) + n
	if not status:
		return {}
	data = {"status": status}
	active = {**base, "status": "Active"}
	types = sorted(count_by(active, "employment_type"), key=lambda item: item[1], reverse=True)
	if len(types) > 1:
		data["employment_type"] = [list(item) for item in types]
	today = getdate()
	iqama = {}
	for key, condition in (
		("expired", ["<", today]),
		("due_30d", ["between", [today, add_days(today, 30)]]),
	):
		rows = frappe.get_list(
			"Employee",
			filters=[
				*([field, "=", value] for field, value in active.items()),
				["iqama_expiration_date", "is", "set"],
				["iqama_expiration_date", *condition],
			],
			fields=[{"COUNT": "*", "as": "n"}],
		)
		if rows[0].n:
			iqama[key] = rows[0].n
	if iqama:
		data["iqama"] = iqama
	departments = top_departments(count_by(active, "department"))
	if len(departments) > 1:
		data["department"] = departments
	return data
