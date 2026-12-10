const PANEL_LIMIT = 6;
const NOTES_ALL_LIMIT = 500;

frappe.re_route["team-workspace"] = "desk";

let staff_news = null;
let alerts_list = null;
let alerts_live = false;

function news_item(item, index) {
	const text = item.description
		? `<span class="afmco-desk-news__text">${frappe.utils.escape_html(__(item.description))}</span>`
		: "";
	return `<li>
		<button type="button" class="afmco-desk-news__item" data-index="${index}">
			<img src="${frappe.utils.escape_html(item.card_image)}" alt="" loading="lazy" decoding="async">
			<span class="afmco-desk-news__copy">
				<span class="afmco-desk-news__title">${frappe.utils.escape_html(__(item.heading || ""))}</span>
				${text}
			</span>
		</button>
	</li>`;
}

function show_dialog(title, html, action) {
	const dialog = new frappe.ui.Dialog({
		title,
		fields: [{ fieldtype: "HTML", fieldname: "body" }],
	});
	dialog.fields_dict.body.$wrapper.addClass("afmco-desk-dialog").html(html);
	if (action) {
		dialog.set_primary_action(__("Open", null, "Desk Home"), () => {
			dialog.hide();
			action();
		});
	}
	dialog.show();
	return dialog;
}

function show_news(item) {
	const text = item.description
		? `<p class="afmco-desk-dialog__text">${frappe.utils.escape_html(__(item.description))}</p>`
		: "";
	show_dialog(
		__(item.heading || ""),
		`<img class="afmco-desk-dialog__image" src="${frappe.utils.escape_html(item.card_image)}" alt="">${text}`,
		item.url ? () => window.open(item.url, "_blank", "noopener") : null
	);
}

function render_news($container) {
	if (!staff_news?.length || !$container[0].isConnected) return;
	$container.children(".afmco-desk-news").remove();
	$(`<section class="afmco-desk-block afmco-desk-news" aria-labelledby="afmco-desk-news-title">
		<h2 id="afmco-desk-news-title" class="afmco-desk-news__head">${__("Company News")}</h2>
		<ul class="afmco-desk-news__list">${staff_news.map(news_item).join("")}</ul>
	</section>`)
		.on("click", ".afmco-desk-news__item", (event) => {
			show_news(staff_news[$(event.currentTarget).data("index")]);
		})
		.appendTo($container);
}

function panel_action(icon, title, on_click) {
	return $(
		`<span role="button" tabindex="0">${frappe.utils.icon(
			icon,
			"sm",
			"",
			"",
			"current-color",
			true
		)}</span>`
	)
		.attr({ title, "aria-label": title })
		.on("click", on_click)
		.on("keydown", (event) => {
			if (event.key === "Enter" || event.key === " ") {
				event.preventDefault();
				on_click();
			}
		});
}

function make_panel($container, key, title, view_all, $action) {
	const header = frappe.ui.panel_header({ title, closable: false });
	const title_id = `afmco-desk-${key}-title`;
	header.$title.attr({ id: title_id, role: "heading", "aria-level": 2 });
	if ($action) header.$actions.append($action);
	const $list = $(`<div class="afmco-desk-panel__list"></div>`);
	$(`<section class="afmco-desk-block afmco-desk-panel afmco-desk-${key}"></section>`)
		.attr("aria-labelledby", title_id)
		.append(header.$header, $list)
		.append(
			typeof view_all === "function"
				? $(`<button type="button" class="list-footer btn btn-link"></button>`)
						.text(__("View All"))
						.on("click", view_all)
				: $(`<a class="list-footer"></a>`)
						.attr("href", `/desk/${frappe.router.slug(view_all)}`)
						.text(__("View All"))
		)
		.appendTo($container);
	return $list;
}

function show_empty($list, icon, title) {
	$list.empty().append(frappe.ui.empty_state({ icon, title }));
}

function alert_link(log) {
	if (log.link) return log.link;
	const form_link = frappe.utils.get_form_link(
		log.document_type || "Notification Log",
		log.document_name || log.name
	);
	if (log.source_doctype && log.source_name) {
		return `${form_link}#${frappe.scrub(log.source_doctype)}-${log.source_name}`;
	}
	return form_link;
}

function alert_item(log) {
	const message = frappe.utils.html2text(log.title || log.subject || "");
	return `<a class="recent-item notification-item ${log.read ? "" : "unread"}"
		href="${frappe.utils.escape_html(alert_link(log))}" data-name="${frappe.utils.escape_html(log.name)}">
		<div class="notification-body">
			${frappe.avatar(log.from_user, "avatar-medium user-avatar")}
			<div class="message">
				<div>${frappe.utils.escape_html(message)}</div>
				<div class="notification-timestamp text-muted">
					${frappe.datetime.comment_when(log.creation)}
				</div>
			</div>
		</div>
	</a>`;
}

function open_link(link) {
	const url = new URL(link, window.location.origin);
	if (url.origin !== window.location.origin || !frappe.router.is_app_route(url.pathname)) {
		window.location.assign(url.href);
		return;
	}
	if (url.hash) frappe.route_hash = url.hash;
	frappe.set_route(url.pathname + url.search);
}

function show_alert_log(log, $item) {
	const subject = frappe.utils.html2text(log.subject || "");
	const has_document = log.link || log.document_type;
	show_dialog(
		__("Notification", null, "Desk Home"),
		`<p class="afmco-desk-dialog__lead">${frappe.utils.escape_html(subject)}</p>
		<div>${log.email_content || ""}</div>
		<p class="text-muted">${frappe.datetime.comment_when(log.creation)}</p>`,
		has_document ? () => open_link(alert_link(log)) : null
	);
	if (log.read) return;
	frappe
		.xcall("frappe.desk.doctype.notification_log.notification_log.mark_as_read", {
			docname: log.name,
		})
		.then(() => {
			log.read = 1;
			$item.removeClass("unread");
		});
}

function load_alerts($list) {
	const settings = frappe.boot.notification_settings;
	if (settings && !settings.enabled) {
		show_empty($list, "bell-off", __("Notifications Disabled"));
		return;
	}
	frappe
		.xcall(
			"frappe.desk.doctype.notification_log.notification_log.get_notification_logs",
			{ limit: PANEL_LIMIT },
			"GET"
		)
		.then((result) => {
			const logs = result?.notification_logs || [];
			if (!logs.length) {
				show_empty($list, "bell", __("No New Notifications"));
				return;
			}
			frappe.update_user_info(result.user_info);
			const by_name = Object.fromEntries(logs.map((log) => [log.name, log]));
			$list
				.html(logs.map(alert_item).join(""))
				.off("click")
				.on("click", ".notification-item", (event) => {
					event.preventDefault();
					const $item = $(event.currentTarget);
					show_alert_log(by_name[$item.data("name")], $item);
				});
		});
}

function render_alerts($container) {
	alerts_list = make_panel($container, "alerts", __("Notifications"), "Notification Log");
	load_alerts(alerts_list);
	if (alerts_live) return;
	alerts_live = true;
	frappe.realtime.on("notification", () => {
		if (alerts_list?.[0].isConnected) load_alerts(alerts_list);
	});
}

function note_item(note, unseen) {
	return `<a class="recent-item notification-item ${unseen.has(note.name) ? "unread" : ""}"
		href="${frappe.utils.escape_html(frappe.utils.get_form_link("Note", note.name))}"
		data-name="${frappe.utils.escape_html(note.name)}">
		<div class="notification-body">
			<div class="message">
				<div>${frappe.utils.escape_html(note.title)}</div>
				<div class="notification-timestamp text-muted">
					${frappe.datetime.comment_when(note.creation)}
				</div>
			</div>
		</div>
	</a>`;
}

function unseen_notes() {
	return new Set(
		(frappe.boot.notes || []).filter((note) => !note.seen).map((note) => note.name)
	);
}

function show_note(name, $item) {
	frappe.db.get_value("Note", name, ["title", "content"]).then(({ message: note }) => {
		if (!note) return;
		const dialog = show_dialog(note.title, note.content || "");
		dialog.onhide = () => {
			const boot_note = (frappe.boot.notes || []).find((row) => row.name === name);
			if (!boot_note || boot_note.seen) return;
			boot_note.seen = true;
			$item?.removeClass("unread");
			frappe.xcall("frappe.desk.doctype.note.note.mark_as_seen", { note: name });
		};
	});
}

function bind_notes($list) {
	return $list.off("click").on("click", ".notification-item", (event) => {
		event.preventDefault();
		const $item = $(event.currentTarget);
		show_note($item.data("name"), $item);
	});
}

function get_notes(limit) {
	return frappe.db.get_list("Note", {
		fields: ["name", "title", "creation"],
		order_by: "creation desc",
		limit,
	});
}

function show_all_notes() {
	get_notes(NOTES_ALL_LIMIT).then((notes) => {
		const unseen = unseen_notes();
		const dialog = show_dialog(
			__("Notes"),
			`<div class="afmco-desk-panel__list">${(notes || [])
				.map((note) => note_item(note, unseen))
				.join("")}</div>`
		);
		bind_notes(dialog.fields_dict.body.$wrapper);
	});
}

function render_notes($container) {
	if (!frappe.model.can_read("Note")) return;
	const add_label = __("Add {0}", [__("Note")]);
	const $add = frappe.model.can_create("Note")
		? panel_action("plus", add_label, () => frappe.new_doc("Note"))
		: null;
	const $list = make_panel($container, "notes", __("Notes"), show_all_notes, $add);
	get_notes(PANEL_LIMIT).then((notes) => {
		if (!notes?.length) {
			show_empty($list, "sticky-note", __("No Notes"));
			return;
		}
		const unseen = unseen_notes();
		bind_notes($list).html(notes.map((note) => note_item(note, unseen)).join(""));
	});
}

$(document).on("desktop_screen", (event, { desktop }) => {
	const $container = desktop.wrapper;
	$container.children(".afmco-desk-block").remove();
	render_alerts($container);
	render_notes($container);
	if (staff_news) {
		render_news($container);
		return;
	}
	frappe.xcall("afmco.people_and_payroll.api.staff_news.get_staff_news").then((news) => {
		staff_news = news || [];
		render_news($container);
	});
});
