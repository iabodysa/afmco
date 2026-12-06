# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

from base64 import b64encode
from functools import cache

import frappe
from frappe import _
from frappe.translate import print_language
from frappe.utils import in_words, money_in_words

FONT_WEIGHTS = {400: "SaudiRiyal-Regular.ttf", 700: "SaudiRiyal-Bold.ttf"}


@cache
def font_face_style():
	faces = []
	for weight, file_name in FONT_WEIGHTS.items():
		with open(frappe.get_app_path("afmco", "public", "fonts", file_name), "rb") as font:
			data = b64encode(font.read()).decode()
		faces.append(
			"@font-face {\n"
			'\tfont-family: "Saudi Riyal";\n'
			f'\tsrc:\n\t\turl(data:font/ttf;base64,{data}) format("truetype");\n'
			f"\tfont-weight: {weight};\n"
			"\tfont-style: normal;\n"
			"\tunicode-range: U+20C1;\n"
			"}\n"
		)
	return (
		"<style>\n"
		+ "".join(faces)
		+ ".print-format .riyal, .print-format .afm .riyal, .print-format .afm .num .riyal {\n"
		+ '\tfont-family: "Saudi Riyal", sans-serif !important;\n}\n</style>'
	)


def saudi_riyal_font_face():
	return font_face_style()


def currency_mark(currency):
	return '<span class="riyal">&#x20C1;</span>' if currency == "SAR" else currency


def riyal_words(words, currency):
	if currency != "SAR" or not words:
		return words
	for token in (currency, _(currency, context="Currency")):
		if words.startswith(f"{token} "):
			return currency_mark(currency) + words[len(token) :]
	return words


def arabic_money_words(amount, currency):
	with print_language("ar"):
		return riyal_words(money_in_words(amount, currency), currency)


def arabic_in_words(number):
	with print_language("ar"):
		return in_words(number)
