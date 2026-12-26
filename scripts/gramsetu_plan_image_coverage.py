#!/usr/bin/env python3
"""Plan private exact-SKU photo work from an immutable GramSetu Git snapshot."""

import argparse
import hashlib
import io
import json
import re
import subprocess
from collections import Counter, defaultdict
from pathlib import Path

from PIL import Image

from gramsetu_build_discovery_review_queue import source_locator
from gramsetu_build_village_coverage import write_new_json

CATALOGUE = "gramsetu/marketplace/catalogue-v0.5.json"
MANIFEST = "gramsetu/marketplace/product-image-manifest-v2.json"
ALLOWLIST = "gramsetu/marketplace/product-image-review-allowlist-v1.json"
FORM_RULES = "gramsetu/parallel-image-factory-v3/V24-PRODUCT-FORM-RULES.json"
SPECIALIST = "gramsetu/status.json"
MAX_BATCH_SIZE = 10
STEPS = (
    "REVIEW_COMMERCIAL_RIGHTS",
    "WRITE_EXACT_FORM_RULE",
    "REPLACE_HELD_OR_REJECTED_SOURCE",
    "PREPARE_EXACT_SOURCE_EVIDENCE",
)


def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *args])


def unique_rows(rows, key, label):
    result = {}
    for row in rows:
        value = row.get(key)
        if not isinstance(value, str) or not value.strip() or value in result:
            raise ValueError(f"{label} needs unique nonempty {key} values.")
        result[value] = row
    return result


def division(row):
    group = row.get("category_group")
    if group == "local-food" or row.get("is_local_speciality") is True:
        return "MP_SPECIALITIES"
    if group in ("crafts", "textiles") or "handicraft" in str(row.get("record_type", "")).lower():
        return "ARTS_HANDICRAFTS_HANDLOOM"
    return "VILLAGE"


def verified_preview(root, commit, sku, image):
    path = f"gramsetu/marketplace/product-images/{sku}.webp"
    if (
        image.get("source_product_id") != sku
        or image.get("repository_path") != path
        or image.get("product_form_qa") != "PASS"
        or image.get("brand_qa") != "PASS"
        or image.get("visible_text_or_brand") is not False
        or image.get("normalization_status") != "NORMALIZED_720X540_WEBP"
    ):
        raise ValueError(f"{sku}: normalized preview lacks the recorded exact-SKU visual gates.")
    payload = git(root, "show", f"{commit}:{path}")
    checksum = hashlib.sha256(payload).hexdigest()
    if checksum != image.get("normalization_sha256"):
        raise ValueError(f"{sku}: normalized preview checksum mismatch.")
    with Image.open(io.BytesIO(payload)) as webp:
        if webp.format != "WEBP" or webp.size != (720, 540):
            raise ValueError(f"{sku}: normalized preview must be a 720×540 WebP.")
        webp.verify()
    return {"repository_path": path, "sha256": checksum}


def candidate_state(manifest_row, hold):
    status = manifest_row.get("image_status")
    result = manifest_row.get("image_candidate_status")
    if status == "EXACT_SKU_SOURCE":
        return "EXACT_PREVIEW"
    if status == "AI_GENERATED_CONCEPT":
        return "AI_CONCEPT_ONLY"
    if status != "IMAGE_PENDING":
        raise ValueError(f"Unknown image status {status!r}.")
    if hold:
        return "EXACT_CANDIDATE_HELD"
    if isinstance(result, str) and result.startswith(("REJECTED_", "FAILED_")):
        return "EXACT_CANDIDATE_REJECTED"
    if result:
        return "CANDIDATE_REVIEW_PENDING"
    return "NO_EXACT_CANDIDATE"


def next_step(state, rule):
    if state == "EXACT_PREVIEW":
        return "REVIEW_COMMERCIAL_RIGHTS"
    if not rule:
        return "WRITE_EXACT_FORM_RULE"
    if state in ("EXACT_CANDIDATE_HELD", "EXACT_CANDIDATE_REJECTED"):
        return "REPLACE_HELD_OR_REJECTED_SOURCE"
    return "PREPARE_EXACT_SOURCE_EVIDENCE"


def build_planner(root, commit):
    inputs = {}

    def read_blobs(path):
        payload = git(root, "show", f"{commit}:{path}")
        inputs[path] = hashlib.sha256(payload).hexdigest()
        return json.loads(payload)

    catalogue = read_blobs(CATALOGUE)
    manifest = read_blobs(MANIFEST)
    allowlist = read_blobs(ALLOWLIST)
    rules = read_blobs(FORM_RULES)
    specialist = read_blobs(SPECIALIST)
    if manifest["schema_version"] != "gramsetu-product-image-manifest/2.0" or rules["fail_closed"] is not True:
        raise ValueError("Review requires the exact-SKU manifest v2 and fail-closed product form rules.")

    catalogue_rows = unique_rows(catalogue["records"], "id", "Catalogue")
    products = {sku: row for sku, row in catalogue_rows.items() if row.get("kind") != "service"}
    manifest_rows = unique_rows(manifest["records"], "product_id", "Image manifest")
    if products.keys() != manifest_rows.keys():
        raise ValueError("Image manifest and non-service catalogue product IDs differ.")
    if any(not re.fullmatch(r"[A-Z0-9]+(?:-[A-Z0-9]+)+", sku) for sku in products):
        raise ValueError("Catalogue has unrecognised SKU identifiers.")
    form_rules = unique_rows(rules["rules"], "product_id", "Form rules")
    holds = unique_rows(allowlist["held_product_ids"], "product_id", "Manual holds")
    allowed = set(allowlist["approved_product_ids"])
    previews = {sku for sku, row in manifest_rows.items() if row.get("image_status") == "EXACT_SKU_SOURCE"}
    if (len(allowed) != len(allowlist["approved_product_ids"]) or allowed != previews
            or holds.keys() - products.keys() or holds.keys() & previews):
        raise ValueError("Manual hold and staging allowlist records disagree with the image manifest.")

    rows = []
    states, action_counts, description_states = Counter(), Counter(), Counter()
    groups = defaultdict(list)
    binaries = set()
    form_covered = 0
    for sku, row in sorted(products.items(), key=lambda entry: (division(entry[1]), entry[0])):
        manifest_row = manifest_rows[sku]
        hold = holds.get(sku)
        rule = form_rules.get(sku)
        image = manifest_row.get("image") or {}
        candidate = manifest_row.get("image_candidate") or {}
        state = candidate_state(manifest_row, hold)
        step = next_step(state, rule)
        preview = None
        if state == "EXACT_PREVIEW":
            preview = verified_preview(root, commit, sku, image)
            if preview["sha256"] in binaries:
                raise ValueError(f"{sku}: exact preview binary duplicates another SKU.")
            binaries.add(preview["sha256"])
        source = image if preview else candidate
        description_status = row.get("description_status", "RESEARCH_PENDING")
        description_states[description_status] += 1
        rows.append({
            "sku": sku,
            "product_name": row.get("name_hi") or row.get("name"),
            "recorded_name": row.get("name"),
            "category": row.get("category"),
            "division": division(row),
            "recorded_location": row.get("district"),
            "catalogue_reference_url": source_locator(row.get("source_url")),
            "catalogue_reference_status": "CATALOGUE_LEAD_ONLY" if source_locator(row.get("source_url")) else "NO_LOCATOR",
            "photo_state": state,
            "description_status": description_status,
            "candidate_result": manifest_row.get("image_candidate_status"),
            "candidate_review_note": manifest_row.get("image_review_note"),
            "manual_hold_note": hold.get("reason") if hold else None,
            "form_rule_status": "EXISTING_RULE_REVIEW_REQUIRED" if rule else "FORM_RULE_MISSING",
            "recorded_form_triggers": rule.get("triggers", []) if rule else [],
            "recorded_forbidden_forms": rule.get("forbidden", []) if rule else [],
            "recorded_candidate_url": source_locator(source.get("source_url") or source.get("url")),
            "recorded_candidate_title": source.get("source_title"),
            "recorded_source_sku": source.get("source_product_id"),
            "recorded_source_path": source.get("source_repository_path") or source.get("repository_path"),
            "recorded_rights_status": image.get("rights_status") if preview else None,
            "recorded_commercial_use_allowed": image.get("commercial_use_allowed") if preview else None,
            "verified_preview_binary": preview,
            "next_step": step,
        })
        states[state] += 1
        action_counts[step] += 1
        form_covered += bool(rule)
        groups[(step, division(row))].append(sku)

    batches = []
    for step in STEPS:
        for (group_step, section), skus in sorted(groups.items()):
            if group_step != step:
                continue
            for offset in range(0, len(skus), MAX_BATCH_SIZE):
                batches.append({
                    "id": f"{step}/{section}/{offset // MAX_BATCH_SIZE + 1:03d}",
                    "step": step,
                    "division": section,
                    "sku_ids": skus[offset:offset + MAX_BATCH_SIZE],
                    "status": "PRIVATE_REVIEW_PLAN_ONLY",
                })
    return {
        "schema_version": "gramsetu-exact-sku-coverage-plan/1.0",
        "visibility": "PRIVATE_REVIEW_ONLY",
        "source_commit": commit,
        "inputs_sha256": inputs,
        "historical_specialist_checkpoint": specialist.get("latest_execution_checkpoint", {}).get("at"),
        "summary": {
            "catalogue_products": len(products),
            "excluded_service_references": len(catalogue_rows) - len(products),
            "photo_states": dict(states),
            "description_states": dict(description_states),
            "exact_preview_binaries_verified": len(binaries),
            "real_photo_missing": len(products) - len(previews),
            "form_rules_present": form_covered,
            "form_rules_missing": len(products) - form_covered,
            "rights_cleared_count_recorded_in_manifest": manifest["summary"].get("rights_cleared_images"),
            "production_eligible_count_recorded_in_manifest": manifest["summary"].get("production_eligible_images"),
            "next_steps": dict(action_counts),
            "private_batches": len(batches),
            "maximum_skus_per_batch": MAX_BATCH_SIZE,
        },
        "batch_gates": [
            "Keep catalogue leads, visual/form review, independent source rights and production approval separate.",
            "Use a new immutable cohort only after exact-current-main V7 preflight and credential gates pass.",
            "Verify every proposed item's exact form, source identity and source terms before proceeding.",
            "Use the existing authorized review or staging scope for normalized output. Production requires separate approval.",
            "Leave the historical retry dispatcher paused. Do not use TinyFish or cross-SKU images.",
        ],
        "batches": batches,
        "records": rows,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--commit", default="HEAD", help="Git commit containing the image inventory")
    parser.add_argument("--output", required=True, type=Path, help="New private JSON path outside the checkout")
    args = parser.parse_args()
    root = Path(git(Path.cwd(), "rev-parse", "--show-toplevel").decode().strip()).resolve()
    output = args.output.resolve()
    if output.is_relative_to(root):
        parser.error("Keep the private queue outside the Git checkout.")
    try:
        commit = git(root, "rev-parse", "--verify", "--end-of-options", f"{args.commit}^{{commit}}").decode().strip()
        report = build_planner(root, commit)
        write_new_json(report, output)
    except (subprocess.CalledProcessError, OSError, ValueError) as error:
        parser.error(str(error))
    print(json.dumps(report["summary"], ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
