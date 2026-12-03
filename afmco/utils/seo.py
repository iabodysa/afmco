# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

NOINDEX = "noindex, nofollow"


def add_robots_header(response, request):
	response.headers["X-Robots-Tag"] = NOINDEX
