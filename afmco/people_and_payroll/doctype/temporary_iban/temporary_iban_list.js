// Copyright (c) 2026, AFMCO and contributors
// For license information, please see license.txt

frappe.listview_settings["Temporary IBAN"] = {
	add_fields: ["valid_from", "valid_until"],
	get_indicator(doc) {
		if (doc.docstatus !== 1) return;
		const today = frappe.datetime.get_today();
		if (doc.valid_until && doc.valid_until < today) {
			return [__("Expired"), "gray", `valid_until,<,${today}`];
		}
		if (doc.valid_from && doc.valid_from > today) {
			return [__("Upcoming"), "orange", `valid_from,>,${today}`];
		}
		return [__("Current"), "green", "docstatus,=,1"];
	},
};
