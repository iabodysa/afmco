// Copyright (c) 2026, AFMCO and contributors
// For license information, please see license.txt

import "./templates/salary_slip_table.html";

frappe.provide("afmco.salary_slip_table");

afmco.salary_slip_table.print = function (filters, subtitle) {
	table_options(filters, subtitle).then((opts) => {
		if (!opts) {
			frappe.msgprint(__("No Salary Slip found"));
			return;
		}
		frappe.ui.get_print_settings(false, (print_settings) => {
			frappe.render_grid({ ...opts, print_settings });
		});
	});
};

afmco.salary_slip_table.html = function (filters, subtitle) {
	return table_options(filters, subtitle).then(
		(opts) =>
			opts &&
			frappe.render_template("print_template", {
				...opts,
				content: frappe.render_template("salary_slip_table", opts),
				base_url: frappe.urllib.get_base_url(),
				print_css: frappe.boot.print_css,
				landscape: opts.columns.length > 10,
				can_use_smaller_font: false,
				print_settings: {},
				lang: frappe.boot.lang,
				layout_direction: frappe.utils.is_rtl() ? "rtl" : "ltr",
			})
	);
};

function table_options(filters, subtitle) {
	return new Promise((resolve) =>
		frappe.model.with_doctype("Salary Slip", () => resolve(build_options(filters, subtitle)))
	);
}

function build_options(filters, subtitle) {
	const has_loan = !!frappe.meta.get_docfield("Salary Slip", "total_loan_repayment");
	const columns = [
		{ fieldname: "employee" },
		{ fieldname: "employee_name" },
		{ fieldname: "department" },
		{ fieldname: "gross_pay", numeric: true },
		{ fieldname: "total_deduction", numeric: true },
		has_loan && { fieldname: "total_loan_repayment", numeric: true },
		{ fieldname: "net_pay", numeric: true },
		{ fieldname: "bank_account_no" },
		{ fieldname: "payment_hold" },
	].filter(Boolean);
	columns.forEach((col) => {
		col.label = __(frappe.meta.get_label("Salary Slip", col.fieldname));
	});

	const fields = columns
		.map((col) => col.fieldname)
		.concat(["start_date", "end_date", "currency"]);

	return frappe
		.call({
			method: "frappe.client.get_list",
			args: {
				doctype: "Salary Slip",
				fields: fields,
				filters: filters,
				order_by: "employee_name asc",
				limit_page_length: 0,
			},
		})
		.then((r) => {
			const slips = r.message || [];
			if (!slips.length) {
				return null;
			}
			const currency = slips[0].currency;
			const money = (value) => format_currency(value, currency);
			const periods = [
				...new Set(
					slips.map((slip) =>
						__("{0} to {1}", [
							frappe.datetime.str_to_user(slip.start_date),
							frappe.datetime.str_to_user(slip.end_date),
						])
					)
				),
			];
			const cell = (slip, col) => {
				if (col.fieldname === "payment_hold") {
					return slip.payment_hold ? col.label : "";
				}
				return col.numeric
					? money(slip[col.fieldname])
					: frappe.utils.escape_html(slip[col.fieldname] || "");
			};
			const rows = slips.map((slip) => columns.map((col) => cell(slip, col)));
			const totals = columns.map((col) =>
				col.numeric ? money(slips.reduce((sum, slip) => sum + flt(slip[col.fieldname]), 0)) : ""
			);

			return {
				template: "salary_slip_table",
				title: __("Salary Slips"),
				subtitles: [subtitle, ...periods].filter(Boolean),
				columns: columns,
				rows: rows,
				totals: totals,
			};
		});
}
