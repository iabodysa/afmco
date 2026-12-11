const AFMCO_SALARY_FIELDS = [
	"base",
	"variable",
	"housing_allowance",
	"transportation_allowance",
	"food_allowance",
	"commission",
	"supervisor_allowance",
	"attendance_allowance",
];

const AFMCO_INSTALLMENT_BANDS = [
	[1000, 100],
	[1300, 200],
	[1500, 300],
	[2000, 400],
	[5000, 500],
	[6000, 600],
	[7000, 700],
	[10000, 1000],
	[12000, 1500],
	[15000, 2000],
];

frappe.ui.form.on("Loan", {
	setup(frm) {
		frm.set_query("loan_product", () => ({
			filters: { company: frm.doc.company, disabled: 0 },
		}));
	},
	refresh(frm) {
		if (frm.is_new() && !frm.doc.repayment_start_date) {
			frm.set_value(
				"repayment_start_date",
				moment(frappe.datetime.get_today())
					.add(1, "months")
					.startOf("month")
					.format(frappe.defaultDateFormat)
			);
		}
		if (frm.is_new() && !frm.doc.loan_product && !frm.afmco_kind_dialog) {
			afmco_open_loan_kind_dialog(frm);
		}
		afmco_add_payment_requisition_button(frm);
	},
	applicant(frm) {
		afmco_suggest_installment(frm);
	},
	loan_amount(frm) {
		afmco_suggest_installment(frm);
	},
});

function afmco_add_payment_requisition_button(frm) {
	const doc = frm.doc;
	if (doc.docstatus !== 1 || doc.applicant_type !== "Employee") return;
	if (!frappe.model.can_create("Payment Requisition")) return;
	Promise.all([
		frappe.db.get_value("Loan Product", doc.loan_product, "paid_before_loan"),
		frappe.db.exists("Payment Requisition", { tax_invoice_number: doc.name, docstatus: ["<", 2] }),
	]).then(([{ message: product }, requested]) => {
		if (requested || !product || cint(product.paid_before_loan)) return;
		frm.add_custom_button(__("Create Payment Requisition", null, "Loan"), () =>
			afmco_create_payment_requisition(frm)
		);
	});
}

function afmco_create_payment_requisition(frm) {
	const doc = frm.doc;
	frappe.db
		.get_value("Employee", doc.applicant, ["employee_name", "bank_ac_no", "payroll_cost_center", "branch"])
		.then(({ message: employee }) => {
			const requisition = frappe.model.get_new_doc("Payment Requisition");
			requisition.tax_invoice_number = doc.name;
			requisition.account_no = employee.bank_ac_no;
			requisition.beneficiary_name = `${employee.employee_name} ${doc.applicant}`;
			requisition.amount = doc.loan_amount;
			requisition.project = employee.payroll_cost_center;
			requisition.cost_center = employee.branch;
			requisition.jv_status = "JV Not Created";
			requisition.naming_series = "PR-.YYYY.-";
			requisition.payment_type = "Employee Loan";
			requisition.mode_of_payment = "Bank Transfer";
			requisition.remark = `Employee Loan: ${doc.name}
- Employee Name: ${employee.employee_name}
- Employee ID: ${doc.applicant}
- Loan Amount: ${doc.loan_amount}`;
			frappe.set_route("Form", requisition.doctype, requisition.name);
		});
}

function afmco_suggest_installment(frm) {
	const doc = frm.doc;
	if (!frm.is_new() || !doc.applicant || !doc.is_term_loan) return;
	if (["Line of Credit", "Flat Interest Rate"].includes(doc.repayment_schedule_type)) return;
	if (doc.monthly_repayment_amount && doc.monthly_repayment_amount !== frm.afmco_filled_installment) return;
	frappe.db
		.get_list("Salary Structure Assignment", {
			filters: { employee: doc.applicant, docstatus: 1 },
			fields: AFMCO_SALARY_FIELDS,
			order_by: "from_date desc",
			limit: 1,
		})
		.then(([assignment]) => {
			if (!assignment) return;
			const total = AFMCO_SALARY_FIELDS.reduce((sum, field) => sum + flt(assignment[field]), 0);
			if (total < 900) return;
			const band = AFMCO_INSTALLMENT_BANDS.find(([upper]) => total <= upper);
			const suggestion = band ? band[1] : flt(total * 0.1, 2);
			const installment = doc.loan_amount && doc.loan_amount <= suggestion ? doc.loan_amount : suggestion;
			frm.afmco_filled_installment = installment;
			frm.set_value({
				repayment_method: "Repay Fixed Amount per Period",
				monthly_repayment_amount: installment,
			});
		});
}

function afmco_open_loan_kind_dialog(frm) {
	frm.afmco_kind_dialog = true;
	frappe.db
		.get_list("Loan Product", {
			filters: { company: frm.doc.company, disabled: 0 },
			fields: ["name", "product_name"],
			order_by: "name asc",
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
