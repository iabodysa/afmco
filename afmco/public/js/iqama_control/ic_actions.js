// Copyright (c) 2026, AFMCO and contributors

Object.assign(IqamaControl.prototype, {
	_run_action(action, rows) {
		const picked = rows && rows.length ? rows : this._selected_rows();
		if (!picked.length) {
			frappe.show_alert({ message: t("select_one"), indicator: "orange" });
			return;
		}
		if (picked.length > IC_ROW_LIMIT) {
			frappe.msgprint({
				title: ic_label(action.label),
				message: t("bulk_cap", IC_ROW_LIMIT),
				indicator: "red",
			});
			return;
		}

		this._open_drawer({
			title: ic_label(action.label),
			subtitle: this._drawer_scope_text(picked),
			message: "",
			fields: action.fields ? action.fields(picked) : null,
			confirm_label: action.fields ? t("update") : t("confirm"),
			on_confirm: (values) => this._write_action(action, picked, values),
		});
	},

	_drawer_scope_text(rows) {
		if (rows.length === 1) return ic_row_name(rows[0]) || rows[0].name;
		return t("bulk_selected", rows.length);
	},

	_write_action(action, rows, values) {
		const patches = rows.map((row) => action.patch(row, values));
		const docs = rows.map((row, index) =>
			Object.assign({ doctype: IC_DOCTYPE, docname: row.name }, patches[index])
		);
		const before = rows.map((row, index) => this._previous_of(row, patches[index]));
		const expected_status = rows.map((row, index) =>
			Object.prototype.hasOwnProperty.call(patches[index], "status") ? patches[index].status : row.status
		);

		const finish = (written) => {
			this._action_toast(action, written, before);
			rows.forEach((row) => delete this.history[row.name]);
			this.selected.clear();
			this.refresh();
		};

		frappe.dom.freeze(t("applying", ic_label(action.label)));
		frappe
			.xcall("frappe.client.bulk_update", { docs: JSON.stringify(docs) })
			.then((result) => {
				const failed = (result && result.failed_docs) || [];
				const failed_names = failed.map((entry) => entry.doc && entry.doc.docname);
				if (failed.length) {
					const reasons = failed
						.map((entry) => ic_failed_doc_reason(entry))
						.filter(Boolean);
					frappe.msgprint({
						title: ic_label(action.label),
						message: reasons.length
							? `${t("not_updated_n", failed.length, rows.length)}<br>${reasons
									.map(ic_escape)
									.join("<br>")}`
							: t("not_updated_n", failed.length, rows.length),
						indicator: "orange",
					});
				}

				const succeeded = rows
					.map((row, index) => ({ row: row, index: index }))
					.filter((entry) => !failed_names.includes(entry.row.name));

				if (!succeeded.length) {
					finish(0);
					return;
				}

				if (action.comment) {
					succeeded.forEach((entry) => {
						const content = action.comment(entry.row, values);
						if (content) ic_post_comment(entry.row, content);
					});
				}

				frappe.db
					.get_list(IC_DOCTYPE, {
						fields: ["name", "status"],
						filters: { name: ["in", succeeded.map((entry) => entry.row.name)] },
						limit: succeeded.length,
					})
					.then((current) => {
						const status_by_name = {};
						(current || []).forEach((doc) => (status_by_name[doc.name] = doc.status));

						const diverged = succeeded.filter(
							(entry) => status_by_name[entry.row.name] !== expected_status[entry.index]
						);

						if (diverged.length) {
							frappe.msgprint({
								title: ic_label(action.label),
								message: t("status_diverged_n", diverged.length),
								indicator: "red",
							});
						}

						if (action.name === "mark_renewed") {
							const kept = succeeded.filter((entry) => !diverged.includes(entry));
							if (kept.length) this._warn_stale_employee_expiry(kept.map((entry) => entry.row));
						}

						finish(succeeded.length - diverged.length);
					})
					.catch(() => finish(0));
			})
			.catch((response) =>
				frappe.msgprint({
					title: ic_label(action.label),
					message: ic_error_text(response, t("bulk_failed")),
					indicator: "red",
				})
			)
			.then(() => frappe.dom.unfreeze());
	},

	_previous_of(row, patch) {
		const doc = { doctype: IC_DOCTYPE, docname: row.name };
		const fields = new Set(Object.keys(patch));
		fields.add("status");
		fields.forEach((field) => {
			doc[field] = row[field] === undefined ? null : row[field];
		});
		return doc;
	},

	_action_toast(action, written, before) {
		if (!written) return;

		if (action.name === "sadad") {
			frappe.show_alert({ message: t("toast_sadad_saved"), indicator: "green" }, 7);
			return;
		}

		if (action.name !== "reject") {
			frappe.show_alert(
				{ message: t("toast_applied", ic_label(action.label), ic_count(written)), indicator: "green" },
				7
			);
			return;
		}

		frappe.show_alert(
			{
				message: t("toast_rejected"),
				indicator: "orange",
				body: `<button type="button" class="btn btn-xs ic-undo" data-action="undo">${ic_escape(
					t("undo")
				)}</button>`,
			},
			10,
			{ undo: () => this._undo_write(before) }
		);
	},

	_warn_stale_employee_expiry(rows) {
		const wanted = rows.filter((row) => row.employee);
		if (!wanted.length) return;

		frappe.db
			.get_list("Employee", {
				fields: ["name", "employee_name", "iqama_expiration_date"],
				filters: { name: ["in", wanted.map((row) => row.employee)] },
				limit: wanted.length,
			})
			.then((found) => {
				const by_name = {};
				(found || []).forEach((doc) => (by_name[doc.name] = doc));

				const stale = wanted.filter((row) => {
					const employee = by_name[row.employee];
					return employee && employee.iqama_expiration_date === row.iqama_expiration_date;
				});
				if (!stale.length) return;

				const items = stale
					.map((row) => {
						const employee = by_name[row.employee];
						return `<li>${ic_escape(row.employee_name || row.employee)} — ${ic_escape(
							t("employee_expiry_still", ic_date(employee.iqama_expiration_date))
						)} — <a href="${frappe.utils.get_form_link("Employee", row.employee)}">${ic_escape(
							row.employee
						)}</a></li>`;
					})
					.join("");

				frappe.msgprint({
					title: t("employee_expiry_stale_n", stale.length),
					message: `<ul>${items}</ul>`,
					indicator: "orange",
				});
			})
			.catch(() => {});
	},

	_undo_write(before) {
		if (!before || !before.length) return;

		frappe.dom.freeze(t("undo"));
		frappe
			.xcall("frappe.client.bulk_update", { docs: JSON.stringify(before) })
			.then((result) => {
				const failed = (result && result.failed_docs) || [];
				if (failed.length) {
					frappe.msgprint({
						title: t("undo"),
						message: t("not_updated_n", failed.length, before.length),
						indicator: "orange",
					});
				}
				before.forEach((doc) => delete this.history[doc.docname]);
				this.refresh();
				frappe.show_alert({ message: t("undone"), indicator: "blue" }, 5);
			})
			.catch((response) =>
				frappe.msgprint({
					title: t("undo"),
					message: ic_error_text(response, t("undo_failed")),
					indicator: "red",
				})
			)
			.then(() => frappe.dom.unfreeze());
	},

	_remark_block(row, config) {
		const lines = [
			`Document: ${row.name}`,
			`Employee: ${row.employee}`,
			`Employee Name: ${row.employee_name}`,
			`Iqama Expiration Date: ${row.iqama_expiration_date || ""}`,
			`New Iqama Expiration Date: ${row.iqama_new_expiration_date || ""}`,
			`Renewal Duration: ${row.renewal_duration || ""}`,
			`Cost Center: ${row.cost_center || ""}`,
			`Department: ${row.department || ""}`,
			`Corporation: ${row.corporation || ""}`,
		];
		if (config.requires_sadad) lines.push(`SADAD Invoice: ${row.sadad_invoice || ""}`);
		lines.push(`Amount: ${flt(row[config.amount_field])}`);
		lines.push("------------------------");
		return lines.join("\n");
	},

	_next_pr_status(current, payment_type) {
		const other = Object.keys(IC_PAYMENT_TYPES).find((type) => type !== payment_type);
		return current === other || current === IC_BOTH ? IC_BOTH : payment_type;
	},

	_payment_entries(rows, activate) {
		if (!(this.can_create_pr && this.can_write)) return [];
		return Object.keys(IC_PAYMENT_TYPES).map((type) => {
			const config = IC_PAYMENT_TYPES[type];
			const reasons = rows.map((row) => ic_skip_reason(row, config, type));
			const eligible = reasons.filter((reason) => !reason).length;
			return {
				label: t(IC_PR_ACTION_KEY[type]),
				disabled: eligible === 0,
				reason: eligible === 0 ? reasons[0] || t("pr_none_eligible") : "",
				action: () => activate(type),
			};
		});
	},

	_create_pr(payment_type, rows) {
		if (this._creating) return;
		const config = IC_PAYMENT_TYPES[payment_type];
		const picked = rows && rows.length ? rows : this._selected_rows();

		if (!picked.length) {
			frappe.show_alert({ message: t("select_one"), indicator: "orange" });
			return;
		}

		const eligible = [];
		const skipped = [];
		picked.forEach((row) => {
			const reason = ic_skip_reason(row, config, payment_type);
			if (reason) skipped.push({ row: row, reason: reason });
			else eligible.push(row);
		});

		if (!eligible.length) {
			this._show_result(skipped);
			return;
		}

		Promise.all(
			eligible.map((row) =>
				this._sibling_records(row).then((siblings) => ({
					row: row,
					siblings: siblings.filter((sib) => sib.pr_reference || sib.pr_reference_2),
				}))
			)
		).then((entries) => {
			this._open_pr_front(payment_type, config, eligible, skipped, entries.filter((entry) => entry.siblings.length));
		});
	},

	_open_pr_front(payment_type, config, eligible, skipped, sibling_warnings) {
		const total = this._type_amount(eligible, payment_type);

		const rows_html = eligible
			.map(
				(row) =>
					`<tr><td>${ic_escape(row.employee)}</td><td>${ic_escape(ic_row_name(row))}</td>` +
					`<td>${ic_escape(row.sadad_invoice || "")}</td>` +
					`<td>${ic_escape(ic_money(flt(row[config.amount_field])))}</td></tr>`
			)
			.join("");

		const bands = [
			`<p class="ic-pr-payee"><b>${ic_escape(t("pr_payee"))}:</b> ${ic_escape(config.beneficiary)}</p>`,
			`<p class="ic-pr-total">${ic_escape(t("pr_eligible_total", eligible.length, ic_money_or_none(total)))}</p>`,
			`<table class="ic-pr-rows"><tbody>${rows_html}</tbody></table>`,
		];

		if (skipped.length) {
			bands.push(
				`<div class="ic-pr-skipped"><p><b>${ic_escape(
					t("count_suffix", t("skipped"), skipped.length)
				)}</b></p><ul>${skipped
					.map(
						(entry) =>
							`<li>${ic_escape(entry.row.employee_name || entry.row.name)} — ${ic_escape(
								entry.reason
							)}</li>`
					)
					.join("")}</ul></div>`
			);
		}

		if (sibling_warnings.length) {
			bands.push(
				`<div class="ic-pr-siblings"><p><b>${ic_escape(
					t("pr_sibling_warning_n", sibling_warnings.length)
				)}</b></p><ul>${sibling_warnings
					.map(
						(entry) =>
							`<li>${ic_escape(ic_row_name(entry.row))} — ${entry.siblings
								.map((sib) =>
									ic_escape(sib.pr_reference || sib.pr_reference_2 || sib.name)
								)
								.join(", ")}</li>`
					)
					.join("")}</ul></div>`
			);
		}

		this._open_drawer({
			title: t("payment_request"),
			subtitle: this._drawer_scope_text(eligible),
			message: "",
			html: bands.join(""),
			fields: null,
			confirm_label: t("confirm"),
			keep_open: true,
			on_confirm: () => this._insert_pr(payment_type, config, eligible),
		});
	},

	_insert_pr(payment_type, config, eligible) {
		this._creating = true;
		const total = this._type_amount(eligible, payment_type);
		const request = Object.assign({ doctype: IC_EXPENSE_DOCTYPE }, IC_PR_DEFAULTS, {
			beneficiary_name: config.beneficiary,
			amount: flt(total, 2),
			remark: eligible.map((row) => this._remark_block(row, config)).join("\n"),
		});

		frappe.dom.freeze(t("creating_pr"));

		frappe
			.xcall("afmco.people_and_payroll.api.iqama_bank_file.create_payment_requisition", {
				payment_requisition: request,
				payment_type: payment_type,
				trackers: eligible.map((row) => row.name),
			})
			.then((payment_request) => {
				const updates = eligible.map((row) => {
					const patch = {
						doctype: IC_DOCTYPE,
						docname: row.name,
						pr_status: this._next_pr_status(row.pr_status, payment_type),
					};
					patch[config.reference_field] = payment_request.name;
					return patch;
				});

				return frappe
					.xcall("frappe.client.bulk_update", { docs: JSON.stringify(updates) })
					.then((result) => {
						const failed = (result && result.failed_docs) || [];
						const failed_names = failed.map((entry) => entry.doc && entry.doc.docname);

						const unlinked = failed.map(
							(entry) =>
								eligible.find((candidate) => candidate.name === (entry.doc && entry.doc.docname)) || {
									name: entry.doc && entry.doc.docname,
									employee_name: "",
								}
						);
						const updated = eligible.filter((row) => !failed_names.includes(row.name));

						this._render_pr_back(payment_request, updated, unlinked, flt(total, 2));

						eligible.forEach((row) => delete this.history[row.name]);
						this.selected.clear();
						this.refresh();
						frappe.show_alert(
							{ message: t("toast_pr_created", payment_request.name), indicator: "green" },
							7
						);
					});
			})
			.catch((response) => {
				frappe.msgprint({
					title: t("payment_request"),
					message: ic_error_text(response, t("pr_failed")),
					indicator: "red",
				});
			})
			.then(() => {
				this._creating = false;
				frappe.dom.unfreeze();
			});
	},

	_render_pr_back(payment_request, updated, unlinked, amount) {
		const bands = [
			`<p>${ic_escape(t("created"))}: <a href="${frappe.utils.get_form_link(
				"Payment Requisition",
				payment_request.name
			)}">${ic_escape(payment_request.name)}</a> — ${ic_escape(ic_money(amount))}</p>`,
			`<p>${ic_escape(t("updated_records"))}: <b>${ic_count(updated.length)}</b></p>`,
		];

		if (unlinked.length) {
			bands.push(
				`<div class="ic-pr-unlinked"><p><b>${ic_escape(
					t("pr_unlinked_n", unlinked.length, payment_request.name)
				)}</b></p><ul>${unlinked
					.map((row) => `<li>${ic_escape(row.employee_name || row.name)}</li>`)
					.join("")}</ul></div>`
			);
		}

		bands.push(`<p class="ic-pr-undo-note">${ic_escape(t("pr_cancel_hint"))}</p>`);

		this._open_drawer({
			title: t("payment_request"),
			subtitle: payment_request.name,
			message: "",
			html: bands.join(""),
			fields: null,
			confirm_label: t("close"),
			keep_open: false,
			on_confirm: () => {},
		});
	},

	_show_result(skipped) {
		const lines = [`<p>${ic_escape(t("pr_none_eligible"))}</p>`];

		if (skipped.length) {
			lines.push(`<p><b>${ic_escape(t("count_suffix", t("skipped"), skipped.length))}</b></p>`);
			lines.push(
				`<ul class="ic-skip-list">${skipped
					.map(
						(entry) =>
							`<li>${ic_escape(entry.row.employee_name || entry.row.name)} — ${ic_escape(
								entry.reason
							)}</li>`
					)
					.join("")}</ul>`
			);
		}

		frappe.msgprint({ title: t("payment_request"), message: lines.join(""), indicator: "blue" });
	},

	_copy_selected() {
		const picked = this._selected_rows();
		if (!picked.length) {
			frappe.show_alert({ message: t("select_one"), indicator: "orange" });
			return;
		}
		this._export(picked);
	},

	_copy_recent() {
		frappe.prompt(
			[
				{
					fieldname: "minutes",
					fieldtype: "Int",
					label: t("f_recent_minutes"),
					default: 120,
					reqd: 1,
				},
			],
			(values) => {
				const since = frappe.datetime.add_to_date(frappe.datetime.now_datetime(), {
					minutes: -cint(values.minutes),
				});

				frappe.db
					.get_list(IC_DOCTYPE, {
						fields: IC_FIELDS,
						filters: Object.assign({}, this._filters("status"), {
							modified: [">=", since],
						}),
						order_by: "modified desc",
						limit: IC_ROW_LIMIT,
					})
					.then((rows) => this._export(rows || []));
			},
			t("copy_recent"),
			t("copy")
		);
	},

	_export(rows) {
		if (!rows.length) {
			frappe.show_alert({ message: t("nothing_to_copy"), indicator: "orange" });
			return;
		}

		this._outside_map(rows).then((outside) => {
			this._copy_rows(rows.map((row) => this._sheet_row(row, outside)));
		});
	},

	_outside_map(rows) {
		const employees = rows.map((row) => row.employee).filter(Boolean);
		if (!IC_OUTSIDE_KSA_FIELD || !employees.length) return Promise.resolve({});

		return frappe.db
			.get_list("Employee", {
				fields: ["name", IC_OUTSIDE_KSA_FIELD],
				filters: { name: ["in", employees] },
				limit: IC_ROW_LIMIT,
			})
			.then((found) => {
				const map = {};
				(found || []).forEach((row) => {
					const value = row[IC_OUTSIDE_KSA_FIELD];
					if (value === 1 || value === "1" || value === true) map[row.name] = __('Yes', null, 'Iqama Control');
					else if (!value) map[row.name] = __('No', null, 'Iqama Control');
					else map[row.name] = String(value);
				});
				return map;
			})
			.catch(() => ({}));
	},

	_sheet_row(row, outside) {
		return [
			row.employee,
			row.employee_name,
			row.company_name || row.corporation,
			ic_sheet_date(row.iqama_expiration_date),
			outside[row.employee],
			row.file_no,
			ic_label(row.status),
			ic_project_label(row),
			IC_DATE_COLUMN_FIELD ? ic_sheet_date(row[IC_DATE_COLUMN_FIELD]) : "",
			row.sadad_invoice,
			ic_sheet_amount(row.work_permit_fee),
			row.pr_reference,
			row.pr_reference_2,
			row.reason_of_preventing_renewal || row.reason_of_not_renew,
		].map(ic_cell);
	},

	_copy_rows(rows) {
		const tsv = rows.map((row) => row.join("\t")).join("\n");
		const html =
			"<table><tbody>" +
			rows
				.map(
					(row) =>
						`<tr>${row
							.map((value, index) => {
								const style = IC_TEXT_COLUMNS.includes(index)
									? " style=\"mso-number-format:'\\@'\""
									: "";
								return `<td${style}>${ic_escape(value)}</td>`;
							})
							.join("")}</tr>`
				)
				.join("") +
			"</tbody></table>";

		this._write_clipboard(tsv, html)
			.then(() =>
				frappe.show_alert({
					message: t("toast_copied_n", rows.length),
					indicator: "green",
				})
			)
			.catch(() => this._fallback_dialog(tsv));
	},

	_write_clipboard(text, html) {
		if (navigator.clipboard && window.ClipboardItem) {
			try {
				const item = new window.ClipboardItem({
					"text/plain": new Blob([text], { type: "text/plain" }),
					"text/html": new Blob([html], { type: "text/html" }),
				});
				return navigator.clipboard.write([item]);
			} catch (error) {
				return navigator.clipboard.writeText(text);
			}
		}
		if (navigator.clipboard && navigator.clipboard.writeText) {
			return navigator.clipboard.writeText(text);
		}
		return Promise.reject(new Error("clipboard unavailable"));
	},

	_fallback_dialog(text) {
		const dialog = new frappe.ui.Dialog({
			title: t("copy_manually"),
			fields: [{ fieldname: "payload", fieldtype: "Code", label: t("rows"), default: text }],
		});
		dialog.show();
	},

	_ensure_drawer() {
		if (this.$drawer && this.$drawer.length && document.contains(this.$drawer[0])) {
			return this.$drawer;
		}
		if (this.$drawer) this.$drawer.remove();
		if (this.$drawer_scrim) this.$drawer_scrim.remove();

		const $host = this.page.main || this.$view;
		const $scrim = $('<div class="ic-drawer-scrim"></div>').appendTo($host);
		const $drawer = $('<aside class="ic-drawer" role="dialog" aria-modal="true"></aside>')
			.appendTo($host);

		const $header = $('<div class="ic-drawer-head"></div>').appendTo($drawer);
		const $titles = $('<div class="ic-drawer-titles"></div>').appendTo($header);
		$('<h3 class="ic-drawer-title"></h3>').appendTo($titles);
		$('<p class="ic-drawer-subtitle"></p>').appendTo($titles);
		$('<button type="button" class="ic-drawer-close"><span aria-hidden="true">&times;</span></button>')
			.attr("aria-label", t("cancel"))
			.appendTo($header);

		$('<p class="ic-drawer-message"></p>').appendTo($drawer);
		$('<div class="ic-drawer-html"></div>').appendTo($drawer);
		$('<div class="ic-drawer-fields"></div>').appendTo($drawer);

		const $footer = $('<div class="ic-drawer-foot"></div>').appendTo($drawer);
		$('<button type="button" class="ic-btn ic-drawer-cancel"></button>').text(t("cancel")).appendTo($footer);
		$('<button type="button" class="ic-btn ic-btn--primary ic-drawer-confirm"></button>').appendTo($footer);

		$drawer.on("keydown", (event) => this._drawer_keydown(event));
		$drawer.find(".ic-drawer-close").on("click", () => this._close_drawer());
		$scrim.on("click", () => this._close_drawer());

		this.$drawer = $drawer;
		this.$drawer_scrim = $scrim;
		return $drawer;
	},

	_drawer_keydown(event) {
		if (event.key === "Escape") {
			event.stopPropagation();
			this._close_drawer();
			return;
		}
		if (event.key !== "Tab") return;

		const $focusable = this.$drawer
			.find('button, input, select, textarea, [tabindex]:not([tabindex="-1"])')
			.filter(":visible");
		if (!$focusable.length) return;

		const first = $focusable.get(0);
		const last = $focusable.get($focusable.length - 1);

		if (event.shiftKey && document.activeElement === first) {
			event.preventDefault();
			last.focus();
		} else if (!event.shiftKey && document.activeElement === last) {
			event.preventDefault();
			first.focus();
		}
	},

	_render_drawer_field($body, field) {
		const $row = $('<div class="ic-drawer-field"></div>').appendTo($body);
		const input_id = `ic-drawer-f-${field.fieldname}`;
		let $input;

		if (field.fieldtype === "Check") {
			const $check = $('<label class="ic-drawer-field-check"></label>').appendTo($row);
			$input = $('<input type="checkbox">').attr("id", input_id).appendTo($check);
			$('<span></span>').text(field.label).appendTo($check);
			if (field.default) $input.prop("checked", true);
		} else {
			const $label = $('<label class="ic-drawer-field-label"></label>')
				.attr("for", input_id)
				.text(field.label)
				.appendTo($row);
			if (field.reqd) $('<span class="ic-drawer-field-req">*</span>').appendTo($label);

			if (field.fieldtype === "Small Text" || field.fieldtype === "Text") {
				$input = $('<textarea class="ic-drawer-field-input" rows="3"></textarea>');
			} else if (field.fieldtype === "Date") {
				$input = $('<input type="date" class="ic-drawer-field-input">');
			} else if (field.fieldtype === "Select") {
				$input = $('<select class="ic-drawer-field-input"></select>');
				(field.options || []).forEach((option) =>
					$('<option></option>').attr("value", option).text(ic_label(option) || option).appendTo($input)
				);
			} else {
				$input = $('<input type="text" class="ic-drawer-field-input">');
			}
			$input.attr("id", input_id).appendTo($row);
			if (field.default !== undefined && field.default !== null) $input.val(field.default);
		}

		if (field.description) $('<p class="ic-drawer-field-desc"></p>').text(field.description).appendTo($row);

		const $error = $('<div class="ic-drawer-field-error" role="alert"></div>').appendTo($row);

		return {
			field: field,
			get_value: () => (field.fieldtype === "Check" ? ($input.is(":checked") ? 1 : 0) : $input.val()),
			is_empty: () => (field.fieldtype === "Check" ? false : !String($input.val() || "").trim()),
			set_error(message) {
				$row.addClass("ic-drawer-field--error");
				$error.text(message);
			},
			clear_error() {
				$row.removeClass("ic-drawer-field--error");
				$error.text("");
			},
			focus: () => $input.trigger("focus"),
		};
	},

	_open_drawer(opts) {
		const $drawer = this._ensure_drawer();
		this._drawer_return_focus = document.activeElement;

		$drawer.find(".ic-drawer-title").text(opts.title || "");
		$drawer.find(".ic-drawer-subtitle").text(opts.subtitle || "");
		$drawer
			.find(".ic-drawer-message")
			.text(opts.message || "")
			.toggle(Boolean(opts.message));

		const $html = $drawer.find(".ic-drawer-html").empty();
		if (opts.html) $html.html(opts.html).show();
		else $html.hide();

		const $body = $drawer.find(".ic-drawer-fields").empty();
		const controls = (opts.fields || []).map((field) => this._render_drawer_field($body, field));

		const $confirm = $drawer.find(".ic-drawer-confirm").text(opts.confirm_label || t("update"));
		const $cancel = $drawer.find(".ic-drawer-cancel");

		$confirm.off("click").on("click", () => {
			const values = {};
			let first_invalid = null;
			controls.forEach((control) => {
				if (control.field.reqd && control.is_empty()) {
					control.set_error(t("field_required"));
					first_invalid = first_invalid || control;
					return;
				}
				control.clear_error();
				values[control.field.fieldname] = control.get_value();
			});
			if (first_invalid) {
				first_invalid.focus();
				return;
			}
			if (!opts.keep_open) this._close_drawer();
			opts.on_confirm(values);
		});
		$cancel.off("click").on("click", () => this._close_drawer());

		$drawer.addClass("ic-drawer--open");
		this.$drawer_scrim.addClass("ic-drawer-scrim--open");

		const $first_field = $body.find("input, select, textarea").first();
		if ($first_field.length) $first_field.trigger("focus");
		else $confirm.trigger("focus");
	},

	_close_drawer() {
		if (!this.$drawer) return;
		this.$drawer.removeClass("ic-drawer--open");
		this.$drawer_scrim.removeClass("ic-drawer-scrim--open");
		if (this._drawer_return_focus && this._drawer_return_focus.focus) {
			try {
				this._drawer_return_focus.focus();
			} catch (error) {
			}
		}
		this._drawer_return_focus = null;
	},
});
