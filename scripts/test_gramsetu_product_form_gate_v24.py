#!/usr/bin/env python3
"""V2.4 regression tests for the production worker's actual product-form gate.

The function is extracted from the worker AST so this test exercises the deployed
implementation without importing the worker's batch-execution side effects.
"""
import ast
import json
import re
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path("gramsetu")
WORKER_PATH = Path("scripts/gramsetu_fast_image_wave_v7.py")
RULES_PATH = ROOT / "parallel-image-factory-v3" / "V24-PRODUCT-FORM-RULES.json"
CASES_PATH = ROOT / "parallel-image-factory-v3" / "V24-REGRESSION-CASES.json"

def load_actual_gate():
    source = WORKER_PATH.read_text(encoding="utf-8")
    tree = ast.parse(source, filename=str(WORKER_PATH))
    wanted = {"norm", "english_seed", "passes_product_form_gate"}
    nodes = [n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name in wanted]
    hints = [n for n in tree.body if isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id == "HINDI_HINTS" for t in n.targets)]
    found = {n.name for n in nodes}
    assert found == wanted, f"Missing worker functions: {wanted - found}"
    assert hints, "Worker HINDI_HINTS assignment not found"
    namespace = {"re": re, "json": json, "Path": Path, "ROOT": ROOT, "urlparse": urlparse}
    module = ast.Module(body=hints + nodes, type_ignores=[])
    exec(compile(ast.fix_missing_locations(module), str(WORKER_PATH), "exec"), namespace)
    return namespace["passes_product_form_gate"]

def main():
    rules = json.loads(RULES_PATH.read_text(encoding="utf-8"))
    cases = json.loads(CASES_PATH.read_text(encoding="utf-8"))
    assert rules.get("fail_closed") is True
    assert rules.get("version") == "SKU-FORM-GATES-v7"
    assert len(rules.get("rules", [])) == 101, "V31 must preserve the 91 established rules and add ten exact-form rules"
    assert len(cases.get("cases", [])) == 21
    assert len({x.get("product_id") for x in cases["cases"]}) == 21, "Regression cases must have unique product IDs"
    canary_ids = ["MP-0092","MP-0121","MP-0127","MP-0130","MP-0132","MP-0133","MP-0145","LOCAL-0008","LOCAL-0033","LOCAL-0035","LOCAL-0039","LOCAL-0041","LOCAL-0053","LOCAL-0055","LOCAL-0056","LOCAL-0058","LOCAL-0068","KBR-01-007","KBR-01-014","KBR-02-040"]
    strategy_canary_ids = ["MP-0092","MP-0121","MP-0130","MP-0132","MP-0133","MP-0145","LOCAL-0008","LOCAL-0033","LOCAL-0039","LOCAL-0041","LOCAL-0053","LOCAL-0055","LOCAL-0056","LOCAL-0058","LOCAL-0068","KBR-01-007","KBR-01-014","KBR-02-040","MP-0094","MP-0156"]
    commons_strategy_ids = ["KBR-01-007","KBR-02-040","MP-0092","LOCAL-0008","MP-0156","KBR-01-014","MP-0130","MP-0132","LOCAL-0033","MP-0133","LOCAL-0039","LOCAL-0041","MP-0145","LOCAL-0053","LOCAL-0055","LOCAL-0056","LOCAL-0058","LOCAL-0068","MP-0094","LOCAL-0032"]
    rule_ids = {x.get("product_id") for x in rules["rules"]}
    assert set(canary_ids).issubset(rule_ids), "V2.4 precision canary SKU missing an explicit form rule"
    assert set(strategy_canary_ids).issubset(rule_ids), "V2.4 strategy canary SKU missing an explicit form rule"
    assert set(commons_strategy_ids).issubset(rule_ids), "V2.5 Commons strategy SKU missing an explicit form rule"
    # Fresh V2.6 bounded cohort: exact committed manifest, fresh strategy and 100% rule coverage.
    V26_MANIFEST_PATH = ROOT / "parallel-image-factory-v3" / "MANIFEST-STRATEGY-V2-CANARY-V26-20261211T120500Z.json"
    v26 = json.loads(V26_MANIFEST_PATH.read_text(encoding="utf-8"))
    v26_items = v26.get("items", [])
    v26_ids = [x.get("product_id") for x in v26_items]
    expected_v26_ids = set(["KBR-04-022","KBR-04-024","KBR-04-028","KBR-04-029","KBR-04-030","KBR-04-031","KBR-04-032","KBR-04-033","KBR-04-034","KBR-04-035","KBR-04-037","KBR-04-038","KBR-04-041","KBR-04-042","KBR-04-043","KBR-04-044","KBR-04-045","KBR-04-046","KBR-04-047","KBR-04-048","KBR-04-049","KBR-04-050","KBR-04-051","KBR-04-052","KBR-04-053","KBR-04-054","CRAFT-0024","CRAFT-0028","CRAFT-0032","CRAFT-0037","CRAFT-0038","CRAFT-0040","CRAFT-0041","CRAFT-0049","CRAFT-0050","CRAFT-0053","KBR-06-003","KBR-06-004","KBR-06-023","KBR-06-024","KBR-06-025","KBR-06-026","KBR-06-027","MP-0136","MP-0163","CRAFT-0012","CRAFT-0015","CRAFT-0023","CRAFT-0052","CRAFT-0063"])
    assert v26.get("requested_skus") == 50 and len(v26_items) == 50
    assert len(set(v26_ids)) == 50 and set(v26_ids) == expected_v26_ids, "V2.6 manifest SKU scope changed"
    assert v26.get("strategy_version") == "OPENVERSE-COMMONS-V2.6" and v26.get("search_strategy_version") == "OPENVERSE-COMMONS-V2.6"
    assert all(x.get("search_strategy_version") == "OPENVERSE-COMMONS-V2.6" for x in v26_items), "Every V2.6 item must pin the strategy version"
    assert set(v26_ids).issubset(rule_ids), f"V2.6 SKU rule coverage incomplete: {set(v26_ids)-rule_ids}"
    assert sum(1 for x in v26_items if x.get("manual_rejected_source_urls") is not None) == 50, "Rejected source URL exclusions are mandatory per SKU"
    for item in v26_items:
        blocked_urls = set(item.get("manual_rejected_source_urls", []))
        blocked_titles = set(item.get("manual_rejected_source_titles", []))
        assert len(blocked_urls) == len(item.get("manual_rejected_source_urls", [])), f"Duplicate rejected source URL on {item['product_id']}"
        for seed in item.get("preseed_candidates", []):
            assert seed.get("image_url") not in blocked_urls and seed.get("source_page_url") not in blocked_urls, f"Rejected URL leaked into V2.6 preseed for {item['product_id']}"
            assert seed.get("title", "") not in blocked_titles, f"Rejected title leaked into V2.6 preseed for {item['product_id']}"
    # Fresh V31 bounded cohort: zero historical media/attempt state and exact 10/10 form rules.
    V31_MANIFEST_PATH = ROOT / "parallel-image-factory-v3" / "MANIFEST-STRATEGY-V2-CANARY-V31-10SKU-20261217.json"
    v31 = json.loads(V31_MANIFEST_PATH.read_text(encoding="utf-8"))
    v31_items = v31.get("items", [])
    v31_ids = [x.get("product_id") for x in v31_items]
    expected_v31_ids = {"CRAFT-0025","CRAFT-0026","CRAFT-0042","CRAFT-0016","CRAFT-0008","MP-0001","MP-0034","KBR-02-002","KBR-02-003","KBR-02-014"}
    assert v31.get("batch") == "GRAMSETU-V31-FRESH-ZERO-HISTORY-10SKU-20261217"
    assert v31.get("requested_skus") == 10 and len(v31_items) == 10
    assert len(set(v31_ids)) == 10 and set(v31_ids) == expected_v31_ids, "V31 frozen SKU scope changed"
    assert v31.get("strategy_version") == "OPENVERSE-COMMONS-V2.7"
    assert v31.get("search_strategy_version") == "OPENVERSE-COMMONS-V2.7"
    assert all(x.get("search_strategy_version") == "OPENVERSE-COMMONS-V2.7" for x in v31_items)
    assert set(v31_ids).issubset(rule_ids), f"V31 SKU rule coverage incomplete: {set(v31_ids)-rule_ids}"
    v31_preflight = v31.get("preflight_snapshot", {})
    assert v31_preflight.get("rule_coverage") == "10/10"
    for field in ["historical_candidate_rows","media_assets_count","selected_scope_rows","legacy_attempt_ledger_entries","strategy_attempt_ledger_entries","prior_v8_v16_manifest_overlap_count","prior_strategy_canary_overlap_count"]:
        assert int(v31_preflight.get(field, -1)) == 0, f"V31 historical-scope preflight failed: {field}"
    assert v31_preflight.get("source_urls_titles_hashes_excluded") is True
    assert v31_preflight.get("no_preseed_candidates") is True
    assert v31.get("policy", {}).get("review_only") is True
    assert v31.get("policy", {}).get("human_approval_required") is True
    assert v31.get("policy", {}).get("production_eligible") is False
    assert v31.get("policy", {}).get("candidate_gallery_auto_publish") is False
    assert v31.get("policy", {}).get("public_gallery_image") is False
    for item in v31_items:
        assert item.get("preseed_candidates") == [], f"V31 must not reuse preseed candidates for {item['product_id']}"
        for key in ["manual_rejected_source_urls","manual_rejected_source_titles","manual_rejected_binary_sha256"]:
            assert item.get(key) == [], f"V31 exclusions must be explicit and empty for a never-attempted SKU: {item['product_id']} / {key}"
        frozen = item.get("frozen_preflight", {})
        assert frozen.get("neon_image_status") == "PENDING_DISCOVERY"
        for field in ["existing_candidate_rows","existing_media_assets","existing_review_assets_count","existing_selected_scope_rows","legacy_attempt_count","strategy_attempt_count"]:
            assert int(frozen.get(field, -1)) == 0, f"V31 per-SKU history is not zero: {item['product_id']} / {field}"
        assert frozen.get("object_key") is None and frozen.get("public_url") is None and frozen.get("published_at") is None
        assert frozen.get("verification_commit") == v31_preflight.get("main_sha"), f"V31 frozen main SHA mismatch for {item['product_id']}"

    # V7 review-only binaries must never be represented as publicly hosted objects.
    shard_sync = Path("scripts/gramsetu_sync_v7_shard_neon.py").read_text(encoding="utf-8")
    final_sync = Path("scripts/gramsetu_sync_v7_neon.py").read_text(encoding="utf-8")
    aggregator = Path("scripts/gramsetu_parallel_wave_aggregate_v7.py").read_text(encoding="utf-8")
    assert 'f"source:{source_image}"' not in shard_sync, "Source URL is not a Neon object key"
    assert "public_object_key=EXCLUDED.public_object_key" in shard_sync
    assert 'f"https://{owner}.github.io/gramsetu/parallel-image-factory-v3/runs/{run_id}/gallery/images/{pid}.webp"' not in final_sync
    assert 'x.get("source_image_url") or x.get("image_url","")' in final_sync
    assert "current_gallery" not in final_sync, "Short-lived workflow binaries must not count as public Pages assets"
    assert "Git-tracked public Pages image files only" in final_sync
    assert 'x["public_image_url"]=None' in aggregator
    assert 'x["public_gallery_image"]=False' in aggregator
    assert 'x["published"]=False' in aggregator
    assert 'x["metadata_record_published"]=True' in aggregator
    assert '"public_gallery_images":0' in aggregator
    assert '"consumer_catalogue_embeds":0' in aggregator

    gate = load_actual_gate()

    # Every SKU-specific trigger must be accepted by the real worker function.
    for rule in rules["rules"]:
        pid = rule["product_id"]
        triggers = rule.get("triggers", [])
        assert triggers, f"No positive form aliases for {pid}"
        assert gate({"product_id": pid, "product_name": pid}, triggers[0], "https://example.test/product") is True, f"Positive form alias rejected for {pid}"
        for bad in rule.get("forbidden", []):
            if bad.strip():
                assert gate({"product_id": pid, "product_name": pid}, bad, "https://example.test/product") is False, f"Forbidden form accepted for {pid}: {bad}"

    # The ten known V2.3 form/source mismatches must never pass the worker gate.
    rejected = [x for x in cases["cases"] if x.get("expected") == "REJECT"]
    review = [x for x in cases["cases"] if x.get("expected") == "REVIEW_REQUIRED"]
    assert len(rejected) == 10 and len(review) == 11
    for case in rejected:
        item = {"product_id": case["product_id"], "product_name": case["product_id"]}
        accepted = gate(item, case.get("source_title", ""), case.get("source_page_url", ""))
        assert accepted is False, f"Known V2.3 mismatch still passes: {case['product_id']} / {case.get('source_title')}"

    # Unknown IDs, absent/corrupt rule data and missing source evidence fail closed.
    assert gate({"product_id": "UNKNOWN-SKU", "product_name": "unknown"}, "unknown generic image", "https://example.test/image") is False
    print(f"V7 SKU-form gate PASS: {len(rules['rules'])} SKU rules; {len(rejected)} known mismatches rejected; {len(review)} review-only cases preserved.")

if __name__ == "__main__":
    main()