# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe
from frappe.utils import cint

DEFAULT_COMPACT_THRESHOLD_TOKENS = 90000


class AfmcoFlowSession:
	def server_config(self):
		config = super().server_config()
		config["compact_threshold_tokens"] = (
			cint(frappe.conf.get("flow_compact_threshold_tokens")) or DEFAULT_COMPACT_THRESHOLD_TOKENS
		)
		return config
