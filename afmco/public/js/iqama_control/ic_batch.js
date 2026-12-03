// Copyright (c) 2026, AFMCO and contributors

Object.assign(IqamaControl.prototype, {
	_render_batch() {
		const $batch = $('<div class="ic-batch"></div>').appendTo(this.$view);
		this.$line = $('<nav class="ic-b-line"></nav>').appendTo($batch);
		const $work = $('<div class="ic-b-body"></div>').appendTo($batch);
		this.$picker = $('<section class="ic-b-card"></section>').appendTo($work);
		this.$rail_pane = $('<aside class="ic-b-rail"></aside>').appendTo($work);
		this.$side = $('<aside class="ic-b-side" data-ic-filters data-ic-slot="rail"></aside>').appendTo($work);

		this._paint_stage_line(this.$line);
		const legal = this._step_legal();
		this._paint_picker(this.$picker, legal);
		this._paint_outcome(this.$rail_pane, legal);
	},

	_repaint_batch() {
		this._repaint(this.$line, ($el) => this._paint_stage_line($el));
		const legal = this._step_legal();
		this._repaint(this.$picker, ($el) => this._paint_picker($el, legal));
		this._repaint(this.$rail_pane, ($el) => this._paint_outcome($el, legal));
	},

	_step_ready(step) {
		const at_step = this._step_rows(step.statuses);
		if (step.intervention) return at_step;
		let rows = at_step.filter((row) => !this._is_blocked(row));
		if (step.key === "payment") rows = rows.filter((row) => !ic_fees_missing(row));
		return rows;
	},

	_step() {
		return IC_STEPS.find((entry) => entry.key === this.step) || IC_STEPS[0];
	},

	_go_step(key) {
		this.step = key;
		this.selected.clear();
		this._anchor = null;
		this.shown = IC_PAGE_ROWS;
		this._repaint(this.$line, ($el) => this._paint_stage_line($el));
		const legal = this._step_legal();
		this._repaint(this.$picker, ($el) => this._paint_picker($el, legal));
		this._repaint(this.$rail_pane, ($el) => this._paint_outcome($el, legal));
	},

	_paint_stage_line($line) {
		const step = this._step();
		const stages = IC_STEPS.filter((entry) => !entry.intervention);
		const at = stages.findIndex((entry) => entry.key === step.key);

		stages.forEach((entry, index) => {
			if (index) {
				$('<span class="ic-b-stage-link" aria-hidden="true"></span>')
					.toggleClass("is-done", at > -1 && index <= at)
					.appendTo($line);
			}

			const on = entry.key === step.key;
			const $stage = $('<button class="ic-b-stage" type="button"></button>')
				.toggleClass("is-on", on)
				.toggleClass("is-done", at > -1 && index < at)
				.attr("aria-current", on ? "true" : null)
				.on("click", () => this._go_step(entry.key))
				.appendTo($line);
			$('<span class="ic-b-stage-dot" aria-hidden="true"></span>').appendTo($stage);
			$('<span class="ic-b-stage-label"></span>').text(ic_label(entry.label)).appendTo($stage);
		});

		const branch = IC_STEPS.find((entry) => entry.intervention);
		if (branch) {
			const on = branch.key === step.key;
			const $stage = $('<button class="ic-b-stage" type="button"></button>')
				.toggleClass("is-on", on)
				.attr("aria-current", on ? "true" : null)
				.on("click", () => this._go_step(branch.key))
				.appendTo($line);
			$('<span class="ic-b-stage-dot" aria-hidden="true"></span>').appendTo($stage);
			$('<span class="ic-b-stage-label"></span>').text(ic_label(branch.label)).appendTo($stage);
		}
	},

	_paint_picker($card, legal) {
		const step = this._step();
		const at_step = this._step_rows(step.statuses);
		const rows = this._step_ready(step);

		this._batch_ask($card, step, rows, at_step);
		this._batch_strip($card, rows);
		this._batch_rows($card, rows);
		this._render_footer($card, legal);
	},

	_batch_ask($card, step, rows, at_step) {
		const $ask = $('<header class="ic-b-ask"></header>').appendTo($card);
		if (!rows.length) return $ask;

		const action = this._primary_action(rows);
		$('<h2 class="ic-b-ask-title"></h2>')
			.text(
				action
					? t("count_suffix", ic_label(action.label), ic_count(rows.length))
					: t("review_only_step")
			)
			.appendTo($ask);

		const held = at_step.length - rows.length;
		$('<p class="ic-b-ask-sub"></p>')
			.text(held > 0 ? t("ready_of", ic_count(rows.length), ic_count(at_step.length)) : t("deselect_hint"))
			.appendTo($ask);

		const step_total = this._money_total(rows);
		if (ic_has_amount(step_total)) {
			const picked_total = this._money_total(this._picked_at_step(rows));
			const $amount = $('<p class="ic-b-ask-amount ic-num"></p>').appendTo($ask);
			$('<span class="ic-b-ask-amount-label"></span>').text(t("money_committing")).appendTo($amount);
			$('<span class="ic-b-ask-amount-value"></span>')
				.toggleClass("ic-money-value--none", !ic_has_amount(picked_total))
				.text(ic_money(picked_total))
				.appendTo($amount);
			$('<span class="ic-b-ask-amount-of"></span>')
				.text(t("money_of_step", ic_money_or_none(step_total)))
				.appendTo($amount);
		}

		return $ask;
	},

	_pick_primary(actions) {
		return actions.find((action) => action.name !== "reject" && !action.disabled) || null;
	},

	_primary_action(rows) {
		return this._pick_primary(ic_legal_actions(rows, this.can_write));
	},

	_step_legal() {
		const rows = this._step_ready(this._step());
		const picked = this._selected_rows();
		return ic_legal_actions(picked.length ? picked : rows, this.can_write);
	},

	_batch_strip($card, rows) {
		const $strip = $('<div class="ic-b-strip"></div>').appendTo($card);

		this.$checked = $('<span class="ic-b-checked ic-num"></span>').appendTo($strip);
		this._paint_checked(rows);
	},

	_paint_checked(rows) {
		if (!this.$checked || !this.$checked.length) return;
		const checked = rows.filter((row) => this.selected.has(row.name)).length;
		this.$checked.text(t("checked_of", ic_count(checked), ic_count(rows.length)));
	},

	_batch_rows($card, rows) {
		const $rows = $('<div class="ic-b-rows"></div>').appendTo($card);

		if (!rows.length) {
			this._empty_state($rows, t("step_empty"));
			return;
		}

		this._batch_all($rows, rows);

		const $list = $('<div class="ic-b-list"></div>').appendTo($rows);
		const page = this._page_rows(rows);
		page.forEach((row) => this._pick_row(row).appendTo($list));

		const $foot = $('<div class="ic-b-foot text-muted"></div>').appendTo($rows);
		this._paint_batch_foot($foot, rows, $list);
	},

	_paint_batch_foot($foot, rows, $list) {
		const drawn = this._page_rows(rows).length;
		$('<span class="ic-b-shown ic-num"></span>')
			.text(t("showing_of", ic_count(drawn), ic_count(rows.length)))
			.appendTo($foot);

		if (drawn >= rows.length) {
			const at_step_total = this._step_rows(this._step().statuses).length;
			const step_total = this._step_count(this._status_counts(), this._step().statuses);
			if (this.rows.length >= IC_ROW_LIMIT && step_total !== null && at_step_total < step_total) {
				$('<span class="ic-truncated"></span>').text(t("narrow_filters")).appendTo($foot);
			}
			return $foot;
		}

		$('<button class="ic-btn ic-list-more" type="button"></button>')
			.text(t("load_more", ic_count(Math.min(IC_PAGE_ROWS, rows.length - drawn))))
			.on("click", () => {
				const from = this.shown || IC_PAGE_ROWS;
				this.shown = from + IC_PAGE_ROWS;
				rows.slice(from, this.shown).forEach((row) => this._pick_row(row).appendTo($list));
				$foot.empty();
				this._paint_batch_foot($foot, rows, $list);
				$list.find(IC_AUTO_DIR).attr("dir", "auto");
			})
			.appendTo($foot);
		return $foot;
	},

	_batch_all($rows, rows) {
		const pickable = rows.filter((row) => this._is_pickable(row));
		const all = pickable.length > 0 && pickable.every((row) => this.selected.has(row.name));
		const $all = $('<label class="ic-b-all"></label>').appendTo($rows);

		this.$batch_all_box = $('<input type="checkbox" class="ic-b-check">')
			.prop("checked", all)
			.on("change", () => {
				pickable.forEach((row) =>
					all ? this.selected.delete(row.name) : this.selected.add(row.name)
				);
				this._repaint_selection();
			})
			.appendTo($all);
		$('<span class="ic-b-all-text"></span>')
			.text(t("select_all_n", ic_count(pickable.length)))
			.appendTo($all);
	},

	_repaint_batch_selection() {
		if (!this.$picker || !this.$picker.length) {
			this._repaint_data();
			return;
		}
		const rows = this._step_ready(this._step());

		this.$picker.find(".ic-b-row").each((index, node) => {
			const $row = $(node);
			const on = this.selected.has($row.attr("data-name"));
			$row.toggleClass("is-checked", on);
			$row.find(".ic-b-check").prop("checked", on);
		});

		if (this.$batch_all_box && this.$batch_all_box.length) {
			this.$batch_all_box.prop(
				"checked",
				rows.some((row) => this._is_pickable(row)) &&
					rows
						.filter((row) => this._is_pickable(row))
						.every((row) => this.selected.has(row.name))
			);
		}

		this._paint_checked(rows);

		const picked = this._selected_rows();
		const picked_total = this._money_total(this._picked_at_step(rows));
		this.$picker
			.find(".ic-b-ask-amount-value")
			.toggleClass("ic-money-value--none", !ic_has_amount(picked_total))
			.text(ic_money(picked_total));

		this.$picker.find(".ic-b-bar").remove();
		this._close_menus(null);

		const legal = ic_legal_actions(picked.length ? picked : rows, this.can_write);
		this._render_footer(this.$picker, legal);
		this._repaint(this.$rail_pane, ($el) => this._paint_outcome($el, legal));
	},

	_row_payment_config(row) {
		const type = Object.keys(IC_PAYMENT_TYPES).find(
			(key) => row.pr_status !== key && row.pr_status !== IC_BOTH
		);
		return type ? IC_PAYMENT_TYPES[type] : null;
	},

	_row_payment_amount(row) {
		const config = this._row_payment_config(row);
		return config ? flt(row[config.amount_field]) : 0;
	},

	_money_total(rows) {
		return rows.reduce((sum, row) => sum + this._row_payment_amount(row), 0);
	},

	_picked_at_step(rows) {
		return this._selected_rows().filter((row) => rows.includes(row));
	},

	_pick_row(row) {
		const settled = this._is_settled(row);
		const state = settled ? ic_settled_expiry_state(row) : ic_expiry_state(row);
		const urgency = settled ? "none" : ic_urgency(ic_days_left(row));
		const checked = this.selected.has(row.name);

		const $row = $('<label class="ic-b-row"></label>')
			.toggleClass("is-checked", checked)
			.attr("data-name", row.name);

		if (settled) {
			$('<span class="ic-b-nopick" aria-hidden="true"></span>').appendTo($row);
		} else {
			$('<input type="checkbox" class="ic-b-check">')
				.prop("checked", checked)
				.attr("aria-label", t("select"))
				.on("change", () => this._toggle(row.name))
				.appendTo($row);
		}

		$('<span class="ic-b-avatar" aria-hidden="true"></span>')
			.toggleClass("ic-avatar--word", ic_is_arabic(ic_row_name(row)))
			.text(ic_initials(ic_row_name(row)))
			.appendTo($row);

		$('<span class="ic-b-name"></span>').text(ic_row_name(row)).appendTo($row);

		const $detail = $('<span class="ic-b-detail"></span>').appendTo($row);
		$('<span class="ic-b-org"></span>')
			.text(ic_project_label(row) || row.company_name || row.corporation || "")
			.appendTo($detail);

		if (this._is_blocked(row)) {
			$('<span class="ic-b-flag"></span>').text(t("blocked")).appendTo($detail);
		}
		if (this._is_duplicate(row)) {
			$('<span class="ic-b-flag"></span>')
				.attr("title", t("duplicate_hint"))
				.text(t("duplicate"))
				.appendTo($detail);
		}

		if (row.status === "Rescheduled" && row.reschedule_date) {
			$('<span class="ic-b-flag"></span>')
				.text(`${ic_label(IC_FIELD_LABELS.reschedule_date)}: ${ic_date(row.reschedule_date)}`)
				.appendTo($detail);
		}

		if (this._step().key === "payment") {
			const amount = this._row_payment_amount(row);
			$('<span class="ic-b-amount ic-num"></span>')
				.toggleClass("ic-money-value--none", !ic_has_amount(amount))
				.text(ic_money_or_none(amount))
				.appendTo($detail);
		}

		$('<span class="ic-b-status"></span>')
			.addClass(`ic-tone--${ic_status_tone(row.status)}`)
			.attr("title", ic_label(row.status))
			.text(ic_label(row.status))
			.appendTo($row);

		$('<span class="ic-b-out ic-num"></span>')
			.addClass(`ic-days--${urgency}`)
			.attr("title", state.long)
			.text(state.short)
			.appendTo($row);

		return $row;
	},

	_paint_outcome($pane, legal) {
		const step = this._step();
		const rows = this._step_ready(step);
		const picked = this._selected_rows();

		this._outcome_next($pane, picked.length ? picked : rows, legal);
		this._outcome_flagged($pane, this._step_rows(step.statuses));
		this._outcome_queue($pane, step);
	},

	_rail_card($pane, title) {
		const $box = $('<section class="ic-b-rail-card"></section>').appendTo($pane);
		$('<h3 class="ic-b-rail-title"></h3>').text(title).appendTo($box);
		return $box;
	},

	_resulting_status(action) {
		if (action.fields) return "";
		const patch = action.patch({}, {});
		return patch.status || "";
	},

	_outcome_next($pane, rows, legal) {
		const $box = this._rail_card($pane, t("whats_next"));

		const actions = legal || ic_legal_actions(rows, this.can_write);
		if (!actions.length) {
			$('<div class="ic-empty text-muted"></div>')
				.text(t("review_only_step"))
				.appendTo($box);
			return;
		}

		const $list = $('<ul class="ic-b-next"></ul>').appendTo($box);
		actions.forEach((action) => {
			const status = this._resulting_status(action);
			const $item = $('<li class="ic-b-next-item"></li>').appendTo($list);
			$('<span class="ic-b-dotmark" aria-hidden="true"></span>').appendTo($item);
			$('<span class="ic-b-next-text"></span>')
				.attr("title", action.disabled ? action.reason : null)
				.text(status ? `${ic_label(action.label)}  ${IC_FLOW_ARROW}  ${ic_label(status)}` : ic_label(action.label))
				.appendTo($item);
		});
	},

	_outcome_flagged($pane, rows) {
		const flagged = rows.filter((row) => this._is_blocked(row));
		if (!flagged.length) return;
		const $box = this._rail_card($pane, t("flagged_n", ic_count(flagged.length)));

		flagged.slice(0, IC_TABLE_ROWS).forEach((row) => {
			const $sub = $('<button class="ic-b-flagged" type="button"></button>')
				.on("click", () => this._focus_row(row.name))
				.appendTo($box);
			$('<span class="ic-b-flagged-name"></span>')
				.text(ic_row_name(row))
				.appendTo($sub);
			$('<span class="ic-b-flagged-why"></span>')
				.text(row.reason_of_preventing_renewal || ic_label(row.status))
				.appendTo($sub);
		});

		if (flagged.length > IC_TABLE_ROWS) {
			$('<div class="ic-b-more text-muted"></div>')
				.text(t("and_more", ic_count(flagged.length - IC_TABLE_ROWS)))
				.appendTo($box);
		}
	},

	_outcome_queue($pane, step) {
		const counts = this._status_counts();
		const at = IC_STEPS.findIndex((entry) => entry.key === step.key);
		const ahead = IC_STEPS.slice(at + 1).filter((entry) => !entry.intervention && entry.key !== "done");
		if (!ahead.length) return;

		const $box = this._rail_card($pane, t("queue_after_step"));
		const $list = $('<ul class="ic-b-queue-list"></ul>').appendTo($box);
		ahead.forEach((entry) => {
			const $item = $('<li class="ic-b-queue-row"></li>').appendTo($list);
			$('<span class="ic-b-queue-row-label"></span>').text(ic_label(entry.label)).appendTo($item);
			$('<span class="ic-b-queue-row-value ic-num"></span>')
				.text(ic_count_or_wait(this._step_count(counts, entry.statuses)))
				.appendTo($item);
		});
	},

	_render_footer($card, legal) {
		const picked = this._selected_rows();
		const basis = picked.length ? picked : this._step_ready(this._step());
		const $bar = $('<div class="ic-b-bar"></div>').appendTo($card);

		$('<button class="ic-btn ic-b-back" type="button"></button>')
			.text(t("back"))
			.on("click", () => this._switch("triage"))
			.appendTo($bar);

		$('<span class="ic-b-bar-gap"></span>').appendTo($bar);

		const actions = legal || ic_legal_actions(basis, this.can_write);
		const primary = this._pick_primary(actions);

		actions
			.filter((action) => action !== primary)
			.forEach((action) => {
				const $button = $('<button class="ic-btn" type="button"></button>')
					.toggleClass("ic-btn--danger", action.name === "reject")
					.text(t("count_suffix", ic_label(action.label), ic_count(picked.length)))
					.appendTo($bar);
				if (!picked.length) $button.prop("disabled", true);
				else if (action.disabled) $button.prop("disabled", true).attr("title", action.reason);
				else $button.on("click", () => this._run_action(action, picked));
			});

		if (this._step().key === "payment") {
			this._payment_entries(picked, (type) => this._create_pr(type)).forEach((entry) => {
				const $button = $('<button class="ic-btn" type="button"></button>')
					.text(entry.label)
					.appendTo($bar);
				if (!picked.length) $button.prop("disabled", true);
				else if (entry.disabled) $button.prop("disabled", true).attr("title", entry.reason);
				else $button.on("click", entry.action);
			});
		}

		if (primary) {
			const $primary = $('<button class="ic-btn ic-btn--primary" type="button"></button>')
				.text(t("count_suffix", ic_label(primary.label), ic_count(picked.length)))
				.appendTo($bar);
			if (!picked.length) $primary.prop("disabled", true);
			else $primary.on("click", () => this._run_action(primary, picked));
		}
	},
});
