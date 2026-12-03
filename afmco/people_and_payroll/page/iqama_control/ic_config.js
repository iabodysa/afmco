// Copyright (c) 2026, AFMCO and contributors

const IC_DOCTYPE = "Iqama Renewal Tracking";
const IC_EXPENSE_DOCTYPE = "Payment Requisition";
const IC_ROW_LIMIT = 500;

const IC_VIEWS = [
	{ key: "triage", label: __("Triage", null, "Iqama Control") },
	{ key: "dashboard", label: __("Dashboard", null, "Iqama Control") },
	{ key: "batch", label: __("Batch", null, "Iqama Control") },
];

const IC_STATUSES = [
	"New",
	"Awaiting Operations Approval",
	"Rescheduled",
	"Waiting for Legal Approval",
	"Awaiting Payment",
	"Awaiting Renewal",
	"Issue Preventing Renewal",
	"Renewed",
	"Rejected",
	"Renewal Stopped",
];

const IC_TONE_CRITICAL = "critical";
const IC_TONE_ATTENTION = "attention";
const IC_TONE_DONE = "done";
const IC_TONE_NEUTRAL = "neutral";

const IC_STATUS_TONE = {
	"New": IC_TONE_ATTENTION,
	"Awaiting Operations Approval": IC_TONE_ATTENTION,
	"Rescheduled": IC_TONE_NEUTRAL,
	"Waiting for Legal Approval": IC_TONE_NEUTRAL,
	"Awaiting Payment": IC_TONE_ATTENTION,
	"Awaiting Renewal": IC_TONE_NEUTRAL,
	"Issue Preventing Renewal": IC_TONE_CRITICAL,
	"Renewed": IC_TONE_DONE,
	"Rejected": IC_TONE_CRITICAL,
	"Renewal Stopped": IC_TONE_CRITICAL,
};

function ic_status_tone(status) {
	return IC_STATUS_TONE[status] || IC_TONE_NEUTRAL;
}

const IC_STEPS = [
	{ key: "new", label: __("New", null, "Iqama Control"), statuses: ["New"] },
	{ key: "ops", label: __("Ops approval", null, "Iqama Control"), statuses: ["Awaiting Operations Approval"] },
	{ key: "legal", label: __("Legal", null, "Iqama Control"), statuses: ["Waiting for Legal Approval"] },
	{ key: "payment", label: __("Payment", null, "Iqama Control"), statuses: ["Awaiting Payment"] },
	{ key: "renewal", label: __("Renewal", null, "Iqama Control"), statuses: ["Awaiting Renewal"] },
	{
		key: "intervention",
		label: __("Needs intervention", null, "Iqama Control"),
		statuses: ["Issue Preventing Renewal", "Rescheduled", "Rejected", "Renewal Stopped"],
		intervention: true,
	},
	{ key: "done", label: __("Done", null, "Iqama Control"), statuses: ["Renewed"] },
];

const IC_TILES = [
	{ key: "payment", label: __("Awaiting payment", null, "Iqama Control"), status: "Awaiting Payment" },
	{ key: "ops", label: __("Ops approval", null, "Iqama Control"), status: "Awaiting Operations Approval" },
	{ key: "renewed", label: __("Renewed", null, "Iqama Control"), status: "Renewed" },
	{ key: "rejected", label: __("Rejected", null, "Iqama Control"), status: "Rejected" },
	{ key: "expired", label: __("Already expired", null, "Iqama Control"), risk: "expired" },
];

const IC_TABLE_ROWS = 6;
const IC_PAGE_ROWS = 50;

const IC_ARCHIVE_DAYS = 60;
const IC_AGE_FIELD = "creation";

const IC_SCOPES = [
	{ key: "all", label_key: "scope_all" },
	{ key: "quarter", label_key: "scope_quarter", days: IC_ARCHIVE_DAYS },
	{ key: "day", label_key: "scope_day", days: 1 },
];

const IC_SCOPE_DEFAULT = "quarter";

const IC_CRITICAL_DAYS = 7;
const IC_SOON_DAYS = 30;

const IC_OVERDUE_BUCKETS = [
	{ key: "over_year", label: __("Over a year", null, "Iqama Control"), to: -366 },
	{ key: "half_year", label: __("6-12 months", null, "Iqama Control"), from: -365, to: -181 },
	{ key: "quarter", label: __("3-6 months", null, "Iqama Control"), from: -180, to: -91 },
	{ key: "recent", label: __("Under 3 months", null, "Iqama Control"), from: -90, to: -1 },
	{ key: "due_soon", label: __("Expiring soon", null, "Iqama Control"), from: 0, to: IC_SOON_DAYS },
	{ key: "clear", label: __("Later", null, "Iqama Control"), from: IC_SOON_DAYS + 1 },
];

const IC_PROJECT_MODES = [
	{ key: "department", except: "project", label_key: "f_department" },
	{ key: "cost_center", except: "cost_center", label_key: "f_cost_center" },
];

const IC_PAYABLE_STATUS = "Awaiting Payment";
const IC_BOTH = "PR Created for Both Work Cards and Iqama Renewal";
const IC_ALLOWED_EMPLOYEE_STATUS = ["Active"];

const IC_PAYMENT_TYPES = {
	"PR Created for Work Cards": {
		beneficiary: "وزارة الموارد البشرية (مكتب العمل)",
		amount_field: "work_permit_fee",
		requires_sadad: true,
		reference_field: "pr_reference",
	},
	"PR Created for Iqama Renewal": {
		beneficiary: "خدمات المقيمين وزارة الداخلية",
		amount_field: "iqama_renewal_amount",
		requires_sadad: false,
		reference_field: "pr_reference_2",
	},
};

const IC_PR_DEFAULTS = {
	naming_series: "PR-.YYYY.-",
	project: "الادارة رئيسي - Head Office - AF",
	cost_center: "الادارة رئيسي - Head Office - AF",
	jv_status: "JV Not Created",
	mode_of_payment: "SADAD Payment",
	multiple_beneficiaries: 1,
	payment_approver: "Human Resources - الموارد البشرية",
};

const IC_FIELDS = [
	"name",
	"employee",
	"employee_name",
	"department",
	"corporation",
	"company_name",
	"file_no",
	"cost_center",
	"status",
	"employee_status",
	"iqama_expiration_date",
	"iqama_new_expiration_date",
	"renewal_duration",
	"sadad_invoice",
	"pr_status",
	"pr_reference",
	"pr_reference_2",
	"iqama_renewal_amount",
	"work_permit_fee",
	"reason_of_preventing_renewal",
	"reason_of_not_renew",
	"iqama_renewal_issue",
	"traffic_violation_balance",
	"muqeem_balance",
	"exempt_compensation",
	"docstatus",
	"posting_date",
	"contract_date",
	"reschedule_date",
	"owner",
	"creation",
	"modified",
];

const IC_TEXT_COLUMNS = [0, 5, 9, 11, 12];

const IC_OUTSIDE_KSA_FIELD = "";
const IC_DATE_COLUMN_FIELD = "";
const IC_NITAQAT_FIELD = "";

const IC_LENSES = {
	operations: {
		label: __("Operations", null, "Iqama Control"),
		fields: [
			"iqama_expiration_date",
			"iqama_new_expiration_date",
			"renewal_duration",
			"employee_status",
			"reason_of_preventing_renewal",
			"reschedule_date",
		],
	},
	accounts: {
		label: __("Accounts", null, "Iqama Control"),
		fields: [
			"work_permit_fee",
			"iqama_renewal_amount",
			"payment_requests",
			"traffic_violation_balance",
		],
	},
	all: {
		label: __("Everything", null, "Iqama Control"),
		fields: [
			"iqama_expiration_date",
			"iqama_new_expiration_date",
			"renewal_duration",
			"employee_status",
			"file_no",
			"work_permit_fee",
			"iqama_renewal_amount",
			"payment_requests",
			"reason_of_preventing_renewal",
			"reason_of_not_renew",
			"reschedule_date",
			"traffic_violation_balance",
		],
	},
};

const IC_FIELD_LABELS = {
	iqama_expiration_date: "Expires",
	iqama_new_expiration_date: "New expiry",
	reschedule_date: "Reschedule date",
	contract_date: "Contract date",
	renewal_duration: "Duration",
	renewal_preference: "Renewal preference",
	employee_status: "Employee status",
	file_no: "Employer file",
	cost_center: "Cost center",
	sadad_invoice: "SADAD",
	work_permit_fee: "Work card fee",
	iqama_renewal_amount: "Iqama fee",
	traffic_violation_balance: "Traffic violations",
	total_amount: "Total amount",
	muqeem_balance_after_renewal: "Muqeem balance after renewal",
	refundable_balance: "Refundable balance",
	exempt_compensation: "Exempt from compensation",
	payment_requests: "Payment requests",
	reason_of_preventing_renewal: "Blocking reason",
	reason_of_not_renew: "Reason not renewed",
	status: "Status",
	pr_status: "Payment request status",
};

const IC_DATE_FIELDS = [
	"iqama_expiration_date",
	"iqama_new_expiration_date",
	"posting_date",
	"contract_date",
	"reschedule_date",
];
const IC_MONEY_FIELDS = ["work_permit_fee", "iqama_renewal_amount", "total_amount"];

const IC_DURATION_MONTHS = { "3 months": 3, "6 months": 6, "9 Months": 9, "1 year": 12 };

function ic_duration_period(value) {
	const raw = String(value === null || value === undefined ? "" : value).trim();
	const canonical = raw.toLowerCase().replace(/\s+/g, " ");
	const label = Object.keys(IC_DURATION_MONTHS).find(
		(option) => option.toLowerCase().replace(/\s+/g, " ") === canonical
	);
	return label ? { months: IC_DURATION_MONTHS[label], label: label } : { months: 0, label: raw };
}

const IC_WORK_PERMIT_FEE = { 3: 2425.0, 6: 4850.0, 9: 7275.0, 12: 9700.0 };
const IC_IQAMA_FEE = { 3: 163.0, 6: 325.0, 9: 488.0, 12: 650.0 };
const IC_EXEMPT_WORK_PERMIT_FEE = 100.0;
const IC_EXEMPT_DURATION = "1 year";

const IC_WORKING_STATES = ["New", "Awaiting Operations Approval", "Awaiting Payment"];

const IC_SETTLED = ["Renewed", "Rejected", "Renewal Stopped"];
const IC_BLOCKED_STATUS = "Issue Preventing Renewal";

const IC_RISK = [
	{ key: "expired", label: __("Expired", null, "Iqama Control"), to: -1 },
	{ key: "critical", label: __("7 days", null, "Iqama Control"), from: 0, to: IC_CRITICAL_DAYS },
	{ key: "soon", label: __("30 days", null, "Iqama Control"), from: IC_CRITICAL_DAYS + 1, to: IC_SOON_DAYS },
	{ key: "clear", label: __("Later", null, "Iqama Control"), from: IC_SOON_DAYS + 1 },
];

const IC_BANDS = IC_RISK.concat(IC_OVERDUE_BUCKETS);

const IC_AUTO_DIR = [
	".ic-row-name",
	".ic-row-org",
	".ic-detail-name",
	".ic-detail-sub",
	".ic-field-value",
	".ic-history-what",
	".ic-flag--warn",
	".ic-b-name",
	".ic-b-org",
	".ic-b-reason",
	".ic-today-name",
	".ic-decision-value",
	".ic-money-value",
	".ic-history-who",
	".ic-b-flagged-name",
	".ic-b-flagged-why",
].join(", ");
