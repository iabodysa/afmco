# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import os

FILE_NAME_LIMIT = 134
FILE_NAME_BYTES = 240


def short_file_name(name):
	if len(name) <= FILE_NAME_LIMIT and len(name.encode()) <= FILE_NAME_BYTES:
		return name
	stem, ext = os.path.splitext(name)
	stem = stem[: FILE_NAME_LIMIT - len(ext)]
	stem = stem.encode()[: FILE_NAME_BYTES - len(ext.encode())].decode(errors="ignore")
	return stem.rstrip(" _-") + ext


def shorten_file_name(doc):
	if doc.file_name:
		doc.file_name = short_file_name(doc.file_name)
