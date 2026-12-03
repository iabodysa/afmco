# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.flow.assistant.assistant import ASSISTANT_AGENT_NAME

REPLY_RULES_SKILL = "Reply rules"
SYSTEM_PROMPT_SKILL = "System prompt"


def enabled_skill_text(name):
	skill = frappe.get_cached_value("Flow Skill", name, ("enabled", "instructions"), as_dict=True)
	if not skill or not skill.enabled:
		return ""
	return (skill.instructions or "").strip()


def render_with(agent, text):
	own = agent.instructions
	agent.instructions = text
	try:
		return super(AfmcoFlowAgent, agent).render_instructions()
	finally:
		agent.instructions = own


class AfmcoFlowAgent:
	def render_instructions(self):
		prompt = enabled_skill_text(SYSTEM_PROMPT_SKILL) if self.name == ASSISTANT_AGENT_NAME else ""
		if prompt:
			return render_with(self, prompt)
		instructions = super().render_instructions()
		rules = enabled_skill_text(REPLY_RULES_SKILL)
		return f"{instructions}\n\n{rules}" if rules else instructions


class AfmcoFlowSkill:
	def validate(self):
		super().validate()
		if self.name != SYSTEM_PROMPT_SKILL or not frappe.db.exists("Flow Agent", ASSISTANT_AGENT_NAME):
			return
		try:
			render_with(frappe.get_cached_doc("Flow Agent", ASSISTANT_AGENT_NAME), self.instructions or "")
		except frappe.ValidationError as e:
			frappe.clear_last_message()
			frappe.throw(_("System prompt does not render: {0}").format(e))
