// Copyright (c) 2026, AFMCO and contributors

Object.assign(IqamaControl.prototype, {
	_render_triage() {
		const $wrap = $('<div class="ic-tri-wrap"></div>').appendTo(this.$view);
		const $grid = $('<div class="ic-triage"></div>').appendTo($wrap);
		this.$rail = $('<nav class="ic-rail"></nav>').appendTo($grid);
		this.$list = $('<div class="ic-list"></div>').appendTo($grid);
		this.$detail = $('<section class="ic-detail"></section>').appendTo($grid);

		this._paint_region(this.$rail, ($el) => this._paint_triage_rail($el));
		this._paint_region(this.$list, ($el) => this._paint_list($el));
		this._paint_region(this.$detail, ($el) => this._paint_detail($el));
	},

	_repaint_triage() {
		this._repaint(this.$rail, ($el) => this._paint_triage_rail($el));
		this._repaint(this.$list, ($el) => this._paint_list($el));
		this._repaint(this.$detail, ($el) => this._paint_detail($el));
	},

	_paint_triage_rail($rail) {
		this._paint_rail($rail);
		$('<div class="ic-rail-filters" data-ic-filters data-ic-slot="rail"></div>').appendTo($rail);
	},

	_is_wide() {
		if (!window.matchMedia) return true;
		return window.matchMedia("(min-width: 1024px)").matches;
	},

	_paint_rail($rail) {
		this._status_select("ic-rail-select").appendTo($rail);

		const $saved = $('<div class="ic-rail-list"></div>').appendTo($rail);
		const counts = this._status_counts();
		const held = this.status.val();

		this._rail_row($saved, "", t("all_statuses"), this._population(), !held);
		this._status_range().forEach((status) => {
			const count = counts[status];
			this._rail_row($saved, status, ic_label(status), count, held === status);
		});

		return $rail;
	},

	_rail_row($saved, status, label, count, on) {
		const $row = $('<button class="ic-rail-row" type="button"></button>')
			.toggleClass("is-on", on)
			.on("click", () => {
				this.status.val(status);
				this.focus = null;
				this.refresh();
			})
			.appendTo($saved);

		$('<span class="ic-rail-dot"></span>')
			.addClass(status ? `ic-dot--${ic_status_tone(status)}` : "ic-dot--all")
			.appendTo($row);
		$('<span class="ic-rail-label"></span>').text(label).appendTo($row);
		$('<span class="ic-rail-count ic-num"></span>').text(ic_count_or_wait(count)).appendTo($row);
		return $row;
	},

	_paint_list($list) {
		const rows = this._sorted_rows(this._visible_rows());
		const page = this._page_rows(rows);

		this._load_employee_photos(page);

		if (!this.focus && rows.length && this._is_wide()) this.focus = rows[0].name;

		this._order = rows.map((row) => row.name);

		const $search = $('<div class="ic-list-search"></div>').appendTo($list);
		$('<span class="control-label"></span>').text(t("search_employee_number")).appendTo($search);
		$('<span class="ic-list-search-glyph" aria-hidden="true">⌕</span>').appendTo($search);
		const $search_input = $('<input type="search" class="ic-list-search-input">')
			.attr("placeholder", t("search_employee_number"))
			.attr("aria-label", t("search_employee_number"))
			.val(this.employee.get_value() || "")
			.appendTo($search);
		const $search_clear = $('<button type="button" class="ic-list-search-clear"></button>')
			.attr("aria-label", t("clear_search"))
			.text("×")
			.on("click", () => {
				$search_input.val("");
				update_search_clear();
				this.employee.set_value("");
			})
			.appendTo($search);
		const update_search_clear = () => $search_clear.toggle(Boolean($search_input.val()));
		update_search_clear();
		$search_input.on("input", update_search_clear);
		const commit_search = () => {
			const value = $search_input.val().trim();
			if (value === (this.employee.get_value() || "")) return;
			if (value) this._widen_for_search();
			this.employee.set_value(value);
		};
		$search_input.on("keydown", (event) => {
			if (event.key !== "Enter") return;
			event.preventDefault();
			commit_search();
		});
		$search_input.on("blur", commit_search);

		if (this._search_widened && this._search_widened.length) {
			const $status = $('<div class="ic-list-search-status text-muted"></div>').appendTo($list);
			$('<span class="ic-list-search-status-text"></span>')
				.text(t("search_widened_filters", ic_count(this._search_widened.length)))
				.appendTo($status);
			$('<button type="button" class="ic-btn ic-list-search-restore"></button>')
				.text(t("restore_filters"))
				.on("click", () => {
					if (this._restore_filters()) this.refresh();
				})
				.appendTo($status);
		}

		const $head = $('<div class="ic-list-head"></div>').appendTo($list);
		this._render_select_all($head, page);
		$('<span class="ic-list-title"></span>').text(t("records")).appendTo($head);
		this._render_sort($head);
		if ((this.sort_by || "expiry") === "expiry") {
			this._render_bands($head);
		} else {
			this._render_departments($head);
		}
		$('<span class="ic-list-count"></span>')
			.text(ic_count_or_wait(this._list_total()))
			.appendTo($head);
		if ((this.sort_by || "expiry") === "expiry") {
			$('<span class="ic-list-days"></span>').text(t("days_col")).appendTo($head);
		}

		if (!rows.length) {
			this._empty_state($list, t("list_empty"));
		} else {
			const $body = $('<div class="ic-list-body"></div>').appendTo($list);
			page.forEach((row) => this._list_row(row).appendTo($body));
			this._render_more($list, rows, $body);
		}

		this._render_bulk_bar($list);
	},

	_render_sort($head) {
		const $group = $('<div class="ic-choice" role="group"></div>').appendTo($head);
		[
			{ key: "expiry", label: t("sort_expiry") },
			{ key: "project", label: t("sort_project") },
		].forEach((option) => {
			$('<button class="ic-choice-btn" type="button"></button>')
				.toggleClass("is-on", (this.sort_by || "expiry") === option.key)
				.text(option.label)
				.on("click", () => {
					this.sort_by = option.key;
					this._repaint(this.$list, ($el) => this._paint_list($el));
				})
				.appendTo($group);
		});
		return $group;
	},

	_empty_state($parent, message) {
		const $box = $('<div class="ic-empty text-muted"></div>').appendTo($parent);
		$('<span class="ic-empty-text"></span>').text(message).appendTo($box);

		const escapes = [];
		if (this.risk) escapes.push({ label: t("clear_risk"), action: () => (this.risk = "") });
		if (this.missing_fees) {
			escapes.push({ label: t("clear_fees"), action: () => (this.missing_fees = false) });
		}
		if (this.status.val()) {
			escapes.push({ label: t("show_all_statuses"), action: () => this.status.val("") });
		}
		if (this.scope.val() !== "all") {
			escapes.push({
				label: t("show_all_records"),
				action: () => {
					this.scope.val("all");
					this.scope_of[this.view] = "all";
				},
			});
		}
		if (this.employee.get_value()) {
			escapes.push({ label: t("clear_search"), action: () => this.employee.set_value("") });
		}
		escapes.push({ label: t("refresh"), action: () => {} });

		const escape = escapes[0];
		$('<button class="ic-empty-link" type="button"></button>')
			.text(escape.label)
			.on("click", () => {
				escape.action();
				this.focus = null;
				this.refresh();
			})
			.appendTo($box);
		return $box;
	},

	_render_more($list, rows, $body) {
		const $foot = $('<div class="ic-list-foot text-muted"></div>').appendTo($list);
		this._paint_foot($foot, rows, $body);
		return $foot;
	},

	_paint_foot($foot, rows, $body) {
		const drawn = this._page_rows(rows).length;

		$('<span class="ic-list-shown ic-num"></span>')
			.text(t("showing_of", ic_count(drawn), ic_count_or_wait(this._list_total())))
			.appendTo($foot);

		if (drawn < rows.length) {
			$('<button class="ic-btn ic-list-more" type="button"></button>')
				.text(t("load_more", ic_count(Math.min(IC_PAGE_ROWS, rows.length - drawn))))
				.on("click", () => {
					const from = this.shown || IC_PAGE_ROWS;
					this.shown = from + IC_PAGE_ROWS;
					rows.slice(from, this.shown).forEach((row) =>
						this._list_row(row).appendTo($body)
					);
					$foot.empty();
					this._paint_foot($foot, rows, $body);
					$body.find(IC_AUTO_DIR).attr("dir", "auto");
				})
				.appendTo($foot);
			return $foot;
		}

		if (this.rows.length >= IC_ROW_LIMIT) {
			$('<span class="ic-truncated"></span>').text(t("narrow_filters")).appendTo($foot);
		}
		return $foot;
	},

	_render_select_all($head, rows) {
		const pickable = rows.filter((row) => this._is_pickable(row));
		const picked = pickable.filter((row) => this.selected.has(row.name)).length;
		const all = pickable.length > 0 && picked === pickable.length;

		this.$all_box = $('<input type="checkbox" class="ic-list-all">')
			.attr("aria-label", t("select_all"))
			.prop("disabled", !pickable.length)
			.prop("checked", all)
			.on("change", (event) => {
				const checked = Boolean(event.target.checked);
				pickable.forEach((row) => {
					if (checked) this.selected.add(row.name);
					else this.selected.delete(row.name);
				});
				this._anchor = null;
				this._repaint_selection();
			})
			.appendTo($head);

		this.$all_box.get(0).indeterminate = picked > 0 && !all;
		return this.$all_box;
	},

	_render_bulk_bar($list) {
		const picked = this._selected_rows();
		if (!picked.length) return null;

		const $bar = $('<div class="ic-bulk"></div>').appendTo($list);
		$('<span class="ic-bulk-count ic-num"></span>')
			.text(t("bulk_selected", ic_count(picked.length)))
			.appendTo($bar);

		const actions = ic_legal_actions(picked, this.can_write);
		const primary = this._pick_primary(actions);

		if (primary) {
			$('<button class="ic-btn ic-btn--primary" type="button"></button>')
				.text(ic_label(primary.label))
				.on("click", () => this._run_action(primary, picked))
				.appendTo($bar);
		}

		const folded = actions.filter((action) => action !== primary);
		const payable = picked.filter((row) => row.status === IC_PAYABLE_STATUS);
		const payment_entries = payable.length
			? this._payment_entries(payable, (type) => this._create_pr(type, payable)).map((entry) =>
					payable.length < picked.length
						? Object.assign({}, entry, { label: t("count_suffix", entry.label, ic_count(payable.length)) })
						: entry
			  )
			: [];

		if (folded.length || payment_entries.length) {
			const menu = this._dropdown({
				wrap_class: "ic-bulk-menu",
				button_class: "ic-btn ic-more-actions",
				list_class: "ic-head-menu-list ic-drop-list",
				item_class: "ic-head-menu-item",
				label: t("more_actions"),
			});
			folded.forEach((action) =>
				menu.add({
					label: ic_label(action.label),
					disabled: action.disabled,
					reason: action.reason,
					action: () => this._run_action(action, picked),
				})
			);
			payment_entries.forEach((entry) => menu.add(entry));
			menu.$el.appendTo($bar);
		}

		$('<button class="ic-btn ic-bulk-clear" type="button"></button>')
			.text(t("bulk_clear"))
			.on("click", () => {
				this.selected.clear();
				this._anchor = null;
				this._repaint_selection();
			})
			.appendTo($bar);

		return $bar;
	},

	_render_bands($head) {
		const $bands = $('<div class="ic-bands"></div>').appendTo($head);

		const held = this.risk ? ic_band(this.risk) : null;
		const bands = IC_RISK.slice();
		if (held && !bands.includes(held)) bands.push(held);

		bands.forEach((band) => {
			const count = this._expiry_count(band.key);
			if (count === 0 && this.risk !== band.key) return;
			$('<button class="ic-chip" type="button"></button>')
				.addClass(`ic-chip--${band.key}`)
				.toggleClass("is-held", this.risk === band.key)
				.attr("aria-pressed", this.risk === band.key ? "true" : "false")
				.on("click", () => {
					this.risk = this.risk === band.key ? "" : band.key;
					this.focus = null;
					this.refresh();
				})
				.append($('<span class="ic-chip-label"></span>').text(ic_label(band.label)))
				.append($('<span class="ic-chip-count ic-num"></span>').text(ic_count_or_wait(count)))
				.appendTo($bands);
		});

		const none_count = this._expiry_count("none");
		if (none_count !== 0 || this.risk === "none") {
			$('<button class="ic-chip" type="button"></button>')
				.addClass("ic-chip--none")
				.toggleClass("is-held", this.risk === "none")
				.attr("aria-pressed", this.risk === "none" ? "true" : "false")
				.on("click", () => {
					this.risk = this.risk === "none" ? "" : "none";
					this.focus = null;
					this.refresh();
				})
				.append($('<span class="ic-chip-label"></span>').text(t("no_expiry")))
				.append($('<span class="ic-chip-count ic-num"></span>').text(ic_count_or_wait(none_count)))
				.appendTo($bands);
		}

		this._missing_fees_chip($bands);
	},
	_render_departments($head) {
		const $bands = $('<div class="ic-bands"></div>').appendTo($head);
		const cascade = this.project_cascade || { mode: "", value: "" };
		(this.project_options || []).forEach((label) => {
			const count = this.project_counts ? this.project_counts[label] : undefined;
			const held = cascade.mode === "department" && cascade.value === label;
			$('<button class="ic-chip" type="button"></button>')
				.toggleClass("is-held", held)
				.attr("aria-pressed", held ? "true" : "false")
				.on("click", () => {
					const target = this.project_cascade || (this.project_cascade = { open: false, mode: "", value: "" });
					const was_held = target.mode === "department" && target.value === label;
					target.mode = was_held ? "" : "department";
					target.value = was_held ? "" : label;
					target.open = false;
					if (this._repaint_project_cascade) this._repaint_project_cascade();
					this.focus = null;
					this.refresh();
				})
				.append($('<span class="ic-chip-label"></span>').text(label))
				.append($('<span class="ic-chip-count ic-num"></span>').text(ic_count_or_wait(count)))
				.appendTo($bands);
		});
		return $bands;
	},

	_missing_fees_chip($bands) {
		const count = this.missing_count;
		if (count === 0 && !this.missing_fees) return null;

		return $('<button class="ic-chip ic-chip--missing" type="button"></button>')
			.toggleClass("is-held", Boolean(this.missing_fees))
			.attr("aria-pressed", this.missing_fees ? "true" : "false")
			.on("click", () => {
				this.missing_fees = !this.missing_fees;
				this.focus = null;
				this.refresh();
			})
			.append($('<span class="ic-chip-label"></span>').text(t("missing_fees")))
			.append($('<span class="ic-chip-count ic-num"></span>').text(ic_count_or_wait(count)))
			.appendTo($bands);
	},

	_list_row(row) {
		const settled = this._is_settled(row);
		const state = settled ? ic_settled_expiry_state(row) : ic_expiry_state(row);
		const urgency = settled ? "none" : ic_urgency(ic_days_left(row));

		const $row = $('<div class="ic-row" role="button" tabindex="0"></div>')
			.addClass(`ic-row--${urgency}`)
			.toggleClass("is-focus", this.focus === row.name)
			.toggleClass("is-selected", this.selected.has(row.name))
			.attr("data-name", row.name);

		$('<span class="ic-row-bar"></span>').appendTo($row);

		if (settled) {
			$('<span class="ic-row-nopick" aria-hidden="true"></span>').appendTo($row);
		} else {
			$('<input type="checkbox" class="ic-row-check">')
				.prop("checked", this.selected.has(row.name))
				.attr("aria-label", t("select"))
				.on("click", (event) => {
					event.stopPropagation();
					this._pick(row.name, event.shiftKey);
				})
				.appendTo($row);
		}

		const $who = $('<span class="ic-row-who"></span>').appendTo($row);

		$('<span class="ic-row-employee ic-num ic-latn"></span>').text(row.employee || "").appendTo($who);
		$('<span class="ic-row-name"></span>').text(ic_row_name(row)).appendTo($who);

		const duplicate = this._is_duplicate(row);
		$row.toggleClass("is-duplicate", duplicate);
		if (duplicate) $row.attr("title", t("duplicate_hint"));

		$('<span class="ic-row-days ic-num"></span>')
			.addClass(`ic-days--${urgency}`)
			.attr("title", state.long)
			.text(state.short)
			.appendTo($row);

		$row.on("click", (event) => {
			if ($(event.target).closest("a, button, input, label").length) return;
			this._focus_row(row.name);
		});
		$row.on("keydown", (event) => {
			if (event.key !== "Enter" && event.key !== " ") return;
			event.preventDefault();
			this._focus_row(row.name);
		});
		return $row;
	},

	_focus_row(name) {
		this.focus = name;
		if (this.view !== "triage") {
			this.view = "triage";
			this.render();
			return;
		}
		this._repaint_focus();
		const node = this.$list.find(`.ic-row[data-name="${name}"]`).get(0);
		if (node && node.scrollIntoView) node.scrollIntoView({ block: "nearest" });
	},

	_repaint_focus() {
		if (this._built !== this.view || this.view !== "triage" || !this.$list) {
			this.render();
			return;
		}
		this.$list.find(".ic-row").each((index, node) => {
			const $row = $(node);
			$row.toggleClass("is-focus", $row.attr("data-name") === this.focus);
		});
		this._repaint(this.$detail, ($el) => this._paint_detail($el));
	},

	_repaint_selection() {
		if (this._built !== this.view) {
			this.render();
			return;
		}
		if (this.view === "batch") {
			this._repaint_batch_selection();
			return;
		}
		if (this.view !== "triage" || !this.$list || !this.$list.length) {
			this._repaint_data();
			return;
		}

		this.$list.find(".ic-row").each((index, node) => {
			const $row = $(node);
			const on = this.selected.has($row.attr("data-name"));
			$row.toggleClass("is-selected", on);
			$row.find(".ic-row-check").prop("checked", on);
		});

		if (this.$all_box && this.$all_box.length) {
			const page = this._page_rows(this._sorted_rows(this._visible_rows()));
			const picked = page.filter((row) => this.selected.has(row.name)).length;
			const all = page.length > 0 && picked === page.length;
			this.$all_box.prop("checked", all);
			this.$all_box.get(0).indeterminate = picked > 0 && !all;
		}

		this.$list.find(".ic-bulk").remove();
		this._close_menus(null);
		this._render_bulk_bar(this.$list);
	},

	_step_focus(offset) {
		if (this.view !== "triage") return;
		const rows = this._sorted_rows(this._visible_rows());
		if (!rows.length) return;
		const at = rows.findIndex((row) => row.name === this.focus);
		const next = Math.min(Math.max((at < 0 ? 0 : at) + offset, 0), rows.length - 1);

		if (next >= (this.shown || IC_PAGE_ROWS)) {
			this.shown = next + 1;
			this._repaint(this.$list, ($el) => this._paint_list($el));
		}
		this._focus_row(rows[next].name);
	},

	_paint_detail($detail) {
		const row = this._row(this.focus);
		$detail.toggleClass("ic-detail--empty", !row);

		if (!row) {
			$('<div class="ic-empty text-muted"></div>').text(t("detail_empty")).appendTo($detail);
			$('<div class="ic-detail-rule"></div>').appendTo($detail);
			this._render_actionbar($detail, null);
			return;
		}

		const $fixed = $('<div class="ic-detail-fixed"></div>').appendTo($detail);
		this._detail_nav($fixed);
		this._detail_identity($fixed, row);
		this._detail_decision($fixed, row);
		this._detail_money($fixed, row);

		const $scroll = $('<div class="ic-detail-scroll"></div>').appendTo($detail);

		const $fields = $('<div class="ic-detail-fields"></div>').appendTo($scroll);
		this._render_fields($fields, row, IC_LENSES[this.lens].fields);

		const $flags = this._row_flags(row);
		if ($flags) $flags.appendTo($scroll);

		this._render_history($scroll, row);

		$('<div class="ic-detail-rule"></div>').appendTo($detail);
		this._render_actionbar($detail, row);
	},

	_detail_nav($fixed) {
		const order = this._order || [];
		const at = order.indexOf(this.focus);
		const total = this._list_total();
		const at_cap = order.length >= IC_ROW_LIMIT && at >= order.length - 1;
		const $nav = $('<div class="ic-detail-nav"></div>').appendTo($fixed);

		$('<button class="ic-detail-back" type="button"></button>')
			.text(t("back"))
			.on("click", () => {
				this.focus = null;
				this._repaint_focus();
			})
			.appendTo($nav);

		$('<span class="ic-detail-pos ic-num"></span>')
			.text(t("record_n_of_m", ic_count(at + 1), ic_count_or_wait(total)))
			.appendTo($nav);

		$('<span class="ic-detail-nav-gap"></span>').appendTo($nav);

		$('<button class="ic-detail-step" type="button"></button>')
			.attr("aria-label", t("prev_record"))
			.attr("title", t("prev_record"))
			.prop("disabled", at <= 0)
			.text("\u2039")
			.on("click", () => this._step_focus(-1))
			.appendTo($nav);

		$('<button class="ic-detail-step" type="button"></button>')
			.attr("aria-label", t("next_record"))
			.attr("title", at_cap ? t("showing_of", ic_count(order.length), ic_count_or_wait(total)) : t("next_record"))
			.prop("disabled", at < 0 || at >= order.length - 1)
			.text("\u203a")
			.on("click", () => this._step_focus(1))
			.appendTo($nav);

		return $nav;
	},

	_detail_identity($fixed, row) {
		const $band = $('<header class="ic-detail-title"></header>').appendTo($fixed);
		const $head = $('<div class="ic-detail-head"></div>').appendTo($band);
		this._avatar(row, "avatar-large").appendTo($head);

		const $identity = $('<div class="ic-detail-identity"></div>').appendTo($head);
		$('<div class="ic-detail-name"></div>')
			.append(
				$("<a></a>")
					.attr("href", frappe.utils.get_form_link("Iqama Renewal Tracking", row.name))
					.text(ic_row_name(row))
			)
			.appendTo($identity);

		const $grid = $('<div class="ic-detail-id-grid"></div>').appendTo($identity);
		if (row.employee) {
			const $emp = this._field($grid, t("f_employee"), row.employee, "ic-field--num");
			$('<button class="ic-btn ic-copy" type="button"></button>')
				.text(t("copy"))
				.attr("aria-label", `${t("copy")} \u2014 ${t("f_employee")}`)
				.on("click", () => this._copy_text(row.employee))
				.appendTo($emp.find(".ic-field-value"));
		}
		const file_label = ic_file_no_label(row.file_no);
		if (file_label) this._field($grid, ic_label(IC_FIELD_LABELS.file_no), file_label, "ic-field--num");
		const cost_center_label = ic_project_label(row.cost_center || "");
		if (cost_center_label) this._field($grid, ic_label(IC_FIELD_LABELS.cost_center), cost_center_label);
		const org = row.company_name || row.corporation || "";
		if (org) this._field($grid, t("f_corporation"), org);

		const $chips = $('<div class="ic-detail-chips"></div>').appendTo($band);

		$('<span class="indicator-pill"></span>')
			.addClass(`ic-pill--${ic_status_tone(row.status)}`)
			.text(ic_label(row.status || ""))
			.appendTo($chips);

		const nitaqat = this.nitaqat[row.corporation];
		if (nitaqat) {
			$('<span class="ic-chip ic-chip--static"></span>')
				.addClass(`ic-band--${ic_band_key(nitaqat)}`)
				.append($('<span class="ic-chip-label"></span>').text(t("nitaqat")))
				.append($('<span class="ic-chip-count"></span>').text(String(nitaqat)))
				.appendTo($chips);
		}

		return $band;
	},

	_detail_decision($fixed, row) {
		const $band = $('<div class="ic-decision"></div>').appendTo($fixed);

		const reason = row.reason_of_preventing_renewal || row.reason_of_not_renew || "";
		if (this._is_blocked(row) || reason) {
			const $block = $('<div class="ic-decision-block ic-tone--critical"></div>').appendTo($band);
			$('<span class="ic-decision-label"></span>').text(t("block_reason")).appendTo($block);
			$('<span class="ic-decision-value"></span>')
				.text(reason || t("blocked"))
				.appendTo($block);
		}

		const state = this._is_settled(row) ? ic_settled_expiry_state(row) : ic_expiry_state(row);
		const $expiry = $('<div class="ic-decision-expiry"></div>')
			.addClass(`ic-tone--${state.tone}`)
			.appendTo($band);
		$('<span class="ic-decision-label"></span>').text(t("expiry_state")).appendTo($expiry);
		$('<span class="ic-decision-value"></span>').text(state.long).appendTo($expiry);

		const gregorian = ic_date(row.iqama_expiration_date);
		if (gregorian && state.long !== gregorian) {
			$('<span class="ic-decision-dates"></span>')
				.text(gregorian)
				.appendTo($expiry);
		}

		return $band;
	},

	_detail_money($fixed, row) {
		const $band = $('<div class="ic-money"></div>').appendTo($fixed);
		const due = this._due_amount([row]);

		const $due = $('<div class="ic-money-due"></div>').appendTo($band);
		$('<span class="ic-money-label"></span>').text(t("amount_due")).appendTo($due);
		$('<span class="ic-money-value ic-num"></span>')
			.toggleClass("ic-money-value--none", !ic_has_amount(due))
			.text(ic_money_or_none(due))
			.appendTo($due);

		const $sadad = $('<div class="ic-money-sadad"></div>').appendTo($band);
		$('<span class="ic-money-label"></span>').text(t("sadad_number")).appendTo($sadad);

		if (!row.sadad_invoice) {
			$('<span class="ic-money-value ic-money-value--none"></span>')
				.text(t("not_captured"))
				.appendTo($sadad);
			return $band;
		}

		$('<span class="ic-money-value ic-latn"></span>').text(row.sadad_invoice).appendTo($sadad);
		$('<button class="ic-btn ic-copy" type="button"></button>')
			.text(t("copy"))
			.attr("aria-label", `${t("copy")} — ${t("sadad_number")}`)
			.on("click", () => this._copy_text(row.sadad_invoice))
			.appendTo($sadad);

		return $band;
	},

	_copy_text(value) {
		const text = String(value === null || value === undefined ? "" : value);
		if (!text) return;
		this._write_clipboard(text, `<span>${ic_escape(text)}</span>`)
			.then(() => frappe.show_alert({ message: t("toast_copied"), indicator: "green" }, 4))
			.catch(() => this._fallback_dialog(text));
	},

	_history_text(fieldname, value) {
		const text = ic_history_value(fieldname, value);
		if (!text) return "—";
		return $("<textarea></textarea>").html(text).text();
	},

	_render_history($scroll, row) {
		const $section = $('<details class="ic-history"></details>')
			.prop("open", Boolean(this.history_open))
			.on("toggle", (event) => {
				this.history_open = Boolean(event.currentTarget.open);
			})
			.appendTo($scroll);

		const $title = $('<summary class="ic-history-title"></summary>')
			.text(t("history"))
			.appendTo($section);
		const $body = $('<ol class="ic-history-list"></ol>').appendTo($section);
		$('<li class="ic-history-empty text-muted"></li>').text(t("loading")).appendTo($body);

		this._load_history(row).then((entries) => {
			if (this.focus !== row.name) return null;
			return this._load_users(entries.map((entry) => entry.who)).then(() => {
				if (this.focus !== row.name) return;
				this._paint_history($title, $body, entries);
			});
		});

		return $section;
	},

	_paint_history($title, $body, entries) {
		$body.empty();

		if (!entries.length) {
			$title.text(t("history_n", ic_count(0)));
			$('<li class="ic-history-empty text-muted"></li>')
				.text(t("history_empty"))
				.appendTo($body);
			return;
		}

		$title.text(t("history_head", ic_count(entries.length), ic_since(entries[0].when)));

		let who;
		let $group = null;
		entries.forEach((entry) => {
			if (entry.who !== who) {
				who = entry.who;
				const name = this._user_name(who);
				const $head = $('<li class="ic-history-by"></li>').appendTo($body);
				this._avatar({ employee_name: name }, "avatar-small").appendTo($head);
				$('<span class="ic-history-who"></span>')
					.attr("title", who || "")
					.text(name)
					.appendTo($head);
				$group = $('<li class="ic-history-group"></li>').appendTo($body);
			}

			const $item = $('<div class="ic-history-item"></div>').appendTo($group);
			$('<span class="ic-history-when"></span>')
				.attr("title", ic_datetime(entry.when))
				.text(ic_since(entry.when))
				.appendTo($item);
			const to_text = this._history_text(entry.fieldname, entry.to);
			const $to = $('<span class="ic-history-value ic-history-value--new"></span>')
				.attr("title", to_text)
				.text(to_text);

			const $what = $('<span class="ic-history-what"></span>').appendTo($item);
			$('<span class="ic-history-field"></span>').text(entry.label).appendTo($what);

			if (entry.from === undefined) {
				$to.appendTo($what);
			} else {
				const from_text = this._history_text(entry.fieldname, entry.from);
				$('<span class="ic-history-value ic-history-value--old"></span>')
					.attr("title", from_text)
					.text(from_text)
					.appendTo($what);
				$(`<span class="ic-history-arrow" aria-hidden="true">${IC_FLOW_ARROW}</span>`).appendTo($what);
				$to.appendTo($what);
			}
		});
	},

	_render_actionbar($detail, row) {
		if (!this.$actions) return;
		const $bar = this.$actions.appendTo($detail);

		let $slot = $bar.children(".ic-actionbar-row").first();
		if (!$slot.length) $slot = $('<span class="ic-actionbar-row"></span>').prependTo($bar);
		$slot.empty();

		if (!row) return;

		const entries = this._detail_entries(row);
		const narrow = this.$view && this.$view.hasClass("ic-narrow");
		const shown = entries
			.filter((entry) => !entry.destructive && !entry.disabled && !entry.always_more)
			.slice(0, narrow ? 1 : 2);
		const folded = entries
			.filter((entry) => shown.indexOf(entry) < 0)
			.sort((a, b) => Number(Boolean(a.destructive)) - Number(Boolean(b.destructive)));

		shown.forEach((entry, index) => {
			const $button = $('<button class="ic-btn" type="button"></button>')
				.text(entry.label)
				.on("click", entry.action)
				.appendTo($slot);
			if (!index) $button.addClass("ic-btn--primary");
		});

		if (!folded.length) return;

		const menu = this._dropdown({
			wrap_class: "ic-actionbar-menu",
			button_class: "ic-btn ic-more-actions",
			list_class: "ic-head-menu-list ic-drop-list",
			item_class: "ic-head-menu-item",
			label: t("more_actions"),
		});
		folded.forEach((entry) => menu.add(entry));
		menu.$el.appendTo($slot);
	},

	_detail_entries(row) {
		const entries = ic_legal_actions([row], this.can_write).map((action) => ({
			label: ic_label(action.label),
			destructive: action.name === "reject",
			always_more: action.name === "flag_issue" || action.name === "schedule",
			disabled: action.disabled,
			reason: action.reason,
			action: () => this._run_action(action, [row]),
		}));

		if (row.status === IC_PAYABLE_STATUS) {
			this._payment_entries([row], (type) => this._create_pr(type, [row])).forEach((entry) =>
				entries.push(entry)
			);
		}

		entries.push({
			label: t("act_copy_row"),
			always_more: true,
			action: () => this._export([row]),
		});
		return entries;
	},

	_toggle(name) {
		this._pick(name, false);
	},

	_pick(name, extend) {
		if (!this._is_pickable(this._row(name))) return;
		const order = this._order || [];
		const from = order.indexOf(this._anchor);
		const to = order.indexOf(name);

		if (extend && from >= 0 && to >= 0) {
			const on = !this.selected.has(name);
			const lo = Math.min(from, to);
			const hi = Math.max(from, to);
			for (let at = lo; at <= hi; at++) {
				if (!this._is_pickable(this._row(order[at]))) continue;
				if (on) this.selected.add(order[at]);
				else this.selected.delete(order[at]);
			}
		} else if (this.selected.has(name)) {
			this.selected.delete(name);
		} else {
			this.selected.add(name);
		}

		this._anchor = name;
		this._repaint_selection();
	},

	_avatar_initials(name) {
		const parts = String(name || "")
			.split(/\s+/)
			.filter(Boolean);
		if (!parts.length) return "?";
		const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : parts[0].slice(0, 2);
		return letters.toUpperCase();
	},

	_avatar(row, size) {
		const name = ic_person_name(row.employee_name || row.employee || "");
		const photo = row.employee ? this._employee_photo(row.employee) : "";
		const $avatar = $('<span class="avatar"></span>').addClass(size).attr("title", name);
		const $frame = $('<div class="avatar-frame"></div>').appendTo($avatar);
		if (photo) {
			$('<img class="avatar-frame-img" alt="">')
				.attr("src", photo)
				.on("error", () => {
					this._photo_failed(row.employee);
				})
				.appendTo($frame);
		} else {
			$frame.text(this._avatar_initials(name));
		}
		return $avatar;
	},

	_render_fields($parent, row, fields) {
		fields.forEach((fieldname) => {
			if (fieldname === "payment_requests") {
				[
					[row.pr_reference, t("pr_row_work_card")],
					[row.pr_reference_2, t("pr_row_iqama")],
				]
					.filter(([name]) => Boolean(name))
					.forEach(([name, label]) => {
						const $field = this._field($parent, label, "");
						$("<a></a>")
							.attr("href", frappe.utils.get_form_link("Payment Requisition", name))
							.text(name)
							.appendTo($field.find(".ic-field-value").empty());
					});
				return;
			}

			if (fieldname === "reason_of_preventing_renewal" || fieldname === "reason_of_not_renew") return;

			const raw = row[fieldname];
			if (!IC_FIELD_LABELS[fieldname]) return;
			const label = ic_label(IC_FIELD_LABELS[fieldname]);

			if (fieldname === "file_no") {
				const file_label = ic_file_no_label(raw);
				if (!file_label) return;
				this._field($parent, label, file_label);
				return;
			}

			if (IC_MONEY_FIELDS.includes(fieldname)) {
				this._field(
					$parent,
					label,
					ic_money_or_none(raw),
					ic_has_amount(raw) ? "" : "ic-field--missing"
				);
				return;
			}

			if (fieldname === "sadad_invoice" && !raw) {
				this._field($parent, label, t("not_captured"), "ic-field--missing");
				return;
			}
			if (raw === null || raw === undefined || raw === "") return;

			if (IC_DATE_FIELDS.includes(fieldname)) {
				const $field = this._field($parent, label, ic_date(raw));
				const hijri = fieldname.indexOf("expiration") >= 0 ? ic_hijri(raw) : "";
				if (hijri) {
					$('<span class="ic-field-hijri"></span>')
						.attr("title", t("hijri_date"))
						.text(hijri)
						.appendTo($field);
				}
				return;
			}

			this._field($parent, label, ic_label(raw));
		});
	},

	_field($parent, label, value, extra) {
		const $field = $('<div class="ic-field"></div>').addClass(extra || "").appendTo($parent);
		$('<span class="ic-field-label"></span>').text(label).appendTo($field);
		$('<span class="ic-field-value"></span>').text(value).appendTo($field);
		return $field;
	},

	_row_flags(row) {
		const $flags = $('<div class="ic-flags"></div>');
		let shown = false;

		if (cint(row.iqama_renewal_issue) || row.status === IC_BLOCKED_STATUS) {
			$('<span class="ic-flag ic-flag--stop"></span>').text(t("blocked")).appendTo($flags);
			shown = true;
		}
		if (!IC_ALLOWED_EMPLOYEE_STATUS.includes(row.employee_status)) {
			$('<span class="ic-flag ic-flag--warn"></span>')
				.text(ic_label(row.employee_status) || t("inactive"))
				.appendTo($flags);
			shown = true;
		}
		if (row.status === IC_PAYABLE_STATUS && !row.sadad_invoice) {
			$('<span class="ic-flag ic-flag--stop"></span>').text(t("no_sadad")).appendTo($flags);
			shown = true;
		}
		if (!this._is_settled(row) && ic_fees_missing(row)) {
			$('<span class="ic-flag ic-flag--warn"></span>').text(t("fees_missing")).appendTo($flags);
			shown = true;
		}
		if (row.pr_status) {
			$('<span class="ic-flag ic-flag--done"></span>').text(ic_label(row.pr_status)).appendTo($flags);
			shown = true;
		}
		const nitaqat = this.nitaqat[row.corporation];
		if (nitaqat) {
			$('<span class="ic-flag"></span>')
				.addClass(`ic-band--${ic_band_key(nitaqat)}`)
				.text(t("nitaqat_v", nitaqat))
				.appendTo($flags);
			shown = true;
		}
		return shown ? $flags : null;
	},
});
