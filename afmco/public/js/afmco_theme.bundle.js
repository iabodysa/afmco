const reduced_motion = window.matchMedia("(prefers-reduced-motion: reduce)");

const progress_bar = document.createElement("div");
progress_bar.className = "afmco-progress";
progress_bar.setAttribute("aria-hidden", "true");
let progress_delay = null;

$(document).on("ajaxStart", () => {
	if (progress_delay) return;
	progress_delay = setTimeout(() => {
		progress_delay = null;
		if (!progress_bar.isConnected) document.body.appendChild(progress_bar);
		progress_bar.classList.remove("is-done");
		progress_bar.classList.add("is-running");
	}, 250);
});

$(document).on("ajaxStop", () => {
	clearTimeout(progress_delay);
	progress_delay = null;
	if (!progress_bar.classList.contains("is-running")) return;
	progress_bar.classList.remove("is-running");
	progress_bar.classList.add("is-done");
});

const plain_count = /^(\d{1,3}(,\d{3})+|\d+)$/;

function count_up(el) {
	const text = el.textContent.trim();
	el.dataset.afmcoCount = "1";
	if (reduced_motion.matches || !plain_count.test(text)) return;
	const target = parseInt(text.replace(/,/g, ""), 10);
	if (!target) return;
	const grouped = text.includes(",");
	const twin = document.createElement("span");
	twin.className = "afmco-count-twin";
	twin.textContent = text;
	const run = document.createElement("span");
	run.className = "afmco-count-run";
	run.setAttribute("aria-hidden", "true");
	run.textContent = "0";
	el.textContent = "";
	el.append(twin, run);
	el.classList.add("afmco-counting");
	const start = performance.now();
	const step = (now) => {
		if (!run.isConnected) return;
		const t = Math.min((now - start) / 700, 1);
		const value = Math.round(target * (1 - Math.pow(1 - t, 3)));
		run.textContent = grouped ? value.toLocaleString("en-US") : String(value);
		if (t < 1) {
			requestAnimationFrame(step);
		} else {
			el.classList.remove("afmco-counting");
			el.textContent = text;
		}
	};
	requestAnimationFrame(step);
}

const row_signatures = new Map();

function flash_row(container) {
	const checkbox = container.querySelector(".list-row-checkbox[data-name]");
	const left = container.querySelector(".list-row .level-left");
	if (!checkbox || !left) return;
	const key = `${location.pathname}|${checkbox.getAttribute("data-name")}`;
	const signature = left.textContent.replace(/\s+/g, " ").trim();
	const previous = row_signatures.get(key);
	row_signatures.set(key, signature);
	if (previous === undefined || previous === signature) return;
	container.classList.add("afmco-row-flash");
	setTimeout(() => container.classList.remove("afmco-row-flash"), reduced_motion.matches ? 1000 : 1400);
}

new MutationObserver((mutations) => {
	for (const mutation of mutations) {
		for (const node of mutation.addedNodes) {
			if (!(node instanceof Element)) continue;
			node.querySelectorAll(".number-widget-box .number:not([data-afmco-count])").forEach(count_up);
			if (node.matches(".number-widget-box .number:not([data-afmco-count])")) count_up(node);
			if (node.matches(".list-row-container")) flash_row(node);
			else node.querySelectorAll(".list-row-container").forEach(flash_row);
		}
	}
}).observe(document.body, { childList: true, subtree: true });

document.addEventListener(
	"pointerdown",
	(event) => {
		if (reduced_motion.matches || event.button !== 0) return;
		const button = event.target.closest(".es-button, .btn");
		if (!button || button.disabled) return;
		const box = button.getBoundingClientRect();
		const ripple = document.createElement("span");
		ripple.className = "afmco-ripple";
		ripple.setAttribute("aria-hidden", "true");
		const dot = document.createElement("span");
		dot.style.left = `${event.clientX - box.left - 8}px`;
		dot.style.top = `${event.clientY - box.top - 8}px`;
		ripple.appendChild(dot);
		const hosted = getComputedStyle(button).position === "static";
		if (hosted) button.classList.add("afmco-ripple-host");
		button.appendChild(ripple);
		setTimeout(() => {
			ripple.remove();
			if (hosted && !button.querySelector(".afmco-ripple")) {
				button.classList.remove("afmco-ripple-host");
			}
		}, 520);
	},
	{ passive: true }
);

let page_scrolled = false;

document.addEventListener(
	"scroll",
	(event) => {
		const scroller = event.target === document ? document.scrollingElement : event.target;
		if (!(scroller instanceof Element)) return;
		if (scroller !== document.scrollingElement && !scroller.querySelector(".page-head")) return;
		const scrolled = scroller.scrollTop > 0;
		if (scrolled === page_scrolled) return;
		page_scrolled = scrolled;
		document.body.classList.toggle("afmco-scrolled", scrolled);
	},
	{ passive: true, capture: true }
);

$(document).on("save", () => {
	const button = window.cur_frm?.page?.btn_primary?.get(0);
	if (!button || !button.offsetParent || !button.classList.contains("es-button")) return;
	button.classList.add("afmco-saved");
	setTimeout(() => button.classList.remove("afmco-saved"), 900);
});

const root = document.documentElement;
let theme_fade = null;

new MutationObserver(() => {
	if (reduced_motion.matches) return;
	root.classList.add("afmco-theme-fade");
	clearTimeout(theme_fade);
	theme_fade = setTimeout(() => root.classList.remove("afmco-theme-fade"), 350);
}).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
