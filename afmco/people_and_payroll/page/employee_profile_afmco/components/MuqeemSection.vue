<script setup>
import { computed, toRef } from "vue";
import MuqeemTable from "./MuqeemTable.vue";
import StatGrid from "./StatGrid.vue";
import { useMuqeem } from "../composables/useMuqeem.js";

const props = defineProps({
	employee: { type: String, required: true },
});

const frappe = window.frappe;
const __ = window.__;

const { muqeem } = useMuqeem(toRef(props, "employee"));

const date = (value) => (value ? frappe.datetime.str_to_user(value) : "-");
const text = (value) => (value || value === 0 ? String(value) : "-");
const days_left = (value) =>
	value ? frappe.datetime.get_day_diff(value, frappe.datetime.get_today()) : null;

function open_list(doctype) {
	return () => {
		frappe.route_options = { employee: props.employee };
		frappe.set_route("List", doctype);
	};
}

const open_form = (doctype, name) => () => frappe.set_route("Form", doctype, name);

function visa_status(value) {
	const status = String(value || "");
	if (/used/i.test(status)) return { text: __("Used — travelled", null, "Employee"), theme: "blue" };
	if (/cancel/i.test(status)) return { text: __("Cancelled", null, "Employee"), theme: "gray" };
	return { text: status || __("Valid", null, "Employee"), theme: "green" };
}

const cards = computed(() => {
	const data = muqeem.value;
	if (!data) return [];
	const cards = [];
	const insurance = data.insurance?.[0];
	if (insurance?.end_date) {
		cards.push({
			key: "insurance",
			label: days_left(insurance.end_date) < 0 ? __("Insurance expired on", null, "Employee") : __("Insured until", null, "Employee"),
			value: date(insurance.end_date),
			open: open_list("Employee Insurance"),
		});
	}
	if (data.visa_count) {
		cards.push({
			key: "visas",
			label: __("Visas", null, "Employee"),
			value: String(data.visa_count),
			open: open_list("Employee Visa"),
		});
	}
	if (data.dependents?.length) {
		cards.push({
			key: "dependents",
			label: __("Dependents", null, "Employee"),
			value: String(data.dependents.length),
			open: open_list("Employee Dependent"),
		});
	}
	const balance = data.muqeem;
	if (balance?.muqeem_balance) {
		cards.push({
			key: "balance",
			label: __("Muqeem balance", null, "Employee"),
			value: window.format_number(balance.muqeem_balance, null, 0),
		});
	}
	if (balance?.muqeem_violations_count) {
		cards.push({
			key: "violations",
			label: __("Violations", null, "Employee"),
			value: String(balance.muqeem_violations_count),
			caption: balance.muqeem_violations_cost
				? __("Amount: {0} SAR", [window.format_number(balance.muqeem_violations_cost, null, 0)], "Employee")
				: null,
		});
	}
	return cards;
});

const VISA_COLUMNS = [
	{ key: "number", label: __("Visa Number", null, "Employee") },
	{ key: "type", label: __("Type", null, "Employee") },
	{ key: "status", label: __("Status", null, "Employee") },
	{ key: "issued", label: __("Issued", null, "Employee") },
	{ key: "travel_before", label: __("Travel Before", null, "Employee") },
	{ key: "return_before", label: __("Return Before", null, "Employee") },
	{ key: "duration", label: __("Duration", null, "Employee") },
];

const INSURANCE_COLUMNS = [
	{ key: "policy", label: __("Policy Number", null, "Employee") },
	{ key: "company", label: __("Company", null, "Employee") },
	{ key: "start", label: __("Start", null, "Employee") },
	{ key: "end", label: __("End", null, "Employee") },
];

const DEPENDENT_COLUMNS = [
	{ key: "name", label: __("Name", null, "Employee") },
	{ key: "relation", label: __("Relation", null, "Employee") },
	{ key: "iqama_expiry", label: __("Iqama Expiry", null, "Employee") },
	{ key: "status", label: __("Status", null, "Employee") },
];

const visas = computed(() =>
	(muqeem.value?.visas || []).map((visa) => ({
		key: visa.name,
		cells: {
			number: {
				text: text(visa.visa_number),
				open: open_form("Employee Visa", visa.name),
			},
			type: { text: text(visa.visa_type) },
			status: visa_status(visa.visa_status),
			issued: { text: date(visa.visa_issue_date) },
			travel_before: { text: date(visa.travel_before) },
			return_before: { text: date(visa.return_before) },
			duration: {
				text: visa.visa_duration ? `${visa.visa_duration} ${__("days", null, "Employee")}` : "-",
			},
		},
	})),
);

const visa_note = computed(() => {
	const count = muqeem.value?.visa_count || 0;
	return count > visas.value.length
		? __("Showing the latest 6 of {0} — click the section title to view all", [count], "Employee")
		: null;
});

const insurances = computed(() =>
	(muqeem.value?.insurance || []).map((insurance) => ({
		key: insurance.name,
		cells: {
			policy: {
				text: text(insurance.policy_number),
				open: open_form("Employee Insurance", insurance.name),
			},
			company: { text: text(insurance.company_name) },
			start: { text: date(insurance.start_date) },
			end: {
				text: date(insurance.end_date),
				tone: days_left(insurance.end_date) < 0 ? "danger" : null,
			},
		},
	})),
);

function expiry_tone(value) {
	const days = days_left(value);
	if (days === null) return null;
	if (days < 0) return "danger";
	return days <= 30 ? "warning" : null;
}

const dependents = computed(() =>
	(muqeem.value?.dependents || []).map((dependent) => ({
		key: dependent.name,
		cells: {
			name: {
				text: text(dependent.full_name || dependent.name),
				open: open_form("Employee Dependent", dependent.name),
			},
			relation: { text: text(dependent.relationship) },
			iqama_expiry: {
				text: date(dependent.iqama_expiry_date),
				tone: expiry_tone(dependent.iqama_expiry_date),
			},
			status: { text: text(dependent.status) },
		},
	})),
);

const shown = computed(
	() =>
		cards.value.length ||
		visas.value.length ||
		insurances.value.length ||
		dependents.value.length,
);
</script>

<template>
	<section v-if="shown">
		<h2 class="mb-2 text-base-semibold text-ink-gray-9">{{ __("Muqeem") }}</h2>
		<div class="space-y-6">
			<StatGrid v-if="cards.length" :cards="cards" />
			<MuqeemTable
				v-if="visas.length"
				:title="__('Visas', null, 'Employee')"
				:columns="VISA_COLUMNS"
				:rows="visas"
				:note="visa_note"
				:open_all="open_list('Employee Visa')"
			/>
			<MuqeemTable
				v-if="insurances.length"
				:title="__('Medical Insurance', null, 'Employee')"
				:columns="INSURANCE_COLUMNS"
				:rows="insurances"
				:open_all="open_list('Employee Insurance')"
			/>
			<MuqeemTable
				v-if="dependents.length"
				:title="__('Dependents', null, 'Employee')"
				:columns="DEPENDENT_COLUMNS"
				:rows="dependents"
				:open_all="open_list('Employee Dependent')"
			/>
		</div>
	</section>
</template>
