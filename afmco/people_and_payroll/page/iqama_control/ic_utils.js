// Copyright (c) 2026, AFMCO and contributors

function ic_escape(value) {
	return frappe.utils.escape_html(value === null || value === undefined ? "" : String(value));
}

function ic_money(value) {
	const amount = flt(value);
	return IC_FMT_SAR.format(Number.isFinite(amount) ? amount : 0);
}

function ic_has_amount(value) {
	return flt(value) > 0;
}

function ic_money_or_none(value) {
	return ic_has_amount(value) ? ic_money(value) : t("not_calculated");
}

function ic_fees_missing(row) {
	return !ic_has_amount(row.work_permit_fee) && !ic_has_amount(row.iqama_renewal_amount);
}

function ic_history_value(fieldname, value) {
	if (value === null || value === undefined || value === "") return "";
	if (IC_DATE_FIELDS.includes(fieldname)) return ic_date(value) || String(value);
	if (IC_MONEY_FIELDS.includes(fieldname)) return ic_money(value);
	return ic_label(value);
}

function ic_scope_floor(key) {
	const scope = IC_SCOPES.find((entry) => entry.key === key);
	if (!scope) return "";
	const today = frappe.datetime.get_today();
	if (scope.months) return String(frappe.datetime.add_months(today, -scope.months)).slice(0, 10);
	if (scope.days) return String(frappe.datetime.add_days(today, -scope.days)).slice(0, 10);
	return "";
}

const IC_NAME_PLACEHOLDER = /\s+-(?:\s+-)+\s+/g;
const IC_NAME_TAIL = /(?:^\s*-\s+|\s+-\s*$)/g;

function ic_person_name(value) {
	return String(value === null || value === undefined ? "" : value)
		.replace(IC_NAME_PLACEHOLDER, " ")
		.replace(IC_NAME_TAIL, "")
		.trim();
}

function ic_row_name(row) {
	return ic_person_name(row.employee_name || row.employee || "");
}

function ic_in_band(band, days) {
	if (band.from !== undefined && days < band.from) return false;
	if (band.to !== undefined && days > band.to) return false;
	return true;
}

function ic_band_of(bands, days) {
	return bands.find((band) => ic_in_band(band, days)) || null;
}

function ic_band(key) {
	return IC_BANDS.find((band) => band.key === key) || null;
}

function ic_cell(value) {
	if (value === null || value === undefined) return "";
	return String(value).split(/\s+/).filter(Boolean).join(" ");
}

function ic_sheet_date(value) {
	if (!value) return "";
	const parts = String(value).slice(0, 10).split("-");
	if (parts.length !== 3) return String(value);
	return `${cint(parts[2])}/${cint(parts[1])}/${parts[0]}`;
}

function ic_sheet_amount(value) {
	const amount = flt(value);
	if (!amount) return "";
	return amount === Math.round(amount) ? String(Math.round(amount)) : amount.toFixed(2);
}

const IC_ARABIC = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

function ic_is_arabic(name) {
	return IC_ARABIC.test(String(name || ""));
}

function ic_initials(name) {
	const parts = String(name || "")
		.split(/\s+/)
		.filter(Boolean);
	if (!parts.length) return "?";
	if (ic_is_arabic(parts[0])) return parts[0];
	return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

function ic_first_name(name) {
	const parts = String(name || "")
		.split(/\s+/)
		.filter(Boolean);
	return parts.length ? parts[0] : "?";
}

function ic_days_left(row) {
	if (!row || !row.iqama_expiration_date) return 9999;
	return cint(frappe.datetime.get_day_diff(row.iqama_expiration_date, frappe.datetime.get_today()));
}

function ic_expiry_state(row) {
	if (!row || !row.iqama_expiration_date) {
		return { days: null, tone: "none", short: "—", long: t("no_expiry") };
	}

	const days = ic_days_left(row);

	if (days < 0) {
		return {
			days: days,
			tone: "critical",
			short: `-${Math.abs(days)}`,
			long: t("overdue_days", Math.abs(days)),
		};
	}
	if (days === 0) {
		return { days: 0, tone: "critical", short: "0", long: t("due_today") };
	}
	if (days <= IC_SOON_DAYS) {
		return {
			days: days,
			tone: days <= IC_CRITICAL_DAYS ? "critical" : "attention",
			short: String(days),
			long: t("due_in_days", days),
		};
	}
	return {
		days: days,
		tone: "neutral",
		short: String(days),
		long: ic_date(row.iqama_expiration_date),
	};
}

function ic_settled_expiry_state(row) {
	const label = ic_label(row && row.status);
	return { days: null, tone: "none", short: label, long: label };
}

function ic_urgency(days) {
	if (days === 9999) return "none";
	if (days < 0) return "expired";
	if (days <= IC_CRITICAL_DAYS) return "critical";
	if (days <= IC_SOON_DAYS) return "soon";
	return "clear";
}

function ic_band_key(band) {
	const text = String(band).toLowerCase();
	if (text.includes("احمر") || text.includes("red")) return "red";
	if (text.includes("اصفر") || text.includes("yellow")) return "yellow";
	if (text.includes("بلاتين") || text.includes("platinum")) return "platinum";
	if (text.includes("اخضر") || text.includes("green")) return "green";
	return "unknown";
}

function ic_project_label(source_or_row) {
	const source = String(
		(source_or_row && typeof source_or_row === "object"
			? source_or_row.department || source_or_row.cost_center
			: source_or_row) || ""
	).trim();
	if (!source) return "";
	const parts = source
		.split(" - ")
		.map((part) => part.trim())
		.filter(Boolean);
	if (!parts.length) return "";
	const arabic_part = parts.find((part) => ic_is_arabic(part));
	return arabic_part || parts[0];
}

function ic_file_no_label(file_no) {
	const value = String(file_no === null || file_no === undefined ? "" : file_no).trim();
	if (!value) return "";
	return `1 - ${value}`;
}

function ic_newest_only(owner, key) {
	owner[key] = (owner[key] || 0) + 1;
	const ticket = owner[key];
	return () => owner[key] === ticket;
}

function ic_error_text(response, fallback) {
	let detail = "";
	try {
		if (response && response._server_messages) {
			detail = JSON.parse(response._server_messages)
				.map((entry) => {
					try {
						return JSON.parse(entry).message;
					} catch (e) {
						return entry;
					}
				})
				.join(" ");
		}
	} catch (e) {
		detail = "";
	}
	if (!detail && response && Array.isArray(response.exc)) detail = response.exc.join(" ");
	return strip_html(detail || "") || fallback;
}

function ic_failed_doc_reason(entry) {
	const raw = entry && (entry.exc || entry.error || entry.message);
	if (!raw) return "";
	return strip_html(String(raw)).split("\n")[0];
}

function ic_post_comment(row, content) {
	frappe.call({
		method: "frappe.desk.form.utils.add_comment",
		args: {
			reference_doctype: IC_DOCTYPE,
			reference_name: row.name,
			content: content,
			comment_email: frappe.session.user,
			comment_by: frappe.session.user_fullname || frappe.session.user,
		},
		callback: () => {},
		error: () => {},
	});
}

function ic_preference_patch(row, values) {
	const months = ic_duration_period(values.renewal_duration).months;
	const iqama_fee = IC_IQAMA_FEE[months] || 0;
	const work_permit_fee = cint(row.exempt_compensation)
		? IC_EXEMPT_WORK_PERMIT_FEE
		: IC_WORK_PERMIT_FEE[months] || 0;
	const muqeem_after = flt(row.muqeem_balance) + iqama_fee;

	return {
		renewal_preference: "Yes",
		renewal_duration: values.renewal_duration,
		status: "Awaiting Payment",
		iqama_renewal_amount: iqama_fee,
		work_permit_fee: work_permit_fee,
		total_amount: flt(iqama_fee + work_permit_fee + flt(row.traffic_violation_balance), 2),
		muqeem_balance_after_renewal: row.status === "Renewed" ? flt(row.muqeem_balance) : muqeem_after,
		refundable_balance: muqeem_after > 0 ? 1 : 0,
	};
}

function ic_sadad_patch(row, values) {
	const patch = {
		sadad_invoice: values.sadad_invoice,
		exempt_compensation: cint(values.exempt_compensation),
	};

	const was_exempt = cint(row.exempt_compensation);
	if (patch.exempt_compensation === was_exempt) return patch;

	patch.renewal_duration = patch.exempt_compensation
		? IC_EXEMPT_DURATION
		: row.renewal_duration;

	const months = ic_duration_period(patch.renewal_duration).months;
	const iqama_fee = IC_IQAMA_FEE[months] || 0;
	const work_permit_fee = patch.exempt_compensation
		? IC_EXEMPT_WORK_PERMIT_FEE
		: IC_WORK_PERMIT_FEE[months] || 0;
	const muqeem_after = flt(row.muqeem_balance) + iqama_fee;

	patch.work_permit_fee = work_permit_fee;
	patch.iqama_renewal_amount = iqama_fee;
	patch.total_amount = flt(iqama_fee + work_permit_fee + flt(row.traffic_violation_balance), 2);
	patch.muqeem_balance_after_renewal = row.status === "Renewed" ? flt(row.muqeem_balance) : muqeem_after;
	patch.refundable_balance = muqeem_after > 0 ? 1 : 0;

	return patch;
}

function ic_common_value(rows, fieldname) {
	if (!rows || !rows.length) return undefined;
	const first = rows[0][fieldname];
	return rows.every((row) => row[fieldname] === first) ? first : undefined;
}

function ic_pr_still_creatable(row) {
	return Object.keys(IC_PAYMENT_TYPES).some((type) => !ic_skip_reason(row, IC_PAYMENT_TYPES[type], type));
}

function ic_skip_reason(row, config, payment_type) {
	if (cint(row.iqama_renewal_issue)) return t("row_blocked");
	if (row.status !== IC_PAYABLE_STATUS) return t("status_must_be", ic_label(IC_PAYABLE_STATUS));
	if (!IC_ALLOWED_EMPLOYEE_STATUS.includes(row.employee_status)) return t("emp_not_active");
	if (row.pr_status === payment_type || row.pr_status === IC_BOTH) return t("pr_exists");
	if (config.requires_sadad && !row.sadad_invoice) return t("sadad_missing");
	if (flt(row[config.amount_field]) <= 0) return t("amount_zero");
	return null;
}

function ic_duration_options() {
	const docfield =
		frappe.meta && frappe.meta.get_docfield ? frappe.meta.get_docfield(IC_DOCTYPE, "renewal_duration") : null;
	const options = docfield && docfield.options
		? docfield.options.split("\n").map((option) => option.trim()).filter(Boolean)
		: null;
	return options && options.length ? options : Object.keys(IC_DURATION_MONTHS);
}

const IC_ACTIONS = [
	{
		name: "approve",
		label: __("Send for operations approval", null, "Iqama Control"),
		from: ["New"],
		patch: () => ({ status: "Awaiting Operations Approval" }),
	},
	{
		name: "preference",
		label: __("Approve Renewal", null, "Iqama Control"),
		from: ["Awaiting Operations Approval"],
		fields: () => [
			{
				fieldname: "renewal_duration",
				fieldtype: "Select",
				label: t("f_renewal_duration"),
				options: ic_duration_options(),
				reqd: 1,
			},
		],
		patch: ic_preference_patch,
	},
	{
		name: "schedule",
		label: __("Schedule for Later", null, "Iqama Control"),
		from: ["Awaiting Operations Approval"],
		fields: () => [
			{
				fieldname: "reschedule_date",
				fieldtype: "Date",
				label: t("f_reschedule_date"),
				reqd: 1,
			},
		],
		patch: (row, values) => ({
			status: "Rescheduled",
			reschedule_date: values.reschedule_date,
		}),
	},
	{
		name: "return_to_flow",
		label: __("Resume Renewal", null, "Iqama Control"),
		from: ["Rescheduled"],
		patch: () => ({ status: "Awaiting Operations Approval" }),
	},
	{
		name: "confirm_payment",
		label: __("Confirm Payment", null, "Iqama Control"),
		from: ["Awaiting Payment"],
		blocked_by: (row) => (ic_pr_still_creatable(row) ? t("pr_still_creatable") : null),
		patch: () => ({ status: "Awaiting Renewal" }),
	},
	{
		name: "sadad",
		label: __("Update SADAD Number", null, "Iqama Control"),
		from: ["Awaiting Payment"],
		label_for: (rows) =>
			rows.every((row) => row.sadad_invoice) ? "Update SADAD Number" : "Enter SADAD Number",
		fields: (rows) => [
			{
				fieldname: "sadad_invoice",
				fieldtype: "Data",
				label: t("sadad_number"),
				reqd: 1,
				default: ic_common_value(rows, "sadad_invoice"),
			},
			{
				fieldname: "exempt_compensation",
				fieldtype: "Check",
				label: t("f_exempt"),
				default: ic_common_value(rows, "exempt_compensation"),
				description: t("exempt_hint"),
			},
		],
		patch: (row, values) => ic_sadad_patch(row, values),
	},
	{
		name: "mark_renewed",
		label: __("Confirm Renewal", null, "Iqama Control"),
		from: ["Awaiting Renewal"],
		blocked_by: (row) => (ic_pr_still_creatable(row) ? t("pr_missing") : null),
		fields: () => [
			{
				fieldname: "iqama_new_expiration_date",
				fieldtype: "Date",
				label: t("f_new_expiration_date"),
				reqd: 1,
			},
		],
		patch: (row, values) => ({
			status: "Renewed",
			iqama_new_expiration_date: values.iqama_new_expiration_date,
		}),
	},
	{
		name: "cancel_pr",
		label: __("Cancel Payment Request", null, "Iqama Control"),
		from: ["Awaiting Payment", "Awaiting Renewal"],
		blocked_by: (row) => (row.pr_status ? null : t("pr_none_to_cancel")),
		fields: () => [
			{
				fieldname: "cancel_reason",
				fieldtype: "Small Text",
				label: t("f_reason"),
				reqd: 1,
			},
		],
		patch: () => ({
			pr_status: "",
			pr_reference: "",
			pr_reference_2: "",
		}),
		comment: (row, values) => values.cancel_reason,
	},
	{
		name: "flag_issue",
		label: __("Report an Issue", null, "Iqama Control"),
		from: ["Awaiting Payment", "Awaiting Renewal"],
		fields: () => [
			{
				fieldname: "reason_of_preventing_renewal",
				fieldtype: "Small Text",
				label: t("f_preventing_reason"),
				reqd: 1,
			},
		],
		patch: (row, values) => ({
			status: "Issue Preventing Renewal",
			iqama_renewal_issue: 1,
			reason_of_preventing_renewal: values.reason_of_preventing_renewal,
		}),
	},
	{
		name: "resolve_issue",
		label: __("Resolve Issue", null, "Iqama Control"),
		from: ["Issue Preventing Renewal"],
		also: (row) => Boolean(cint(row.iqama_renewal_issue)),
		fields: () => [
			{
				fieldname: "resolution",
				fieldtype: "Small Text",
				label: t("f_resolution"),
				reqd: 1,
			},
		],
		patch: (row, values) => {
			const note = String(values.resolution || "").trim();
			const before = String(row.reason_of_preventing_renewal || "").trim();
			return {
				status: row.pr_status === IC_BOTH ? "Awaiting Renewal" : "Awaiting Payment",
				iqama_renewal_issue: 0,
				reason_of_preventing_renewal: before ? `${before}\nRESOLVED: ${note}` : `RESOLVED: ${note}`,
			};
		},
	},
	{
		name: "reopen",
		label: __("Reopen Request", null, "Iqama Control"),
		from: ["Rejected"],
		patch: () => ({ status: "Awaiting Operations Approval" }),
	},
	{
		name: "confirm_legal",
		label: __("Confirm Legal Approval", null, "Iqama Control"),
		from: ["Waiting for Legal Approval"],
		fields: () => [
			{
				fieldname: "contract_date",
				fieldtype: "Date",
				label: t("f_contract_date"),
				reqd: 1,
			},
		],
		patch: (row, values) => ({
			status: "Awaiting Payment",
			contract_date: values.contract_date,
		}),
	},
	{
		name: "stop_renewal",
		label: __("Stop Renewal", null, "Iqama Control"),
		from: [
			"New",
			"Awaiting Operations Approval",
			"Rescheduled",
			"Waiting for Legal Approval",
			"Awaiting Payment",
			"Awaiting Renewal",
			"Issue Preventing Renewal",
		],
		fields: () => [
			{
				fieldname: "stop_reason",
				fieldtype: "Small Text",
				label: t("f_reason"),
				reqd: 1,
			},
		],
		patch: () => ({ status: "Renewal Stopped" }),
		comment: (row, values) => values.stop_reason,
	},
	{
		name: "reject",
		label: __("Reject Renewal", null, "Iqama Control"),
		from: [
			"New",
			"Awaiting Operations Approval",
			"Rescheduled",
			"Waiting for Legal Approval",
			"Awaiting Payment",
			"Awaiting Renewal",
			"Issue Preventing Renewal",
		],
		fields: () => [
			{
				fieldname: "reason_of_not_renew",
				fieldtype: "Small Text",
				label: t("f_reason_not_renew"),
				reqd: 1,
			},
		],
		patch: (row, values) => ({
			status: "Rejected",
			renewal_preference: "NO",
			reason_of_not_renew: values.reason_of_not_renew,
		}),
	},
];

function ic_action_allows(action, row) {
	if (!IC_ALLOWED_EMPLOYEE_STATUS.includes(row.employee_status)) return false;
	if (action.from.includes(row.status)) return true;
	return Boolean(action.also && action.also(row));
}

function ic_legal_actions(rows, can_write) {
	if (!can_write || !rows || !rows.length) return [];

	return IC_ACTIONS.filter((action) => rows.every((row) => ic_action_allows(action, row))).map(
		(action) => {
			const reason = action.blocked_by
				? rows.map((row) => action.blocked_by(row)).find(Boolean) || ""
				: "";
			return Object.assign({}, action, {
				label: action.label_for ? action.label_for(rows) : action.label,
				disabled: Boolean(reason),
				reason: reason,
			});
		}
	);
}

const IC_PR_ACTION_KEY = {
	"PR Created for Work Cards": "act_pr_work_card",
	"PR Created for Iqama Renewal": "act_pr_iqama",
};
