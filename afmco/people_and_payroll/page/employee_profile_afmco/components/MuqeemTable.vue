<script setup>
import MuqeemCell from "./MuqeemCell.vue";

defineProps({
	title: { type: String, required: true },
	columns: { type: Array, required: true },
	rows: { type: Array, required: true },
	note: { type: String, default: null },
	open_all: { type: Function, required: true },
});

const TONE = { plain: "text-ink-gray-8", danger: "text-ink-red-7", warning: "text-ink-amber-7" };
</script>

<template>
	<section>
		<h3 class="mb-2 text-base-semibold text-ink-gray-9">
			<a href="#" class="inline-flex items-center gap-1 hover:underline" @click.prevent="open_all">
				{{ title }}
				<span class="lucide-arrow-up-right size-4 text-ink-gray-5 rtl:-scale-x-100" aria-hidden="true" />
			</a>
		</h3>

		<div class="hidden overflow-x-auto rounded-6 border border-outline-gray-1 sm:block">
			<table class="w-full text-start text-base">
				<thead>
					<tr class="text-sm text-ink-gray-5">
						<th
							v-for="column in columns"
							:key="column.key"
							scope="col"
							class="whitespace-nowrap px-3 py-2 text-start font-normal"
						>
							{{ column.label }}
						</th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="row in rows" :key="row.key" class="border-t border-outline-gray-1">
						<td
							v-for="column in columns"
							:key="column.key"
							class="whitespace-nowrap px-3 py-2.5"
							:class="TONE[row.cells[column.key].tone] || TONE.plain"
						>
							<MuqeemCell :cell="row.cells[column.key]" />
						</td>
					</tr>
				</tbody>
			</table>
		</div>

		<ul class="divide-y divide-outline-gray-1 rounded-6 border border-outline-gray-1 sm:hidden">
			<li v-for="row in rows" :key="row.key" class="px-3 py-2.5">
				<dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-base">
					<template v-for="column in columns" :key="column.key">
						<dt class="text-sm leading-6 text-ink-gray-5">{{ column.label }}</dt>
						<dd class="min-w-0 break-words" :class="TONE[row.cells[column.key].tone] || TONE.plain">
							<MuqeemCell :cell="row.cells[column.key]" />
						</dd>
					</template>
				</dl>
			</li>
		</ul>

		<p v-if="note" class="mt-2 text-sm text-ink-gray-5">{{ note }}</p>
	</section>
</template>
