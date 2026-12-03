# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt


def without_iban(data):
	if isinstance(data, dict):
		return {key: without_iban(value) for key, value in data.items() if key != "iban"}
	if isinstance(data, list):
		return [without_iban(value) for value in data]
	return data
