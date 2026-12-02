# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.utils import escape_html


def get_context(context):
	name = context.title if frappe.form_dict.name else ""
	context.title = _("Update Your Details")
	context.title_prefix = ""
	greeting = (
		_("Hello {0}. Please review your details and complete anything missing.").format(
			f"<bdi>{escape_html(name)}</bdi>"
		)
		if name
		else escape_html(_("Please review your details and complete anything missing."))
	)
	why = escape_html(_("It takes about two minutes. Your details are saved straight to your employee file."))
	private = escape_html(_("This link is for you only. Do not share it."))
	context.introduction_text = f'<p>{greeting}</p><p>{why}</p><p class="afm-wf-private">{private}</p>'
