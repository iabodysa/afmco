(function () {
	const tpl = document.getElementById("afm-login-box");
	const card = document.querySelector(".for-login .login-content");
	const actions = card && card.querySelector(".page-card-actions");
	const social = actions && actions.querySelector(".social-logins");
	if (!tpl || !actions || !social) return;
	const part = (name) => tpl.content.querySelector(`.afm-box__${name}`);
	const email = actions.querySelector(".btn-login-with-email-link");
	const subtitle = card.querySelector(".page-card-subtitle");
	card.classList.add("afm-box");
	if (subtitle) subtitle.replaceWith(part("helper"));
	actions.prepend(social);
	social.after(part("forgot"));
	if (email) email.before(part("or"));
	card.append(part("foot"));
})();
