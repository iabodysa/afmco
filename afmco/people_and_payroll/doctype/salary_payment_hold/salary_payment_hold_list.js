// Copyright (c) 2026, AFMCO and contributors
// For license information, please see license.txt

frappe.listview_settings["Salary Payment Hold"] = {
	get_indicator(doc) {
		const color = doc.status === "Active" ? "orange" : "green";
		return [__(doc.status, null, "Salary Payment Hold"), color, `status,=,${doc.status}`];
	},
	onload(listview) {
		listview.page.add_actions_menu_item(__("Pay Held Salaries"), () => {
			const holds = listview.get_checked_items(true);
			frappe.confirm(__("Release the hold and create the payment entry?"), () =>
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
