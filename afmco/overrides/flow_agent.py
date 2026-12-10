# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.flow.assistant.assistant import ASSISTANT_AGENT_NAME
from frappe.flow.lib.agent import Agent
from frappe.flow.tools.builtins import create, delete, describe, find_doctypes, read_records, run_action, update

REPLY_RULES_SKILL = "Reply rules"
SYSTEM_PROMPT_SKILL = "System prompt"
WRITER = "Writer"
WRITER_AGENT_NAME = f"afmco/{WRITER}"
WRITER_ROLE = "System Manager"
WRITER_INSTRUCTIONS = (
	"You carry out one write the Assistant hands you: create, update, submit, cancel or delete a record. "
	"The brief holds the doctype, the record name, every field value and the user's own words. "
	"Run exactly that write with your tools and never ask a question back. "
	"When a value the write needs is missing or a record does not resolve, write nothing and return what is missing. "
	"Return the record name with its desk link, or the refusal text word for word."
)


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
	def validate(self):
		if self.name == WRITER_AGENT_NAME and not self.roles:
			self.append("roles", {"role": WRITER_ROLE})
		super().validate()

	def on_update(self):
		super().on_update()
		if self.name == WRITER_AGENT_NAME:
			bind_writer()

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


class AfmcoFlowModel:
	def on_update(self):
		if frappe.db.get_value("Flow Agent", WRITER_AGENT_NAME, "model") == self.name:
			bind_writer()


def flow_agents():
	model = frappe.db.get_value("Flow Agent", ASSISTANT_AGENT_NAME, "model")
	if not model:
		return []
	return [
		Agent(
			name=WRITER,
			model=model,
			instructions=WRITER_INSTRUCTIONS,
			description="Runs one create, update, submit, cancel or delete from a full brief.",
			tools=[find_doctypes, describe, read_records, create, update, delete, run_action],
		)
	]


def bind_writer(_app=None):
	writer = frappe.db.get_value("Flow Agent", WRITER_AGENT_NAME, ("enabled", "model"), as_dict=True)
	if not writer or not frappe.db.get_value("Flow Agent", ASSISTANT_AGENT_NAME, "is_system_generated"):
		return
	runnable = bool(writer.enabled and frappe.db.get_value("Flow Model", writer.model, "enabled"))
	assistant = frappe.get_doc("Flow Agent", ASSISTANT_AGENT_NAME)
	others = [row for row in assistant.sub_agents if row.agent != WRITER_AGENT_NAME]
	if runnable == (len(others) < len(assistant.sub_agents)):
		return
	if runnable:
		assistant.append("sub_agents", {"agent": WRITER_AGENT_NAME})
	else:
		assistant.set("sub_agents", others)
	assistant.save(ignore_permissions=True)
