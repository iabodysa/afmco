const __ = window.__;
const flt = (value, precision) => window.flt(value, precision);

const COUNT = {
	slips: (n) => (n === 1 ? __("1 salary slip") : __("{0} salary slips", [n])),
	requests: (n) => (n === 1 ? __("1 request") : __("{0} requests", [n])),
	claims: (n) => (n === 1 ? __("1 claim") : __("{0} claims", [n])),
	advances: (n) => (n === 1 ? __("1 advance") : __("{0} advances", [n])),
	days: (n) => (flt(n) === 1 ? __("1 day") : __("{0} days", [flt(n)])),
};

export const STATUS_THEME = {
	Submitted: "blue",
	Approved: "green",
	Paid: "green",
	Claimed: "green",
	Open: "orange",
	Unpaid: "orange",
	"Partially Paid": "orange",
	Withheld: "orange",
	Rejected: "red",
};

const money = (value, currency) => window.format_currency(flt(value), currency, 0);

function short_money(value, currency) {
	const format = window.get_number_format(currency) || "";
	const country = format.includes(",##,") ? "India" : null;
	const n = flt(value);
	const short = window.frappe.utils.shorten_number(Math.abs(n), country, 4, 1);
	return (n < 0 ? "-" : "") + window.get_currency_symbol(currency) + (short || "0");
}

function open_list(doctype, filters) {
	return () => {
		window.frappe.route_options = filters;
		window.frappe.set_route("List", doctype);
	};
}

export function amount_text(row) {
	if (row.days != null) return COUNT.days(row.days);
	return window.format_currency(flt(row.amount), row.currency);
}

export function stat_cards(data, employee) {
	const cards = [];
	const period = ["between", [data.period_range.from_date, data.period_range.to_date]];
	const pay = data.pay;
	if (pay?.gross.count) {
		const open = open_list("Salary Slip", { employee, docstatus: 1, start_date: period });
		const deducted = short_money(flt(pay.gross.value) - flt(pay.net.value), data.currency);
		cards.push(
			{
				key: "gross",
				label: __("Gross Pay"),
				value: money(pay.gross.value, data.currency),
				caption: COUNT.slips(pay.gross.count),
				open,
			},
			{
				key: "net",
				label: __("Net Pay"),
				value: money(pay.net.value, data.currency),
				caption: __("{0} deducted", [deducted]),
				open,
			},
		);
	}
	const attendance = data.attendance;
	if (attendance && attendance.rate != null) {
		const counts = attendance.counts;
		cards.push({
			key: "attendance",
			label: __("Attendance"),
			value: flt(attendance.rate, 1) + "%",
			caption:
				[
					counts.Absent && __("{0} absent", [counts.Absent]),
					counts["On Leave"] && __("{0} on leave", [counts["On Leave"]]),
				]
					.filter(Boolean)
					.join(" · ") || __("{0} worked", [COUNT.days(attendance.days_worked)]),
			open: open_list("Attendance", { employee, docstatus: 1, attendance_date: period }),
		});
	}
	const leave = data.leave;
	if (leave?.types.length) {
		cards.push({
			key: "leave",
			label: __("Leave Balance"),
			value: COUNT.days(leave.remaining),
			caption: flt(leave.pending)
				? __("{0} pending approval", [COUNT.days(leave.pending)])
				: __("Across {0} leave types", [leave.types.length]),
			open: () => {
				window.frappe.route_options = { company: data.company, employee };
				window.frappe.set_route("query-report", "Employee Leave Balance");
			},
		});
	}
	return cards;
}

export function pending_cards(data, employee) {
	const pipeline = data.pipeline || {};
	const amount = (d) => money(d.value, data.currency);
	const specs = [
		{
			key: "leave_requests",
			label: __("Leave Requests"),
			value: (d) => COUNT.days(d.value),
			caption: (d) =>
				[COUNT.requests(d.count), d.started && __("{0} already started", [d.started])]
					.filter(Boolean)
					.join(" · "),
			open: open_list("Leave Application", { employee, status: "Open", docstatus: 0 }),
		},
		{
			key: "claims_awaiting",
			label: __("Claims Awaiting Approval"),
			value: amount,
			caption: (d) => COUNT.claims(d.count),
			open: open_list("Expense Claim", { employee, approval_status: "Draft", docstatus: 0 }),
		},
		{
			key: "claims_unpaid",
			label: __("Claims to Reimburse"),
			value: amount,
			caption: (d) => COUNT.claims(d.count) + " · " + __("approved, not paid"),
			open: open_list("Expense Claim", {
				employee,
				docstatus: 1,
				status: ["in", ["Unpaid", "Partially Paid"]],
			}),
		},
		{
			key: "advances",
			label: __("Advances to Settle"),
			value: amount,
			caption: (d) =>
				[
					COUNT.advances(d.count),
					flt(d.to_pay) &&
						__("{0} yet to be paid", [short_money(d.to_pay, data.currency)]),
				]
					.filter(Boolean)
					.join(" · "),
			open: open_list("Employee Advance", { employee, docstatus: 1 }),
		},
	];
	return specs
		.filter((spec) => pipeline[spec.key]?.count)
		.map((spec) => ({
			key: spec.key,
			label: spec.label,
			value: spec.value(pipeline[spec.key]),
			caption: spec.caption(pipeline[spec.key]),
			open: spec.open,
		}));
}
