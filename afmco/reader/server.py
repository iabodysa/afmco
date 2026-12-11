# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import json
import os
import re
import signal
import socket
import stat
import sys
import time
from io import BytesIO

from afmco.reader.ocr import ARS, Engine, ModelError, arabic_share, check_model, to_logical

DEFAULT_MODEL = "/usr/local/share/afmco-reader/arabic_PP-OCRv5_rec_mobile.onnx"
MAX_BYTES = 25 * 1024 * 1024
MAX_REQUEST = 64 * 1024
MAX_IMAGE_PIXELS = 40_000_000
MAX_TEXT_PAGES = 300
MAX_IMAGE_PAGES = 10
MAX_OCR_PAGES = 20
MAX_OUTPUT_CHARS = 2_000_000
LONG_EDGE = 1568
OCR_DPI = 200
OCR_MAX_SIDE = 4000
CALL_SECONDS = 120
IDLE_SECONDS = 900
FRAME_HEADER = 4
IMAGE_EXTENSIONS = {"png", "jpg", "jpeg", "webp", "bmp", "tiff", "tif", "gif"}
SYSTEMD_FD = 3
WORD_GAP = 3


class Refused(Exception):
	def __init__(self, code, detail, **extra):
		super().__init__(detail)
		self.code = code
		self.detail = detail
		self.extra = extra


class CallTimeout(Exception):
	pass


class Reader:
	def __init__(self, roots, model):
		self.roots = [os.path.realpath(r) for r in roots if r and os.path.isdir(r)]
		self.model = model
		self.engine = None
		self.model_error = None
		try:
			check_model(model)
		except ModelError as e:
			self.model_error = e

	def status(self):
		return {
			"roots": len(self.roots),
			"model": "ok" if self.model_error is None else self.model_error.code,
		}

	def load(self, path):
		if not isinstance(path, str) or not os.path.isabs(path) or "\x00" in path:
			raise Refused("bad_path", "path must be an absolute string")
		real = os.path.realpath(path)
		if not any(real.startswith(root + os.sep) for root in self.roots):
			raise Refused("outside_root", "path is outside the site files root")
		try:
			fd = os.open(real, os.O_RDONLY | os.O_NOFOLLOW | getattr(os, "O_CLOEXEC", 0))
		except OSError:
			raise Refused("not_found", "file cannot be opened")
		try:
			st = os.fstat(fd)
			if not stat.S_ISREG(st.st_mode):
				raise Refused("not_file", "path is not a regular file")
			if st.st_size > MAX_BYTES:
				raise Refused("too_large", "file is larger than the reader limit", limit=MAX_BYTES)
			if os.path.realpath(path) != real:
				raise Refused("outside_root", "path changed while it was opened")
			with os.fdopen(fd, "rb", closefd=False) as f:
				data = f.read(MAX_BYTES + 1)
		finally:
			os.close(fd)
		if len(data) > MAX_BYTES:
			raise Refused("too_large", "file is larger than the reader limit", limit=MAX_BYTES)
		ext = real.rsplit(".", 1)[-1].lower() if "." in os.path.basename(real) else ""
		if data[:5] == b"%PDF-":
			kind = "pdf"
		elif ext in IMAGE_EXTENSIONS:
			kind = "image"
		elif ext == "pdf":
			raise Refused("bad_file", "file is not a PDF")
		else:
			raise Refused("unsupported", "only PDF and image files are read")
		return kind, data

	def text(self, path):
		kind, data = self.load(path)
		if kind != "pdf":
			raise Refused("unsupported", "text reads the text layer of a PDF only")
		import pdfplumber

		pages = []
		try:
			with pdfplumber.open(BytesIO(data)) as pdf:
				total = len(pdf.pages)
				if total > MAX_TEXT_PAGES:
					raise Refused("too_many_pages", "PDF has more pages than the text limit", pages=total)
				for i, page in enumerate(pdf.pages, 1):
					body = pdf_page_text(page)
					pages.append({"page": i, "text": body, "empty": not body.strip(), "images": len(page.images)})
		except Refused:
			raise
		except Exception as e:
			raise Refused(*pdf_error(e))
		joined = "\n\n".join(p["text"] for p in pages if p["text"])
		truncated = cap_pages(pages)
		return {
			"route": "text_layer",
			"pages": len(pages),
			"empty_pages": [p["page"] for p in pages if p["empty"]],
			"confidence": None,
			"arabic_share": arabic_share(joined),
			"truncated": truncated,
			"text_pages": pages,
		}

	def pages(self, path):
		kind, data = self.load(path)
		images = []
		if kind == "pdf":
			pdf = open_pdfium(data)
			try:
				total = len(pdf)
				if total > MAX_IMAGE_PAGES:
					raise Refused("too_many_pages", "PDF has more pages than the image limit", pages=total)
				for i in range(total):
					page = pdf[i]
					w, h = page.get_size()
					images.append(page.render(scale=LONG_EDGE / max(w, h, 1)).to_pil())
			finally:
				pdf.close()
		else:
			images.append(open_image(data))
		frames = [clean_png(img) for img in images]
		return {
			"route": "page_images",
			"pages": len(frames),
			"confidence": None,
			"arabic_share": None,
			"frames": frames,
		}

	def ocr(self, path):
		if self.model_error is not None:
			raise Refused(self.model_error.code, self.model_error.detail)
		kind, data = self.load(path)
		import numpy as np

		bitmaps = []
		skipped_after = None
		if kind == "pdf":
			pdf = open_pdfium(data)
			try:
				total = len(pdf)
				for i in range(min(total, MAX_OCR_PAGES)):
					page = pdf[i]
					w, h = page.get_size()
					scale = min(OCR_DPI / 72, OCR_MAX_SIDE / max(w, h, 1))
					bitmaps.append(page.render(scale=scale).to_pil().convert("RGB"))
				if total > MAX_OCR_PAGES:
					skipped_after = MAX_OCR_PAGES
			finally:
				pdf.close()
		else:
			bitmaps.append(open_image(data, downscale=False))
		if self.engine is None:
			try:
				self.engine = Engine(self.model)
			except ModelError as e:
				self.model_error = e
				raise Refused(e.code, e.detail)
		pages = []
		scores = []
		for i, img in enumerate(bitmaps, 1):
			bgr = np.ascontiguousarray(np.asarray(img)[:, :, ::-1])
			text, line_scores = self.engine.page(bgr)
			scores.extend(line_scores)
			pages.append(
				{
					"page": i,
					"text": text,
					"empty": not text.strip(),
					"confidence": round(float(np.mean(line_scores)), 4) if line_scores else None,
				}
			)
		joined = "\n\n".join(p["text"] for p in pages if p["text"])
		truncated = cap_pages(pages)
		return {
			"route": "local_ocr",
			"pages": len(pages),
			"ocr_skipped_after": skipped_after,
			"confidence": round(float(np.mean(scores)), 4) if scores else None,
			"arabic_share": arabic_share(joined),
			"truncated": truncated,
			"text_pages": pages,
		}

	def handle(self, request):
		started = time.monotonic()
		call = request.get("call") if isinstance(request, dict) else None
		try:
			if call == "health":
				reply = {"route": "health", **self.status()}
			elif call in ("text", "pages", "ocr"):
				reply = getattr(self, call)(request.get("path"))
			else:
				raise Refused("bad_call", "call must be text, pages, ocr or health")
			reply = {"ok": True, "call": call, **reply}
		except Refused as e:
			reply = {"ok": False, "call": call, "code": e.code, "detail": e.detail, **e.extra}
		except CallTimeout:
			reply = {"ok": False, "call": call, "code": "timeout", "detail": "file took too long to read"}
		except MemoryError:
			reply = {"ok": False, "call": call, "code": "too_heavy", "detail": "file is too heavy to read"}
		except Exception as e:
			reply = {"ok": False, "call": call, "code": "bad_file", "detail": type(e).__name__}
		reply["ms"] = int((time.monotonic() - started) * 1000)
		return reply


def pdf_page_text(page):
	parts = []
	tables = page.find_tables()
	for table in tables:
		rows = [[cell_text(page, cell) for cell in row.cells] for row in table.rows]
		if any(ARS.search(cell) for row in rows for cell in row):
			rows = [row[::-1] for row in rows]
		markdown = table_markdown(rows)
		if markdown:
			parts.append(markdown)
	body = page
	for table in tables:
		body = body.outside_bbox(table.bbox)
	prose = re.sub(r"(?<!\n)[ \t]*\n[ \t]*(?!\n)", " ", "\n".join(logical_lines(body)))
	prose = re.sub(r"[ \t]{2,}", " ", prose).strip()
	if prose:
		parts.append(prose)
	return "\n\n".join(parts)


def cell_text(page, bbox):
	if not bbox:
		return ""
	return " ".join(logical_lines(page.crop(bbox, strict=False)))


def logical_lines(page):
	out = []
	for line in page.extract_text_lines(return_chars=True, strip=True):
		chars = sorted({id(c): c for c in line["chars"]}.values(), key=lambda c: c["x0"])
		if not any(ARS.search(c["text"]) for c in chars):
			out.append(line["text"])
			continue
		units = []
		prev = None
		for c in chars:
			if prev is not None and c["x0"] - prev["x1"] > WORD_GAP and " " not in (c["text"], prev["text"]):
				units.append((" ", 0, 1.0))
			units.append((c["text"], 0, 1.0))
			prev = c
		out.append(to_logical(units).strip())
	return out


def table_markdown(table):
	rows = [row for row in (table or []) if any(row)]
	lines = []
	for i, row in enumerate(rows):
		cells = [str(cell or "").replace("\n", " ").replace("|", "\\|").strip() for cell in row]
		lines.append("| " + " | ".join(cells) + " |")
		if i == 0:
			lines.append("| " + " | ".join("---" for _ in cells) + " |")
	return "\n".join(lines)


def pdf_error(e):
	if "password" in type(e).__name__.lower() or "encrypt" in str(e).lower() or "password" in str(e).lower():
		return "encrypted", "PDF is password protected"
	return "bad_file", "PDF cannot be parsed"


def open_pdfium(data):
	import pypdfium2 as pdfium

	try:
		return pdfium.PdfDocument(data)
	except pdfium.PdfiumError as e:
		raise Refused(*pdf_error(e))


def open_image(data, downscale=True):
	from PIL import Image, ImageOps

	Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS
	try:
		img = Image.open(BytesIO(data))
		img.seek(0)
		img.load()
	except Image.DecompressionBombError:
		raise Refused("too_heavy", "image has too many pixels")
	except Exception:
		raise Refused("bad_file", "image cannot be decoded")
	img = ImageOps.exif_transpose(img).convert("RGB")
	if downscale:
		img.thumbnail((LONG_EDGE, LONG_EDGE), Image.Resampling.LANCZOS)
	return img


def clean_png(img):
	from PIL import Image

	rgb = img.convert("RGB")
	w, h = rgb.size
	if max(w, h) > LONG_EDGE:
		f = LONG_EDGE / max(w, h)
		rgb = rgb.resize((max(1, round(w * f)), max(1, round(h * f))), Image.Resampling.LANCZOS)
	fresh = Image.frombytes("RGB", rgb.size, rgb.tobytes())
	buf = BytesIO()
	fresh.save(buf, format="PNG")
	return buf.getvalue()


def cap_pages(pages):
	budget = MAX_OUTPUT_CHARS
	truncated = False
	for p in pages:
		if len(p["text"]) > budget:
			p["text"] = p["text"][:budget]
			truncated = True
		budget -= len(p["text"])
	return truncated


def on_alarm(signum, frame):
	raise CallTimeout()


def read_request(conn):
	conn.settimeout(10)
	buf = b""
	while b"\n" not in buf and len(buf) <= MAX_REQUEST:
		chunk = conn.recv(4096)
		if not chunk:
			break
		buf += chunk
	if len(buf) > MAX_REQUEST:
		return None
	try:
		return json.loads(buf.split(b"\n", 1)[0].decode("utf-8"))
	except (UnicodeDecodeError, ValueError):
		return None


def serve(listener, reader):
	signal.signal(signal.SIGALRM, on_alarm)
	listener.settimeout(IDLE_SECONDS)
	while True:
		try:
			conn, _ = listener.accept()
		except TimeoutError:
			return
		with conn:
			try:
				request = read_request(conn)
			except OSError:
				continue
			signal.alarm(CALL_SECONDS)
			try:
				reply = reader.handle(request)
			except CallTimeout:
				reply = {"ok": False, "code": "timeout", "detail": "file took too long to read"}
			finally:
				signal.alarm(0)
			frames = reply.pop("frames", None) or []
			body = b"".join(len(f).to_bytes(FRAME_HEADER, "big") + f for f in frames)
			try:
				conn.sendall(json.dumps(reply, ensure_ascii=False).encode("utf-8") + b"\n" + body)
			except OSError:
				continue


def open_listener(argv):
	if os.environ.get("LISTEN_PID") == str(os.getpid()) and int(os.environ.get("LISTEN_FDS", "0")) >= 1:
		return socket.socket(fileno=SYSTEMD_FD)
	if len(argv) == 2 and argv[0] == "--socket":
		path = argv[1]
		if os.path.exists(path):
			raise SystemExit(f"socket path exists: {path}")
		old = os.umask(0o177)
		try:
			sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
			sock.bind(path)
		finally:
			os.umask(old)
		sock.listen(16)
		return sock
	raise SystemExit("no socket: run under systemd socket activation or pass --socket <path>")


def main(argv):
	roots = os.environ.get("AFMCO_READER_ROOTS", "").split(":")
	model = os.environ.get("AFMCO_READER_MODEL", DEFAULT_MODEL)
	reader = Reader(roots, model)
	if not reader.roots:
		raise SystemExit("AFMCO_READER_ROOTS names no existing directory")
	print(json.dumps({"event": "start", **reader.status()}), file=sys.stderr, flush=True)
	serve(open_listener(argv), reader)


if __name__ == "__main__":
	main(sys.argv[1:])
