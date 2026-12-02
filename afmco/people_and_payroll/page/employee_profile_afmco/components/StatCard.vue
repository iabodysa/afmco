<script setup>
defineProps({
	label: { type: String, required: true },
	value: { type: String, required: true },
	caption: { type: String, default: null },
	interactive: { type: Boolean, default: true },
});
defineEmits(["open"]);
</script>

<template>
	<component
		:is="interactive ? 'button' : 'div'"
		:type="interactive ? 'button' : undefined"
		class="flex min-w-0 flex-col items-start gap-1 rounded-5 border border-outline-gray-1 px-4 py-3 text-start"
		:class="interactive && 'hover:bg-surface-gray-1'"
		@click="interactive && $emit('open')"
	>
		<span class="truncate text-sm text-ink-gray-5">{{ label }}</span>
		<span class="truncate text-xl font-semibold tabular-nums text-ink-gray-9">{{ value }}</span>
		<span v-if="caption" class="truncate text-sm text-ink-gray-6">{{ caption }}</span>
	</component>
</template>
