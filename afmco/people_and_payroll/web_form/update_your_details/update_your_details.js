// Copyright (c) 2026, AFMCO and contributors

frappe.ready(() => {
	const arabic = document.documentElement.lang.startsWith("ar");
	const target = arabic ? "en" : "ar";
	const url = new URL(window.location.href);
	url.searchParams.set("_lang", target);
	const toggle = $(`<a class="afm-wf-lang btn btn-default btn-sm">
		<svg class="icon icon-sm" aria-hidden="true"><use href="#icon-languages"></use></svg>
		<span></span>
	</a>`)
		.attr({ href: url.toString(), hreflang: target, lang: target })
		.on("click", () => {
			document.cookie = `preferred_language=${target}; path=/`;
		});
	toggle.find("span").text(arabic ? "English" : "العربية");
	$(".web-form-head .title").append(toggle);

	frappe.web_form.after_save = () => {
		$(".success-title").text(__("Your details are saved"));
		$(".success-message").text(__("Thank you. Your details are saved in your employee file."));
	};
});
