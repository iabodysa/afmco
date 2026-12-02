import { ref, watch } from "vue";

const METHOD = "afmco.people_and_payroll.api.employee_muqeem.get_employee_muqeem";

export function useMuqeem(employee) {
	const muqeem = ref(null);
	let last_load = 0;

	async function load() {
		const this_load = ++last_load;
		muqeem.value = null;
		if (!employee.value) return;
		const data = await window.frappe
			.xcall(METHOD, { employee: employee.value }, "POST", { silent: true })
			.catch((error) => {
				console.error(error);
				return null;
			});
		if (this_load === last_load) muqeem.value = data;
	}

	watch(employee, load, { immediate: true });

	return { muqeem };
}
