# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe
from frappe.flow.api.api import attach_file as flow_attach_file

from afmco.overrides import flow_reader


@frappe.whitelist(methods=["POST"])
def attach_file(file: str, model: str | None = None) -> dict:
	if not flow_reader.enabled() or not isinstance(file, str) or not file.strip():
		return flow_attach_file(file, model)
	frappe.has_permission("Flow Session", "create", throw=True)
	file_doc = flow_reader.own_file(file.strip())
	if not flow_reader.is_pdf(file_doc):
		return flow_attach_file(file, model)
	staged, reply = flow_reader.stage_text_layer(file_doc, model)
	if not staged and not reply.get("ok"):
		return flow_attach_file(file, model)
	return flow_reader.chip(file_doc)
