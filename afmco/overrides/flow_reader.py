# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import json
import logging
import os
import socket
import time

import frappe
from frappe import _
from frappe.utils import cint, flt

DEFAULT_SOCKET = "/run/afmco-reader.sock"
BUDGET = 60
LINE_CAPS = {"health": 4 * 1024, "pages": 64 * 1024, "text": 2 * 1024 * 1024, "ocr": 2 * 1024 * 1024}
PAGE_CAP = 8 * 1024 * 1024
REPLY_CAP = 40 * 1024 * 1024
RECV_CHUNK = 64 * 1024
MAX_PAGES = 10
LONG_EDGE = 1568
FRAME_HEADER = 4
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"
ROUTES = {"text": "text", "pages": "image", "ocr": "ocr", "health": "health"}
FAILED = {"pages": "render_error", "ocr": "ocr_error"}
BAD_REPLY = {"ok": False, "code": "bad_reply"}
CODES = (
	"bad_call",
	"bad_file",
	"bad_path",
	"bad_reply",
	"engine_missing",
	"engine_version",
	"model_mismatch",
	"model_missing",
	"not_file",
	"not_found",
	"outside_root",
	"timeout",
	"too_heavy",
	"too_large",
	"too_many_pages",
	"unreachable",
	"unsupported",
)


def enabled():
	return bool(cint(frappe.conf.get("afmco_reader")))


def own_file(file):
	from frappe.flow.doctype.flow_session_attachment.flow_session_attachment import _readable_file

	file_doc = _readable_file(file)
	if file_doc.owner != frappe.session.user:
		frappe.throw(_("You can only attach files you uploaded."), frappe.PermissionError)
	return file_doc


def is_pdf(file_doc):
	return bool(file_doc.file_name) and file_doc.get_extension()[1].lower() == ".pdf"


def chip(file_doc):
	return {"file": file_doc.name, "file_name": file_doc.file_name, "file_size": file_doc.file_size}


def read(call, file_doc, model, reason, until=None):
	started = time.monotonic()
	reply = ask(
		frappe.conf.get("afmco_reader_socket") or DEFAULT_SOCKET,
		call,
		os.path.abspath(file_doc.get_full_path()),
		until or started + BUDGET,
	)
	if not isinstance(reply, dict):
		reply = {"ok": False, "code": "unreachable"}
	if reply.get("code") == "unreachable":
		reason = "reader_down"
	elif not reply.get("ok") and call in FAILED:
		reason = FAILED[call]
	code = reply.get("code")
	logger = frappe.logger("afmco_reader")
	logger.setLevel(logging.INFO)
	logger.info(
		{
			"file": file_doc.name,
			"model": model,
			"route": ROUTES[call],
			"reason": reason,
			"ok": bool(reply.get("ok")),
			"code": code if code is None or code in CODES else "unknown",
			"pages": cint(reply.get("pages")),
			"confidence": share(reply.get("confidence")),
			"arabic_share": share(reply.get("arabic_share")),
			"ms": int((time.monotonic() - started) * 1000),
		}
	)
	return reply


def ask(path, call, file_path, deadline):
	try:
		with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as conn:
			wire = Wire(conn, deadline)
			conn.settimeout(wire.left())
			conn.connect(path)
			conn.settimeout(wire.left())
			conn.sendall(json.dumps({"call": call, "path": file_path}).encode() + b"\n")
			return receive(wire, call)
	except OSError:
		return None


class Wire:
	def __init__(self, conn, deadline):
		self.conn = conn
		self.deadline = deadline
		self.buf = bytearray()

	def left(self):
		left = self.deadline - time.monotonic()
		if left <= 0:
			raise TimeoutError
		return left

	def pull(self, most):
		self.conn.settimeout(self.left())
		chunk = self.conn.recv(min(most, RECV_CHUNK))
		self.buf += chunk
		return bool(chunk)

	def line(self, cap):
		end = self.buf.find(b"\n")
		while end < 0 and len(self.buf) <= cap and self.pull(cap + 1 - len(self.buf)):
			end = self.buf.find(b"\n")
		if end < 0:
			end = len(self.buf)
		if end > cap:
			return None
		line = bytes(self.buf[:end])
		del self.buf[: end + 1]
		return line

	def take(self, size):
		while len(self.buf) < size and self.pull(size - len(self.buf)):
			pass
		data = bytes(self.buf[:size])
		del self.buf[:size]
		return data


def receive(wire, call):
	try:
		return parse(wire, call)
	except OSError:
		return None
	except Exception:
		return BAD_REPLY


def parse(wire, call):
	line = wire.line(LINE_CAPS[call])
	if line is None:
		return BAD_REPLY
	if not line:
		return None
	raw = json.loads(line)
	if not isinstance(raw, dict):
		return BAD_REPLY
	reply = shape(raw)
	if call != "pages" or not reply["ok"]:
		return reply
	images = frames(wire, raw.get("pages"), REPLY_CAP)
	if not images:
		return {**BAD_REPLY, "pages": reply["pages"]}
	return {**reply, "images": images}


def shape(raw):
	pages = cint(raw.get("pages"))
	text_pages = raw.get("text_pages")
	if text_pages is not None and not (
		isinstance(text_pages, list)
		and len(text_pages) <= pages
		and all(isinstance(page, dict) and isinstance(page.get("text"), str) for page in text_pages)
	):
		return BAD_REPLY
	code = raw.get("code")
	return {
		"ok": raw.get("ok") is True,
		"code": code if code is None or code in CODES else "unknown",
		"pages": pages,
		"empty_pages": bool(raw.get("empty_pages")),
		"confidence": share(raw.get("confidence")),
		"arabic_share": share(raw.get("arabic_share")),
		"text_pages": [{"text": page["text"].encode("utf-8", "replace").decode()} for page in text_pages or []],
	}


def frames(wire, count, budget):
	if type(count) is not int or not 0 < count <= MAX_PAGES:
		return []
	images = []
	for _ in range(count):
		head = wire.take(FRAME_HEADER)
		size = int.from_bytes(head, "big") if len(head) == FRAME_HEADER else 0
		budget -= FRAME_HEADER + size
		if not 0 < size <= PAGE_CAP or budget < 0:
			return []
		data = wire.take(size)
		if len(data) != size or not is_page_png(data):
			return []
		images.append(data)
	return images


def is_page_png(data):
	if data[:8] != PNG_MAGIC or data[12:16] != b"IHDR" or len(data) < 24:
		return False
	width = int.from_bytes(data[16:20], "big")
	height = int.from_bytes(data[20:24], "big")
	if not (0 < width <= LONG_EDGE and 0 < height <= LONG_EDGE):
		return False
	pos, kinds = 8, set()
	while pos + 12 <= len(data):
		kind = data[pos + 4 : pos + 8]
		pos += 12 + int.from_bytes(data[pos : pos + 4], "big")
		kinds.add(kind)
		if kind == b"IEND":
			return pos == len(data) and b"IDAT" in kinds
	return False


def share(value):
	return None if value is None else flt(value, 4)


def page_text(reply):
	return "\n\n".join(page["text"] for page in reply.get("text_pages") or [] if page.get("text"))


def stage(file_doc, text):
	from frappe.flow.doctype.flow_session_attachment.flow_session_attachment import (
		CACHE_TTL,
		CHARS_PER_TOKEN,
		DEFAULT_CONTEXT_WINDOW,
		_cache_key,
	)

	frappe.cache.set_value(
		_cache_key(file_doc.name),
		{**chip(file_doc), "extracted_text": text[: DEFAULT_CONTEXT_WINDOW * CHARS_PER_TOKEN]},
		expires_in_sec=CACHE_TTL,
	)


def stage_text_layer(file_doc, model, until=None):
	reply = read("text", file_doc, model, "text_layer", until)
	text = page_text(reply) if reply.get("ok") and reply.get("pages") and not reply.get("empty_pages") else ""
	if text:
		stage(file_doc, text)
	return bool(text), reply


def page_files(file_doc, model, limit, until=None):
	reply = read("pages", file_doc, model, "vision", until)
	images = reply.get("images") or []
	return save_pages(file_doc, images) if 0 < len(images) <= limit else []


def save_pages(file_doc, contents):
	stem = os.path.splitext(file_doc.file_name)[0]
	names = []
	try:
		for i, content in enumerate(contents, 1):
			names.append(
				frappe.get_doc(
					{"doctype": "File", "file_name": f"{stem}-{i}.png", "content": content, "is_private": 1}
				)
				.insert()
				.name
			)
	except Exception:
		drop_files(names)
		return []
	return names


def drop_files(names):
	for name in names:
		frappe.delete_doc("File", name)


def route_pdf(file_doc, model, vision, limit, until):
	staged, reply = stage_text_layer(file_doc, model, until)
	if staged or reply.get("code") == "unreachable":
		return [file_doc.name]
	reason = "text_only_model"
	if vision:
		reason = "over_page_cap"
		if cint(reply.get("pages")) <= limit:
			images = page_files(file_doc, model, limit, until)
			if images:
				return images
			reason = "render_error"
	reply = read("ocr", file_doc, model, reason, until)
	text = page_text(reply) if reply.get("ok") else ""
	if text:
		stage(file_doc, text)
	return [file_doc.name]


def route_attachments(session, files, routed):
	from frappe.flow.doctype.flow_session_attachment.flow_session_attachment import (
		MAX_ATTACHMENTS,
		_model_sees_images,
		_session_model,
		staged_attachment,
	)

	files = list(dict.fromkeys(files))
	if len(files) > MAX_ATTACHMENTS:
		routed.extend(files)
		return
	room = MAX_ATTACHMENTS - len(files)
	model = vision = None
	until = time.monotonic() + BUDGET
	for file in files:
		file_doc = own_file(file)
		if not is_pdf(file_doc) or staged_attachment(file):
			routed.append(file)
			continue
		if vision is None:
			model = _session_model(session)
			vision = _model_sees_images(model)
		names = route_pdf(file_doc, model, vision, room + 1, until)
		room -= len(names) - 1
		routed.extend(names)
