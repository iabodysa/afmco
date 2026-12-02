<script setup>
import { computed, ref } from "vue";
import { Badge, Button, Dialog, Textarea } from "frappe-ui";
import CardEditor from "./CardEditor.vue";
import DetailCard from "./DetailCard.vue";
import PropertyRow from "./PropertyRow.vue";
import Steps from "./Steps.vue";
import { API, short_date } from "../utils.js";

const props = defineProps({
	employee: { type: String, required: true },
	bank: { type: Object, required: true },
	request: { type: Object, default: null },
	decided: { type: Object, default: null },
	can_edit: { type: Boolean, default: false },
	can_manage: { type: Boolean, default: false },
	can_review: { type: Boolean, default: false },
	has_ifsc: { type: Boolean, default: false },
});
const emit = defineEmits(["saved"]);

const __ = window.__;
const frappe = window.frappe;

const reveal = (field, request) => async () =>
	(await frappe.xcall(`${API}.get_bank_number`, { employee: props.employee, request }))[field];

const account_rows = (account, request = null) => [
	{ label: __("Bank"), icon: "lucide-landmark", value: account.bank_name },
	{
		label: __("Account number"),
		icon: "lucide-hash",
		value: account.bank_ac_no,
		reveal: reveal("bank_ac_no", request),
	},
	props.has_ifsc
		? { label: __("IFSC"), icon: "lucide-git-branch", value: account.ifsc_code }
		: {
				label: __("IBAN"),
				icon: "lucide-globe",
				value: account.iban,
				reveal: reveal("iban", request),
		  },
];
const has_account = computed(() => Boolean(props.bank.bank_ac_no));

const FIELDS = computed(() => [
	{
		fieldname: "bank_name",
		label: __("Bank"),
		icon: "lucide-landmark",
		type: "data",
		reqd: true,
	},
	{
		fieldname: "bank_ac_no",
		label: __("Account number"),
		icon: "lucide-hash",
		type: "data",
		reqd: true,
	},
	props.has_ifsc
		? { fieldname: "ifsc_code", label: __("IFSC"), icon: "lucide-git-branch", type: "data" }
		: { fieldname: "iban", label: __("IBAN"), icon: "lucide-globe", type: "data" },
	{
		fieldname: "proof",
		label: __("Proof"),
		icon: "lucide-file-check",
		type: "file",
		reqd: true,
		description: __("A cancelled cheque or a bank statement of this account"),
	},
	{ fieldname: "reason", label: __("Reason"), icon: "lucide-message-square", type: "text" },
]);

const DIRECT_FIELDS = computed(() => [
	{ ...FIELDS.value[0] },
	{
		...FIELDS.value[1],
		placeholder: props.bank.bank_ac_no ? __("Replaces {0}", [props.bank.bank_ac_no]) : null,
	},
	{ ...FIELDS.value[2] },
]);
const direct_values = computed(() => ({
	bank_name: props.bank.bank_name,
	ifsc_code: props.bank.ifsc_code,
}));

const REQUEST_FIELDS = computed(() =>
	FIELDS.value.map((field) =>
		["bank_ac_no", "iban"].includes(field.fieldname) && props.request?.[field.fieldname]
			? {
					...field,
					reqd: false,
					placeholder: __("Leave empty to keep {0}", [props.request[field.fieldname]]),
			  }
			: field,
	),
);
const request_values = computed(() => ({
	bank_name: props.request?.bank_name,
	ifsc_code: props.request?.ifsc_code,
	proof: props.request?.proof,
	reason: props.request?.reason,
}));

const editing = ref(false);
const editing_request = ref(false);
const saving = ref(false);

async function send(values) {
	saving.value = true;
	try {
		emit(
			"saved",
			props.can_manage
				? await frappe.xcall(`${API}.save_details`, { values, employee: props.employee })
				: await frappe.xcall(`${API}.request_bank_details_change`, {
						values,
						name: editing_request.value ? props.request.name : null,
				  }),
		);
		editing.value = false;
		editing_request.value = false;
	} catch {
	} finally {
		saving.value = false;
	}
}

const rows_of = (request) => [
	...account_rows(request, request.name).map((row, index) =>
		index === 0 ? { ...row, label: __("New bank") } : row,
	),
	{ label: __("Reason"), icon: "lucide-message-square", value: request.reason },
	{
		label: __("Proof"),
		icon: "lucide-file-check",
		value: request.proof_name || request.proof,
		href: request.proof,
	},
];
const request_rows = computed(() => rows_of(props.request));

const account_line = (account) => `${account.bank_name} ${account.bank_ac_no}`;

const request_steps = computed(() => [
	{
		label: __("Change requested"),
		sub: has_account.value
			? __("{0} replaces {1}", [account_line(props.request), account_line(props.bank)])
			: account_line(props.request),
		when: short_date(props.request.creation),
		state: "done",
	},
	{
		label: __("Proof added"),
		sub: props.request.proof_name,
		when: short_date(props.request.creation),
		state: "done",
	},
	{
		label: __("HR verifies the new account"),
		sub: __("HR checks the proof before approving"),
		state: "current",
	},
	{
		label: __("Salary moves to the new account"),
		sub: __("From the first payroll after HR approves"),
		state: "todo",
	},
]);

const decided_steps = computed(() => {
	const request = props.decided;
	const steps = [
		{
			label: __("Change requested"),
			sub: account_line(request),
			when: short_date(request.creation),
			state: "done",
		},
		{
			label: __("Proof added"),
			sub: request.proof_name,
			when: short_date(request.creation),
			state: "done",
		},
	];
	if (request.status === "Approved") {
		steps.push(
			{
				label: __("HR verified the new account"),
				sub: __("Approved by {0}", [request.decided_by]),
				when: short_date(request.modified),
				state: "done",
			},
			{
				label: __("Salary moves to the new account"),
				sub: __("From the first payroll after {0}", [short_date(request.modified)]),
				state: "done",
			},
		);
	} else {
		steps.push({
			label: __("HR rejected the change"),
			sub: __("Rejected by {0}: {1}", [request.decided_by, request.rejection_reason]),
			when: short_date(request.modified),
			state: "current",
		});
	}
	return steps;
});

const confirming = ref(null);
const deciding = ref(false);
const rejection = ref({ reason: "", error: null });
const CONFIRM = computed(() => ({
	cancel: {
		title: __("Cancel this change?"),
		text: has_account.value
			? __("Your salary keeps going to {0}. You can request a change again later.", [
					account_line(props.bank),
			  ])
			: __("You can add your bank details again later."),
		keep: __("Keep request"),
		label: __("Cancel change"),
		theme: "red",
	},
	Approved: {
		title: __("Approve this change?"),
		text: props.request
			? __("Salary goes to {0} from the next payroll.", [account_line(props.request)])
			: "",
		keep: __("Not yet"),
		label: __("Approve"),
		theme: "gray",
	},
	Rejected: {
		title: __("Reject this change?"),
		text: has_account.value
			? __("Salary keeps going to {0}.", [account_line(props.bank)])
			: __("The employee can send their bank details again."),
		keep: __("Not yet"),
		label: __("Reject"),
		theme: "red",
	},
}));

async function decide() {
	const name = props.request.name;
	const doctype = "Bank Details Change Request";
	const reason = rejection.value.reason.trim();
	if (confirming.value === "Rejected" && !reason) {
		rejection.value.error = __("Say why, so they know what to do next");
		return;
	}
	deciding.value = true;
	try {
		emit(
			"saved",
			confirming.value === "cancel"
				? await frappe.xcall(`${API}.withdraw_request`, { doctype, name })
				: await frappe.xcall(`${API}.review_request`, {
						doctype,
						name,
						status: confirming.value,
						reason: confirming.value === "Rejected" ? reason : null,
				  }),
		);
	} catch {
	} finally {
		deciding.value = false;
		confirming.value = null;
		rejection.value = { reason: "", error: null };
	}
}
</script>

<template>
	<div class="space-y-12">
		<div>
			<DetailCard :title="__('Salary account')" :rows="account_rows(bank)">
				<template v-if="can_manage && !request && !editing" #actions>
					<Button
						variant="ghost"
						:icon-left="has_account ? 'lucide-pencil' : 'lucide-plus'"
						:label="has_account ? __('Edit') : __('Add bank details')"
						@click="editing = true"
					/>
				</template>
				<template v-else-if="can_edit && !request && !editing" #actions>
					<Button
						variant="ghost"
						:icon-left="has_account ? 'lucide-pencil' : 'lucide-plus'"
						:label="has_account ? __('Request change') : __('Add bank details')"
						@click="editing = true"
					/>
				</template>
				<template v-if="editing && can_manage" #default>
					<CardEditor
						:fields="DIRECT_FIELDS"
						:values="direct_values"
						:saving="saving"
						@save="send"
						@cancel="editing = false"
					/>
				</template>
				<template v-else-if="editing && !has_account" #default>
					<CardEditor
						:fields="FIELDS"
						:save_label="__('Send to HR')"
						:saving="saving"
						@save="send"
						@cancel="editing = false"
					/>
				</template>
			</DetailCard>
			<p class="mt-3 text-sm text-ink-gray-5">
				{{
					can_edit
						? __(
								"Your salary is paid into this account. A change needs HR's approval.",
						  )
						: __("Salary is paid into this account.")
				}}
			</p>
		</div>

		<DetailCard v-if="editing && has_account && !can_manage" :title="__('New account')">
			<CardEditor
				:fields="FIELDS"
				:save_label="__('Send to HR')"
				:saving="saving"
				@save="send"
				@cancel="editing = false"
			/>
		</DetailCard>

		<DetailCard v-if="editing_request" :title="__('Change request')">
			<CardEditor
				:fields="REQUEST_FIELDS"
				:values="request_values"
				:save_label="__('Send to HR')"
				:saving="saving"
				@save="send"
				@cancel="editing_request = false"
			/>
		</DetailCard>

		<section v-else-if="!request && decided">
			<div class="mb-2 flex min-h-8 items-center gap-2">
				<h2 class="text-base-semibold text-ink-gray-9">{{ __("Account change") }}</h2>
				<Badge
					class="ml-auto"
					:theme="decided.status === 'Approved' ? 'green' : 'red'"
					:label="decided.status === 'Approved' ? __('Approved') : __('Rejected')"
				/>
			</div>
			<div class="rounded-5 border border-outline-gray-1">
				<div class="border-b border-outline-gray-1 px-4 py-2">
					<PropertyRow v-for="row in rows_of(decided)" :key="row.label" v-bind="row" />
				</div>
				<div class="p-4">
					<Steps :steps="decided_steps" />
				</div>
			</div>
			<p
				v-if="can_edit && decided.status === 'Rejected'"
				class="mt-3 text-sm text-ink-gray-5"
			>
				{{ __("Fix what HR asked for and request the change again.") }}
			</p>
		</section>

		<section v-else-if="request">
			<div class="mb-2 flex min-h-8 items-center gap-2">
				<h2 class="text-base-semibold text-ink-gray-9">{{ __("Account change") }}</h2>
				<Badge class="ml-auto" theme="blue" :label="__('In review')" />
			</div>
			<div class="rounded-5 border border-outline-gray-1">
				<div class="border-b border-outline-gray-1 px-4 py-2">
					<PropertyRow v-for="row in request_rows" :key="row.label" v-bind="row" />
				</div>
				<div class="p-4">
					<Steps :steps="request_steps" />
				</div>
				<div
					v-if="can_edit || can_review"
					class="flex flex-wrap items-center justify-end gap-2 border-t border-outline-gray-1 px-4 py-3"
				>
					<template v-if="can_edit">
						<Button
							variant="ghost"
							theme="red"
							:label="__('Cancel change')"
							@click="confirming = 'cancel'"
						/>
						<Button
							icon-left="lucide-pencil"
							:label="__('Edit')"
							@click="editing_request = true"
						/>
					</template>
					<template v-if="can_review">
						<Button :label="__('Reject')" @click="confirming = 'Rejected'" />
						<Button
							variant="solid"
							icon-left="lucide-check"
							:label="__('Approve')"
							@click="confirming = 'Approved'"
						/>
					</template>
				</div>
			</div>
		</section>

		<Dialog
			v-if="request"
			:model-value="Boolean(confirming)"
			:title="confirming ? CONFIRM[confirming].title : ''"
			@update:model-value="(open) => !open && (confirming = null)"
		>
			<p v-if="confirming" class="text-p-base text-ink-gray-7">
				{{ CONFIRM[confirming].text }}
			</p>
			<div v-if="confirming === 'Rejected'" class="mt-3">
				<Textarea
					v-model="rejection.reason"
					:rows="2"
					:placeholder="__('Why is it rejected?')"
					:error="rejection.error"
				/>
			</div>
			<template #actions>
				<div v-if="confirming" class="flex justify-end gap-2">
					<Button :label="CONFIRM[confirming].keep" @click="confirming = null" />
					<Button
						variant="solid"
						:theme="CONFIRM[confirming].theme"
						:label="CONFIRM[confirming].label"
						:loading="deciding"
						@click="decide"
					/>
				</div>
			</template>
		</Dialog>
	</div>
</template>
