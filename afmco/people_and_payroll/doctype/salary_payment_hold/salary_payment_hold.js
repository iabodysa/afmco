// Copyright (c) 2026, AFMCO and contributors
// For license information, please see license.txt

frappe.ui.form.on("Salary Payment Hold", {
	refresh(frm) {
		const onload = frm.doc.__onload || {};
		if (onload.employee_on_hold) {
			frm.dashboard.add_indicator(__("Employee Status: Hold"), "red");
		}
		if (!frm.is_new() && (frm.doc.status === "Active" || onload.unpaid_held_slips)) {
			frm.add_custom_button(__("Pay Held Salaries"), () => pay_held_salaries([frm.doc.name], frm));
		}
	},
});

function pay_held_salaries(holds, frm) {
	frappe.confirm(__("Release the hold and create the payment entry?"), () =>
		frappe
			.xcall("afmco.people_and_payroll.api.salary_payment_hold.pay_held_salaries", { holds })
			.then((journal_entry) => {
				if (journal_entry) {
					frappe.set_route("Form", "Journal Entry", journal_entry);
					return;
				}
				frappe.show_alert({ message: __("No held salary slips to pay."), indicator: "orange" });
				frm.reload_doc();
			})
	);
}
