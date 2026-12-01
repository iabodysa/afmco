// Copyright (c) 2026, AFMCO and contributors

(() => {
	const EFS_API = "afmco.people_and_payroll.api.employee_financial_summary";
	const EFS_METHOD = `${EFS_API}.get_employee_financial_summary`;

	frappe.pages["employee-financial-summary"].on_page_load = (wrapper) => {
		frappe.require("employee_financial_summary.bundle.css");
		const page = frappe.ui.make_app_page({
			parent: wrapper,
			title: __("Employee Financial Summary"),
			single_column: true,
		});
		wrapper.efs = new EmployeeFinancialSummary(page);
	};

	frappe.pages["employee-financial-summary"].on_page_show = (wrapper) => {
		const employee = frappe.route_options && frappe.route_options.employee;
		frappe.route_options = null;
		if (employee) wrapper.efs.employee.set_value(employee);
	};

	class EmployeeFinancialSummary {
		constructor(page) {
			this.page = page;
			this.token = 0;
			this.key = "";
			this.employee = page.add_field({
				fieldtype: "Link",
				options: "Employee",
				fieldname: "employee",
				label: __("Employee"),
				change: () => this.load(),
			});
			this.as_of = page.add_field({
				fieldtype: "Date",
				fieldname: "as_of",
				label: __("As Of"),
				default: frappe.datetime.get_today(),
				change: () => this.load(),
			});
			this.body = $('<div class="efs-root"></div>').appendTo(page.main);
			this.body.on("click", "[data-efs-list]", (e) => {
				e.preventDefault();
				const el = $(e.currentTarget);
				frappe.set_route("List", el.attr("data-efs-list"), { [el.attr("data-efs-field")]: this.data.employee.name });
			});
			this.body.on("click", "[data-efs-more]", (e) => this.more($(e.currentTarget)));
			if (frappe.user.has_role("System Manager")) page.set_secondary_action(__("View Log"), () => this.view_log());
		}

		view_log() {
			const dialog = new frappe.ui.Dialog({
				title: __("View Log"),
				size: "large",
				fields: [
					{ fieldtype: "Link", options: "Employee", fieldname: "employee", label: __("Employee"), default: this.employee.get_value() },
					{ fieldtype: "Column Break" },
					{ fieldtype: "Link", options: "User", fieldname: "user", label: __("User") },
					{ fieldtype: "Section Break" },
					{ fieldtype: "Date", fieldname: "from_date", label: __("From Date") },
					{ fieldtype: "Column Break" },
					{ fieldtype: "Date", fieldname: "to_date", label: __("To Date") },
					{ fieldtype: "Section Break" },
					{ fieldtype: "HTML", fieldname: "rows" },
				],
				primary_action_label: __("Refresh"),
				primary_action: (values) => this.fill_log(dialog, values),
			});
			dialog.show();
			this.fill_log(dialog, dialog.get_values(true));
		}

		fill_log(dialog, values) {
			frappe.call({ method: `${EFS_API}.get_view_log`, args: values }).then((r) => {
				dialog.fields_dict.rows.$wrapper.html(this.table("view_log", r.message || []));
			});
		}

		load() {
			const employee = this.employee.get_value();
			const as_of = this.as_of.get_value() || frappe.datetime.get_today();
			const key = `${employee}|${as_of}`;
			if (key === this.key) return;
			this.key = key;
			if (!employee) {
				this.body.empty();
				return;
			}
			const token = ++this.token;
			this.body.html(`<div class="efs-loading">${frappe.utils.escape_html(__("Loading..."))}</div>`);
			frappe.call({ method: EFS_METHOD, args: { employee, as_of } }).then((r) => {
				if (token !== this.token) return;
				this.data = r.message;
				this.render();
			});
		}

		more(button) {
			const section = button.attr("data-efs-more");
			const body = this.body.find(`[data-efs-rows="${section}"]`);
			button.prop("disabled", true);
			frappe
				.call({
					method: EFS_METHOD,
					args: {
						employee: this.data.employee.name,
						as_of: this.data.as_of,
						section,
						offset: body.children().length,
					},
				})
				.then((r) => {
					const page = r.message && r.message[section];
					if (!page) return button.remove();
					body.append(page.rows.map((row) => this.row(EFS_TABLES[section], row)).join(""));
					page.has_more ? button.prop("disabled", false) : button.remove();
				});
		}

		render() {
			const d = this.data;
			const cards = EFS_ORDER.filter((key) => d[key]).map((key) => this.card(key, d[key]));
			this.body.html(`${this.head(d)}${this.figures(d)}<div class="efs-grid">${cards.join("")}</div>`);
		}

		head(d) {
			const e = d.employee;
			const meta = [e.designation, e.department, e.branch, e.corporation, e.nationality].filter(Boolean).map((v) => `<span>${esc(v)}</span>`);
			if (e.employee_number) meta.push(`<span>${esc(__("ID Number"))} <bdi>${esc(e.employee_number)}</bdi></span>`);
			if (e.date_of_birth) meta.push(`<span>${esc(__("Date of Birth"))} ${day(e.date_of_birth)}</span>`);
			if (e.iqama_expiration_date) meta.push(`<span>${esc(__("Iqama Expiry"))} ${day(e.iqama_expiration_date)}</span>`);
			if (e.date_of_joining) meta.push(`<span>${esc(__("Joined"))} ${day(e.date_of_joining)}</span>`);
			if (e.relieving_date) meta.push(`<span>${esc(__("Relieved"))} ${day(e.relieving_date)}</span>`);
			return `<header class="efs-head">
				<div class="efs-head__id">
					<div class="efs-name">${esc(e.employee_name || e.name)}</div>
					<div class="efs-meta"><bdi>${esc(e.name)}</bdi>${e.status ? `<span class="efs-status">${esc(__(e.status))}</span>` : ""}</div>
					<div class="efs-meta">${meta.join("")}</div>
				</div>
				<div class="efs-asof"><span>${esc(__("As Of"))}</span><strong>${day(d.as_of)}</strong></div>
			</header>`;
		}

		figures(d) {
			const items = [
				d.salary && d.salary.structure && [__("Monthly Wage"), d.salary.structure.wage],
				d.loans && !d.loans.empty && [__("Loans Balance"), d.loans.balance],
				d.advances && !d.advances.empty && [__("Advances Balance"), d.advances.balance],
				d.advances && d.advances.debt && [__("Employee Debt"), d.advances.debt],
				d.eos && d.eos.estimate && [__("End of Service Estimate"), d.eos.estimate.amount],
			].filter(Boolean);
			if (!items.length) return "";
			return `<div class="efs-figures">${items
				.map(([label, value]) => `<div class="efs-figure"><span>${esc(label)}</span><strong>${money(value)}</strong></div>`)
				.join("")}</div>`;
		}

		card(key, part) {
			const spec = EFS_CARDS[key];
			const link = spec.list ? `<a href="#" class="efs-open" data-efs-list="${esc(spec.list)}" data-efs-field="${esc(spec.field)}">${esc(__("Open List"))}</a>` : "";
			const inner = part.empty ? `<div class="efs-empty">${esc(__("None"))}</div>` : spec.body.call(this, part);
			return `<section class="efs-panel efs-panel--${key}"><div class="efs-panel__head"><h4 class="efs-panel__title">${esc(spec.title())}</h4>${link}</div>${inner}</section>`;
		}

		table(key, rows, page) {
			const spec = EFS_TABLES[key];
			if (!rows.length) return `<div class="efs-empty">${esc(__("None"))}</div>`;
			const heads = spec.heads().map((h, i) => `<th class="${spec.num[i] ? "efs-num" : ""}">${esc(h)}</th>`).join("");
			const more = page && page.has_more ? `<button class="btn btn-xs btn-default efs-more" data-efs-more="${key}">${esc(__("Show More"))}</button>` : "";
			return `<div class="efs-scroll"><table class="efs-table"><thead><tr>${heads}</tr></thead><tbody data-efs-rows="${key}">${rows
				.map((row) => this.row(spec, row))
				.join("")}</tbody></table></div>${more}`;
		}

		row(spec, row) {
			return `<tr>${spec.cells(row).map((c, i) => `<td class="${spec.num[i] ? "efs-num" : ""}">${c}</td>`).join("")}</tr>`;
		}
	}

	const esc = (v) => frappe.utils.escape_html(v == null ? "" : String(v));
	const money = (v) => `<bdi>${format_currency(v || 0, "SAR")}</bdi>`;
	const day = (v) => (v ? `<bdi>${frappe.datetime.str_to_user(v)}</bdi>` : "");
	const days = (v) => `<bdi>${format_number(v || 0, null, 2)}</bdi>`;
	const form = (doctype, name, text) => frappe.utils.get_form_link(doctype, name, true, text ? esc(text) : null);
	const period = (from, to) => `${day(from)} – ${day(to)}`;
	const kv = (pairs) =>
		`<dl class="efs-kv">${pairs.map(([label, value, total]) => `<dt class="${total ? "efs-total" : ""}">${esc(label)}</dt><dd class="${total ? "efs-total" : ""}">${value}</dd>`).join("")}</dl>`;

	const EFS_ORDER = ["salary", "loans", "advances", "leave", "hajj", "advance_leave_salary", "eos"];

	const EFS_TABLES = {
		salary: {
			heads: () => [__("Month"), __("Gross"), __("Deductions"), __("Net")],
			num: [0, 1, 1, 1],
			cells: (s) => [form("Salary Slip", s.name, frappe.datetime.str_to_user(s.start_date)), money(s.gross_pay), money(s.total_deduction), money(s.net_pay)],
		},
		loans: {
			heads: () => [__("Loan"), __("Date"), __("Disbursed"), __("Repaid"), __("Balance")],
			num: [0, 0, 1, 1, 1],
			cells: (l) => [form("Loan", l.name), day(l.posting_date), money(l.disbursed), money(l.repaid), money(l.balance)],
		},
		installments: {
			heads: () => [__("Due Date"), __("Loan"), __("Installment")],
			num: [0, 0, 1],
			cells: (i) => [day(i.payment_date), form("Loan", i.loan), money(i.amount)],
		},
		advances: {
			heads: () => [__("Advance", null, "Employee Financial Summary"), __("Date"), __("Status"), __("Paid"), __("Balance")],
			num: [0, 0, 0, 1, 1],
			cells: (a) => [form("Employee Advance", a.name), day(a.posting_date), esc(__(a.status)), money(a.paid_amount), money(a.balance)],
		},
		leave: {
			heads: () => [__("Leave Type"), __("Allocated"), __("Balance"), __("Valid To")],
			num: [0, 1, 1, 0],
			cells: (l) => [esc(__(l.leave_type)), days(l.allocated), days(l.balance), day(l.to_date)],
		},
		hajj: {
			heads: () => [__("Leave Application"), __("Period"), __("Days")],
			num: [0, 0, 1],
			cells: (t) => [form("Leave Application", t.name), period(t.from_date, t.to_date), days(t.total_leave_days)],
		},
		advance_leave_salary: {
			heads: () => [__("Document"), __("Period"), __("State"), __("Amount")],
			num: [0, 0, 0, 1],
			cells: (r) => [form("Advance Leave Salary", r.name), period(r.date_1, r.date_2), esc(__(r.workflow_state)), money(r.amount)],
		},
		view_log: {
			heads: () => [__("Employee"), __("User"), __("Viewed On")],
			num: [0, 0, 0],
			cells: (r) => [`<bdi>${esc(r.reference_name)}</bdi>`, esc(r.viewed_by), `<bdi>${frappe.datetime.str_to_user(r.creation)}</bdi>`],
		},
		eos: {
			heads: () => [__("Document"), __("Period"), __("State"), __("Amount")],
			num: [0, 0, 0, 1],
			cells: (r) => [form("End of Service Settlement", r.name), period(r.date_1, r.date_2), esc(__(r.workflow_state)), money(r.amount)],
		},
	};

	const EFS_CARDS = {
		salary: {
			title: () => __("Salary"),
			list: "Salary Slip",
			field: "employee",
			body(p) {
				const s = p.structure;
				const parts = s ? kv([...s.parts.map(([label, value]) => [__(label, null, "Salary Structure Assignment"), money(value)]), [__("Total"), money(s.wage), true]]) : "";
				const since = s ? `<div class="efs-sub">${esc(__("Salary Structure Assignment"))} ${form("Salary Structure Assignment", s.name, frappe.datetime.str_to_user(s.from_date))}</div>` : "";
				return `${since}${parts}<div class="efs-sub">${esc(__("Salary Slips"))}</div>${this.table("salary", p.list.rows, p.list)}`;
			},
		},
		loans: {
			title: () => __("Loans"),
			list: "Loan",
			field: "applicant",
			body(p) {
				const head = kv([
					[__("Open Loans"), `<bdi>${p.open}</bdi>`],
					[__("Balance"), money(p.balance), true],
				]);
				const next = p.installments ? `<div class="efs-sub">${esc(__("Next Installments"))}</div>${this.table("installments", p.installments)}` : "";
				return `${head}${this.table("loans", p.rows)}${next}`;
			},
		},
		advances: {
			title: () => __("Employee Advances"),
			list: "Employee Advance",
			field: "employee",
			body(p) {
				const debt = p.debt == null ? [] : [[__("Employee Debt"), money(p.debt)]];
				return `${kv([[__("Advances"), `<bdi>${p.count}</bdi>`], ...debt, [__("Balance"), money(p.balance), true]])}${this.table("advances", p.list.rows, p.list)}`;
			},
		},

		leave: {
			title: () => __("Leave Balance"),
			list: "Leave Allocation",
			field: "employee",
			body(p) {
				return this.table("leave", p.rows);
			},
		},
		hajj: {
			title: () => __("Hajj Leave"),
			list: "Leave Application",
			field: "employee",
			body(p) {
				return `${kv([[__("Allocated"), days(p.allocated)], [__("Taken"), days(p.taken), true]])}${this.table("hajj", p.rows)}`;
			},
		},
		advance_leave_salary: {
			title: () => __("Advance Leave Salary"),
			list: "Advance Leave Salary",
			field: "employee",
			body(p) {
				return this.table("advance_leave_salary", p.list.rows, p.list);
			},
		},
		eos: {
			title: () => __("End of Service"),
			list: "End of Service Settlement",
			field: "employee",
			body(p) {
				const e = p.estimate;
				const estimate = e
					? kv([
							[__("Service Years"), `<bdi>${format_number(e.years, null, 2)}</bdi>`],
							[__("Service Days"), `<bdi>${e.service_days}</bdi>`],
							[__("End of Service Days"), days(e.eos_days)],
							[__("Basic Wage"), money(e.wage)],
							[__("Daily Wage"), money(e.per_day)],
							[__("Estimate"), money(e.amount), true],
					  ])
					: "";
				return `${estimate}<div class="efs-sub">${esc(__("Settlements"))}</div>${this.table("eos", p.list.rows, p.list)}`;
			},
		},
	};
})();
