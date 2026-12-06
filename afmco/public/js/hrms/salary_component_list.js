// Copyright (c) 2026, AFMCO and contributors
// For license information, please see license.txt

frappe.listview_settings["Salary Component"] = frappe.listview_settings["Salary Component"] || {};

frappe.listview_settings["Salary Component"].formatters = {
	...frappe.listview_settings["Salary Component"].formatters,
	name: (value) => __(value),
	salary_component: (value) => __(value),
};
