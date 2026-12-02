// Copyright (c) 2026, AFMCO and contributors

frappe.ready(() => {
	frappe.web_form.after_save = () => {
		$(".success-title").text(__("Your details are saved"));
		$(".success-message").text(__("Thank you. Your details are saved in your employee file."));
	};
});
