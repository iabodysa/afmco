<script setup>
import { Badge } from "frappe-ui";
import ListRow, { LIST_CLASS } from "./ListRow.vue";
import { STATUS_THEME, amount_text } from "../overview_cards.js";

defineProps({
	rows: { type: Array, required: true },
});

const frappe = window.frappe;
const __ = window.__;
</script>

<template>
	<section>
		<h2 class="mb-2 text-base-semibold text-ink-gray-9">{{ __("Recent Transactions") }}</h2>
		<div :class="LIST_CLASS">
			<ListRow v-for="row in rows" :key="row.doctype + row.name" icon="lucide-file-text">
				<a
					href="#"
					class="hover:underline"
					@click.prevent="frappe.set_route('Form', row.doctype, row.name)"
				>
					{{ row.type_label }}
				</a>
				<template #details>
					<div class="mt-0.5 truncate text-sm text-ink-gray-5">
						{{ frappe.datetime.str_to_user(row.date) }} · {{ amount_text(row) }}
					</div>
				</template>
				<template v-if="row.status" #badge>
					<Badge :theme="STATUS_THEME[row.status] || 'gray'" :label="__(row.status)" />
				</template>
			</ListRow>
		</div>
	</section>
</template>
