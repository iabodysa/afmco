export const API = "hrms.hr.page.employee_profile.employee_profile";

export function short_date(value) {
	if (!value) return null;
	const [year, month, day] = String(value).split(" ")[0].split("-").map(Number);
	const month_name = new Date(2000, month - 1, 1).toLocaleDateString(window.frappe?.boot?.lang, {
		month: "short",
	});
	const day_first = !window.frappe?.boot?.sysdefaults?.date_format?.startsWith("mm");
	const text = day_first ? `${day} ${month_name}` : `${month_name} ${day}`;
	return year === new Date().getFullYear() ? text : `${text} ${year}`;
}

const __ = window.__;

export function leave_label(leave) {
	if (!leave) return "";
	if (leave.half_day) return __("Half day");
	if (!leave.back_on) return __("On leave");

	const lang = window.frappe?.boot?.lang;
	const back_on = new Date(`${leave.back_on}T00:00:00`);
	const days_away = (back_on - new Date()) / 86_400_000;
	const date =
		days_away < 7
			? `${back_on.toLocaleDateString(lang, { weekday: "short" })} ${back_on.getDate()}`
			: back_on.toLocaleDateString(lang, { day: "numeric", month: "short" });

	return __("Back {0}", [date]);
}

export function html_lines(html) {
	const body = new DOMParser().parseFromString(html || "", "text/html").body;
	body.querySelectorAll("br").forEach((node) => node.replaceWith("\n"));
	body.querySelectorAll("p, div, li, h1, h2, h3, h4, h5, h6, tr").forEach((node) =>
		node.append("\n"),
	);
	return body.textContent
		.split("\n")
		.map((line) => line.trim())
		.filter(Boolean)
		.join("\n");
}
