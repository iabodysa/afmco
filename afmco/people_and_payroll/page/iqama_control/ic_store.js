// Copyright (c) 2026, AFMCO and contributors

const IC_DUPLICATE_WINDOW_DAYS = 60;

const IC_ROW_PAGES = 6;

Object.assign(IqamaControl.prototype, {
	_filters(except) {
		const filters = {};

		const floor = ic_scope_floor(this.scope.val());
		if (floor) filters[IC_AGE_FIELD] = [">=", floor];

		let statuses = this._status_range();
		const status = this.status.val();
		if (status && except !== "status" && statuses.includes(status)) statuses = [status];
		if (statuses.length !== IC_STATUSES.length) filters.status = ["in", statuses];

		if (except !== "risk" && this.risk === "none") {
			filters.iqama_expiration_date = ["is", "not set"];
		} else {
			const bounds = this._expiry_bounds(except);
			if (bounds.from && bounds.to) {
				filters.iqama_expiration_date = ["between", [bounds.from, bounds.to]];
			} else if (bounds.to) {
				filters.iqama_expiration_date = ["<=", bounds.to];
			} else if (bounds.from) {
				filters.iqama_expiration_date = [">=", bounds.from];
			}
		}

		if (except !== "fees" && this.missing_fees) {
			filters.work_permit_fee = ["<=", 0];
			filters.iqama_renewal_amount = ["<=", 0];
		}

		const corporation = this.corporation.get_value();
		if (corporation) filters.corporation = corporation;

		const cascade = this.project_cascade || { mode: "", value: "" };
		if (cascade.mode === "department" && except !== "project") {
			if (cascade.value && this.project_map && this.project_map[cascade.value]) {
				filters.department = ["in", this.project_map[cascade.value]];
			}
		} else if (cascade.mode === "cost_center" && except !== "cost_center") {
			if (cascade.value && this.cost_center_map && this.cost_center_map[cascade.value]) {
				filters.cost_center = ["in", this.cost_center_map[cascade.value]];
			}
		}

		const employee = this.employee.get_value();
		if (employee) filters.employee = employee;

		if (this.only_with_sadad.get_value()) filters.sadad_invoice = ["is", "set"];

		return filters;
	},

	_status_range() {
		let range = IC_STATUSES.slice();

		const settled = this.include_settled ? this.include_settled.get_value() : 0;
		if (!settled) {
			range = range.filter((status) => !IC_SETTLED.includes(status));
		}

		return range;
	},

	_widen_for_search() {
		if (!this._search_snapshot) {
			this._search_snapshot = {
				scope: this.scope.val(),
				scope_of_view: this.scope_of[this.view],
				status: this.status.val(),
				include_settled: this.include_settled ? this.include_settled.get_value() : 0,
				corporation: this.corporation ? this.corporation.get_value() : "",
				project_mode: this.project_cascade ? this.project_cascade.mode : "",
				project_value: this.project_cascade ? this.project_cascade.value : "",
				risk: this.risk,
				missing_fees: this.missing_fees,
				expiry_to: this.expiry_to ? this.expiry_to.get_value() : "",
				only_with_sadad: this.only_with_sadad ? this.only_with_sadad.get_value() : 0,
			};
		}

		this.scope.val("all");
		this.scope_of[this.view] = "all";
		this.status.val("");
		if (this.include_settled) this.include_settled.set_value(1);
		if (this.corporation) this.corporation.set_value("");
		if (this.project_cascade) {
			this.project_cascade.mode = "";
			this.project_cascade.value = "";
			this.project_cascade.open = false;
			if (this._repaint_project_cascade) this._repaint_project_cascade();
		}
		this.risk = "";
		this.missing_fees = false;
		if (this.expiry_to) this.expiry_to.set_value("");
		if (this.only_with_sadad) this.only_with_sadad.set_value(0);

		const base = this._search_snapshot;
		const widened = [];
		if (base.scope !== "all") widened.push("scope");
		if (base.status) widened.push("status");
		if (!base.include_settled) widened.push("include_settled");
		if (base.corporation) widened.push("corporation");
		if (base.project_mode) widened.push("project");
		if (base.risk) widened.push("risk");
		if (base.missing_fees) widened.push("missing_fees");
		if (base.expiry_to) widened.push("expiry_to");
		if (base.only_with_sadad) widened.push("only_with_sadad");
		this._search_widened = widened;
	},

	_restore_filters() {
		const snap = this._search_snapshot;
		if (!snap) return false;

		this.scope.val(snap.scope);
		this.scope_of[this.view] = snap.scope_of_view;
		this.status.val(snap.status);
		if (this.include_settled) this.include_settled.set_value(snap.include_settled);
		if (this.corporation) this.corporation.set_value(snap.corporation);
		if (this.project_cascade) {
			this.project_cascade.mode = snap.project_mode;
			this.project_cascade.value = snap.project_value;
			this.project_cascade.open = false;
			if (this._repaint_project_cascade) this._repaint_project_cascade();
		}
		this.risk = snap.risk;
		this.missing_fees = snap.missing_fees;
		if (this.expiry_to) this.expiry_to.set_value(snap.expiry_to);
		if (this.only_with_sadad) this.only_with_sadad.set_value(snap.only_with_sadad);

		this._search_snapshot = null;
		this._search_widened = [];
		return true;
	},

	_expiry_bounds(except) {
		const today = frappe.datetime.get_today();
		const shift = (days) => String(frappe.datetime.add_days(today, days)).slice(0, 10);
		let from = "";
		let to = "";

		const band = except !== "risk" && this.risk ? ic_band(this.risk) : null;
		if (band) {
			if (band.from !== undefined) from = shift(band.from);
			if (band.to !== undefined) to = shift(band.to);
		}

		const expiry_to = this.expiry_to.get_value();
		if (expiry_to && (!to || String(expiry_to) < to)) to = String(expiry_to);

		return { from: from, to: to };
	},

	_fetch_rows(filters, start, gathered) {
		start = start || 0;
		gathered = gathered || [];
		return frappe.db
			.get_list(IC_DOCTYPE, {
				fields: IC_FIELDS,
				filters: filters,
				order_by: "iqama_expiration_date asc, modified desc",
				limit: IC_ROW_LIMIT,
				limit_start: start,
			})
			.then((rows) => {
				rows = rows || [];
				const all = gathered.concat(rows);
				const page_full = rows.length === IC_ROW_LIMIT;
				const pages_done = all.length / IC_ROW_LIMIT;
				if (page_full && pages_done < IC_ROW_PAGES) {
					return this._fetch_rows(filters, start + IC_ROW_LIMIT, all);
				}
				this.rows_truncated = page_full;
				return all;
			});
	},

	refresh() {
		const newest = ic_newest_only(this, "_gen");
		const filters = this._filters();

		this.loading = true;
		this._paint_loading();

		Promise.all([
			this._fetch_rows(filters),
			this._count_by_status(),
			this._count_by_expiry(),
			this._count_missing_fees(),
			this._count_by_project(),
			this._count_by_cost_center(),
		])
			.then((answers) => {
				if (!newest()) return;
				this.loading = false;
				this.rows = answers[0] || [];
				this.tally = answers[1];
				this.expiry_counts = answers[2];
				this.missing_count = answers[3];
				this.project_counts = answers[4];
				this.cost_center_counts = answers[5];
				if (this._repaint_project_cascade) this._repaint_project_cascade();
				this.shown = this.shown || IC_PAGE_ROWS;
				this.duplicates = null;

				const names = new Set(this.rows.map((row) => row.name));
				this.selected.forEach((name) => {
					if (!names.has(name)) this.selected.delete(name);
				});
				if (this.focus && !names.has(this.focus)) this.focus = null;

				this._repaint_data();
				this._paint_truncation();
				this._load_nitaqat();
			})
			.catch((error) => {
				if (!newest()) return;
				this.loading = false;
				console.error("iqama_control refresh failed:", error);
				const detail =
					(error instanceof Error && error.message) ||
					ic_error_text(error, t("load_failed_reason"));
				this._render_error(detail);
			});
	},

	_count_by_status() {
		return frappe.db
			.get_list(IC_DOCTYPE, {
				fields: ["status", { COUNT: "name", as: "count" }],
				filters: this._filters("status"),
				group_by: "status",
				limit: 0,
			})
			.then((rows) => {
				const tally = {};
				(rows || []).forEach((row) => (tally[row.status] = cint(row.count)));
				return tally;
			})
			.catch((error) => {
				console.error("iqama_control _count_by_status failed:", error);
				return null;
			});
	},

	_count_by_expiry() {
		return frappe.db
			.get_list(IC_DOCTYPE, {
				fields: ["iqama_expiration_date", { COUNT: "name", as: "count" }],
				filters: this._filters("risk"),
				group_by: "iqama_expiration_date",
				limit: 0,
			})
			.then((rows) => this._bucket_expiry(rows || []))
			.catch((error) => {
				console.error("iqama_control _count_by_expiry failed:", error);
				return null;
			});
	},

	_bucket_expiry(rows) {
		const today = frappe.datetime.get_today();
		const counts = { none: 0 };
		IC_RISK.forEach((segment) => (counts[segment.key] = 0));
		IC_OVERDUE_BUCKETS.forEach((bucket) => (counts[bucket.key] = 0));

		rows.forEach((row) => {
			const count = cint(row.count);
			if (!row.iqama_expiration_date) {
				counts.none += count;
				return;
			}
			const days = cint(frappe.datetime.get_day_diff(row.iqama_expiration_date, today));
			const risk = ic_band_of(IC_RISK, days);
			const bucket = ic_band_of(IC_OVERDUE_BUCKETS, days);
			if (risk) counts[risk.key] += count;
			if (bucket && (!risk || bucket.key !== risk.key)) counts[bucket.key] += count;
		});

		return counts;
	},

	_count_by_project() {
		return frappe.db
			.get_list(IC_DOCTYPE, {
				fields: ["department", { COUNT: "name", as: "count" }],
				filters: this._filters("project"),
				group_by: "department",
				limit: 0,
			})
			.then((rows) => {
				const tally = {};
				const map = {};
				(rows || []).forEach((row) => {
					const label = ic_project_label(row);
					if (!label) return;
					tally[label] = (tally[label] || 0) + cint(row.count);
					if (!map[label]) map[label] = [];
					if (row.department) map[label].push(row.department);
				});
				this.project_map = map;
				this.project_options = Object.keys(map).sort();
				return tally;
			})
			.catch((error) => {
				console.error("iqama_control _count_by_project failed:", error);
				return null;
			});
	},

	_count_by_cost_center() {
		return frappe.db
			.get_list(IC_DOCTYPE, {
				fields: ["cost_center", { COUNT: "name", as: "count" }],
				filters: this._filters("cost_center"),
				group_by: "cost_center",
				limit: 0,
			})
			.then((rows) => {
				const tally = {};
				const map = {};
				(rows || []).forEach((row) => {
					if (!row.cost_center) return;
					const label = ic_project_label(row.cost_center);
					if (!label) return;
					tally[label] = (tally[label] || 0) + cint(row.count);
					if (!map[label]) map[label] = [];
					map[label].push(row.cost_center);
				});
				this.cost_center_map = map;
				this.cost_center_options = Object.keys(map).sort();
				return tally;
			})
			.catch((error) => {
				console.error("iqama_control _count_by_cost_center failed:", error);
				return null;
			});
	},

	_count_missing_fees() {
		const filters = Object.assign({}, this._filters("fees"), {
			work_permit_fee: ["<=", 0],
			iqama_renewal_amount: ["<=", 0],
		});
		return frappe.db
			.count(IC_DOCTYPE, { filters: filters })
			.then((count) => cint(count))
			.catch((error) => {
				console.error("iqama_control _count_missing_fees failed:", error);
				return null;
			});
	},

	_render_error(detail) {
		this._park();
		this._built = null;
		this.$view.removeClass("is-loading").empty();
		const $box = $('<div class="ic-error" role="alert"></div>').appendTo(this.$view);
		$('<div class="ic-error-title"></div>').text(t("load_failed_title")).appendTo($box);
		$('<div class="ic-error-detail"></div>').text(detail).appendTo($box);
		$('<button class="btn btn-sm btn-default"></button>')
			.text(t("retry"))
			.on("click", (event) => {
				$(event.currentTarget).prop("disabled", true);
				this.refresh();
			})
			.appendTo($box);
	},

	_paint_loading() {
		this.$view.toggleClass("is-loading", Boolean(this.loading));
		if (!this.loading) return;
		if (this.$view.children().length && !this.$view.find(".ic-error").length) return;
		this.$view.empty();
		$('<div class="ic-empty text-muted"></div>').text(t("loading")).appendTo(this.$view);
	},

	_paint_truncation() {
		this.$view.find("[data-ic-row-cap]").remove();
		if (!this.rows_truncated) return;
		$('<div class="ic-truncated" data-ic-row-cap="1"></div>')
			.text(t("rows_truncated", IC_ROW_LIMIT * IC_ROW_PAGES))
			.appendTo(this.$view);
	},

	_load_nitaqat() {
		if (!IC_NITAQAT_FIELD) return;
		const corporations = Array.from(
			new Set(this.rows.map((row) => row.corporation).filter(Boolean))
		);
		if (!corporations.length) return;

		const newest = ic_newest_only(this, "_bandgen");
		frappe.db
			.get_list("Corporation", {
				fields: ["name", IC_NITAQAT_FIELD],
				filters: { name: ["in", corporations] },
				limit: IC_ROW_LIMIT,
			})
			.then((rows) => {
				if (!newest()) return;
				const map = {};
				(rows || []).forEach((row) => {
					if (row[IC_NITAQAT_FIELD]) map[row.name] = row[IC_NITAQAT_FIELD];
				});
				this.nitaqat = map;
				this._repaint_data();
				this._paint_truncation();
			})
			.catch((error) => console.error("iqama_control _load_nitaqat failed:", error));
	},

	_load_history(row) {
		if (this.history[row.name]) return Promise.resolve(this.history[row.name]);

		const newest = ic_newest_only(this, "_histgen");
		return new Promise((resolve) => {
			frappe.call({
				method: "frappe.desk.form.load.get_docinfo",
				args: { doctype: IC_DOCTYPE, name: row.name },
				callback: (response) => {
					if (!newest()) return resolve([]);
					const entries = this._history_entries(row, (response && response.docinfo) || {});
					this.history[row.name] = entries;
					resolve(entries);
				},
				error: (error) => {
					console.error("iqama_control _load_history failed:", error);
					this.history[row.name] = [];
					resolve([]);
				},
			});
		});
	},

	_load_users(emails) {
		if (!this.users) this.users = {};
		const wanted = Array.from(new Set(emails.filter(Boolean))).filter(
			(email) => this.users[email] === undefined
		);
		if (!wanted.length) return Promise.resolve(this.users);

		wanted.forEach((email) => (this.users[email] = null));
		return frappe.db
			.get_list("User", {
				filters: [["name", "in", wanted]],
				fields: ["name", "full_name", "user_image"],
				limit: 0,
			})
			.then((rows) => {
				(rows || []).forEach((entry) => (this.users[entry.name] = entry));
				return this.users;
			})
			.catch((error) => {
				console.error("iqama_control _load_users failed:", error);
				return this.users;
			});
	},

	_load_employee_photos(rows) {
		if (!this.employee_photos) this.employee_photos = {};
		const wanted = Array.from(new Set(rows.map((row) => row.employee).filter(Boolean))).filter(
			(employee) => this.employee_photos[employee] === undefined
		);
		if (!wanted.length) return Promise.resolve(this.employee_photos);

		wanted.forEach((employee) => (this.employee_photos[employee] = null));
		const newest = ic_newest_only(this, "_photogen");
		return frappe.db
			.get_list("Employee", {
				filters: [["name", "in", wanted]],
				fields: ["name", "image"],
				limit: 0,
			})
			.then((answers) => {
				if (!newest()) return this.employee_photos;
				wanted.forEach((employee) => (this.employee_photos[employee] = ""));
				(answers || []).forEach((entry) => {
					this.employee_photos[entry.name] = entry.image || "";
				});
				this._repaint_data();
				this._paint_truncation();
				return this.employee_photos;
			})
			.catch((error) => {
				console.error("iqama_control _load_employee_photos failed:", error);
				return this.employee_photos;
			});
	},

	_employee_photo(employee) {
		return (this.employee_photos && this.employee_photos[employee]) || "";
	},

	_photo_failed(employee) {
		if (!this.employee_photos || !employee) return;
		if (!this.employee_photos[employee]) return;
		this.employee_photos[employee] = "";
		this._repaint_data();
		this._paint_truncation();
	},

	_user_of(email) {
		return (this.users && this.users[email]) || null;
	},

	_user_name(email) {
		const user = this._user_of(email);
		return (user && user.full_name) || email || "";
	},

	_history_entries(row, docinfo) {
		const entries = [];

		(docinfo.versions || []).forEach((version) => {
			let data = {};
			try {
				data = JSON.parse(version.data || "{}");
			} catch (error) {
				console.warn("iqama_control version data unparsable:", error);
				data = {};
			}
			(data.changed || []).forEach((change) => {
				const fieldname = change[0];
				if (!IC_FIELD_LABELS[fieldname]) return;
				entries.push({
					when: version.creation,
					who: version.owner,
					label: ic_label(IC_FIELD_LABELS[fieldname]),
					fieldname: fieldname,
					from: change[1],
					to: change[2],
				});
			});
		});

		(docinfo.comments || []).forEach((comment) => {
			entries.push({
				when: comment.creation,
				who: comment.owner,
				label: t("comment"),
				to: strip_html(comment.content || ""),
			});
		});

		entries.push({
			when: row.creation,
			who: row.owner,
			label: t("created"),
			to: row.name,
		});

		return entries.sort((a, b) => String(b.when).localeCompare(String(a.when)));
	},

	_is_settled(row) {
		return IC_SETTLED.includes(row.status);
	},

	_is_pickable(row) {
		return Boolean(row) && !this._is_settled(row);
	},

	_is_blocked(row) {
		if (this._is_settled(row)) return false;
		return Boolean(
			cint(row.iqama_renewal_issue) ||
				row.status === IC_BLOCKED_STATUS ||
				!IC_ALLOWED_EMPLOYEE_STATUS.includes(row.employee_status)
		);
	},

	_is_working(row) {
		return this.can_write && IC_WORKING_STATES.includes(row.status);
	},

	_duplicate_names() {
		const by_employee = {};
		this.rows.forEach((row) => {
			if (!row.employee) return;
			(by_employee[row.employee] = by_employee[row.employee] || []).push(row);
		});

		const flagged = {};
		Object.keys(by_employee).forEach((employee) => {
			const rows = by_employee[employee];
			const paired = rows.some((row, index) =>
				rows.some(
					(other, other_index) =>
						index !== other_index && this._within_duplicate_window(row, other)
				)
			);
			if (paired) flagged[employee] = true;
		});
		return flagged;
	},

	_within_duplicate_window(a, b) {
		if (!a.iqama_expiration_date || !b.iqama_expiration_date) return false;
		const days = Math.abs(
			cint(frappe.datetime.get_day_diff(a.iqama_expiration_date, b.iqama_expiration_date))
		);
		return days <= IC_DUPLICATE_WINDOW_DAYS;
	},

	_is_duplicate(row) {
		if (!this.duplicates) this.duplicates = this._duplicate_names();
		return Boolean(row.employee) && Boolean(this.duplicates[row.employee]);
	},

	_sibling_records(row) {
		if (!row || !row.employee || !row.iqama_expiration_date) return Promise.resolve([]);
		return frappe.db
			.get_list(IC_DOCTYPE, {
				fields: ["name", "status", "pr_status", "pr_reference", "pr_reference_2"],
				filters: {
					employee: row.employee,
					iqama_expiration_date: row.iqama_expiration_date,
					name: ["!=", row.name],
					status: ["not in", IC_SETTLED],
				},
				limit: IC_ROW_LIMIT,
			})
			.catch((error) => {
				console.error("iqama_control _sibling_records failed:", error);
				return [];
			});
	},

	_visible_rows() {
		return this.rows;
	},

	_by_expiry(rows) {
		return rows.slice().sort((a, b) => ic_days_left(a) - ic_days_left(b));
	},

	_sorted_rows(rows) {
		if (this.sort_by !== "project") return this._by_expiry(rows);
		return rows.slice().sort((a, b) => {
			const cmp = String(ic_project_label(a)).localeCompare(String(ic_project_label(b)));
			return cmp !== 0 ? cmp : ic_days_left(a) - ic_days_left(b);
		});
	},

	_page_rows(rows) {
		return rows.slice(0, this.shown || IC_PAGE_ROWS);
	},

	_due_amount(rows) {
		return rows.reduce(
			(sum, row) => sum + flt(row.work_permit_fee) + flt(row.iqama_renewal_amount),
			0
		);
	},

	_type_amount(rows, payment_type) {
		const config = IC_PAYMENT_TYPES[payment_type];
		if (!config) return 0;
		return (rows || []).reduce((sum, row) => sum + flt(row[config.amount_field]), 0);
	},

	_status_counts() {
		const counts = {};
		this._status_range().forEach((status) => {
			counts[status] = this.tally ? cint(this.tally[status]) : null;
		});
		return counts;
	},

	_population() {
		if (!this.tally) return null;
		const counts = this._status_counts();
		return Object.keys(counts).reduce((sum, status) => sum + cint(counts[status]), 0);
	},

	_list_total() {
		const status = this.status.val();
		if (!status) return this._population();
		const counts = this._status_counts();
		return counts[status] === undefined ? null : counts[status];
	},

	_expiry_count(key) {
		if (!this.expiry_counts) return null;
		return cint(this.expiry_counts[key]);
	},

	_expiry_total() {
		if (!this.expiry_counts) return null;
		return IC_RISK.reduce(
			(sum, band) => sum + cint(this.expiry_counts[band.key]),
			cint(this.expiry_counts.none)
		);
	},

	_tile_count(tile) {
		if (tile.risk) return this._expiry_count(tile.risk);
		const counts = this._status_counts();
		return counts[tile.status] === undefined ? null : counts[tile.status];
	},

	_tile_total(tile) {
		return tile.risk ? this._expiry_total() : this._meter_total();
	},

	_meter_total() {
		return this._population();
	},

	_dimension_mode() {
		const keys = IC_PROJECT_MODES.map((entry) => entry.key);
		return keys.includes(this.dim_mode) ? this.dim_mode : keys[0];
	},

	_dimension_counts(mode) {
		return mode === "cost_center" ? this.cost_center_counts : this.project_counts;
	},

	_dimension_series(mode) {
		const counts = this._dimension_counts(mode);
		if (!counts) return null;
		return Object.keys(counts)
			.map((label) => ({ key: label, label: label, value: cint(counts[label]) }))
			.filter((entry) => entry.value)
			.sort((a, b) => b.value - a.value);
	},

	_dimension_total(mode) {
		const series = this._dimension_series(mode);
		if (!series) return null;
		return series.reduce((sum, entry) => sum + entry.value, 0);
	},

	_needs_today() {
		return this._by_expiry(
			this.rows.filter((row) => this._is_working(row) && ic_days_left(row) <= IC_CRITICAL_DAYS)
		);
	},

	_step_rows(statuses) {
		const wanted = Array.isArray(statuses) ? statuses : [statuses];
		return this._by_expiry(this.rows.filter((row) => wanted.includes(row.status)));
	},

	_step_count(counts, statuses) {
		if (!this.tally) return null;
		const range = this._status_range();
		const wanted = statuses || [];
		if (wanted.some((status) => !range.includes(status))) return null;
		return wanted.reduce((sum, status) => sum + cint(counts[status]), 0);
	},

	_selected_rows() {
		return this.rows.filter((row) => this.selected.has(row.name));
	},

	_row(name) {
		return this.rows.find((row) => row.name === name) || null;
	},
});
