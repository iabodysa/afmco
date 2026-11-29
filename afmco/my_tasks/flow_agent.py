# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe

REPLY_RULES_SKILL = "Reply rules"


class AfmcoFlowAgent:
	def render_instructions(self):
		instructions = super().render_instructions()
		rules = frappe.get_cached_value(
			"Flow Skill", REPLY_RULES_SKILL, ("enabled", "instructions"), as_dict=True
		)
		if not rules or not rules.enabled or not (rules.instructions or "").strip():
			return instructions
		return f"{instructions}\n\n{rules.instructions.strip()}"
