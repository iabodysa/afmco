// Copyright (c) 2026, AFMCO and contributors
// For license information, please see license.txt

frappe.listview_settings["Salary Payment Hold"] = {
	add_fields: ["is_active"],
	get_indicator(doc) {
		return doc.is_active
			? [__("Active", null, "Salary Payment Hold"), "green", "is_active,=,1"]
			: [__("Closed", null, "Salary Payment Hold"), "gray", "is_active,=,0"];
	},
	onload(listview) {
		listview.page.add_actions_menu_item(__("Pay Held Salaries"), () => {
			const holds = listview.get_checked_items(true);
			frappe.confirm(__("Create the payment entry for the held salaries?"), () =>
				frappe
					.xcall("afmco.people_and_payroll.api.salary_payment_hold.pay_held_salaries", { holds })
					.then((journal_entry) => {
						if (journal_entry) {
							frappe.set_route("Form", "Journal Entry", journal_entry);
							return;
						}
						frappe.show_alert({ message: __("No held salary slips to pay."), indicator: "orange" });
						listview.refresh();
					})
			);
		});
	},
};
