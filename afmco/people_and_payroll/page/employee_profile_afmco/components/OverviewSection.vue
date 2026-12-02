<script setup>
import { computed, toRef } from "vue";
import DetailCard from "./DetailCard.vue";
import RecentTransactions from "./RecentTransactions.vue";
import StatGrid from "./StatGrid.vue";
import { useEmployeeOverview } from "../composables/useEmployeeOverview.js";
import { pending_cards, stat_cards } from "../overview_cards.js";

const props = defineProps({
	employee: { type: String, required: true },
	doc: { type: Object, default: () => ({}) },
});

const frappe = window.frappe;
const __ = window.__;

const KEY_FIELDS = [
	{ fieldname: "employee_number", icon: "lucide-id-card" },
	{ fieldname: "employee_name", icon: "lucide-user-round" },
	{ fieldname: "status", icon: "lucide-badge-check", format: (value) => __(value) },
	{
		fieldname: "date_of_joining",
		icon: "lucide-calendar-check",
		format: (value) => frappe.datetime.str_to_user(value),
	},
	{ fieldname: "department", icon: "lucide-building-2" },
	{ fieldname: "bank_ac_no", icon: "lucide-landmark" },
];

const key_rows = computed(() =>
	KEY_FIELDS.filter(({ fieldname }) => props.doc[fieldname]).map(
		({ fieldname, icon, format }) => ({
			label: frappe.meta.get_translated_label("Employee", fieldname),
			icon,
			value: format ? format(props.doc[fieldname]) : props.doc[fieldname],
		}),
	),
);

const { overview, transactions } = useEmployeeOverview(toRef(props, "employee"));

const stats = computed(() => (overview.value ? stat_cards(overview.value, props.employee) : []));
const pending = computed(() =>
	overview.value ? pending_cards(overview.value, props.employee) : [],
);
</script>

<template>
	<div class="space-y-8">
		<DetailCard v-if="key_rows.length" :title="__('Key details')" :rows="key_rows" />
		<StatGrid v-if="stats.length" :cards="stats" />
		<StatGrid v-if="pending.length" :title="__('Pending Items')" :cards="pending" />
		<RecentTransactions v-if="transactions.length" :rows="transactions" />
	</div>
</template>
