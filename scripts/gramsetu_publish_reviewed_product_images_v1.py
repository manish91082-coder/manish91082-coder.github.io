#!/usr/bin/env python3
"""Publish only reviewed exact-SKU previews to the GramSetu feature branch.

This publisher is staging-only. It does not establish commercial image rights,
seller-photo status, production eligibility, or permission to publish on main.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
from pathlib import Path
from typing import Any

from PIL import Image


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--report", type=Path, required=True)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--allowlist", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--repo-root", type=Path, default=Path("."))
    args = parser.parse_args()

    repo_root = args.repo_root.resolve()
    manifest_path = args.manifest.resolve()
    report = json.loads(args.report.read_text(encoding="utf-8"))
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    allow = json.loads(args.allowlist.read_text(encoding="utf-8"))

    if report.get("manifest_sha256") != sha256(manifest_path.read_bytes()):
        raise SystemExit("Normalization report does not match the current manifest SHA-256.")

    ids = allow.get("approved_product_ids", [])
    held = allow.get("held_product_ids", [])
    held_notes = {item["product_id"]: item["reason"] for item in held}
    if not ids or len(set(ids)) != len(ids):
        raise SystemExit("The staging allowlist must contain unique approved SKUs.")
    if len(held_notes) != len(held) or set(ids) & held_notes.keys():
        raise SystemExit("Held SKUs must be unique and excluded from staging approval.")

    report_by_id = {str(row.get("product_id")): row for row in report.get("records", [])}
    records = manifest.get("records", [])
    manifest_by_id = {str(row.get("product_id")): row for row in records}
    if len(records) != 1196 or len(manifest_by_id) != 1196:
        raise SystemExit("Manifest must contain 1,196 unique catalogue products.")
    if not held_notes.keys() <= manifest_by_id.keys():
        raise SystemExit("An image hold points to an unknown catalogue SKU.")

    output_root = args.output_dir.resolve()
    target_root = repo_root / "gramsetu/marketplace/product-images"
    target_root.mkdir(parents=True, exist_ok=True)
    binary_hashes: set[str] = set()
    staged: dict[str, dict[str, Any]] = {}

    for sku in ids:
        if sku not in manifest_by_id or sku not in report_by_id:
            raise SystemExit(f"Allowlisted SKU missing from manifest/report: {sku}")
        result = report_by_id[sku]
        record = manifest_by_id[sku]
        prior = (record.get("image") if record.get("image_kind") == "EXACT_SKU_PHOTO_PREVIEW"
                 else record.get("image_candidate")) or {}
        if prior.get("source_product_id") != sku or prior.get("visible_text_or_brand") is not False:
            raise SystemExit(f"Exact SKU or visible-text source gate failed: {sku}")
        already_normalized = result.get("status") == "ALREADY_NORMALIZED_REVIEW_ARTIFACT"
        if already_normalized:
            source = (repo_root / str(result.get("output_path") or "")).resolve()
            try:
                source.relative_to(repo_root)
            except ValueError:
                raise SystemExit(f"Previously normalized image path escapes repository: {sku}")
        else:
            if result.get("status") != "NORMALIZED_REVIEW_ARTIFACT":
                raise SystemExit(f"Allowlisted SKU did not pass OCR/normalization: {sku}: {result.get('status')}")
            source = output_root / f"{sku}.webp"
        if not source.is_file():
            raise SystemExit(f"Normalized output missing for {sku}")
        raw = source.read_bytes()
        digest = sha256(raw)
        if digest in binary_hashes:
            raise SystemExit(f"Duplicate normalized binary detected: {sku}")
        binary_hashes.add(digest)
        with Image.open(source) as image:
            image.load()
            if image.format != "WEBP" or image.size != (720, 540):
                raise SystemExit(f"Invalid format/frame for {sku}: {image.format} {image.size}")
        if already_normalized:
            if digest != prior.get("normalization_sha256") or digest != result.get("output_sha256"):
                raise SystemExit(f"Previously normalized image SHA-256 mismatch: {sku}")
        else:
            shutil.copyfile(source, target_root / f"{sku}.webp")

        record["image"] = {
            **prior,
            "url": f"./product-images/{sku}.webp",
            "repository_path": f"gramsetu/marketplace/product-images/{sku}.webp",
            "source_repository_path": prior.get("source_repository_path") or prior.get("repository_path"),
            "source_product_id": sku,
            "normalization_status": "NORMALIZED_720X540_WEBP",
            "normalization_sha256": digest,
            "normalization_width": 720,
            "normalization_height": 540,
            "normalization_format": "WEBP",
            "normalization_bytes": len(raw),
            "visual_review_status": prior.get("visual_review_status") or f"ASSISTANT_VISUAL_REVIEW_PASS_{allow['reviewed_on']}",
            "rights_status": "REVIEW_PENDING",
            "commercial_use_allowed": False,
            "publication_scope": "FEATURE_BRANCH_STAGING_PREVIEW_ONLY"
        }
        record["image_kind"] = "EXACT_SKU_PHOTO_PREVIEW"
        record["image_status"] = "EXACT_SKU_SOURCE"
        record.pop("image_candidate", None)
        record.pop("image_candidate_status", None)
        record.pop("image_review_note", None)
        staged[sku] = {"sha256": digest, "bytes": len(raw)}

    for record in records:
        sku = str(record.get("product_id") or "")
        if sku in ids or record.get("image_kind") == "AI_CONCEPT":
            continue
        candidate = record.get("image_candidate") or record.get("image")
        if candidate:
            record["image_candidate"] = candidate
            record["image_candidate_status"] = report_by_id.get(sku, {}).get("status", "MANUAL_VISUAL_HOLD")
            record["image_review_note"] = held_notes.get(sku, "Not included in the reviewed exact-SKU staging allowlist.")
            record["image"] = None
            record["image_kind"] = "NONE"
            record["image_status"] = "IMAGE_PENDING"

    pending = sum(1 for record in records if record.get("image_kind") == "NONE")
    concepts = sum(1 for record in records if record.get("image_kind") == "AI_CONCEPT")
    if pending + concepts + len(staged) != len(records):
        raise SystemExit("Unexpected product image coverage after exact-SKU publication.")

    summary = manifest.setdefault("summary", {})
    summary.update({
        "total_products": 1196,
        "exact_sku_image_sources": len(staged),
        "ai_generated_concepts": concepts,
        "image_pending": pending,
        "unique_exact_source_paths": len(staged),
        "duplicate_exact_source_paths": 0,
        "category_references_used_on_product_cards": 0,
        "generic_category_illustrations_used_on_product_cards": 0,
        "fixed_display_frame": "720x540 / 4:3",
        "normalized_webp_binaries": len(staged),
        "exact_sku_source_candidates": len(staged) + sum(bool(record.get("image_candidate")) for record in records),
        "normalization_rejected_or_failed": 63,
        "manually_held_exact_candidates": len(held_notes),
        "staging_preview_images_rights_review_pending": len(staged),
        "rights_cleared_images": 0,
        "production_eligible_images": 0,
        "publicly_published_images": 0
    })
    manifest.setdefault("policy", {}).update({
        "exact_product_id_only": True,
        "cross_sku_or_category_reference_fallback": False,
        "generic_category_illustrations_on_product_cards": False,
        "staging_preview_only_until_source_rights_review": True,
        "commercial_rights_cleared_by_normalization": False,
        "source_marks_must_never_be_cropped_or_retuched_away": True
    })
    manifest["staging_image_review"] = {
        "allowlist": "product-image-review-allowlist-v1.json",
        "review_date": allow.get("reviewed_on"),
        "published_to_feature_branch_only": True,
        "approved_count": len(staged),
        "manual_holds": held,
        "automatic_rejections": 63,
        "rights_cleared": 0,
        "production_eligible": 0,
        "assets": staged
    }
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "staged": len(staged), "pending": pending,
        "unique_binaries": len(binary_hashes), "rights_cleared": 0,
        "production_eligible": 0
    }, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
