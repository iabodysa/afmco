const PANEL_LIMIT = 6;

frappe.re_route["team-workspace"] = "desk";

let staff_news = null;
let alerts_list = null;
let alerts_live = false;

function news_item(item) {
	const heading = frappe.utils.escape_html(__(item.heading || ""));
	const title = item.url
		? `<a href="${frappe.utils.escape_html(item.url)}">${heading}</a>`
		: heading;
	const text = item.description
		? `<p class="afmco-desk-news__text">${frappe.utils.escape_html(__(item.description))}</p>`
		: "";
	return `<li class="afmco-desk-news__item">
		<img src="${frappe.utils.escape_html(item.thumb_image)}" alt="" loading="lazy" decoding="async">
		<div class="afmco-desk-news__copy">
			<h3 class="afmco-desk-news__title">${title}</h3>
			${text}
		</div>
	</li>`;
}

function render_news($container) {
	if (!staff_news?.length || !$container[0].isConnected) return;
	$container.children(".afmco-desk-news").remove();
	$(`<section class="afmco-desk-block afmco-desk-news" aria-labelledby="afmco-desk-news-title">
		<h2 id="afmco-desk-news-title" class="afmco-desk-news__head">${__("Company News")}</h2>
		<ul class="afmco-desk-news__list">${staff_news.map(news_item).join("")}</ul>
	</section>`).appendTo($container);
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

function make_panel($container, key, title, doctype, $action) {
	const header = frappe.ui.panel_header({ title, closable: false });
	const title_id = `afmco-desk-${key}-title`;
	header.$title.attr({ id: title_id, role: "heading", "aria-level": 2 });
	if ($action) header.$actions.append($action);
	const $list = $(`<div class="afmco-desk-panel__list"></div>`);
	$(`<section class="afmco-desk-block afmco-desk-panel afmco-desk-${key}"></section>`)
		.attr("aria-labelledby", title_id)
		.append(header.$header, $list)
		.append(
			$(`<a class="list-footer"></a>`)
				.attr("href", `/desk/${frappe.router.slug(doctype)}`)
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
		href="${frappe.utils.escape_html(alert_link(log))}">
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
			$list.html(logs.map(alert_item).join(""));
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
		href="${frappe.utils.escape_html(frappe.utils.get_form_link("Note", note.name))}">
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

function render_notes($container) {
	if (!frappe.model.can_read("Note")) return;
	const add_label = __("Add {0}", [__("Note")]);
	const $add = frappe.model.can_create("Note")
		? panel_action("plus", add_label, () => frappe.new_doc("Note"))
		: null;
	const $list = make_panel($container, "notes", __("Notes"), "Note", $add);
	frappe.db
		.get_list("Note", {
			fields: ["name", "title", "creation"],
			order_by: "creation desc",
			limit: PANEL_LIMIT,
		})
		.then((notes) => {
			if (!notes?.length) {
				show_empty($list, "sticky-note", __("No Notes"));
				return;
			}
			const unseen = new Set(
				(frappe.boot.notes || []).filter((note) => !note.seen).map((note) => note.name)
			);
			$list.html(notes.map((note) => note_item(note, unseen)).join(""));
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
