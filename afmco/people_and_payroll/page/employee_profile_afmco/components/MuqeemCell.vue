<script setup>
import { Badge } from "frappe-ui";

defineProps({
	cell: { type: Object, required: true },
});
</script>

<template>
	<a v-if="cell.open" href="#" class="hover:underline" @click.prevent="cell.open">{{ cell.text }}</a>
	<Badge v-else-if="cell.theme" :theme="cell.theme" :label="cell.text" />
	<template v-else>{{ cell.text }}</template>
</template>
