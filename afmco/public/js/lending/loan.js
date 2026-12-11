frappe.ui.form.on("Loan", {
	setup(frm) {
		frm.set_query("loan_product", () => ({
			filters: { company: frm.doc.company, disabled: 0 },
		}));
	},
	refresh(frm) {
		if (frm.is_new() && !frm.doc.loan_product && !frm.afmco_kind_dialog) {
			afmco_open_loan_kind_dialog(frm);
		}
	},
});

function afmco_open_loan_kind_dialog(frm) {
	frm.afmco_kind_dialog = true;
	frappe.db
		.get_list("Loan Product", {
			filters: { company: frm.doc.company, disabled: 0 },
			fields: ["name", "product_name"],
			order_by: "creation asc",
			limit: 0,
		})
		.then((products) => {
			if (!products.length) {
				frm.afmco_kind_dialog = false;
				return;
			}
			let picked = false;
			const dialog = new frappe.ui.Dialog({
				title: __("Loan Product", null, "Loan"),
				fields: products.map((product, index) => ({
					fieldtype: "Button",
					fieldname: `loan_kind_${index}`,
					label: __(product.product_name || product.name, null, "Loan Product"),
					btn_size: "lg",
					click: () => {
						if (picked) return;
						picked = true;
						dialog.$wrapper.find(".modal-body button").prop("disabled", true);
						frm.fields_dict.loan_product.set_value(product.name).then(() => dialog.hide());
					},
				})),
			});
			dialog.onhide = () => {
				frm.afmco_kind_dialog = false;
				if (!picked) frappe.set_route("List", "Loan");
			};
			dialog.show();
		});
}
