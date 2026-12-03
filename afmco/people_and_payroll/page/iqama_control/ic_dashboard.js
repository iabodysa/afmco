// Copyright (c) 2026, AFMCO and contributors

const IC_SHARE_FLOOR = 0.02;

function ic_meter($card, count, total) {
	if (!total) return null;
	const share = Math.round((cint(count) / total) * 100);
	const $meter = $('<div class="ic-meter"></div>').appendTo($card);
	const $track = $('<span class="ic-meter-track"></span>').appendTo($meter);
	$('<span class="ic-meter-fill"></span>').css("inline-size", `${share}%`).appendTo($track);
	$('<span class="ic-meter-share"></span>')
		.text(t("share_of", ic_count(share), ic_count(total)))
		.appendTo($meter);
	return $meter;
}

Object.assign(IqamaControl.prototype, {
	_render_dashboard() {
		const $board = $('<div class="ic-board"></div>').appendTo(this.$view);
		this.$narrow = $('<p class="ic-board-narrow text-muted"></p>').appendTo($board);
		this.$kpi = $('<div class="ic-kpi"></div>').appendTo($board);
		this.$charts = $('<div class="ic-charts"></div>').appendTo($board);
		this.$today = $('<div class="ic-today"></div>').appendTo($board);

		this._paint_narrowings(this.$narrow);
		this._paint_kpi(this.$kpi);
		this._paint_charts(this.$charts);
		this._paint_today(this.$today);
	},

	_repaint_dashboard() {
		this._repaint(this.$narrow, ($el) => this._paint_narrowings($el));
		this._repaint(this.$kpi, ($el) => this._paint_kpi($el));
		this._repaint(this.$charts, ($el) => this._paint_charts($el));
		this._repaint(this.$today, ($el) => this._paint_today($el));
	},

	_paint_narrowings($el) {
		$el.text(this._dashboard_narrowings().join("  ·  "));
	},

	_dashboard_narrowings() {
		const parts = [];

		const corporation = this.corporation.get_value();
		if (corporation) parts.push(`${t("f_corporation")}: ${corporation}`);

		const cascade = this.project_cascade || { mode: "", value: "" };
		if (cascade.mode && cascade.value) {
			const label = cascade.mode === "cost_center" ? t("f_cost_center") : t("f_department");
			parts.push(`${label}: ${cascade.value}`);
		}

		const employee = this.employee.get_value();
		if (employee) parts.push(`${t("f_employee")}: ${employee}`);

		if (this.only_with_sadad.get_value()) parts.push(t("f_with_sadad"));
		if (this.include_settled.get_value()) parts.push(t("f_include_settled"));

		return parts;
	},

	_paint_kpi($strip) {
		IC_TILES.forEach((tile) => {
			const count = this._tile_count(tile);
			const total = this._tile_total(tile);
			const $card = $('<button class="ic-kpi-card" type="button"></button>')
				.addClass(tile.risk ? `ic-kpi-card--${tile.risk}` : "")
				.on("click", () => this._open_tile(tile))
				.appendTo($strip);

			$('<span class="ic-kpi-label"></span>').text(ic_label(tile.label)).appendTo($card);
			$('<span class="ic-kpi-value ic-num"></span>').text(ic_count_or_wait(count)).appendTo($card);
			const $meter = ic_meter($card, count, total);
			if ($meter && tile.risk) {
				$meter.addClass("ic-meter--risk");
				$meter.find(".ic-meter-share").attr("title", t("of_dated_records"));
			}
		});
	},

	_open_tile(tile) {
		this.focus = null;
		if (tile.risk) this.risk = tile.risk;
		else this.status.val(tile.status);
		this.scope_of.triage = this.scope.val();
		this.view = "triage";
		this.refresh();
	},

	_paint_charts($band) {
		this._render_overdue_chart($band);
		this._render_share_chart($band);
		this._render_dimension_chart($band);
	},

	_overdue_series() {
		if (!this.expiry_counts) return null;
		const series = IC_OVERDUE_BUCKETS.map((bucket) => ({
			key: bucket.key,
			label: ic_label(bucket.label),
			value: cint(this.expiry_counts[bucket.key]),
		}));
		series.push({
			key: "none",
			label: t("no_expiry"),
			value: cint(this.expiry_counts.none),
		});
		return series;
	},

	_render_overdue_chart($band) {
		const $card = $('<div class="ic-chart-card ic-chart-card--wide"></div>').appendTo($band);
		$('<h3 class="ic-chart-title"></h3>').text(t("chart_overdue")).appendTo($card);

		const series = this._overdue_series();
		if (!series) {
			$('<div class="ic-empty text-muted"></div>').text(t("loading")).appendTo($card);
			return;
		}
		if (!series.some((entry) => entry.value)) {
			$('<div class="ic-empty text-muted"></div>').text(t("chart_empty")).appendTo($card);
			return;
		}

		const total = this._expiry_total();
		const $plot = $('<div class="ic-hbars"></div>').appendTo($card);

		series.forEach((entry) => {
			const share = total ? Math.round((entry.value / total) * 100) : 0;
			const $row = $('<button class="ic-hbar" type="button"></button>')
				.attr("title", `${entry.label}  ·  ${entry.value}`)
				.on("click", () => this._open_bucket(entry.key))
				.appendTo($plot);
			$('<span class="ic-hbar-label"></span>').text(entry.label).appendTo($row);
			const $track = $('<span class="ic-hbar-track"></span>').appendTo($row);
			$('<span class="ic-hbar-fill"></span>')
				.addClass(`ic-hbar-fill--${entry.key}`)
				.css("inline-size", `${share}%`)
				.appendTo($track);
			const $value = $('<span class="ic-hbar-value ic-num"></span>').appendTo($row);
			$('<span class="ic-hbar-count"></span>').text(ic_count(entry.value)).appendTo($value);
			if (total) {
				$('<span class="ic-meter-share"></span>')
					.text(t("share_of", ic_count(share), ic_count(total)))
					.appendTo($value);
			}
		});
	},

	_open_bucket(key) {
		this.focus = null;
		this.risk = key;
		this.scope_of.triage = this.scope.val();
		this.view = "triage";
		this.refresh();
	},

	_share_slices() {
		const counts = this._status_counts();
		const total = this._population();
		if (!total) return null;

		const ranked = this._status_range()
			.filter((status) => cint(counts[status]))
			.map((status) => ({ key: status, label: ic_label(status), value: cint(counts[status]) }))
			.sort((a, b) => b.value - a.value);

		if (this.share_expanded) return ranked;

		const big = ranked.filter((slice) => slice.value / total >= IC_SHARE_FLOOR);
		const small = ranked.filter((slice) => slice.value / total < IC_SHARE_FLOOR);
		if (small.length < 2) return ranked;

		big.push({
			key: "other",
			label: t("other_statuses", ic_count(small.length)),
			value: small.reduce((sum, slice) => sum + slice.value, 0),
			members: small,
		});
		return big;
	},

	_render_share_chart($band) {
		const $card = $('<div class="ic-chart-card ic-chart-card--share"></div>').appendTo($band);
		const total = this._population();
		$('<h3 class="ic-chart-title"></h3>')
			.text(t("chart_status", ic_count_or_wait(total)))
			.appendTo($card);

		const slices = this._share_slices();
		if (!slices || !slices.length) {
			$('<div class="ic-empty text-muted"></div>').text(t("nothing_to_share")).appendTo($card);
			return;
		}

		const $stack = $('<div class="ic-stack"></div>')
			.attr("role", "img")
			.attr("aria-label", t("chart_status", ic_count(total)))
			.appendTo($card);

		slices.forEach((slice, index) => {
			$('<span class="ic-stack-part"></span>')
				.addClass(`ic-stack-part--${slice.key === "other" ? "other" : index + 1}`)
				.attr("title", `${slice.label}  ·  ${slice.value}`)
				.css("flex-grow", String(slice.value))
				.appendTo($stack);
		});

		const $list = $('<ul class="ic-share-list"></ul>').appendTo($card);
		slices.forEach((slice, index) => {
			const $row = $('<li class="ic-share-row"></li>').appendTo($list);
			$('<span class="ic-share-key"></span>')
				.addClass(`ic-share-key--${slice.key === "other" ? "other" : index + 1}`)
				.appendTo($row);

			const $text = $('<button class="ic-share-text" type="button"></button>')
				.attr("title", slice.members ? slice.members.map((one) => one.label).join("  ·  ") : slice.label)
				.on("click", () => this._open_slice(slice))
				.appendTo($row);
			$('<span class="ic-share-name"></span>').text(slice.label).appendTo($text);
			$('<span class="ic-share-count ic-num"></span>')
				.text(`${ic_count(slice.value)}  ·  ${ic_count(Math.round((slice.value / total) * 100))}%`)
				.appendTo($text);
		});
	},

	_dimension_slices(mode) {
		const series = this._dimension_series(mode);
		const total = this._dimension_total(mode);
		if (!series || !total || this.dim_expanded) return series;

		const big = series.filter((entry) => entry.value / total >= IC_SHARE_FLOOR);
		const small = series.filter((entry) => entry.value / total < IC_SHARE_FLOOR);
		if (small.length < 2) return series;

		big.push({
			key: "other",
			label: t("other_statuses", ic_count(small.length)),
			value: small.reduce((sum, entry) => sum + entry.value, 0),
			members: small,
		});
		return big;
	},

	_render_dimension_chart($band) {
		const mode = this._dimension_mode();
		const name = mode === "cost_center" ? t("f_cost_center") : t("f_department");
		const total = this._dimension_total(mode);
		const $card = $('<div class="ic-chart-card ic-chart-card--dim"></div>').appendTo($band);

		const $head = $('<div class="ic-dim-head"></div>').appendTo($card);
		$('<h3 class="ic-chart-title"></h3>')
			.text(t("chart_dimension", name, ic_count_or_wait(total)))
			.appendTo($head);

		const $modes = $('<div class="ic-dim-modes"></div>').appendTo($head);
		IC_PROJECT_MODES.forEach((entry) => {
			$('<button class="ic-dim-mode" type="button"></button>')
				.toggleClass("is-on", entry.key === mode)
				.text(t(entry.label_key))
				.on("click", () => {
					this.dim_mode = entry.key;
					this.dim_expanded = false;
					this._repaint(this.$charts, ($el) => this._paint_charts($el));
				})
				.appendTo($modes);
		});

		const slices = this._dimension_slices(mode);
		if (!slices) {
			$('<div class="ic-empty text-muted"></div>').text(t("loading")).appendTo($card);
			return;
		}
		if (!slices.length || !total) {
			$('<div class="ic-empty text-muted"></div>').text(t("nothing_to_share")).appendTo($card);
			return;
		}

		const $stack = $('<div class="ic-stack"></div>')
			.attr("role", "img")
			.attr("aria-label", t("chart_dimension", name, ic_count(total)))
			.appendTo($card);

		slices.forEach((slice, index) => {
			$('<span class="ic-stack-part"></span>')
				.addClass(`ic-stack-part--${slice.key === "other" ? "other" : (index % 9) + 1}`)
				.attr("title", `${slice.label}  ·  ${slice.value}`)
				.css("flex-grow", String(slice.value))
				.appendTo($stack);
		});

		const $list = $('<ul class="ic-share-list"></ul>').appendTo($card);
		slices.forEach((slice, index) => {
			const $row = $('<li class="ic-share-row"></li>').appendTo($list);
			$('<span class="ic-share-key"></span>')
				.addClass(`ic-share-key--${slice.key === "other" ? "other" : (index % 9) + 1}`)
				.appendTo($row);

			const $text = $('<button class="ic-share-text" type="button"></button>')
				.attr("title", slice.members ? slice.members.map((one) => one.label).join("  ·  ") : slice.label)
				.on("click", () => this._open_dimension(mode, slice))
				.appendTo($row);
			$('<span class="ic-share-name"></span>').text(slice.label).appendTo($text);
			$('<span class="ic-share-count ic-num"></span>')
				.text(`${ic_count(slice.value)}  ·  ${ic_count(Math.round((slice.value / total) * 100))}%`)
				.appendTo($text);
		});
	},

	_open_dimension(mode, slice) {
		if (slice.members) {
			this.dim_expanded = true;
			this._repaint(this.$charts, ($el) => this._paint_charts($el));
			return;
		}
		this.project_cascade = this.project_cascade || { open: false, mode: "", value: "" };
		this.project_cascade.mode = mode;
		this.project_cascade.value = slice.label;
		this.focus = null;
		this.scope_of.triage = this.scope.val();
		this.view = "triage";
		this.refresh();
	},

	_open_slice(slice) {
		if (slice.members) {
			this.share_expanded = true;
			this._repaint(this.$charts, ($el) => this._paint_charts($el));
			return;
		}
		this._open_tile({ status: slice.key });
	},

	_paint_today($band) {
		const $card = $('<div class="ic-today-card"></div>').appendTo($band);
		const rows = this._needs_today();

		const $head = $('<div class="ic-today-head"></div>').appendTo($card);
		$('<h3 class="ic-today-title"></h3>').text(t("needs_today")).appendTo($head);
		$('<span class="ic-today-count ic-num"></span>')
			.text(t("showing_of", ic_count(Math.min(rows.length, IC_TABLE_ROWS)), ic_count(rows.length)))
			.appendTo($head);
		$('<span class="ic-today-gap"></span>').appendTo($head);

		$('<button class="ic-today-all" type="button"></button>')
			.text(t("open_full_list"))
			.on("click", () => {
				this.focus = null;
				this.risk = "";
				this.status.val("");
				this.scope_of.triage = this.scope.val();
				this.view = "triage";
				this.refresh();
			})
			.appendTo($head);

		if (!rows.length) {
			this._empty_state($card, t("today_empty"));
			return;
		}

		const $rows = $('<div class="ic-today-rows"></div>').appendTo($card);
		rows.slice(0, IC_TABLE_ROWS).forEach((row) => this._render_today_row($rows, row));
	},

	_render_today_row($rows, row) {
		const state = ic_expiry_state(row);
		const due = this._due_amount([row]);
		const name = ic_row_name(row);
		const status = ic_label(row.status || "");
		const $row = $('<div class="ic-today-row"></div>')
			.attr("data-row", row.name)
			.on("click", () => this._focus_row(row.name))
			.appendTo($rows);

		$('<span class="ic-today-face"></span>')
			.toggleClass("ic-avatar--word", ic_is_arabic(name))
			.text(ic_initials(name))
			.appendTo($row);
		$('<span class="ic-today-name"></span>').attr("title", name).text(name).appendTo($row);

		const $detail = $('<span class="ic-today-detail"></span>').appendTo($row);
		$('<span class="ic-today-days ic-num"></span>')
			.addClass(`ic-days--${ic_urgency(ic_days_left(row))}`)
			.attr("title", state.long)
			.text(state.short)
			.appendTo($detail);
		$('<span class="ic-today-due ic-num"></span>')
			.toggleClass("ic-money-value--none", !ic_has_amount(due))
			.attr("title", t("due"))
			.text(ic_money_or_none(due))
			.appendTo($detail);

		$('<span class="ic-today-status indicator-pill"></span>')
			.addClass(`ic-pill--${ic_status_tone(row.status)}`)
			.attr("title", status)
			.text(status)
			.appendTo($row);

		$('<button class="ic-today-open" type="button"></button>')
			.text(t("open"))
			.on("click", (event) => {
				event.stopPropagation();
				this._focus_row(row.name);
			})
			.appendTo($row);
	},
});
