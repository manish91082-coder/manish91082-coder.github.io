#!/usr/bin/env python3
"""Static integrity tests for the GramSetu image normalizer and its fail-closed policy."""
import ast
import importlib.util
import json
import sys
import tempfile
from hashlib import sha256
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(".")
MANIFEST = ROOT / "gramsetu/marketplace/product-image-manifest-v2.json"
WORKER = ROOT / "scripts/gramsetu_normalize_product_images_v1.py"


def main():
    data = json.loads(MANIFEST.read_text(encoding="utf-8"))
    assert data["schema_version"] == "gramsetu-product-image-manifest/2.0"
    assert len(data["records"]) == 1196
    exact = [row for row in data["records"] if row["image_kind"] == "EXACT_SKU_PHOTO_PREVIEW"]
    held = [row for row in data["records"] if row.get("image_candidate")]
    candidate_count = len(exact) + len(held)
    assert candidate_count == data["summary"].get("exact_sku_source_candidates", 133)
    assert data["summary"]["exact_sku_image_sources"] == len(exact)
    concepts = [row for row in data["records"] if row["image_kind"] == "AI_CONCEPT"]
    assert data["summary"]["ai_generated_concepts"] == len(concepts)
    assert len(exact) + len(concepts) + data["summary"]["image_pending"] == len(data["records"])
    digests = set()
    for row in concepts:
        image = row["image"]
        sku = row["product_id"]
        asset = ROOT / image["repository_path"]
        assert image["source_product_id"] == sku
        assert image["url"] == f"./product-images/{sku}-concept.webp"
        assert image["product_match_status"] == "CONCEPT_ONLY"
        assert image["provenance"] == "AI_GENERATED_CONCEPT"
        assert image["visible_text_or_brand"] is False
        assert image["commercial_use_allowed"] is False
        digest = sha256(asset.read_bytes()).hexdigest()
        assert digest == image["sha256"] and digest not in digests
        digests.add(digest)
        with Image.open(asset) as decoded:
            assert decoded.size == (720,540) and decoded.format == "WEBP"
    assert data["summary"]["image_pending"] == sum(1 for row in data["records"] if row["image_kind"] == "NONE")
    assert data["summary"]["unique_exact_source_paths"] == len(exact)
    exact_sources = [(row, row["image"]) for row in exact] + [(row, row["image_candidate"]) for row in held]
    assert len({source["repository_path"] for _, source in exact_sources}) == candidate_count
    assert data["summary"]["duplicate_exact_source_paths"] == 0
    assert data["policy"]["image_frame"] == {
        "width": 720, "height": 540, "aspect_ratio": "4:3", "format": "WebP", "fit": "contain"
    }
    assert data["policy"]["cross_sku_or_category_reference_fallback"] is False
    assert data["policy"]["visible_text_brand_logo_watermark_or_packaging_text"] is False
    assert data["policy"]["no_source_manipulation_to_hide_text_or_brand"] is True

    assert data["policy"]["cross_sku_or_category_reference_fallback"] is False
    for row, image in exact_sources:
        assert image["source_product_id"] == row["product_id"]
        assert image["brand_qa"] == "PASS"
        assert image["product_form_qa"] == "PASS"
        assert image["visible_text_or_brand"] is False
        assert image["repository_path"]
        assert image.get("normalization_status") in {"PENDING_720X540_WEBP", "NORMALIZED_720X540_WEBP"}

    assert not any(row["image_kind"] == "CATEGORY_REFERENCE" for row in data["records"])
    assert not any(
        row["image_kind"] == "EXACT_SKU_PHOTO_PREVIEW" and
        row["product_id"] in {"MP-0001","MP-0054"} and
        row["image"].get("source_product_id") != row["product_id"]
        for row in data["records"]
    )
    assert next(row for row in data["records"] if row["product_id"] == "MP-0001")["image_kind"] == "AI_CONCEPT"
    orange_preserve = next(row for row in data["records"] if row["product_id"] == "MP-0054")
    assert orange_preserve["image_kind"] == "AI_CONCEPT"
    assert orange_preserve["image_candidate_status"] == "REJECTED_VISIBLE_TEXT_OR_BRAND_OCR"
    assert orange_preserve["image"]["source_product_id"] == "MP-0054"
    assert orange_preserve["image"]["provenance"] == "AI_GENERATED_CONCEPT"
    assert orange_preserve["image"]["commercial_use_allowed"] is False

    tree = ast.parse(WORKER.read_text(encoding="utf-8"))
    functions = {node.name for node in tree.body if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))}
    assert {"ocr_text_tokens","normalize_one","main"}.issubset(functions)
    source = WORKER.read_text(encoding="utf-8")
    assert 'record.get("image_kind") == "EXACT_SKU_PHOTO_PREVIEW" or record.get("image_candidate")' in source
    spec = importlib.util.spec_from_file_location("gramsetu_image_normalizer", WORKER)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)

    # Re-running the worker over an existing staging image must verify and reuse
    # the immutable WebP, not OCR/resize it a second time.
    with tempfile.TemporaryDirectory() as temporary:
        repo = Path(temporary)
        published = repo / "gramsetu/marketplace/product-images/TEST-0001.webp"
        published.parent.mkdir(parents=True, exist_ok=True)
        Image.new("RGB", (720, 540), (255, 255, 255)).save(published, format="WEBP", quality=90)
        published_bytes = published.read_bytes()
        published_sha = sha256(published_bytes).hexdigest()
        media = {
            "repository_path": "gramsetu/marketplace/product-images/TEST-0001.webp",
            "source_product_id": "TEST-0001",
            "match_type": "INDEX_EXACT_SKU",
            "brand_qa": "PASS",
            "product_form_qa": "PASS",
            "visible_text_or_brand": False,
            "normalization_status": "NORMALIZED_720X540_WEBP",
            "normalization_sha256": published_sha,
            "normalization_width": 720,
            "normalization_height": 540,
            "publication_scope": "FEATURE_BRANCH_STAGING_PREVIEW_ONLY",
        }
        row = {"product_id": "TEST-0001", "product_name": "Test product", "image_kind": "EXACT_SKU_PHOTO_PREVIEW", "image": media}
        reused = module.normalize_one(row, repo, repo / "artifacts")
        assert reused["status"] == "ALREADY_NORMALIZED_REVIEW_ARTIFACT", reused
        assert reused["output_sha256"] == published_sha
        assert not (repo / "artifacts").exists(), "Existing output must not be re-encoded."
        broken = {**row, "image": {**media, "normalization_sha256": "0" * 64}}
        rejected = module.normalize_one(broken, repo, repo / "artifacts")
        assert rejected["status"] == "REJECTED_ALREADY_NORMALIZED_SHA_MISMATCH", rejected
        concept = {**row, "image_kind": "AI_CONCEPT", "image": {"provenance": "AI_GENERATED_CONCEPT"}}
        assert module.normalize_one(concept, repo, repo / "artifacts")["status"] == "SKIPPED_NOT_EXACT_SKU"
        with_candidate = {**concept, "image_candidate": media}
        assert module.normalize_one(with_candidate, repo, repo / "artifacts")["output_sha256"] == published_sha

    # Product-only blank artwork must not become a false OCR rejection.
    clean = Image.new("RGB", (720, 540), (255, 255, 255))
    assert module.ocr_text_tokens(clean) == [], "Blank product frame should be OCR-clean"

    # A deliberately visible text/brand phrase must be rejected by the same gate.
    labelled = Image.new("RGB", (720, 540), (255, 255, 255))
    draw = ImageDraw.Draw(labelled)
    try:
        font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 76)
    except OSError:
        font = ImageFont.load_default()
    draw.text((40, 210), "GRAMSETU BRAND", fill=(0, 0, 0), font=font)
    recognised = module.ocr_text_tokens(labelled)
    assert any("gramsetu" in item["text"].casefold() or "brand" in item["text"].casefold() for item in recognised), recognised

    for required in [
        "lang=\"eng+hin\"",
        "REJECTED_VISIBLE_TEXT_OR_BRAND_OCR",
        "independent_passes",
        "metadata_keys = [key for key in (\"exif\", \"xmp\", \"icc_profile\")",
        "ImageOps.contain",
        "canvas = Image.new(\"RGB\", (WIDTH, HEIGHT), (255, 255, 255))",
        "publicly_published\": False",
        "Never crop away a watermark",
    ]:
        assert required in source, required
    print("GramSetu exact-SKU image normalization preflight: PASS")


if __name__ == "__main__":
    main()
