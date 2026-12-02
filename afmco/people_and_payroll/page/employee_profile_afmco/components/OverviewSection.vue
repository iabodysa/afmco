<script setup>
import { computed, toRef } from "vue";
import DetailCard from "./DetailCard.vue";
import MuqeemSection from "./MuqeemSection.vue";
import RecentTransactions from "./RecentTransactions.vue";
import StatGrid from "./StatGrid.vue";
import { useEmployeeOverview } from "../composables/useEmployeeOverview.js";
import { pending_cards, stat_cards } from "../overview_cards.js";
import { html_lines } from "../utils.js";

const props = defineProps({
	employee: { type: String, required: true },
	doc: { type: Object, default: () => ({}) },
});

const frappe = window.frappe;
const __ = window.__;

const KEY_FIELDS = [
	{ fieldname: "employee_number", icon: "lucide-id-card" },
	{ fieldname: "employee_name", icon: "lucide-user-round" },
	{
		fieldname: "date_of_joining",
		icon: "lucide-calendar-check",
		format: (value) => frappe.datetime.str_to_user(value),
	},
	{ fieldname: "status", icon: "lucide-badge-check", format: (value) => __(value) },
	{ fieldname: "department", icon: "lucide-building-2" },
	{ fieldname: "payroll_cost_center", icon: "lucide-layers" },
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

const bio = computed(() => html_lines(props.doc.bio));

const { overview, transactions } = useEmployeeOverview(toRef(props, "employee"));

const stats = computed(() => (overview.value ? stat_cards(overview.value, props.employee) : []));
const pending = computed(() =>
	overview.value ? pending_cards(overview.value, props.employee) : [],
);
</script>

<template>
	<div class="space-y-8">
		<DetailCard v-if="key_rows.length" :title="__('Key details')" :rows="key_rows" />
		<section v-if="bio">
			<h2 class="mb-2 text-base-semibold text-ink-gray-9">
				{{ frappe.meta.get_translated_label("Employee", "bio") }}
			</h2>
			<p
				class="whitespace-pre-line break-words rounded-5 border border-outline-gray-1 px-4 py-3 text-base text-ink-gray-8"
			>
				{{ bio }}
			</p>
		</section>
		<StatGrid v-if="stats.length" :cards="stats" />
		<StatGrid v-if="pending.length" :title="__('Pending Items')" :cards="pending" />
		<MuqeemSection :employee="employee" />
		<RecentTransactions v-if="transactions.length" :rows="transactions" />
	</div>
</template>
