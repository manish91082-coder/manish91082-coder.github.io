#!/usr/bin/env python3
"""Fail-closed acceptance for the frozen GramSetu V2.8 fresh 10-SKU canary."""
import json
from pathlib import Path
MANIFEST_PATH=Path("gramsetu/parallel-image-factory-v3/MANIFEST-STRATEGY-V2-CANARY-V28-10SKU-20261217.json")
RULES_PATH=Path("gramsetu/parallel-image-factory-v3/V24-PRODUCT-FORM-RULES.json")
AGGREGATOR_PATH=Path("scripts/gramsetu_parallel_wave_aggregate_v7.py")
EXPECTED_IDS={"MP-0092","MP-0094","MP-0130","MP-0132","MP-0133","MP-0145","LOCAL-0008","LOCAL-0033","LOCAL-0039","LOCAL-0041"}
def main():
    manifest=json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    rules=json.loads(RULES_PATH.read_text(encoding="utf-8"))
    aggregator=AGGREGATOR_PATH.read_text(encoding="utf-8")
    assert "expected_shards=min(20,len(expected_ids))" in aggregator.replace(" ", ""), "Aggregator must derive shard count from the frozen manifest SKU scope."
    items=manifest.get("items",[])
    ids=[str(x.get("product_id","")) for x in items]
    allowed={str(x.get("product_id","")) for x in rules.get("rules",[])}
    assert manifest.get("batch")=="GRAMSETU-V28-CLEAN-10SKU-20261217"
    assert manifest.get("requested_skus")==10 and len(items)==10
    assert len(set(ids))==10 and set(ids)==EXPECTED_IDS
    assert manifest.get("strategy_version")=="OPENVERSE-COMMONS-V2.6"
    assert manifest.get("search_strategy_version")=="OPENVERSE-COMMONS-V2.6"
    assert manifest.get("preflight_snapshot",{}).get("rule_coverage")=="10/10"
    assert set(ids).issubset(allowed), f"Missing explicit SKU rules: {set(ids)-allowed}"
    policy=manifest.get("policy",{})
    assert policy.get("review_only") is True
    assert policy.get("human_approval_required") is True
    assert policy.get("production_eligible") is False
    assert policy.get("rights_blocks_production") is True
    assert policy.get("product_only_image_required") is True
    assert policy.get("packaging_images_allowed") is False
    for item in items:
        assert item.get("baseline_image_status")=="PENDING_DISCOVERY"
        assert item.get("search_strategy_version")=="OPENVERSE-COMMONS-V2.6"
        assert item.get("source_page_url") is None
        assert item.get("preseed_candidates")==[],item["product_id"]
        assert item.get("manual_rejected_source_urls")==[]
        assert item.get("manual_rejected_source_titles")==[]
        snap=item.get("frozen_preflight",{})
        assert snap.get("neon_image_status")=="PENDING_DISCOVERY"
        assert snap.get("existing_candidate_rows")==0
        assert snap.get("existing_media_assets")==0
        assert snap.get("existing_review_assets_count")==0
        assert snap.get("object_key") is None
        assert snap.get("public_url") is None
        assert snap.get("published_at") is None
    print("V2.8 clean-canary preflight PASS: 10 unique SKUs, 10/10 fail-closed rules, zero historical candidates/media assets, review-only.")
if __name__=="__main__":
    main()
