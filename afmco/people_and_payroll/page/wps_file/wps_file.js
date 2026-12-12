// Copyright (c) 2026, AFMCO and contributors

const WPS_API = "afmco.people_and_payroll.api.wps_file";
const WPS_BANK_FORMATS = ["NCBK", "SIBC"];
const WPS_AMOUNTS = ["net_pay", "basic33", "housing33", "other_allowance33", "deduction33"];
const WPS_COLUMNS = [
	["name", __("Salary Slip", null, "WPS File")],
	["bank_name", __("Bank", null, "WPS File")],
	["bank_account_no", __("IBAN", null, "WPS File")],
	["net_pay", __("Total Salary", null, "WPS File")],
	["remark", __("Remark", null, "WPS File")],
	["employee_name", __("Employee Name", null, "WPS File")],
	["employee", __("ID", null, "WPS File")],
	["branch", __("Address", null, "WPS File")],
	["basic33", __("Basic salary", null, "WPS File")],
	["housing33", __("Housing", null, "WPS File")],
	["other_allowance33", __("Other allowances", null, "WPS File")],
	["deduction33", __("Deductions", null, "WPS File")],
];

frappe.pages["wps-file"].on_page_load = function (wrapper) {
	const page = frappe.ui.make_app_page({
		parent: wrapper,
		title: __("WPS Salary File", null, "WPS File"),
		single_column: true,
	});
	wrapper.wps_file = new WpsFile(page);
};

class WpsFile {
	constructor(page) {
		this.page = page;
		this.result = null;
		this.issued = null;
		this.$root = $('<div class="wps-file"></div>').appendTo(page.main);
		this.make_filters();
		this.file_format = this.page.add_field({
			fieldname: "file_format",
			label: __("File Format", null, "WPS File"),
			fieldtype: "Select",
			options: WPS_BANK_FORMATS.join("\n"),
			default: WPS_BANK_FORMATS[0],
			reqd: 1,
		});
		this.page.set_primary_action(__("Issue WPS file", null, "WPS File"), () => this.issue(), "download");
		this.page.set_secondary_action(__("Refresh", null, "WPS File"), () => this.load());
		this.page.add_inner_button(__("Copy Email Body", null, "WPS File"), () => this.show_email());
		this.load();
	}

	make_filters() {
		const reload = () => this.load();
		this.filters = {
			company: this.page.add_field({
				fieldname: "company",
				label: __("Company", null, "WPS File"),
				fieldtype: "Link",
				options: "Company",
				default: frappe.defaults.get_user_default("Company"),
				change: reload,
			}),
			payroll_entry: this.page.add_field({
				fieldname: "payroll_entry",
				label: __("Payroll Entry", null, "WPS File"),
				fieldtype: "Link",
				options: "Payroll Entry",
				get_query: () => ({
					query: "afmco.people_and_payroll.api.wps_report.payroll_entries_newest_first",
					filters: { company: this.filters.company.get_value() },
				}),
				change: reload,
			}),
		};
	}

	args() {
		const args = {};
		Object.entries(this.filters).forEach(([fieldname, field]) => {
			const value = field.get_value();
			if (value) {
				args[fieldname] = value;
			}
		});
		return args;
	}

	ready(args) {
		return args.company && args.payroll_entry;
	}

	load() {
		const args = this.args();
		this.result = null;
		this.issued = null;
		if (!this.ready(args)) {
			this.render_message(__("Select a company and a Payroll Entry", null, "WPS File"));
			return;
		}
		frappe
			.call({ method: `${WPS_API}.preview`, type: "GET", args, freeze: true })
			.then((r) => {
				this.result = r.message;
				this.render();
			});
	}

	render_message(text) {
		this.$root.html(`<div class="wps-file-empty">${frappe.utils.escape_html(text)}</div>`);
	}

	render() {
		const { rows, problems } = this.result;
		if (!rows.length) {
			this.render_message(__("No salary slips match these filters", null, "WPS File"));
			return;
		}
		this.$root.html(`${this.summary_html(rows, problems)}${this.problems_html(problems)}${this.table_html(rows)}`);
	}

	summary_html(rows, problems) {
		const total = rows.reduce((sum, row) => sum + flt(row.net_pay), 0);
		const state = problems.length
			? `<span class="indicator-pill red">${__("{0} open checks", [problems.length], "WPS File")}</span>`
			: `<span class="indicator-pill green">${__("Ready to issue", null, "WPS File")}</span>`;
		return `<div class="wps-file-summary">
			<div><span class="wps-file-label">${__("Employees", null, "WPS File")}</span><b>${rows.length}</b></div>
			<div><span class="wps-file-label">${__("Total Salary", null, "WPS File")}</span><b>${format_number(total, null, 2)}</b></div>
			<div>${state}</div>
		</div>`;
	}

	problems_html(problems) {
		if (!problems.length) {
			return "";
		}
		const items = problems
			.map(
				(problem) => `<li>
					<a href="${frappe.utils.get_form_link("Salary Slip", problem.salary_slip)}">${frappe.utils.escape_html(problem.salary_slip)}</a>
					<span>${frappe.utils.escape_html(problem.employee_name || problem.employee)}</span>
					<span class="wps-file-problem">${frappe.utils.escape_html(problem.message)}</span>
				</li>`
			)
			.join("");
		return `<div class="wps-file-problems">
			<div class="wps-file-heading">${__("Checks to resolve before issuing", null, "WPS File")}</div>
			<ul>${items}</ul>
		</div>`;
	}

	table_html(rows) {
		const flagged = new Set(this.result.problems.map((problem) => problem.salary_slip));
		const head = WPS_COLUMNS.map(([, label]) => `<th>${frappe.utils.escape_html(label)}</th>`).join("");
		const body = rows
			.map((row) => {
				const cells = WPS_COLUMNS.map(([fieldname]) => `<td>${this.cell(row, fieldname)}</td>`).join("");
				return `<tr class="${flagged.has(row.name) ? "wps-file-flagged" : ""}">${cells}</tr>`;
			})
			.join("");
		const totals = WPS_COLUMNS.map(([fieldname], index) => {
			if (WPS_AMOUNTS.includes(fieldname)) {
				const sum = rows.reduce((total, row) => total + flt(row[fieldname]), 0);
				return `<td>${format_number(sum, null, 2)}</td>`;
			}
			return `<td>${index === 0 ? __("Total", null, "WPS File") : ""}</td>`;
		}).join("");
		return `<div class="wps-file-grid"><table>
			<thead><tr>${head}</tr></thead>
			<tbody>${body}</tbody>
			<tfoot><tr>${totals}</tr></tfoot>
		</table></div>`;
	}

	cell(row, fieldname) {
		const value = row[fieldname];
		if (fieldname === "name") {
			return `<a href="${frappe.utils.get_form_link("Salary Slip", value)}">${frappe.utils.escape_html(value)}</a>`;
		}
		if (WPS_AMOUNTS.includes(fieldname)) {
			return format_number(value, null, 2);
		}
		return frappe.utils.escape_html(value || "");
	}

	issue() {
		const args = this.args();
		args.file_format = this.file_format.get_value();
		if (!this.ready(args)) {
			frappe.msgprint(__("Select a company and a Payroll Entry", null, "WPS File"));
			return;
		}
		const kinds = [
			{ value: "both", label: __("Bank CMD file and salary files", null, "WPS File") },
			{ value: "cmd", label: __("Bank CMD file only", null, "WPS File") },
			{ value: "files", label: __("Salary files only (ZIP)", null, "WPS File") },
		].filter((kind) => args.file_format !== "SIBC" || kind.value === "files");
		const dialog = new frappe.ui.Dialog({
			title: __("Issue WPS file", null, "WPS File"),
			fields: [
				{
					fieldtype: "Select",
					fieldname: "contents",
					label: __("Download", null, "WPS File"),
					options: kinds,
					default: kinds[0].value,
					reqd: 1,
				},
				{ fieldtype: "HTML", fieldname: "warnings" },
			],
			primary_action_label: __("Issue", null, "WPS File"),
			primary_action: ({ contents }) => {
				dialog.hide();
				this.download({ ...args, contents });
			},
		});
		dialog.fields_dict.warnings.$wrapper.html(this.warnings_html(this.result?.warnings || []));
		dialog.show();
	}

	warnings_html(warnings) {
		if (!warnings.length) {
			return "";
		}
		const items = warnings
			.map(
				(warning) => `<li>
					<span>${frappe.utils.escape_html(warning.employee_name || warning.employee)}</span>
					<span>${frappe.utils.escape_html(warning.employee)}</span>
					<span>${frappe.utils.escape_html(warning.field)}</span>
					<bdi>${frappe.utils.escape_html(warning.value)}</bdi>
					<span class="wps-file-warning">${frappe.utils.escape_html(warning.message)}</span>
				</li>`
			)
			.join("");
		return `<div class="wps-file"><div class="wps-file-warnings">
			<div class="wps-file-heading">${__("Warnings", null, "WPS File")}</div>
			<ul>${items}</ul>
		</div></div>`;
	}

	download(args) {
		frappe.call({ method: `${WPS_API}.download`, type: "POST", args, freeze: true }).then((r) => {
			this.issued = { filename: r.message.filename, file_format: args.file_format };
			this.save(r.message);
		});
	}

	save(file) {
		const bytes = Uint8Array.from(atob(file.content), (char) => char.charCodeAt(0));
		const type = file.filename.endsWith(".csv") ? "text/csv;charset=utf-8;" : "application/octet-stream";
		const link = document.createElement("a");
		link.href = URL.createObjectURL(new Blob([bytes], { type }));
		link.download = file.filename;
		document.body.appendChild(link);
		link.click();
		document.body.removeChild(link);
		URL.revokeObjectURL(link.href);
	}

	show_email() {
		if (!this.issued || !this.result) {
			frappe.msgprint(__("Issue the WPS file first", null, "WPS File"));
			return;
		}
		this.email = null;
		const dialog = new frappe.ui.Dialog({
			title: __("Email Body", null, "WPS File"),
			size: "extra-large",
			fields: [
				{
					fieldtype: "Link",
					fieldname: "payment_requisition",
					label: __("Payment Requisition", null, "WPS File"),
					options: "Payment Requisition",
					change: () => this.load_email(dialog),
				},
				{ fieldtype: "HTML", fieldname: "body" },
			],
			primary_action_label: __("Copy", null, "WPS File"),
			primary_action: () => this.copy_email(),
		});
		dialog.show();
		this.load_email(dialog);
	}

	load_email(dialog) {
		const args = { ...this.args(), payment_requisition: dialog.get_value("payment_requisition") };
		frappe.call({ method: `${WPS_API}.email`, type: "GET", args }).then((r) => {
			this.email = r.message;
			dialog.fields_dict.body.$wrapper.html(`<div class="wps-file-email">${this.email.html}</div>`);
		});
	}

	copy_email() {
		if (!this.email) {
			return;
		}
		const { html, text } = this.email;
		const message = __("Email body copied to clipboard", null, "WPS File");
		const plain = () => frappe.utils.copy_to_clipboard(text, message);
		if (!window.ClipboardItem || !navigator.clipboard?.write) {
			plain();
			return;
		}
		const item = new ClipboardItem({
			"text/html": new Blob([html], { type: "text/html" }),
			"text/plain": new Blob([text], { type: "text/plain" }),
		});
		navigator.clipboard
			.write([item])
			.then(() => frappe.show_alert({ message, indicator: "green" }), plain);
	}
}
