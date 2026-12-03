# Copyright (c) 2026, AFMCO and contributors

from __future__ import annotations

import frappe
from frappe.utils import add_to_date, get_fullname, now_datetime

from afmco.people_and_payroll.api.action_inbox import get_pending_actions
from afmco.people_and_payroll.doctype.action_inbox_settings.action_inbox_settings import SETTINGS, get_int
from afmco.people_and_payroll.utils.my_work_center import (
	_acted_on_by_others,
	_acted_on_count,
	_collect,
	_count,
)


@frappe.whitelist()
def get_my_work() -> dict:
	awaiting_action = get_pending_actions()

	my_notifications = frappe.get_list(
		"Notification Log",
		filters={"for_user": frappe.session.user},
		fields=["name", "subject", "type", "document_type", "document_name", "read", "creation"],
		order_by="read asc, creation desc",
		limit_page_length=50,
	)

	my_open_submitted = _collect("active")
	my_recent_closed = _collect("terminal")
	acted_on_my_documents = get_activity_on_my_documents()["documents"]

	workflow_actions = awaiting_action.get("workflow_actions", [])
	todos = awaiting_action.get("todos", [])
	summary = {
		"needs_action": len(workflow_actions) + len(todos),
		"assigned": len(todos),
		"acted_on_my_documents": len(acted_on_my_documents),
		"notifications": len([n for n in my_notifications if not n.get("read")]),
	}

	return {
		"awaiting_action": awaiting_action,
		"my_open_submitted": my_open_submitted,
		"my_recent_closed": my_recent_closed,
		"acted_on_my_documents": acted_on_my_documents,
		"my_notifications": my_notifications,
		"summary": summary,
	}


@frappe.whitelist()
def get_activity_on_my_documents() -> dict:
	hours = get_int("work_center_activity_hours")
	since = add_to_date(now_datetime(), hours=-hours)
	rows: list[dict] = []
	for row in frappe.get_cached_doc(SETTINGS).document_types:
		rows.extend(_acted_on_by_others(row.document_type, since))

	rows.sort(key=lambda r: r.get("modified") or "", reverse=True)
	rows = rows[:20]

	actors: dict[str, str] = {}
	for r in rows:
		actor = r.get("modified_by")
		if actor and actor not in actors:
			actors[actor] = get_fullname(actor)
		r["actor"] = actors.get(actor) or actor

	return {"documents": rows, "hours": hours}


@frappe.whitelist()
def get_activity_on_my_documents_count(filters=None) -> dict:
	since = add_to_date(now_datetime(), hours=-get_int("work_center_activity_hours"))
	return {
		"value": sum(
			_acted_on_count(row.document_type, since)
			for row in frappe.get_cached_doc(SETTINGS).document_types
		)
	}


@frappe.whitelist()
def get_submitted_by_me_count(filters=None) -> dict:
	return {"value": _count("active")}
