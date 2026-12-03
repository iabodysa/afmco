# Copyright (c) 2026, AFMCO and contributors

from __future__ import annotations
import frappe
from frappe.model.workflow import get_workflow_name, get_workflow_state_field
from frappe.utils import add_to_date, get_fullname, now_datetime
from afmco.people_and_payroll.api.action_inbox import get_pending_actions
from afmco.people_and_payroll.doctype.action_inbox_settings.action_inbox_settings import SETTINGS, get_int


def _states(row, kind: str) -> list[str]:
	lines = (row.get(f"{kind}_states") or "").splitlines()
	return [state.strip() for state in lines if state.strip()]


def _state_field(doctype: str) -> str:
	workflow = get_workflow_name(doctype)
	return (workflow and get_workflow_state_field(workflow)) or "status"


def _mine_filters(row, kind: str) -> dict:
	filters: dict = {"owner": frappe.session.user, _state_field(row.document_type): ["in", _states(row, kind)]}
	if row.submitted_only:
		filters["docstatus"] = 1
	if kind == "terminal":
		filters["modified"] = [">=", add_to_date(now_datetime(), hours=-get_int("work_center_recent_hours"))]
	return filters


def _mine(row, kind: str) -> list[dict]:
	doctype = row.document_type
	if not frappe.db.exists("DocType", doctype):
		return []
	if not frappe.has_permission(doctype, "read"):
		return []
	state_field = _state_field(doctype)
	try:
		rows = frappe.get_list(
			doctype,
			filters=_mine_filters(row, kind),
			fields=["name", "modified", state_field],
			order_by="modified desc",
			limit_page_length=50,
		)
	except frappe.PermissionError:
		return []
	for r in rows:
		r["doctype"] = doctype
		r["status"] = r.pop(state_field)
	return rows


def _mine_count(row, kind: str) -> int:
	doctype = row.document_type
	if not frappe.db.exists("DocType", doctype):
		return 0
	if not frappe.has_permission(doctype, "read"):
		return 0
	try:
		rows = frappe.get_list(
			doctype,
			filters=_mine_filters(row, kind),
			fields=[{"COUNT": "name", "as": "total"}],
		)
	except frappe.PermissionError:
		return 0
	return rows[0].get("total") or 0 if rows else 0


def _collect(kind: str) -> list[dict]:
	out: list[dict] = []
	for row in frappe.get_cached_doc(SETTINGS).document_types:
		out.extend(_mine(row, kind))
	out.sort(key=lambda r: r.get("modified") or "", reverse=True)
	return out


def _count(kind: str) -> int:
	return sum(_mine_count(row, kind) for row in frappe.get_cached_doc(SETTINGS).document_types)


def _acted_on_filters(since) -> dict:
	return {
		"owner": frappe.session.user,
		"modified_by": ["!=", frappe.session.user],
		"modified": [">=", since],
	}


def _acted_on_by_others(doctype: str, since) -> list[dict]:
	if not frappe.db.exists("DocType", doctype):
		return []
	if not frappe.has_permission(doctype, "read"):
		return []
	fields = ["name", "modified", "modified_by"]
	state_field = _state_field(doctype)
	if frappe.get_meta(doctype).has_field(state_field):
		fields.append(state_field)
	try:
		rows = frappe.get_list(
			doctype,
			filters=_acted_on_filters(since),
			fields=fields,
			order_by="modified desc",
			limit_page_length=20,
		)
	except frappe.PermissionError:
		return []
	for r in rows:
		r["doctype"] = doctype
		if state_field in r:
			r["status"] = r.pop(state_field)
	return rows


def _acted_on_count(doctype: str, since) -> int:
	if not frappe.db.exists("DocType", doctype):
		return 0
	if not frappe.has_permission(doctype, "read"):
		return 0
	try:
		rows = frappe.get_list(
			doctype,
			filters=_acted_on_filters(since),
			fields=[{"COUNT": "name", "as": "total"}],
		)
	except frappe.PermissionError:
		return 0
	return rows[0].get("total") or 0 if rows else 0
