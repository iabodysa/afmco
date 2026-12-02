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
		if (employee) wrapper.efs.filters.set_value("employee", employee);
	};

	class EmployeeFinancialSummary {
		constructor(page) {
			this.page = page;
			this.token = 0;
			this.key = "";
			const root = $('<div class="efs-root"></div>').appendTo(page.main);
			this.filters = new frappe.ui.FieldGroup({
				body: $('<div class="frappe-card efs-filters"></div>').appendTo(root),
				fields: [
					{
						fieldtype: "Link",
						options: "Employee",
						fieldname: "employee",
						label: __("Employee"),
						change: () => this.load(),
					},
					{ fieldtype: "Column Break" },
					{
						fieldtype: "Date",
						fieldname: "as_of",
						label: __("As Of"),
						default: frappe.datetime.get_today(),
						change: () => this.load(),
					},
					{ fieldtype: "Column Break" },
				],
			});
			this.filters.make();
			this.body = $('<div class="efs-body"></div>').appendTo(root);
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
					{
						fieldtype: "Link",
						options: "Employee",
						fieldname: "employee",
						label: __("Employee"),
						default: this.filters.get_value("employee"),
					},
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
			const employee = this.filters.get_value("employee");
			const as_of = this.filters.get_value("as_of") || frappe.datetime.get_today();
			const key = `${employee}|${as_of}`;
			if (key === this.key) return;
			this.key = key;
			if (!employee) {
				this.body.empty();
				return;
			}
			const token = ++this.token;
			this.body.html(`<div class="text-muted">${esc(__("Loading..."))}</div>`);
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
			const present = EFS_ORDER.filter((key) => d[key]);
			const filled = present.filter((key) => !d[key].empty);
			const empty = present.filter((key) => d[key].empty);
			this.body.empty().append(this.head(d));
			const figures = this.figures(d);
			if (figures) this.body.append(figures);
			if (filled.length) this.body.append(`<div class="efs-grid efs-cols-${filled.length === 4 ? 2 : Math.min(filled.length, 3)}">${filled.map((key) => this.card(key, d[key])).join("")}</div>`);
			if (empty.length) this.body.append(this.none(empty));
		}

		head(d) {
			const e = d.employee;
			const card = $(`<div class="frappe-card efs-head">
				<div class="efs-head-title">
					<h3 class="efs-name"></h3>
					<bdi class="text-muted">${esc(e.name)}</bdi>
					${e.status ? pill(e.status, "Employee Financial Summary") : ""}
				</div>
				<div class="efs-facts"></div>
			</div>`);
			card.find(".efs-name").text((e.employee_name || e.name).trim());
			const facts = [
				["Data", "designation", __("Designation"), local(e.designation)],
				["Data", "department", __("Department"), local(e.department)],
				["Data", "branch", __("Branch"), local(e.branch)],
				["Data", "nationality", __("Nationality"), local(e.nationality)],
				["Date", "date_of_joining", __("Date of Joining"), e.date_of_joining],
				["Date", "relieving_date", __("Relieving Date"), e.relieving_date],
				["Date", "date_of_birth", __("Date of Birth"), e.date_of_birth],
				["Date", "iqama_expiration_date", __("Iqama Expiry"), e.iqama_expiration_date],
			].filter((fact) => fact[3]);
			const per_column = Math.ceil(facts.length / 4);
			const fields = [];
			facts.forEach(([fieldtype, fieldname, label], i) => {
				if (i && i % per_column === 0) fields.push({ fieldtype: "Column Break" });
				fields.push({ fieldtype, fieldname, label, read_only: 1 });
			});
			const group = new frappe.ui.FieldGroup({ body: card.find(".efs-facts"), fields });
			group.make();
			group.set_values(Object.fromEntries(facts.map((fact) => [fact[1], fact[3]])));
			return card;
		}

		figures(d) {
			const leave = d.leave && !d.leave.empty && d.leave.rows.reduce((a, b) => (b.allocated > a.allocated ? b : a));
			const items = [
				d.salary && d.salary.structure && [__("Monthly Salary", null, "Employee"), money_text(d.salary.structure.wage)],
				d.loans && [__("Loans Balance"), money_text(d.loans.empty ? 0 : d.loans.balance)],
				d.eos && d.eos.estimate && [__("End of Service Estimate"), money_text(d.eos.estimate.amount)],
				leave && [__("Leave Balance", null, "Employee Financial Summary"), __("{0} days", [format_number(leave.balance, null, 2)]), local(leave.leave_type)],
			].filter(Boolean);
			if (!items.length) return null;
			const classic = frappe.ui.chart.is_classic({ type: "number" });
			const row = $('<div class="efs-figures"></div>');
			items.forEach(([label, value, sub]) => {
				const widget = $(`<div class="widget number-widget-box">
					<div class="widget-head"><div class="widget-label"><div class="widget-title"></div></div></div>
					<div class="widget-body"><div class="widget-content"></div></div>
				</div>`).appendTo(row);
				widget.find(".widget-title").text(label);
				const content = widget.find(".widget-content");
				if (classic) {
					$('<div class="number"></div>').text(value).appendTo(content);
				} else {
					frappe.ui.chart($("<div></div>").appendTo(content), { type: "number", title: "", card: false, value });
				}
				if (sub) $('<div class="card-stats grey-stat"></div>').text(sub).attr("title", sub).appendTo(content);
			});
			return row;
		}

		card(key, part) {
			const spec = EFS_CARDS[key];
			return `<div class="frappe-card efs-card">${this.card_head(spec.title(), spec)}${spec.body.call(this, part)}</div>`;
		}

		card_head(title, spec) {
			const action = spec
				? `<button class="btn btn-xs btn-default" data-efs-list="${esc(spec.list)}" data-efs-field="${esc(spec.field)}">${esc(__("Open List"))}</button>`
				: "";
			return `<div class="efs-card-head"><h5 class="efs-card-title">${esc(title)}</h5>${action}</div>`;
		}

		none(keys) {
			const links = keys
				.map((key) => {
					const spec = EFS_CARDS[key];
					return `<button class="btn btn-xs btn-default" data-efs-list="${esc(spec.list)}" data-efs-field="${esc(spec.field)}">${esc(spec.title())}</button>`;
				})
				.join("");
			return `<div class="frappe-card efs-card">${this.card_head(__("No Records in These Sections"))}<div class="efs-none">${links}</div></div>`;
		}

		table(key, rows, page) {
			const spec = EFS_TABLES[key];
			if (!rows.length) return `<div class="text-muted small">${esc(__("No Records Yet"))}</div>`;
			const heads = spec.heads().map((h, i) => `<th scope="col" class="${spec.num[i] ? "text-right" : ""}">${esc(h)}</th>`).join("");
			const more = page && page.has_more ? `<button class="btn btn-xs btn-default" data-efs-more="${key}">${esc(__("Show More"))}</button>` : "";
			return `<table class="table table-sm efs-table efs-list"><thead><tr>${heads}</tr></thead><tbody data-efs-rows="${key}">${rows
				.map((row) => this.row(spec, row))
				.join("")}</tbody></table>${more}`;
		}

		row(spec, row) {
			const heads = spec.heads();
			return `<tr>${spec
				.cells(row)
				.map((c, i) => `<td class="${spec.num[i] ? "text-right text-nowrap" : ""}" data-label="${esc(heads[i])}">${c}</td>`)
				.join("")}</tr>`;
		}
	}

	const esc = (v) => frappe.utils.escape_html(v == null ? "" : String(v));
	const money_text = (v) => format_currency(v || 0, "SAR");
	const money = (v) => `<bdi>${money_text(v)}</bdi>`;
	const day = (v) => (v ? `<bdi class="text-nowrap">${frappe.datetime.str_to_user(v)}</bdi>` : "");
	const days = (v) => `<bdi>${format_number(v || 0, null, 2)}</bdi>`;
	const form = (doctype, name, text) => frappe.utils.get_form_link(doctype, name, true, text ? esc(text) : null);
	const pill = (status, context) =>
		`<span class="indicator-pill no-indicator-dot whitespace-nowrap ${frappe.utils.guess_colour(status)}"><span>${esc(__(status, null, context))}</span></span>`;
	const month = (v) =>
		new Intl.DateTimeFormat(`${frappe.boot.lang}-u-ca-gregory-nu-latn`, { month: "long", year: "numeric" }).format(frappe.datetime.str_to_obj(v));
	const local = (v) => {
		if (!v) return "";
		const text = String(v).trim();
		const translated = __(text);
		if (translated !== text) return translated;
		const parts = text.split(" - ");
		const rtl = frappe.utils.is_rtl();
		const own = parts.filter((part) => /[؀-ۿ]/.test(part) === rtl);
		return parts.length > 1 && own.length ? own.join(" - ") : text;
	};
	const kv = (pairs) =>
		`<table class="table table-sm efs-table"><tbody>${pairs
			.map(
				([label, value, total]) =>
					`<tr class="${total ? "efs-total" : ""}"><th scope="row" class="${total ? "" : "text-muted"}">${esc(label)}</th><td class="text-right text-nowrap">${value}</td></tr>`
			)
			.join("")}</tbody></table>`;
	const caption = (text) => `<div class="efs-caption">${text}</div>`;
	const note = (text) => `<div class="efs-note text-muted">${text}</div>`;

	const EFS_ORDER = ["salary", "eos", "leave", "loans", "advances", "hajj", "advance_leave_salary"];

	const EFS_TABLES = {
		salary: {
			heads: () => [__("Month"), __("Gross Pay"), __("Deductions"), __("Net Pay")],
			num: [0, 1, 1, 1],
			cells: (s) => [form("Salary Slip", s.name, month(s.start_date)), money(s.gross_pay), money(s.total_deduction), money(s.net_pay)],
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
			cells: (a) => [form("Employee Advance", a.name), day(a.posting_date), pill(a.status), money(a.paid_amount), money(a.balance)],
		},
		leave: {
			heads: () => [__("Leave Type", null, "Employee Financial Summary"), __("Allocated"), __("Balance"), __("Valid Until")],
			num: [0, 1, 1, 0],
			cells: (l) => [esc(local(l.leave_type)), days(l.allocated), days(l.balance), day(l.to_date)],
		},
		hajj: {
			heads: () => [__("Leave Application"), __("From Date"), __("To Date"), __("Days")],
			num: [0, 0, 0, 1],
			cells: (t) => [form("Leave Application", t.name), day(t.from_date), day(t.to_date), days(t.total_leave_days)],
		},
		advance_leave_salary: {
			heads: () => [__("Document"), __("From Date"), __("To Date"), __("Status"), __("Amount")],
			num: [0, 0, 0, 0, 1],
			cells: (r) => [form("Advance Leave Salary", r.name), day(r.date_1), day(r.date_2), r.workflow_state ? pill(r.workflow_state) : "", money(r.amount)],
		},
		view_log: {
			heads: () => [__("Employee"), __("User"), __("Viewed On")],
			num: [0, 0, 0],
			cells: (r) => [`<bdi>${esc(r.reference_name)}</bdi>`, esc(r.viewed_by), `<bdi>${frappe.datetime.str_to_user(r.creation)}</bdi>`],
		},
		eos: {
			heads: () => [__("Document"), __("From Date"), __("To Date"), __("Status"), __("Amount")],
			num: [0, 0, 0, 0, 1],
			cells: (r) => [
				form("End of Service Settlement", r.name),
				day(r.date_1),
				day(r.date_2),
				r.workflow_state ? pill(r.workflow_state) : "",
				money(r.amount),
			],
		},
	};

	const EFS_CARDS = {
		salary: {
			title: () => __("Salary"),
			list: "Salary Slip",
			field: "employee",
			body(p) {
				const s = p.structure;
				const parts = s
					? `${note(`${esc(__("Salary Structure Assignment"))} <bdi>${form("Salary Structure Assignment", s.name, frappe.datetime.str_to_user(s.from_date))}</bdi>`)}${kv([
							...s.parts.map(([label, value]) => [__(label, null, "Salary Structure Assignment"), money(value)]),
							[__("Total Monthly Salary"), money(s.wage), true],
					  ])}`
					: "";
				return `${parts}${caption(esc(__("Salary Slips")))}${this.table("salary", p.list.rows, p.list)}`;
			},
		},
		loans: {
			title: () => __("Loans"),
			list: "Loan",
			field: "applicant",
			body(p) {
				const head = kv([
					[__("Open Loans"), `<bdi>${p.open}</bdi>`],
					[__("Loans Balance"), money(p.balance), true],
				]);
				const next = p.installments ? `${caption(esc(__("Next Installments")))}${this.table("installments", p.installments)}` : "";
				return `${head}${this.table("loans", p.rows)}${next}`;
			},
		},
		advances: {
			title: () => __("Employee Advances"),
			list: "Employee Advance",
			field: "employee",
			body(p) {
				return `${kv([
					[__("Number of Advances"), `<bdi>${p.count}</bdi>`],
					[__("Advances Balance"), money(p.balance), true],
				])}${this.table("advances", p.list.rows, p.list)}`;
			},
		},
		leave: {
			title: () => __("Leave Balance", null, "Employee Financial Summary"),
			list: "Leave Allocation",
			field: "employee",
			body(p) {
				return this.table("leave", p.rows);
			},
		},
		hajj: {
			title: () => __("Hajj Leave", null, "Employee Financial Summary"),
			list: "Leave Application",
			field: "employee",
			body(p) {
				const trips = p.rows.length ? this.table("hajj", p.rows) : "";
				return `${kv([
					[__("Allocated Days"), days(p.allocated)],
					[__("Days Taken"), days(p.taken)],
				])}${trips}`;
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
					? `${note(`${esc(__("Estimate As Of"))} ${day(e.end)}`)}${kv([
							[__("Years of Service"), `<bdi>${format_number(e.years, null, 2)}</bdi>`],
							[__("Days of Service"), `<bdi>${format_number(e.service_days, null, 0)}</bdi>`],
							[__("Award Days"), days(e.eos_days)],
							[__("Basic Wage"), money(e.wage)],
							[__("Daily Wage"), money(e.per_day)],
							[__("End of Service Estimate"), money(e.amount), true],
					  ])}`
					: "";
				const settled = p.list.rows.length ? `${caption(esc(__("Settlements")))}${this.table("eos", p.list.rows, p.list)}` : "";
				return `${estimate}${settled}`;
			},
		},
	};
})();
