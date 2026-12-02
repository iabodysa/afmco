// Copyright (c) 2026, AFMCO and contributors
// For license information, please see license.txt

frappe.ui.form.on("Sponsor", {
	refresh(frm) {
		if (frm.is_new()) return;
		const seq = (frm._sponsor_dash_seq = (frm._sponsor_dash_seq || 0) + 1);
		const sponsor = frm.doc.name;
		frappe
			.call({
				method: "afmco.people_and_payroll.api.sponsor_dashboard.get_sponsor_dashboard",
				args: { sponsor },
			})
			.then((r) => {
				if (seq !== frm._sponsor_dash_seq || frm.doc.name !== sponsor) return;
				const cards = r.message || [];
				if (cards.length) render_sponsor_cards(frm, cards);
			});
	},
});

function render_sponsor_cards(frm, cards) {
	const classic = frappe.ui.chart.is_classic({ type: "number" });
	const row = $('<div class="row"></div>');
	cards.forEach((card) => {
		const value = format_number(card.value, null, 0);
		const $col = $(`<div class="col-6 col-md-3 mb-7">
			<div class="widget number-widget-box">
				<div class="widget-head"><div class="widget-label"><div class="widget-title"></div></div></div>
				<div class="widget-body"><div class="widget-content"></div></div>
			</div>
		</div>`).appendTo(row);
		$col.find(".widget-title").text(card.label);
		const $content = $col.find(".widget-content");
		const tone = card.alert ? "red-stat" : "";
		if (classic) {
			$(`<div class="number ${tone}"></div>`).text(value).appendTo($content);
		} else {
			frappe.ui.chart($("<div></div>").appendTo($content), {
				type: "number",
				title: "",
				card: false,
				value,
				color: card.alert ? "var(--ink-red-7)" : undefined,
			});
		}
		if (card.sub) $('<div class="card-stats grey-stat"></div>').text(card.sub).appendTo($content);
		$col.find(".widget").on("click", () => {
			frappe.route_options = card.filters;
			frappe.set_route("List", "Employee");
		});
	});
	frm.dashboard.add_section(row, __("Employees"));
	frm.dashboard.show();
}
