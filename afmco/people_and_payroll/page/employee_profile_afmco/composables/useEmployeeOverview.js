import { ref, watch } from "vue";

const METHOD = "hrms.overrides.employee_overview";
const RECENT_LIMIT = 10;

function call(method, args) {
	return window.frappe
		.xcall(`${METHOD}.${method}`, args, "POST", { silent: true })
		.catch((error) => {
			console.error(error);
			return null;
		});
}

export function useEmployeeOverview(employee) {
	const overview = ref(null);
	const transactions = ref([]);
	let last_load = 0;

	async function load() {
		const this_load = ++last_load;
		overview.value = null;
		transactions.value = [];
		if (!employee.value) return;
		const [data, rows] = await Promise.all([
			call("get_employee_overview", { employee: employee.value }),
			call("get_employee_transactions", { employee: employee.value, limit: RECENT_LIMIT }),
		]);
		if (this_load !== last_load) return;
		overview.value = data;
		transactions.value = rows || [];
	}

	watch(employee, load, { immediate: true });

	return { overview, transactions };
}
