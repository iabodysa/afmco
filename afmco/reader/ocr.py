# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import hashlib
import os
import re
from importlib.metadata import PackageNotFoundError, version
from pathlib import Path

import cv2
import numpy as np

RAPIDOCR_VERSION = "3.10.0"
ARABIC_REC_SHA256 = "c1192e632d0baa9146ae5b756a0e635e3dc63c1733737ebfd1629e87144e9295"
DET_MODEL = "PP-OCRv6_det_small.onnx"
LATIN_REC_MODEL = "PP-OCRv6_rec_small.onnx"

PAGE_MAX_SIDE = 2000
DET_PARAMS = {"limit_side_len": 1280, "limit_type": "max", "thresh": 0.3, "box_thresh": 0.5, "unclip_ratio": 1.6}
X_STRETCH = 1.6
BOX_WIDEN = 0.4
SPLIT_PITCH = 2.2
LATIN_WIN = 0.9
LINE_SCORE_MIN = 0.5
BATCH = 6

ARS = re.compile(r"[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]")
AID = re.compile(r"[٠-٩۰-۹]")
LTRC = re.compile(r"[A-Za-z0-9٠-٩۰-۹]")
LAT = re.compile(r"[A-Za-z0-9]")
INNER = set(" .,-/:%@_+٫٬،")
NUMRUN = re.compile(r"[0-9٠-٩۰-۹][0-9٠-٩۰-۹ .,/:\-٫٬،]*[0-9٠-٩۰-۹]|[0-9٠-٩۰-۹]")
DMAP = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")


class ModelError(Exception):
	def __init__(self, code, detail):
		super().__init__(detail)
		self.code = code
		self.detail = detail


def arabic_share(text):
	letters = [c for c in text if c.isalpha()]
	if not letters:
		return None
	return round(sum(1 for c in letters if ARS.match(c)) / len(letters), 4)


def check_model(path):
	try:
		installed = version("rapidocr")
	except PackageNotFoundError:
		raise ModelError("engine_missing", "rapidocr is not installed")
	if installed != RAPIDOCR_VERSION:
		raise ModelError("engine_version", f"rapidocr {installed} found, {RAPIDOCR_VERSION} required")
	if not path or not os.path.isfile(path):
		raise ModelError("model_missing", f"Arabic recognition model not found at {path}")
	digest = hashlib.sha256()
	with open(path, "rb") as f:
		for block in iter(lambda: f.read(1 << 20), b""):
			digest.update(block)
	if digest.hexdigest() != ARABIC_REC_SHA256:
		raise ModelError("model_mismatch", f"Arabic recognition model sha256 {digest.hexdigest()} does not match")
	import rapidocr

	bundled = Path(rapidocr.__file__).parent / "models"
	for name in (DET_MODEL, LATIN_REC_MODEL):
		if not (bundled / name).is_file():
			raise ModelError("model_missing", f"bundled model {name} not found")
	return bundled


class Engine:
	def __init__(self, arabic_model):
		bundled = check_model(arabic_model)
		from rapidocr import LangRec, ModelType, OCRVersion, RapidOCR

		threads = {
			"EngineConfig.onnxruntime.intra_op_num_threads": 2,
			"EngineConfig.onnxruntime.inter_op_num_threads": 1,
			"Global.log_level": "warning",
		}
		arabic = RapidOCR(
			params={
				"Det.model_path": str(bundled / DET_MODEL),
				"Rec.model_path": arabic_model,
				"Rec.lang_type": LangRec.CH,
				"Rec.ocr_version": OCRVersion.PPOCRV5,
				"Rec.model_type": ModelType.MOBILE,
				**threads,
			}
		)
		latin = RapidOCR(params=dict(threads))
		self.det = arabic._load_det_model()
		self.rec_a = arabic._load_rec_model()
		self.rec_c = latin._load_rec_model()
		self.det.limit_side_len = DET_PARAMS["limit_side_len"]
		self.det.limit_type = DET_PARAMS["limit_type"]
		for key in ("thresh", "box_thresh", "unclip_ratio"):
			setattr(self.det.postprocess_op, key, DET_PARAMS[key])
		cv2.setNumThreads(2)

	def page(self, img):
		from rapidocr.utils.process_img import get_rotate_crop_image

		h, w = img.shape[:2]
		f = min(1.0, PAGE_MAX_SIDE / max(h, w))
		if f != 1.0:
			img = cv2.resize(img, None, fx=f, fy=f, interpolation=cv2.INTER_AREA)
		det = self.det(img)
		if det.boxes is None or not len(det.boxes):
			return "", []
		boxes = [widen_box(np.array(b), BOX_WIDEN, img.shape[1]) for b in det.boxes]
		crops = [get_rotate_crop_image(img, b.copy()) for b in boxes]
		lines, scores = self.lines(boxes, crops)
		return rows_text(lines), scores

	def lines(self, boxes, crops):
		stretched = [cv2.resize(c, None, fx=X_STRETCH, fy=1.0, interpolation=cv2.INTER_CUBIC) for c in crops]
		read_a = rec_chars(self.rec_a, stretched)
		read_c = [([(ch, x * X_STRETCH, p) for ch, x, p in cs], sc) for cs, sc in rec_chars(self.rec_c, crops)]
		out, scores = [], []
		for box, crop, a, c in zip(boxes, stretched, read_a, read_c):
			cs, sc = merge_chars(a[0], a[1], c[0], c[1], crop.shape[1])
			if sc < LINE_SCORE_MIN:
				continue
			text = numfix(to_logical(cs).strip())
			if text:
				out.append((box, text))
				scores.append(sc)
		return out, scores


def rec_chars(rec, crops):
	out = [None] * len(crops)
	if not crops:
		return out
	ratios = [c.shape[1] / max(c.shape[0], 1) for c in crops]
	order = np.argsort(ratios)
	charset = rec.postprocess_op.character
	for start in range(0, len(crops), BATCH):
		ids = order[start : start + BATCH]
		mx = max(320 / 48, max(ratios[i] for i in ids))
		batch = np.concatenate([rec.resize_norm_img(crops[i], mx)[None] for i in ids]).astype(np.float32)
		preds = rec.session(batch)
		for k, i in enumerate(ids):
			p = preds[k]
			ix = p.argmax(1)
			pr = p.max(1)
			steps = len(ix)
			width = crops[i].shape[1]
			chars = []
			prev = -1
			for t in range(steps):
				if ix[t] != prev and ix[t] != 0 and ix[t] < len(charset):
					chars.append((charset[ix[t]], (t + 0.5) / steps * mx / ratios[i] * width, float(pr[t])))
				prev = ix[t]
			out[i] = (chars, float(np.mean([c[2] for c in chars])) if chars else 0.0)
	return out


def to_logical(chars):
	s = [c for c, _, _ in chars]
	if not any(ARS.match(c) for c in s):
		return "".join(s)
	r = s[::-1]
	out = []
	i = 0
	while i < len(r):
		if LTRC.match(r[i]):
			j = i
			last = i
			while j < len(r) and (LTRC.match(r[j]) or r[j] in INNER):
				if LTRC.match(r[j]):
					last = j
				j += 1
			out.extend(r[i : last + 1][::-1])
			i = last + 1
		else:
			out.append(r[i])
			i += 1
	return "".join(out)


def space_repair(chars, k):
	if k <= 0 or len(chars) < 4:
		return chars
	xs = [x for c, x, _ in chars if c != " "]
	gaps = np.diff(xs)
	med = float(np.median(gaps)) if len(gaps) else 0
	if med <= 0:
		return chars
	out = [chars[0]]
	for a, b in zip(chars, chars[1:]):
		if a[0] != " " and b[0] != " " and b[1] - a[1] > k * med:
			out.append((" ", (a[1] + b[1]) / 2, 1.0))
		out.append(b)
	return out


def widen_box(b, k, page_width):
	b = b.astype(np.float32).copy()
	h = (np.linalg.norm(b[0] - b[3]) + np.linalg.norm(b[1] - b[2])) / 2
	u = (b[1] - b[0]) / max(np.linalg.norm(b[1] - b[0]), 1e-6)
	b[0] -= u * h * k
	b[3] -= u * h * k
	b[1] += u * h * k
	b[2] += u * h * k
	b[:, 0] = np.clip(b[:, 0], 0, page_width - 1)
	return b


def numfix(t):
	def fix(m):
		r = m.group(0)
		if re.search(r"[0-9]", r) and re.search(r"[٠-٩۰-۹]", r):
			r = r.replace("٥", "0").translate(DMAP)
		return re.sub(r"(?<=[0-9٠-٩])،(?=[0-9٠-٩])", "٫", r)

	return NUMRUN.sub(fix, t)


def runs_of(cs):
	rs = []
	for c in cs:
		k = "sp" if c[0] == " " else ("ar" if ARS.match(c[0]) else ("ltr" if LTRC.match(c[0]) else "p"))
		if k == "p" and rs and rs[-1][0] in ("ltr", "ar"):
			rs[-1][1].append(c)
			continue
		if rs and rs[-1][0] == k:
			rs[-1][1].append(c)
		else:
			rs.append((k, [c]))
	return rs


def span(chars, pitch):
	xs = [x for _, x, _ in chars]
	return min(xs) - pitch / 2, max(xs) + pitch / 2


def merge_chars(ca, sa, cc, sc, w):
	if not ca:
		if sc > 0.6 and any(LAT.match(c[0]) for c in cc):
			return [c for c in cc if LAT.match(c[0]) or c[0] in INNER], sc
		return ca, sa
	if not any(ARS.match(c[0]) for c in ca):
		return (cc, sc) if sc > sa else (ca, sa)
	xs = sorted(x for _, x, _ in ca if x is not None)
	pitch = float(np.median(np.diff(xs))) if len(xs) > 2 else w / 20
	ca = space_repair(ca, SPLIT_PITCH)
	groups = [(k, s) for k, s in runs_of(ca) if k in ("ar", "ltr", "p")]
	for k, s in runs_of(space_repair(cc, SPLIT_PITCH)):
		s = [c for c in s if LAT.match(c[0]) or c[0] in INNER]
		if k != "ltr" or not any(LAT.match(c[0]) for c in s):
			continue
		lo, hi = span(s, pitch)
		pc = float(np.mean([c[2] for c in s]))
		over = [c for _, g in groups for c in g if lo <= c[1] <= hi]
		ov_ar = [c for c in over if ARS.match(c[0])]
		ov_aid = [c for c in over if AID.match(c[0])]
		if ov_aid:
			nd = sum(1 for c in s if c[0].isdigit())
			if not (nd == sum(1 for c in s if LAT.match(c[0])) and pc >= 0.9 and nd > len(ov_aid)):
				continue
			ov_ar = []
		cover = len(ov_ar) / max(len(s), 1)
		if cover < 0.5 or (pc >= LATIN_WIN and np.mean([c[2] for c in ov_ar]) < pc - 0.1):
			groups = [(gk, [c for c in g if not (lo <= c[1] <= hi)]) for gk, g in groups]
			groups = [(gk, g) for gk, g in groups if g] + [("ltr", s)]
	groups.sort(key=lambda g: np.mean([c[1] for c in g[1]]))
	res = []
	for _, g in groups:
		if res:
			res.append((" ", (res[-1][1] + g[0][1]) / 2, 1.0))
		res.extend(g)
	return res, max(sa, sc)


def rows_text(lines):
	items = sorted(
		(
			{"t": t, "cy": b[:, 1].mean(), "h": b[:, 1].max() - b[:, 1].min(), "cx": b[:, 0].mean()}
			for b, t in lines
			if t
		),
		key=lambda x: x["cy"],
	)
	rows = []
	for it in items:
		if rows and abs(it["cy"] - np.mean([x["cy"] for x in rows[-1]])) < 0.5 * max(it["h"], 1):
			rows[-1].append(it)
		else:
			rows.append([it])
	res = []
	for r in rows:
		rtl = any(ARS.search(x["t"]) for x in r)
		r.sort(key=lambda x: -x["cx"] if rtl else x["cx"])
		res.append(" ".join(x["t"] for x in r))
	return "\n".join(res)
