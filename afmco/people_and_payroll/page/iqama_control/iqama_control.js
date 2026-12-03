// Copyright (c) 2026, AFMCO and contributors

const IC_FILTER_FIELDS = [
	"corporation",
	"project_filter",
	"employee",
	"expiry_to",
	"only_with_sadad",
	"include_settled",
];

const IC_NARROW_MAX = 1023;

frappe.pages["iqama-control"].on_page_load = function (wrapper) {
	const page = frappe.ui.make_app_page({
		parent: wrapper,
		title: t("page_title_long"),
		single_column: true,
	});

	const board = new IqamaControl(page);
	board.setup();
};

class IqamaControl {
	constructor(page) {
		this.page = page;
		this.rows = [];
		this.selected = new Set();
		this.history = {};
		this.users = {};
		this.nitaqat = {};
		this.tally = null;
		this.expiry_counts = null;
		this.missing_count = null;
		this.duplicates = null;
		this.loading = false;
		this.shown = IC_PAGE_ROWS;
		this.view = IC_VIEWS[0].key;
		this.scope_of = IC_VIEWS.reduce((memory, view) => {
			memory[view.key] = IC_SCOPE_DEFAULT;
			return memory;
		}, {});
		this.step = IC_STEPS[0].key;
		this.risk = "";
		this.missing_fees = false;
		this.history_open = false;
		this.focus = null;
		this._gen = 0;
		this._statgen = 0;
		this._histgen = 0;
		this._bandgen = 0;
		this._creating = false;
		this.can_write = frappe.model.can_write(IC_DOCTYPE);
		this.can_create_pr = frappe.model.can_create(IC_EXPENSE_DOCTYPE);
		this.lens = this.can_create_pr ? "accounts" : "operations";
	}

	setup() {
		this.page.wrapper.addClass("ic-page");
		this.page.wrapper.attr("lang", IC_IS_RTL ? "ar" : IC_LANG);
		document.documentElement.classList.toggle("ic-rtl", IC_IS_RTL);

		this.$head = $('<header class="ic-head"></header>').appendTo(this.page.main);
		this.$view = $('<div class="ic-view"></div>').appendTo(this.page.main);
		this._watch_narrow();

		this._setup_header();
		this._setup_filters();
		this._setup_actions();
		this._setup_keys();
		this.refresh();
	}

	_watch_narrow() {
		const apply = () => this.$view.toggleClass("ic-narrow", this.$view.width() <= IC_NARROW_MAX);
		if (window.ResizeObserver) {
			new ResizeObserver(apply).observe(this.$view.get(0));
		} else if (window.matchMedia) {
			window.matchMedia(`(max-width: ${IC_NARROW_MAX}px)`).addEventListener("change", apply);
		}
		apply();
	}

	_setup_header() {
		$('<span class="ic-head-brand"></span>')
			.text(t("page_title"))
			.appendTo(this.$head);

		$('<span class="ic-head-gap"></span>').appendTo(this.$head);

		this.$seg = $('<div class="ic-seg" role="tablist"></div>').appendTo(this.$head);

		IC_VIEWS.forEach((view) => {
			$('<button class="ic-seg-btn" type="button" role="tab"></button>')
				.attr("data-view", view.key)
				.text(ic_label(view.label))
				.on("click", () => this._switch(view.key))
				.appendTo(this.$seg);
		});

		$('<span class="ic-head-gap"></span>').appendTo(this.$head);

		this.$count = $('<span class="ic-head-count"></span>').appendTo(this.$head);

		this.menu = this._dropdown({
			wrap_class: "ic-head-menu",
			button_class: "ic-head-more",
			list_class: "ic-head-menu-list",
			item_class: "ic-head-menu-item",
			label: "\u22ef",
			aria_label: t("actions"),
		});
		this.menu.$el.appendTo(this.$head);

		this.$menu = this.menu.$el;
		this.$avatar = this.menu.$button;
		this.$menu_list = this.menu.$list;
	}

	_dropdown(options) {
		if (!this._menus) {
			this._menus = [];
			$(document).on("click.ic_menu", () => this._close_menus(null));
			$(document).on("keydown.ic_menu", (event) => {
				if (event.key === "Escape") this._close_menus(null);
			});
		}

		const $wrap = $("<div></div>").addClass(options.wrap_class);
		const $button = $('<button type="button"></button>')
			.addClass(options.button_class)
			.attr("aria-haspopup", "true")
			.attr("aria-expanded", "false")
			.text(options.label)
			.appendTo($wrap);
		if (options.aria_label) $button.attr("aria-label", options.aria_label);

		const $list = $("<ul hidden></ul>").addClass(options.list_class).appendTo($wrap);

		const menu = {
			$el: $wrap,
			$button: $button,
			$list: $list,
			open: (on) => {
				$list.prop("hidden", !on);
				$button.attr("aria-expanded", on ? "true" : "false");
			},
			add: (entry) => {
				const $item = $('<button type="button"></button>')
					.addClass(options.item_class)
					.addClass(entry.extra_class || "")
					.text(entry.label);
				if (entry.disabled) {
					$item.prop("disabled", true);
					if (entry.reason) $item.attr("title", entry.reason);
				} else {
					$item.on("click", () => {
						menu.open(false);
						entry.action();
					});
				}
				$("<li></li>").append($item).appendTo($list);
				return $item;
			},
		};

		$button.on("click", (event) => {
			event.stopPropagation();
			const wanted = $list.prop("hidden");
			this._close_menus(menu);
			menu.open(wanted);
		});

		this._menus.push(menu);
		return menu;
	}

	_close_menus(keep) {
		this._menus = (this._menus || []).filter((menu) => {
			const node = menu.$el.get(0);
			if (!node || !document.documentElement.contains(node)) return false;
			if (menu !== keep) menu.open(false);
			return true;
		});
	}

	_status_select(extra_class) {
		const $field = $('<div class="ic-status-field"></div>').addClass(extra_class || "");
		$('<span class="control-label"></span>').text(t("status_filter")).appendTo($field);

		const $select = $('<select class="ic-status-select"></select>')
			.attr("aria-label", t("status_filter"))
			.appendTo($field);

		$("<option></option>").attr("value", "").text(t("all_statuses")).appendTo($select);
		this._status_range().forEach((status) =>
			$("<option></option>").attr("value", status).text(ic_label(status)).appendTo($select)
		);

		$select.val(this.status.val() || "");
		$select.on("change", () => {
			this.status.val($select.val());
			this.focus = null;
			this.refresh();
		});
		return $field;
	}

	_switch(key) {
		if (this.view === key) return;
		this.view = key;
		this._paint_tabs();

		const wanted = this.scope_of[key];
		if (wanted !== undefined) this.scope.val(wanted);
		if (key === "batch") this.status.val("");
		this.refresh();
	}

	_paint_tabs() {
		this.$seg.find(".ic-seg-btn").each((index, node) => {
			const $button = $(node);
			const on = $button.attr("data-view") === this.view;
			$button.toggleClass("is-on", on).attr("aria-selected", on ? "true" : "false");
		});
	}

	_headline() {
		return t("open_count", ic_count_or_wait(this._population()));
	}

	render() {
		this._paint_tabs();
		this.$count.text(this._headline());
		this._park();
		this._close_menus(null);
		this._close_drawer();
		this.$view.removeClass("is-loading").empty();

		if (this.view === "dashboard") this._paint_region(this.$view, () => this._render_dashboard());
		else if (this.view === "batch") this._paint_region(this.$view, () => this._render_batch());
		else this._paint_region(this.$view, () => this._render_triage());

		this._built = this.view;
		this._place_filters();
		this.$view.find(IC_AUTO_DIR).attr("dir", "auto");
	}

	_paint_region($region, build) {
		try {
			build($region);
		} catch (error) {
			console.error("iqama_control: a view region failed to paint", error);
		}
	}

	_repaint($region, build) {
		if (!$region || !$region.length) return;

		const host = $region.get(0);
		[this.$filterbar, this.$form, this.$actions].forEach(($node) => {
			if ($node && $node.length && host.contains($node.get(0))) $node.detach();
		});

		this._close_menus(null);
		$region.empty();
		this._paint_region($region, build);

		this._place_filters();
		$region.find(IC_AUTO_DIR).attr("dir", "auto");
	}

	_repaint_data() {
		if (this._built !== this.view) {
			this.render();
			return;
		}

		this.$count.text(this._headline());
		this.$view.toggleClass("is-loading", Boolean(this.loading));

		if (this.view === "dashboard") this._repaint_dashboard();
		else if (this.view === "batch") this._repaint_batch();
		else this._repaint_triage();
	}

	_park() {
		if (this.$filterbar) this.$filterbar.detach();
		if (this.$form) this.$form.detach();
		if (this.$actions) this.$actions.detach();
	}

	_filter_field_wrapper(fieldname) {
		const control = this[fieldname];
		if (!control) return null;
		if (control.$wrapper) return control.$wrapper;
		if (control.closest) return control.closest(".form-group");
		return null;
	}

	_view_filter_allowlist() {
		return {
			triage: [
				"corporation",
				"project_filter",
				"expiry_to",
				"only_with_sadad",
				"include_settled",
			],
			batch: ["project_filter", "include_settled"],
			dashboard: [],
		};
	}

	_place_filters() {
		if (!this.$form) return;

		const $rail = this.$view.find('[data-ic-filters][data-ic-slot="rail"]').first();
		const $bar = this.$view.find('[data-ic-filters][data-ic-slot="bar"]').first();
		let $host = $rail.length ? $rail : $bar;

		const allowed = this._view_filter_allowlist()[this.view] || [];

		if (!$host.length && allowed.length) {
			$host = $('<div data-ic-filters data-ic-slot="fallback"></div>').appendTo(this.$view);
		}
		if (!$host.length) return;
		const visible = this._visible_filters || IC_FILTER_FIELDS;
		IC_FILTER_FIELDS.forEach((fieldname) => {
			const $wrapper = this._filter_field_wrapper(fieldname);
			if ($wrapper && $wrapper.length) {
				$wrapper.toggleClass("ic-field-hidden", !allowed.includes(fieldname) || !visible.includes(fieldname));
			}
		});
		this.lens_field.$el.toggle(this.view === "triage");

		this.$filterbar.appendTo($host);
		this.$form.appendTo($host);
	}

	_held(initial) {
		let value = initial;
		return {
			val: (next) => {
				if (next === undefined) return value;
				value = next;
				return value;
			},
		};
	}

	_choice(options, initial, on_change) {
		const state = { value: initial };
		const $group = $('<div class="ic-choice" role="group"></div>');

		const paint = () => {
			$group.find(".ic-choice-btn").each((index, node) => {
				const $button = $(node);
				$button.toggleClass("is-on", $button.attr("data-value") === state.value);
			});
		};

		options.forEach((option) => {
			$('<button class="ic-choice-btn" type="button"></button>')
				.attr("data-value", option.value)
				.text(option.label)
				.on("click", () => {
					state.value = option.value;
					paint();
					on_change();
				})
				.appendTo($group);
		});

		paint();
		return { $el: $group, val: (next) => {
			if (next === undefined) return state.value;
			state.value = next;
			paint();
			return next;
		} };
	}

	_setup_filters() {
		this._visible_filters = ["project_filter", "include_settled"];

		const reload = frappe.utils.debounce(() => this.refresh(), 350);

		this.$filterbar = $('<div class="ic-filterbar"></div>');

		this.scope = this._choice(
			IC_SCOPES.map((scope) => ({ label: t(scope.label_key), value: scope.key })),
			this.scope_of[this.view],
			() => {
				this.scope_of[this.view] = this.scope.val();
				reload();
			}
		);
		this.scope.$el.addClass("ic-choice--wrap").appendTo(this.$filterbar);

		this.status = this._held("");

		this.corporation = this.page.add_field({
			fieldname: "corporation",
			label: t("f_corporation"),
			fieldtype: "Link",
			options: "Corporation",
			change: reload,
		});

		this._paint_project_cascade();

		this.employee = this.page.add_field({
			fieldname: "employee",
			label: t("f_employee"),
			fieldtype: "Data",
			change: reload,
		});

		this.expiry_to = this.page.add_field({
			fieldname: "expiry_to",
			label: t("f_expiry_to"),
			fieldtype: "Date",
			change: reload,
		});

		this.lens_field = this._choice(
			Object.keys(IC_LENSES).map((key) => ({ label: ic_label(IC_LENSES[key].label), value: key })),
			this.lens,
			() => {
				this.lens = this.lens_field.val();
				if (this.view === "triage") this._repaint_focus();
				else this._repaint_data();
			}
		);
		this.lens_field.$el.appendTo(this.$filterbar);

		this.only_with_sadad = this.page.add_field({
			fieldname: "only_with_sadad",
			label: t("f_with_sadad"),
			fieldtype: "Check",
			change: reload,
		});

		this.include_settled = this.page.add_field({
			fieldname: "include_settled",
			label: t("f_include_settled"),
			fieldtype: "Check",
			change: () => {
				const status = this.status.val();
				if (status && !this._status_range().includes(status)) this.status.val("");
				reload();
			},
		});

		this.$form = this.page.page_form.addClass("ic-filters").prop("hidden", true);

		$('<button class="ic-choice-btn ic-more" type="button"></button>')
			.text(t("more_filters"))
			.attr("aria-expanded", "false")
			.on("click", (event) => {
				const $button = $(event.currentTarget);
				const open = this.$form.prop("hidden");
				this.$form.prop("hidden", !open);
				$button.toggleClass("is-on", open);
				$button.attr("aria-expanded", open ? "true" : "false");
			})
			.appendTo(this.$filterbar);
	}

	_paint_project_cascade() {
		this.project_cascade = this.project_cascade || { open: false, mode: "", value: "" };

		const $wrapper = $('<div class="form-group ic-project-cascade" data-ic-cascade></div>');
		const $trigger = $('<button type="button" class="ic-choice-btn ic-project-cascade-trigger"></button>')
			.attr("aria-expanded", "false")
			.on("click", () => {
				this.project_cascade.open = !this.project_cascade.open;
				this._repaint_project_cascade();
			})
			.appendTo($wrapper);
		const $panel = $('<div class="ic-project-cascade-panel"></div>').prop("hidden", true).appendTo($wrapper);

		this.project_filter = { $wrapper: $wrapper, $trigger: $trigger, $panel: $panel };
		$wrapper.insertAfter(this.scope.$el);

		this._repaint_project_cascade();
		return $wrapper;
	}

	_repaint_project_cascade() {
		const filter = this.project_filter;
		if (!filter) return;
		const cascade = this.project_cascade;

		filter.$trigger.attr("aria-expanded", cascade.open ? "true" : "false");
		filter.$trigger.toggleClass("is-on", !!(cascade.mode && cascade.value));
		filter.$trigger.empty();
		$('<span class="ic-project-cascade-trigger-label"></span>')
			.text(this._project_cascade_summary())
			.appendTo(filter.$trigger);

		filter.$panel.empty().prop("hidden", !cascade.open);
		if (!cascade.open) return;

		if (!cascade.mode) {
			this._paint_cascade_modes(filter.$panel);
		} else {
			this._paint_cascade_crumbs(filter.$panel);
			this._paint_cascade_values(filter.$panel);
		}

		$('<button type="button" class="ic-choice-btn ic-project-cascade-clear"></button>')
			.prop("disabled", !cascade.mode && !cascade.value)
			.text(t("clear_project"))
			.on("click", () => this._project_cascade_clear())
			.appendTo(filter.$panel);
	}

	_project_cascade_summary() {
		const cascade = this.project_cascade;
		if (!cascade.mode) return t("f_dept_cost_center");
		const mode = IC_PROJECT_MODES.find((entry) => entry.key === cascade.mode);
		const mode_label = mode ? t(mode.label_key) : cascade.mode;
		if (!cascade.value) return mode_label;
		const counts = cascade.mode === "department" ? this.project_counts : this.cost_center_counts;
		const count = counts ? counts[cascade.value] : undefined;
		const counted = count === undefined ? cascade.value : `${cascade.value} (${ic_count_or_wait(count)})`;
		return `${mode_label} · ${counted}`;
	}

	_paint_cascade_modes($panel) {
		const $modes = $('<div class="ic-project-cascade-modes"></div>').appendTo($panel);
		IC_PROJECT_MODES.forEach((entry) => {
			$('<button type="button" class="ic-choice-btn"></button>')
				.text(t(entry.label_key))
				.on("click", () => {
					this.project_cascade.mode = entry.key;
					this.project_cascade.value = "";
					this._repaint_project_cascade();
				})
				.appendTo($modes);
		});
	}

	_paint_cascade_crumbs($panel) {
		const cascade = this.project_cascade;
		const mode = IC_PROJECT_MODES.find((entry) => entry.key === cascade.mode);
		const $crumbs = $('<div class="ic-project-cascade-crumbs"></div>').appendTo($panel);
		$('<button type="button" class="ic-project-cascade-back"></button>')
			.text(t("back"))
			.on("click", () => {
				const had_value = !!this.project_cascade.value;
				this.project_cascade.mode = "";
				this.project_cascade.value = "";
				if (had_value) {
					this.focus = null;
					this.refresh();
				} else {
					this._repaint_project_cascade();
				}
			})
			.appendTo($crumbs);
		$('<span class="ic-project-cascade-path"></span>')
			.text(mode ? t(mode.label_key) : cascade.mode)
			.appendTo($crumbs);
	}

	_paint_cascade_values($panel) {
		const cascade = this.project_cascade;
		const options = cascade.mode === "department" ? this.project_options || [] : this.cost_center_options || [];
		const counts = cascade.mode === "department" ? this.project_counts : this.cost_center_counts;

		const $values = $('<div class="ic-project-cascade-values"></div>').appendTo($panel);
		options.forEach((label) => {
			const count = counts ? counts[label] : undefined;
			$('<button type="button" class="ic-project-cascade-value"></button>')
				.toggleClass("is-on", cascade.value === label)
				.text(count === undefined ? label : `${label} (${ic_count_or_wait(count)})`)
				.on("click", () => {
					this.project_cascade.value = label;
					this.project_cascade.open = false;
					this.focus = null;
					this.refresh();
				})
				.appendTo($values);
		});
	}

	_project_cascade_clear() {
		this.project_cascade.mode = "";
		this.project_cascade.value = "";
		this.project_cascade.open = false;
		this.focus = null;
		this.refresh();
	}

	_setup_actions() {
		this.$actions = $('<div class="ic-actionbar"></div>');

		$('<span class="ic-actionbar-gap"></span>').appendTo(this.$actions);

		[
			{ label: t("refresh"), action: () => this.refresh() },
			{
				label: t("shortcuts"),
				action: () => frappe.ui.keys.show_keyboard_shortcut_dialog(),
			},
			{ label: t("copy_selected"), action: () => this._copy_selected() },
			{ label: t("copy_recent"), action: () => this._copy_recent() },
			{
				label: t("select_all_loaded"),
				action: () => {
					this.rows.forEach((row) => this.selected.add(row.name));
					this._repaint_selection();
				},
			},
			{
				label: t("bulk_clear"),
				action: () => {
					this.selected.clear();
					this._anchor = null;
					this._repaint_selection();
				},
			},
		].forEach((entry) => this.menu.add(entry));
	}

	_setup_keys() {
		[
			{ shortcut: "down", description: t("next_record"), action: () => this._step_focus(1) },
			{ shortcut: "up", description: t("prev_record"), action: () => this._step_focus(-1) },
			{ shortcut: "j", description: t("next_record"), action: () => this._step_focus(1) },
			{ shortcut: "k", description: t("prev_record"), action: () => this._step_focus(-1) },
			{
				shortcut: "x",
				description: t("key_select"),
				action: () => {
					if (this.focus) this._toggle(this.focus);
				},
			},
		].forEach((entry) =>
			frappe.ui.keys.add_shortcut(Object.assign({ page: this.page }, entry))
		);
	}
}

window.IqamaControl = IqamaControl;

{% include "afmco/people_and_payroll/page/iqama_control/ic_i18n.js" %}
{% include "afmco/people_and_payroll/page/iqama_control/ic_config.js" %}
{% include "afmco/people_and_payroll/page/iqama_control/ic_utils.js" %}
{% include "afmco/people_and_payroll/page/iqama_control/ic_store.js" %}
{% include "afmco/people_and_payroll/page/iqama_control/ic_actions.js" %}
{% include "afmco/people_and_payroll/page/iqama_control/ic_triage.js" %}
{% include "afmco/people_and_payroll/page/iqama_control/ic_dashboard.js" %}
{% include "afmco/people_and_payroll/page/iqama_control/ic_batch.js" %}
