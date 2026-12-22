#!/usr/bin/env python3
"""Add visually reviewed SKU concepts to the protected Marketplace manifest."""

import argparse
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re

from PIL import Image


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--images", type=Path, required=True)
    parser.add_argument("--reviewed-scopes", type=Path, required=True,
                        help="JSON object mapping each visually approved SKU to its Hindi disclosure")
    parser.add_argument("--ocr-results", type=Path, required=True,
                        help="JSON object mapping each image file to its list of confirmed OCR hits")
    args = parser.parse_args()

    repo = Path(__file__).resolve().parents[1]
    marketplace = Path("gramsetu/marketplace")
    manifest_path = repo / marketplace / "product-image-manifest-v2.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    records = {record["product_id"]: record for record in manifest["records"]}
    review_path = repo / marketplace / "product-image-review-allowlist-v1.json"
    review = json.loads(review_path.read_text(encoding="utf-8"))
    held_ids = {entry["product_id"] for entry in review["held_product_ids"]}
    scopes = json.loads(args.reviewed_scopes.read_text(encoding="utf-8"))
    audit = json.loads(args.ocr_results.read_text(encoding="utf-8"))
    if not isinstance(scopes, dict) or not scopes or not isinstance(audit, dict):
        parser.error("Supply a nonempty set of reviewed disclosures and a matching OCR report.")

    occupied_hashes = set()
    for record in records.values():
        image = record.get("image") or {}
        digest = image.get("sha256") or image.get("normalization_sha256")
        if digest:
            occupied_hashes.add(digest)

    assets = []
    for sku, scope in scopes.items():
        if not re.fullmatch(r"[A-Z][A-Z0-9]*(?:-\d+)+", sku):
            parser.error(f"Invalid SKU: {sku}")
        if sku in held_ids:
            parser.error(f"{sku} is under an image review hold.")
        record = records.get(sku)
        if not record or record["image_kind"] != "NONE" or record.get("image"):
            parser.error(f"{sku} is unknown or already has an image.")
        if not isinstance(scope, str) or not re.search(r"[\u0900-\u097f]", scope):
            parser.error(f"Missing Hindi disclosure for {sku}.")

        name = f"{sku}-concept.webp"
        if audit.get(name) != []:
            parser.error(f"{name} has OCR hits or has not passed the text review.")
        binary = (args.images / name).read_bytes()
        with Image.open(BytesIO(binary)) as image:
            if image.format != "WEBP" or image.size != (720, 540) or image.n_frames != 1:
                parser.error(f"{name} must be a static 720 × 540 WebP.")
            image.load()
        digest = sha256(binary).hexdigest()
        if digest in occupied_hashes:
            parser.error(f"{name} duplicates an image assigned to another SKU.")
        occupied_hashes.add(digest)

        relative_path = marketplace / "product-images" / name
        destination = repo / relative_path
        if destination.exists() and destination.read_bytes() != binary:
            parser.error(f"{destination} already contains a different image.")
        assets.append((destination, binary))
        record.update(image_status="AI_GENERATED_CONCEPT", image_kind="AI_CONCEPT", image={
            "url": f"./product-images/{name}",
            "repository_path": relative_path.as_posix(),
            "source_product_id": sku,
            "sha256": digest,
            "mime_type": "image/webp",
            "byte_size": len(binary),
            "width": 720,
            "height": 540,
            "provenance": "AI_GENERATED_CONCEPT",
            "product_match_status": "CONCEPT_ONLY",
            "concept_scope_hi": scope.strip(),
            "visible_text_or_brand": False,
            "text_review": "VISUAL_AND_MULTIPASS_OCR_PASS",
            "commercial_use_allowed": False,
            "publication_scope": "FEATURE_BRANCH_STAGING_PREVIEW_ONLY",
        })

    for destination, binary in assets:
        if not destination.exists():
            destination.write_bytes(binary)
    manifest["summary"]["ai_generated_concepts"] = sum(r["image_kind"] == "AI_CONCEPT" for r in records.values())
    manifest["summary"]["image_pending"] = sum(r["image_kind"] == "NONE" for r in records.values())
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Added {len(assets)} separately labelled concepts for the protected Preview.")


if __name__ == "__main__":
    main()
