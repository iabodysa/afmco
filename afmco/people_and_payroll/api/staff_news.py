# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe

from afmco.www.portal.index import HERO_IMAGE, get_portal_image

NEWS_SLIDESHOW = "Portal News"
NEWS_LIMIT = 10


@frappe.whitelist()
def get_staff_news():
	news = frappe.get_all(
		"Website Slideshow Item",
		filters={"parenttype": "Website Slideshow", "parent": NEWS_SLIDESHOW},
		fields=["image", "heading", "description", "url"],
		order_by="idx asc",
		limit=NEWS_LIMIT,
	)
	for item in news:
		image = item.image or HERO_IMAGE
		item.thumb_image = get_portal_image(image, "thumb") or image
	return news
