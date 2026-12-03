# Copyright (c) 2026, AFMCO and contributors

from __future__ import annotations

import frappe

from afmco.people_and_payroll.doctype.action_inbox_settings.action_inbox_settings import get_int
from afmco.people_and_payroll.utils.action_inbox import (
	_active_states,
	_attach_transitions,
	_pending,
	_workflow_filters,
)


@frappe.whitelist()
def get_pending_actions() -> dict:
	result = _pending(
		get_int("workflow_action_limit"),
		get_int("action_inbox_todo_limit"),
	)
	_attach_transitions(result["workflow_actions"])
	return result


@frappe.whitelist()
def get_pending_action_count(filters=None) -> dict:
	total = 0
	for doctype, states in _active_states().items():
		rows = frappe.get_list(
			"Workflow Action", filters=_workflow_filters(doctype, states), fields=[{"COUNT": "name", "as": "total"}]
		)
		total += (rows[0].get("total") or 0) if rows else 0
	total += frappe.db.count(
		"ToDo", {"status": "Open", "allocated_to": frappe.session.user, "reference_type": ["is", "set"]}
	)
	return {"value": total}
