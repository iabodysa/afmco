# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import io
import re
from pathlib import Path

import frappe
import pikepdf
from frappe.translate import print_language
from frappe.utils import get_datetime
from PIL import Image, ImageOps, UnidentifiedImageError

from afmco.financial_operations.utils import excel_lock
from afmco.financial_operations.utils.report_export import shorten_file_name

PAYMENT_REQUISITION = "Payment Requisition"
JOURNAL_ENTRY = "Journal Entry"
PRINT_FORMAT = "Payment Request Form"
MEGABYTE = 1024 * 1024
BACKGROUND_THRESHOLD = 5 * MEGABYTE
DOWNSAMPLE_THRESHOLD = 8 * MEGABYTE
DOWNSAMPLE_DPI = 150
DOWNSAMPLE_QUALITY = 75
A4_INCHES = (8.27, 11.69)
IMAGE_EXTENSIONS = {"png", "jpg", "jpeg", "gif", "bmp", "tif", "tiff", "webp"}
EXCEL_EXTENSIONS = {"xlsx", "xls"}
SCRIPT_KEYS = {"/JS", "/AA"}
PDF_CONTAINERS = (pikepdf.Dictionary, pikepdf.Stream, pikepdf.Array)


def pack_file_name(requisition: str) -> str:
	return f"{requisition}-pack.pdf"


def is_generated(file_name: str | None, expected: str) -> bool:
	stored = frappe._dict(file_name=expected)
	shorten_file_name(stored)
	stem, extension = Path(stored.file_name).stem, Path(stored.file_name).suffix
	return re.fullmatch(rf"{re.escape(stem)}([0-9a-z]{{6}})?{re.escape(extension)}", file_name or "") is not None


def requisition_files(requisition: str) -> list[dict]:
	return frappe.get_all(
		"File",
		filters={"attached_to_doctype": PAYMENT_REQUISITION, "attached_to_name": requisition, "is_folder": 0},
		fields=["name", "file_name", "file_url", "file_size", "modified"],
		order_by="creation asc",
	)


def input_size(files: list[dict]) -> int:
	return sum(f.file_size or 0 for f in files)


def image_pdf(content: bytes, downsample: bool) -> pikepdf.Pdf:
	image = ImageOps.exif_transpose(Image.open(io.BytesIO(content)))
	if image.mode in ("RGBA", "LA") or "transparency" in image.info:
		image = image.convert("RGBA")
		background = Image.new("RGB", image.size, "white")
		background.paste(image, mask=image.getchannel("A"))
		image = background
	else:
		image = image.convert("RGB")
	page = A4_INCHES if image.height >= image.width else A4_INCHES[::-1]
	options = {}
	if downsample:
		image.thumbnail((int(page[0] * DOWNSAMPLE_DPI), int(page[1] * DOWNSAMPLE_DPI)))
		options["quality"] = DOWNSAMPLE_QUALITY
	output = io.BytesIO()
	image.save(output, "PDF", resolution=max(image.width / page[0], image.height / page[1]), **options)
	return pikepdf.Pdf.open(io.BytesIO(output.getvalue()))


def file_extension(file: dict) -> str:
	return Path(file.file_name or file.file_url or "").suffix.lower().lstrip(".")


def is_script_action(value) -> bool:
	return isinstance(value, pikepdf.Dictionary) and value.get("/S") == pikepdf.Name.JavaScript


def without_scripts(pdf: pikepdf.Pdf) -> int:
	removed = 0
	seen = set()
	pending = [page.obj for page in pdf.pages]
	while pending:
		obj = pending.pop()
		if not isinstance(obj, PDF_CONTAINERS):
			continue
		if obj.is_indirect:
			if obj.objgen in seen:
				continue
			seen.add(obj.objgen)
		if isinstance(obj, pikepdf.Array):
			pending.extend(obj)
			continue
		for key in list(obj.keys()):
			if key in SCRIPT_KEYS or (key == "/A" and is_script_action(obj[key])):
				del obj[key]
				removed += 1
			else:
				pending.append(obj[key])
	return removed


def attachment_pdf(file: dict, downsample: bool) -> pikepdf.Pdf | None:
	extension = file_extension(file)
	if extension != "pdf" and extension not in IMAGE_EXTENSIONS:
		return None
	if (file.file_url or "").startswith(("http://", "https://")):
		return None
	content = Path(frappe.get_doc("File", file.name).get_full_path()).read_bytes()
	try:
		if extension == "pdf":
			pdf = pikepdf.Pdf.open(io.BytesIO(content))
			removed = without_scripts(pdf)
			if removed:
				frappe.logger("afmco").info({"file": file.name, "scripts_removed": removed})
			return pdf
		return image_pdf(content, downsample)
	except (pikepdf.PdfError, pikepdf.PasswordError, UnidentifiedImageError, OSError):
		return None


def merge(cover: bytes, files: list[dict], downsample: bool) -> tuple[bytes, list[str]]:
	sources = [pikepdf.Pdf.open(io.BytesIO(cover))]
	skipped = []
	for file in files:
		pdf = attachment_pdf(file, downsample)
		if pdf is None:
			skipped.append(file.file_name)
		else:
			sources.append(pdf)
	pack = pikepdf.Pdf.new()
	for source in sources:
		pack.pages.extend(source.pages)
	output = io.BytesIO()
	pack.save(output, compress_streams=True, object_stream_mode=pikepdf.ObjectStreamMode.generate)
	return output.getvalue(), skipped


def attach(requisition: str, journal_entry: str) -> dict:
	files = requisition_files(requisition)
	with print_language("ar"):
		cover = frappe.get_print(PAYMENT_REQUISITION, requisition, PRINT_FORMAT, as_pdf=True)
	content, skipped = merge(cover, files, input_size(files) > DOWNSAMPLE_THRESHOLD)
	file_name = pack_file_name(requisition)
	for previous in frappe.get_all(
		"File",
		filters={"attached_to_doctype": JOURNAL_ENTRY, "attached_to_name": journal_entry},
		fields=["name", "file_name"],
	):
		if is_generated(previous.file_name, file_name):
			frappe.delete_doc("File", previous.name)
	file = frappe.get_doc(
		{
			"doctype": "File",
			"file_name": file_name,
			"attached_to_doctype": JOURNAL_ENTRY,
			"attached_to_name": journal_entry,
			"is_private": 1,
			"content": content,
		}
	).insert()
	separate = attach_excel(files, journal_entry)
	return {
		"file_url": file.file_url,
		"skipped": [name for name in skipped if name not in separate["originals"]],
		"attached": separate["locked"],
		"not_locked": separate["not_locked"],
	}


def locked_file_name(file_name: str) -> str:
	return f"{Path(file_name).stem}-locked.xlsx"


def attach_excel(files: list[dict], journal_entry: str) -> dict:
	excel = [f for f in files if file_extension(f) in EXCEL_EXTENSIONS]
	attached = frappe.get_all(
		"File",
		filters={"attached_to_doctype": JOURNAL_ENTRY, "attached_to_name": journal_entry},
		fields=["name", "file_name", "file_url", "creation"],
	)
	password = excel_lock.lock_password()
	locked, not_locked = [], []
	for f in excel:
		name = locked_file_name(f.file_name)
		previous = [a for a in attached if is_generated(a.file_name, name)]
		if file_extension(f) == "xlsx" and any(get_datetime(a.creation) >= f.modified for a in previous):
			locked.append(name)
			continue
		if any(a.file_url == f.file_url for a in attached):
			not_locked.append(f.file_name)
			continue
		source = frappe.get_doc("File", f.name)
		content = None
		if file_extension(f) == "xlsx":
			content = excel_lock.lock(Path(source.get_full_path()).read_bytes(), password)
		if content is None:
			attached.append(source.create_attachment_copy(JOURNAL_ENTRY, journal_entry))
			not_locked.append(f.file_name)
			continue
		for stale in previous:
			frappe.delete_doc("File", stale.name)
		attached.append(
			frappe.get_doc(
				{
					"doctype": "File",
					"file_name": name,
					"attached_to_doctype": JOURNAL_ENTRY,
					"attached_to_name": journal_entry,
					"is_private": 1,
					"content": content,
				}
			).insert()
		)
		locked.append(name)
	return {
		"originals": [f.file_name for f in excel],
		"locked": locked,
		"not_locked": not_locked,
	}
