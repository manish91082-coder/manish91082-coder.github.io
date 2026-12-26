#!/usr/bin/env python3
"""Normalize reviewed GramSetu exact-SKU source images to a fixed 720x540 WebP frame.

Fail-closed review artifact only:
- exact product ID/source ID equality is mandatory
- pre-existing source/form and no-visible-text flags must be PASS
- a fresh multi-pass OCR screen rejects detected text/brands/logos/watermarks
- no cropping, retouching, logo removal or text erasure is performed
- outputs stay in a private workflow artifact; this script never publishes to Pages or Neon
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path
from typing import Any

from PIL import Image, ImageOps, ImageStat
import pytesseract
from pytesseract import Output

WIDTH = 720
HEIGHT = 540
SAFE_MARGIN = 6
MIN_SOURCE_EDGE = 400
MAX_SOURCE_BYTES = 15 * 1024 * 1024
MANIFEST_SCHEMA = "gramsetu-product-image-manifest/2.0"


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def ocr_text_tokens(image: Image.Image) -> list[dict[str, Any]]:
    """Run full-frame and overlapping crop OCR. Any credible text fails closed."""
    base = ImageOps.exif_transpose(image.copy()).convert("RGB")
    base.thumbnail((2200, 2200), Image.Resampling.LANCZOS)
    gray = ImageOps.autocontrast(ImageOps.grayscale(base))
    threshold = gray.point(lambda px: 255 if px >= 165 else 0)

    width, height = gray.size
    boxes = [
        (0, 0, max(1, int(width * 0.62)), max(1, int(height * 0.62))),
        (max(0, int(width * 0.38)), 0, width, max(1, int(height * 0.62))),
        (0, max(0, int(height * 0.38)), max(1, int(width * 0.62)), height),
        (max(0, int(width * 0.38)), max(0, int(height * 0.38)), width, height),
    ]
    passes: list[tuple[Image.Image, str]] = [
        (gray, "--oem 3 --psm 6"),
        (gray, "--oem 3 --psm 11"),
        (gray, "--oem 3 --psm 12"),
        (threshold, "--oem 3 --psm 11"),
    ]
    passes.extend((gray.crop(box), "--oem 3 --psm 11") for box in boxes)

    found: dict[str, dict[str, Any]] = {}
    for pass_index, (frame, config) in enumerate(passes):
        data = pytesseract.image_to_data(
            frame, lang="eng+hin", config=config, output_type=Output.DICT
        )
        pass_tokens = set()
        for index, raw in enumerate(data.get("text", [])):
            token = " ".join(str(raw or "").split()).strip()
            try:
                confidence = float(data["conf"][index])
            except (TypeError, ValueError, KeyError):
                confidence = -1.0
            if not token or confidence < 35:
                continue
            key = token.casefold()
            item = found.setdefault(key, {"text": token, "confidence": 0.0, "passes": []})
            item["confidence"] = max(item["confidence"], round(confidence, 1))
            pass_tokens.add(key)
        for key in pass_tokens:
            found[key]["passes"].append(pass_index)

    # Product photos and craft textures can create isolated OCR fragments.
    # Ignore punctuation, single glyphs, common OCR stop-words and repeated
    # texture-like digits. Keep a text candidate only when it looks lexical and
    # is either repeated across independent OCR views or very confidently read.
    english_noise = {
        "a","an","the","and","or","of","to","in","on","at","by","is","it","be","as",
        "we","if","no","up","do","go","me","he","she","are","was","were","this","that",
        "with","for","from","your","you","our","all","one","two","per","kg","gm","ml"
    }
    hindi_noise = {
        "है","हैं","की","के","का","को","में","पर","और","यह","वह","से","एक","दो",
        "तथा","था","थी","थे","लिए","नहीं","भी","हो","तक"
    }
    credible = []
    for item in found.values():
        token = item["text"].strip()
        compact = "".join(ch for ch in token if ch.isalnum())
        letters = sum(ch.isalpha() for ch in compact)
        digits = sum(ch.isdigit() for ch in compact)
        if not compact or (letters + digits) < 2:
            continue
        if compact.casefold() in english_noise or compact in hindi_noise:
            continue
        if digits >= 4 and len(set(compact)) == 1:
            continue
        repeated = len(set(item["passes"])) >= 2
        lexical = letters >= 3 or (letters >= 2 and repeated)
        numeric = digits >= 4 and repeated and len(set(compact)) > 1
        if (lexical or numeric) and (repeated or item["confidence"] >= 92):
            credible.append({
                "text": token,
                "confidence": round(item["confidence"], 1),
                "independent_passes": len(set(item["passes"])),
            })
    return sorted(credible, key=lambda item: (-item["confidence"], item["text"]))


def normalize_one(record: dict[str, Any], repo_root: Path, output_dir: Path) -> dict[str, Any]:
    sku = str(record.get("product_id") or "").strip()
    exact_preview = record.get("image_kind") == "EXACT_SKU_PHOTO_PREVIEW"
    # A displayed concept and an exact-photo candidate may coexist for one SKU.
    media = (record.get("image") if exact_preview else record.get("image_candidate")) or {}
    path_text = str(media.get("repository_path") or "")
    has_exact_candidate = exact_preview or bool(media)
    if not sku or not has_exact_candidate:
        return {"product_id": sku, "status": "SKIPPED_NOT_EXACT_SKU"}
    if media.get("source_product_id") != sku:
        return {"product_id": sku, "status": "REJECTED_SOURCE_ID_MISMATCH"}
    if media.get("brand_qa") != "PASS" or media.get("product_form_qa") != "PASS":
        return {"product_id": sku, "status": "REJECTED_SOURCE_QA_NOT_PASS"}
    if media.get("visible_text_or_brand") is not False:
        return {"product_id": sku, "status": "REJECTED_VISIBLE_TEXT_OR_BRAND_NOT_CLEAR"}
    if media.get("match_type") not in {"LEGACY_EXACT_SKU", "INDEX_EXACT_SKU"}:
        return {"product_id": sku, "status": "REJECTED_UNSUPPORTED_MATCH_TYPE"}

    source_path = (repo_root / path_text).resolve()
    try:
        source_path.relative_to(repo_root.resolve())
    except ValueError:
        return {"product_id": sku, "status": "REJECTED_PATH_ESCAPES_REPOSITORY"}
    if not source_path.is_file():
        return {"product_id": sku, "status": "REJECTED_SOURCE_FILE_MISSING", "source_path": path_text}

    raw = source_path.read_bytes()
    if not raw or len(raw) > MAX_SOURCE_BYTES:
        return {"product_id": sku, "status": "REJECTED_SOURCE_BYTE_LIMIT", "source_bytes": len(raw)}
    source_sha = sha256(raw)

    # Idempotency guard: already-published staging previews are not re-OCR'd or
    # re-encoded. Verify their immutable SHA-256, format, dimensions and exact
    # feature-branch path, then reuse the existing binary as prior reviewed output.
    if media.get("normalization_status") == "NORMALIZED_720X540_WEBP":
        expected_path = f"gramsetu/marketplace/product-images/{sku}.webp"
        if path_text != expected_path or media.get("publication_scope") != "FEATURE_BRANCH_STAGING_PREVIEW_ONLY":
            return {"product_id": sku, "status": "REJECTED_ALREADY_NORMALIZED_PATH_OR_SCOPE"}
        if media.get("normalization_sha256") != source_sha:
            return {"product_id": sku, "status": "REJECTED_ALREADY_NORMALIZED_SHA_MISMATCH", "source_sha256": source_sha}
        try:
            with Image.open(source_path) as existing:
                existing.load()
                if str(existing.format or "").upper() != "WEBP" or existing.size != (WIDTH, HEIGHT):
                    return {"product_id": sku, "status": "REJECTED_ALREADY_NORMALIZED_FRAME_OR_FORMAT"}
        except Exception as error:
            return {"product_id": sku, "status": "REJECTED_ALREADY_NORMALIZED_DECODE_ERROR", "error": f"{type(error).__name__}: {error}"[:300]}
        return {
            "product_id": sku,
            "product_name": record.get("product_name"),
            "status": "ALREADY_NORMALIZED_REVIEW_ARTIFACT",
            "source_path": path_text,
            "source_sha256": source_sha,
            "output_path": path_text,
            "output_sha256": source_sha,
            "output_bytes": len(raw),
            "width": WIDTH,
            "height": HEIGHT,
            "mime_type": "image/webp",
            "ocr_tokens": [],
            "human_visual_review": "PENDING",
            "rights_status": "PENDING",
            "production_eligible": False,
            "publicly_published": False,
            "reused_existing_output": True,
        }

    try:
        with Image.open(source_path) as opened:
            opened.load()
            source_format = str(opened.format or "").upper()
            source_width, source_height = opened.size
            if source_width < MIN_SOURCE_EDGE or source_height < MIN_SOURCE_EDGE:
                return {
                    "product_id": sku,
                    "status": "REJECTED_LOW_RESOLUTION",
                    "source_width": source_width,
                    "source_height": source_height,
                    "source_sha256": source_sha,
                }
            ratio = source_width / max(1, source_height)
            if ratio < 0.42 or ratio > 2.2:
                return {
                    "product_id": sku,
                    "status": "REJECTED_EXTREME_ASPECT_RATIO",
                    "source_width": source_width,
                    "source_height": source_height,
                    "source_sha256": source_sha,
                }
            image = ImageOps.exif_transpose(opened.copy()).convert("RGB")
    except Exception as error:
        return {
            "product_id": sku,
            "status": "REJECTED_DECODE_ERROR",
            "error": f"{type(error).__name__}: {error}"[:300],
            "source_sha256": source_sha,
        }

    try:
        text_tokens = ocr_text_tokens(image)
    except Exception as error:
        return {
            "product_id": sku,
            "status": "REJECTED_OCR_UNAVAILABLE_OR_FAILED",
            "error": f"{type(error).__name__}: {error}"[:300],
            "source_sha256": source_sha,
        }
    if text_tokens:
        return {
            "product_id": sku,
            "status": "REJECTED_VISIBLE_TEXT_OR_BRAND_OCR",
            "ocr_tokens": text_tokens[:80],
            "source_sha256": source_sha,
            "source_format": source_format,
            "source_width": source_width,
            "source_height": source_height,
        }

    # Preserve the complete photo. Never crop away a watermark, logo, caption or text.
    fitted = ImageOps.contain(
        image, (WIDTH - SAFE_MARGIN * 2, HEIGHT - SAFE_MARGIN * 2), Image.Resampling.LANCZOS
    )
    canvas = Image.new("RGB", (WIDTH, HEIGHT), (255, 255, 255))
    x = (WIDTH - fitted.width) // 2
    y = (HEIGHT - fitted.height) // 2
    canvas.paste(fitted, (x, y))

    output_dir.mkdir(parents=True, exist_ok=True)
    output_path = output_dir / f"{sku}.webp"
    canvas.save(output_path, format="WEBP", quality=90, method=6, exact=True)
    output_bytes = output_path.read_bytes()
    output_sha = sha256(output_bytes)

    with Image.open(output_path) as check:
        check.load()
        if check.format != "WEBP" or check.size != (WIDTH, HEIGHT):
            output_path.unlink(missing_ok=True)
            return {"product_id": sku, "status": "REJECTED_OUTPUT_VALIDATION"}
        # Reject only embedded user-facing or colour-profile metadata.
        # Pillow may expose harmless WebP container fields in info; those are
        # codec bookkeeping and are not EXIF/XMP/ICC payloads.
        metadata_keys = [key for key in ("exif", "xmp", "icc_profile") if check.info.get(key)]
        if metadata_keys:
            output_path.unlink(missing_ok=True)
            return {
                "product_id": sku,
                "status": "REJECTED_OUTPUT_METADATA_PRESENT",
                "metadata_keys": metadata_keys,
            }

    return {
        "product_id": sku,
        "product_name": record.get("product_name"),
        "status": "NORMALIZED_REVIEW_ARTIFACT",
        "source_path": path_text,
        "source_title": media.get("source_title"),
        "source_sha256": source_sha,
        "source_format": source_format,
        "source_width": source_width,
        "source_height": source_height,
        "output_path": str(output_path.relative_to(repo_root)),
        "output_sha256": output_sha,
        "output_bytes": len(output_bytes),
        "width": WIDTH,
        "height": HEIGHT,
        "mime_type": "image/webp",
        "ocr_tokens": [],
        "human_visual_review": "PENDING",
        "rights_status": "PENDING",
        "production_eligible": False,
        "publicly_published": False,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--repo-root", default=".")
    parser.add_argument("--manifest", default="gramsetu/marketplace/product-image-manifest-v2.json")
    parser.add_argument("--output-dir", default="artifacts/gramsetu-normalized-images")
    parser.add_argument("--report", default="artifacts/gramsetu-image-normalization-report.json")
    args = parser.parse_args()

    repo_root = Path(args.repo_root).resolve()
    manifest_path = (repo_root / args.manifest).resolve()
    output_dir = (repo_root / args.output_dir).resolve()
    report_path = (repo_root / args.report).resolve()
    try:
        manifest_path.relative_to(repo_root)
        output_dir.relative_to(repo_root)
        report_path.relative_to(repo_root)
    except ValueError:
        print("Input/output path must remain inside the repository.", file=sys.stderr)
        return 2

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    if manifest.get("schema_version") != MANIFEST_SCHEMA:
        print("Unsupported manifest schema.", file=sys.stderr)
        return 2
    records = manifest.get("records")
    if not isinstance(records, list) or len(records) != 1196:
        print("Manifest integrity failure: expected 1,196 records.", file=sys.stderr)
        return 2
    ids = [str(item.get("product_id") or "") for item in records]
    if len(set(ids)) != len(ids) or any(not value for value in ids):
        print("Manifest contains duplicate/empty product IDs.", file=sys.stderr)
        return 2

    output_dir.mkdir(parents=True, exist_ok=True)
    results = []
    for record in records:
        if record.get("image_kind") == "EXACT_SKU_PHOTO_PREVIEW" or record.get("image_candidate"):
            results.append(normalize_one(record, repo_root, output_dir))
        elif record.get("image_kind") == "AI_CONCEPT":
            results.append({
                "product_id": record.get("product_id"),
                "status": "SKIPPED_AI_CONCEPT_REQUIRES_SEPARATE_VISUAL_REVIEW",
                "production_eligible": False,
                "publicly_published": False,
            })
        else:
            results.append({
                "product_id": record.get("product_id"),
                "status": "IMAGE_PENDING_NO_EXACT_SOURCE",
                "production_eligible": False,
                "publicly_published": False,
            })

    # Duplicate normalized binaries fail closed: remove all duplicate output files.
    by_hash: dict[str, list[dict[str, Any]]] = {}
    for item in results:
        digest = item.get("output_sha256")
        if digest:
            by_hash.setdefault(digest, []).append(item)
    for digest, duplicates in by_hash.items():
        if len(duplicates) > 1:
            for item in duplicates:
                path = repo_root / str(item.get("output_path", ""))
                path.unlink(missing_ok=True)
                item["status"] = "REJECTED_DUPLICATE_NORMALIZED_BINARY"
                item.pop("output_path", None)
                item["duplicate_group_sha256"] = digest
                item["production_eligible"] = False
                item["publicly_published"] = False

    counts: dict[str, int] = {}
    for item in results:
        status = str(item.get("status") or "UNKNOWN")
        counts[status] = counts.get(status, 0) + 1
    report = {
        "schema_version": "gramsetu-image-normalization-report/1.0",
        "generated_by": "scripts/gramsetu_normalize_product_images_v1.py",
        "manifest_sha256": sha256(manifest_path.read_bytes()),
        "normalization_frame": {"width": WIDTH, "height": HEIGHT, "aspect_ratio": "4:3", "format": "WebP"},
        "policy": {
            "exact_sku_source_only": True,
            "source_id_must_equal_product_id": True,
            "text_logo_brand_watermark_reject": True,
            "ocr_fail_closed": True,
            "crop_or_erase_source_marks": False,
            "rights_clearance": "NOT_ESTABLISHED_BY_NORMALIZATION",
            "human_visual_review": "REQUIRED",
            "automatic_publication": False,
            "production_eligible": False,
        },
        "summary": {
            "records": len(records),
            "exact_source_candidates": sum(1 for item in records if item.get("image_kind") == "EXACT_SKU_PHOTO_PREVIEW" or item.get("image_candidate")),
            "normalized_outputs": counts.get("NORMALIZED_REVIEW_ARTIFACT", 0) + counts.get("ALREADY_NORMALIZED_REVIEW_ARTIFACT", 0),
            "rejected_or_failed": sum(value for key, value in counts.items() if key.startswith("REJECTED_")),
            "image_pending": sum(1 for item in records if item.get("image_kind") == "NONE"),
            "ai_concepts_held": counts.get("SKIPPED_AI_CONCEPT_REQUIRES_SEPARATE_VISUAL_REVIEW", 0),
            "production_eligible": 0,
            "publicly_published": 0,
        },
        "status_counts": counts,
        "records": results,
    }
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report["summary"], ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
