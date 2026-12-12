# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import re

import frappe
from frappe import _
from frappe.utils import cstr


def is_unified_number(value) -> bool:
	return bool(re.fullmatch(r"7\d{9}", cstr(value)))


def is_number(value, low: int, high: int) -> bool:
	return bool(re.fullmatch(rf"\d{{{low},{high}}}", cstr(value)))


def normalise_number(doc, fieldname: str, low: int, high: int) -> bool:
	if not doc.has_value_changed(fieldname):
		return False
	doc.set(fieldname, re.sub(r"\s+", "", cstr(doc.get(fieldname))) or None)
	if not doc.has_value_changed(fieldname):
		return False
	value = doc.get(fieldname)
	if value and not is_number(value, low, high):
		label = _(doc.meta.get_label(fieldname))
		if low == high:
			frappe.throw(_("{0} {1} is not valid. It must contain {2} digits.").format(label, value, low))
		frappe.throw(_("{0} {1} is not valid. It must contain {2} to {3} digits.").format(label, value, low, high))
	return True
