let staff_news = null;

function news_item(item) {
	const heading = frappe.utils.escape_html(__(item.heading || ""));
	const title = item.url
		? `<a href="${frappe.utils.escape_html(item.url)}">${heading}</a>`
		: heading;
	const text = item.description
		? `<p class="afmco-desk-news__text">${frappe.utils.escape_html(__(item.description))}</p>`
		: "";
	return `<li class="afmco-desk-news__item">
		<img src="${frappe.utils.escape_html(item.thumb_image)}" alt="" loading="lazy" decoding="async">
		<div class="afmco-desk-news__copy">
			<h3 class="afmco-desk-news__title">${title}</h3>
			${text}
		</div>
	</li>`;
}

function render_news(desktop) {
	const $container = desktop.wrapper.find(".icons-container").first();
	if (!staff_news?.length || !$container.length) return;
	$container.find(".afmco-desk-news").remove();
	$(`<section class="afmco-desk-news" aria-labelledby="afmco-desk-news-title">
		<h2 id="afmco-desk-news-title" class="afmco-desk-news__head">${__("Company News")}</h2>
		<ul class="afmco-desk-news__list">${staff_news.map(news_item).join("")}</ul>
	</section>`).appendTo($container);
}

$(document).on("desktop_screen", (event, { desktop }) => {
	if (staff_news) {
		render_news(desktop);
		return;
	}
	frappe.xcall("afmco.people_and_payroll.api.staff_news.get_staff_news").then((news) => {
		staff_news = news || [];
		render_news(desktop);
	});
});
