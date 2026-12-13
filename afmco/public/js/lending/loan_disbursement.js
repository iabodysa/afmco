// Copyright (c) 2026, AFMCO and contributors
frappe.ui.form.on("Loan Disbursement", {
	refresh(frm) {
		frm.trigger("show_applicant_name");
	},
	against_loan(frm) {
		frm.trigger("show_applicant_name");
	},
	show_applicant_name(frm) {
		const loan = frm.doc.against_loan;
		if (!loan || !frappe.model.can_read("Loan")) {
			frm.set_df_property("applicant", "description", "");
			return;
		}
		frappe.db.get_value("Loan", loan, "applicant_name").then((r) => {
			if (frm.doc.against_loan !== loan) return;
			const name = r.message && r.message.applicant_name;
			frm.set_df_property("applicant", "description", name ? frappe.utils.escape_html(name) : "");
		});
	},
});
