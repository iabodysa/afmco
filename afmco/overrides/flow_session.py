# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe
from frappe.utils import cint

from afmco.overrides import flow_reader

DEFAULT_COMPACT_THRESHOLD_TOKENS = 90000


class AfmcoFlowSession:
	def server_config(self):
		config = super().server_config()
		config["compact_threshold_tokens"] = (
			cint(frappe.conf.get("flow_compact_threshold_tokens")) or DEFAULT_COMPACT_THRESHOLD_TOKENS
		)
		return config

	def chat(self, input, *, attachments=None, **kwargs):
		if not attachments or not flow_reader.enabled():
			return super().chat(input, attachments=attachments, **kwargs)
		routed = []
		try:
			flow_reader.route_attachments(self, attachments, routed)
			return super().chat(input, attachments=routed, **kwargs)
		except Exception:
			flow_reader.drop_files([name for name in routed if name not in attachments])
			raise
