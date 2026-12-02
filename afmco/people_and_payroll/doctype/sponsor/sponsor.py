# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model import get_permitted_fields
from frappe.model.document import Document
from frappe.utils import add_days, formatdate, get_year_ending, get_year_start, getdate

SAUDI_ARABIA = "Saudi Arabia"
AWAY = ("On Leave", "Hold", "Suspended")


class Sponsor(Document):
	pass


def count(filters):
	return frappe.get_list("Employee", filters=filters, fields=[{"COUNT": "*", "as": "n"}])[0].n


def count_by(filters, field):
	rows = frappe.get_list(
		"Employee",
		filters={**filters, field: ["is", "set"]},
		fields=[field, {"COUNT": "*", "as": "n"}],
		group_by=field,
	)
	return sorted(((row[field], row.n) for row in rows), key=lambda item: item[1], reverse=True)


def percent(text, n, whole):
	return text.format(round(n * 100 / whole)) if whole else ""


def card(label, filters, value=None, sub="", alert=False):
	return {
		"label": label,
		"value": count(filters) if value is None else value,
		"filters": filters,
		"sub": sub,
		"alert": alert,
	}


def dashboard_counts(sponsor):
	if "ajeer_from" not in get_permitted_fields("Employee"):
		return []
	base = {"ajeer_from": sponsor}
	statuses = dict(count_by(base, "status"))
	if not statuses:
		return []
	today = getdate()
	active = {**base, "status": "Active"}
	staff = statuses.get("Active", 0)
	of_active = _("{0}% of active", context="Sponsor")
	saudis = card(_("Saudis", context="Sponsor"), {**active, "nationality": SAUDI_ARABIA})
	saudis["sub"] = percent(_("Saudization {0}%", context="Sponsor"), saudis["value"], staff)
	away = {
		_("On leave {0}", context="Sponsor"): statuses.get("On Leave", 0),
		_("On hold {0}", context="Sponsor"): statuses.get("Hold", 0),
		_("Suspended {0}", context="Sponsor"): statuses.get("Suspended", 0),
	}
	expired = card(
		_("Iqama expired", context="Sponsor"),
		{**active, "iqama_expiration_date": ["<", today]},
	)
	expired.update(sub=percent(of_active, expired["value"], staff), alert=bool(expired["value"]))
	due_by = add_days(today, 30)
	missing = card(
		_("No iqama expiry date", context="Sponsor"),
		{**active, "iqama_expiration_date": ["is", "not set"]},
	)
	missing["sub"] = percent(of_active, missing["value"], staff)
	return [
		card(
			_("Active", context="Sponsor"),
			active,
			staff,
			_("Of {0} on record", context="Sponsor").format(sum(statuses.values())),
		),
		saudis,
		card(
			_("On leave or suspended", context="Sponsor"),
			{**base, "status": ["in", AWAY]},
			sum(away.values()),
			" · ".join(text.format(n) for text, n in away.items() if n),
		),
		card(
			_("Inactive", context="Sponsor"),
			{**base, "status": "Inactive"},
			statuses.get("Inactive", 0),
		),
		card(
			_("Left this year", context="Sponsor"),
			{
				**base,
				"status": "Left",
				"relieving_date": [
					"Between",
					[get_year_start(today), get_year_ending(today)],
				],
			},
			sub=_("Year {0}", context="Sponsor").format(today.year),
		),
		expired,
		card(
			_("Iqama expires within 30 days", context="Sponsor"),
			{**active, "iqama_expiration_date": ["Between", [today, due_by]]},
			sub=_("By {0}", context="Sponsor").format(formatdate(due_by)),
		),
		missing,
	]
