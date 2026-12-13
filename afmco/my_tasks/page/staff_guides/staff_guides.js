// Copyright (c) 2026, AFMCO and contributors

frappe.pages["staff-guides"].on_page_load = function (wrapper) {
	const page = frappe.ui.make_app_page({
		parent: wrapper,
		title: __("Guides"),
		single_column: true,
	});
	wrapper.guides_grid = $('<div class="staff-guides"></div>').appendTo(page.main);
};

frappe.pages["staff-guides"].on_page_show = function (wrapper) {
	const esc = frappe.utils.escape_html;
	frappe.db
		.get_list("Staff Guide", {
			fields: ["title", "description", "cover_image", "guide_file", "publish_date"],
			order_by: "publish_date desc, creation desc",
			limit: 0,
		})
		.then((guides) => {
			wrapper.guides_grid.html(
				guides.length
					? guides
							.map(
								(guide) => `
				<a class="staff-guide-card" href="${esc(guide.guide_file)}" target="_blank" rel="noopener">
					<img class="staff-guide-cover" src="${esc(guide.cover_image)}" alt="${esc(guide.title)}" loading="lazy">
					<div class="staff-guide-body">
						<div class="staff-guide-title">${esc(guide.title)}</div>
						<div class="staff-guide-description">${esc(guide.description)}</div>
						<bdi class="staff-guide-date">${frappe.datetime.str_to_user(guide.publish_date)}</bdi>
					</div>
				</a>`
							)
							.join("")
					: `<div class="staff-guides-empty">${__("Nothing to show")}</div>`
			);
		});
};
