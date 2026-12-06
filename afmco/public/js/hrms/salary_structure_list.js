// Copyright (c) 2026, AFMCO and contributors
// For license information, please see license.txt

frappe.listview_settings["Salary Structure"] = frappe.listview_settings["Salary Structure"] || {};

frappe.listview_settings["Salary Structure"].formatters = {
	...frappe.listview_settings["Salary Structure"].formatters,
	name: (value) => __(value),
};
