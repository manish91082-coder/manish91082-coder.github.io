#!/usr/bin/env python3
"""Fail-closed V30 two-SKU retry scope and immutable rejected-source/hash exclusions."""
import json
from pathlib import Path
MANIFEST=Path("gramsetu/parallel-image-factory-v3/MANIFEST-STRATEGY-V2-CANARY-V30-2SKU-20261217.json")
RULES=Path("gramsetu/parallel-image-factory-v3/V24-PRODUCT-FORM-RULES.json")
WORKER=Path("scripts/gramsetu_fast_image_wave_v7.py")
AGGREGATOR=Path("scripts/gramsetu_parallel_wave_aggregate_v7.py")
EXPECTED={"MP-0092","MP-0133"}
EXPECTED_REJECTIONS={
 "MP-0092":{
  "page":"https://www.indiamart.com/proddetail/organic-gluten-free-natural-kodo-millet-flour-250gm-2856539617588.html",
  "image":"https://5.imimg.com/data5/SELLER/Default/2025/5/511948170/RY/WN/TB/10976763/food-library-the-magic-of-nature-organic-gluten-free-natural-millets-flours-kodo-millet-flour-1000x1000.jpg",
  "webp":"https://manish91082-coder.github.io/gramsetu/parallel-image-factory-v3/runs/49952082323/gallery/images/MP-0092.webp",
  "hashes":{"ed2c807b1776fa646670609ff20d4d3b897791979c742e0f604b1a99cac22b62","d4cbee41fa7008299ef9b6458db233cee4f0c410ab6521fa7f7e6b789e3cddf9"}
 },
 "MP-0133":{
  "page":"https://www.vishalam.com/products/instant-dal-mix",
  "image":"https://www.vishalam.com/cdn/shop/files/instant-dal-mix-6731891.jpg?v=1774389428&width=1024",
  "webp":"https://manish91082-coder.github.io/gramsetu/parallel-image-factory-v3/runs/49952082323/gallery/images/MP-0133.webp",
  "hashes":{"b24f150b84ad22beeb03bb7a2f281504874a567ea632c85a996939395c8e20d8","8e5506278743f76d1545188a133ed3f30a633f6588aa2f0b56155910f6425e45"}
 }
}
def main():
 manifest=json.loads(MANIFEST.read_text(encoding="utf-8"))
 rules=json.loads(RULES.read_text(encoding="utf-8"))
 worker=WORKER.read_text(encoding="utf-8")
 aggregator=AGGREGATOR.read_text(encoding="utf-8")
 items=manifest.get("items",[])
 ids={x.get("product_id") for x in items}
 rule_ids={x.get("product_id") for x in rules.get("rules",[])}
 assert manifest.get("batch")=="GRAMSETU-V30-2SKU-MANUAL-REJECT-RETRY-20261217"
 assert manifest.get("requested_skus")==2 and ids==EXPECTED and len(items)==2
 assert manifest.get("retry_attempt_limit")==1
 assert manifest.get("strategy_version")=="OPENVERSE-COMMONS-V2.7"
 assert manifest.get("preflight_snapshot",{}).get("rule_coverage")=="2/2"
 assert EXPECTED.issubset(rule_ids)
 policy=manifest.get("policy",{})
 assert policy.get("review_only") is True and policy.get("human_approval_required") is True
 assert policy.get("production_eligible") is False and policy.get("public_gallery_image") is False
 assert policy.get("candidate_gallery_auto_publish") is False
 for item in items:
  pid=item["product_id"]
  old=EXPECTED_REJECTIONS[pid]
  urls=set(item.get("manual_rejected_source_urls",[]))
  hashes={x.lower() for x in item.get("manual_rejected_binary_sha256",[])}
  assert {old["page"],old["image"],old["webp"]}.issubset(urls)
  assert old["hashes"].issubset(hashes)
  assert item.get("preseed_candidates")==[]
  assert item.get("source_page_url") is None and item.get("source_file_url") is None
  assert item.get("baseline_image_status")=="PENDING_DISCOVERY"
  assert item.get("search_strategy_version")=="OPENVERSE-COMMONS-V2.7"
 assert 'source_key(candidate.get("image_url",""))' in worker
 assert 'source_key(candidate.get("source_page_url",""))' in worker
 assert "manual_rejected_binary_sha256" in worker
 assert "if sha.lower() in rejected_hashes:" in worker
 assert "if wsha.lower() in rejected_hashes:" in worker
 assert 'reject_download("manual_rejected_binary_sha256"' in worker
 assert 'reject_download("manual_rejected_webp_sha256"' in worker
 assert 'Path("gramsetu/parallel-image-factory-v3/V24-PRODUCT-FORM-RULES.json")' in aggregator
 assert "ROOT/" not in aggregator
 print("V30 retry guard PASS: exactly two IDs, 2/2 form rules, page/image/title/raw/WebP hash exclusions, zero preseed, one attempt, metadata-only preview.")
if __name__=="__main__":
 main()
