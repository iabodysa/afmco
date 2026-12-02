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
				render_sponsor_dashboard(frm, r.message || {});
			});
	},
});

function render_sponsor_dashboard(frm, data) {
	const status = data.status || {};
	const iqama = data.iqama || {};
	const n = (value) => format_number(value, null, 0);
	const indicators = [
		[status.active, __("Active: {0}", [n(status.active)], "Sponsor"), "green"],
		[status.away, __("On leave, on hold or suspended: {0}", [n(status.away)], "Sponsor"), "orange"],
		[status.left, __("Left: {0}", [n(status.left)], "Sponsor"), "gray"],
		[status.inactive, __("Inactive: {0}", [n(status.inactive)], "Sponsor"), "gray"],
		...(data.employment_type || []).map(([type, count]) => [
			count,
			`${frappe.utils.escape_html(__(type))}: ${n(count)}`,
			"blue",
		]),
		[iqama.expired, __("Iqama expired: {0}", [n(iqama.expired)], "Sponsor"), "red"],
		[iqama.due_30d, __("Iqama expires within 30 days: {0}", [n(iqama.due_30d)], "Sponsor"), "orange"],
	];
	indicators.filter(([count]) => count).forEach(([, label, color]) => frm.dashboard.add_indicator(label, color));

	const departments = data.department || [];
	if (departments.length < 2) return;
	const area = frm.dashboard.chart_area;
	area.show();
	area.body.empty();
	new frappe.Chart(area.body[0], {
		title: __("Active employees by department", null, "Sponsor"),
		type: "percentage",
		height: 160,
		truncateLegends: 0,
		maxSlices: departments.length,
		data: {
			labels: departments.map(([label]) => frappe.utils.escape_html(label)),
			datasets: [{ values: departments.map(([, count]) => count) }],
		},
	});
	frm.dashboard.show();
}
