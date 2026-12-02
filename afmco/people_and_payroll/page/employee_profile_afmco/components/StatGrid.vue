<script setup>
import StatCard from "./StatCard.vue";

defineProps({
	title: { type: String, default: null },
	cards: { type: Array, required: true },
});
</script>

<template>
	<section>
		<h2 v-if="title" class="mb-2 text-base-semibold text-ink-gray-9">{{ title }}</h2>
		<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
			<StatCard
				v-for="card in cards"
				:key="card.key"
				:label="card.label"
				:value="card.value"
				:caption="card.caption"
				:interactive="Boolean(card.open)"
				@open="card.open"
			/>
		</div>
	</section>
</template>
