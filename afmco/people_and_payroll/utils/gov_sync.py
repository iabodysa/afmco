# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe
from frappe import _

GOV_SYNC_HEADER = "X-AFMCO-Source"
GOV_SYNC_SOURCE = "gov-sync"


def mark_gov_sync(doc) -> None:
	if frappe.request and frappe.get_request_header(GOV_SYNC_HEADER) == GOV_SYNC_SOURCE:
		doc.flags.updater_reference = {"label": _("via Gov Sync")}
