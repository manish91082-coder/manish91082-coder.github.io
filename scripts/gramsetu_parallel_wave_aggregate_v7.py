import hashlib, html, json, os, shutil
from pathlib import Path

run_id=os.environ["GRAMSETU_RUN_ID"]
artifact_root=Path(os.environ["GRAMSETU_ARTIFACT_ROOT"])
out=Path("gramsetu/parallel-image-factory-v3/runs")/run_id/"gallery"
images=out/"images"
images.mkdir(parents=True,exist_ok=True)
reports=[]; candidates=[]; pending=[]; seen_skus=set(); seen_hashes=set()
source_manifest=json.loads(Path(os.environ["GRAMSETU_SOURCE_MANIFEST"]).read_text(encoding="utf-8"))
expected_ids={str(x["product_id"]) for x in source_manifest.get("items",[])}
if not expected_ids:
    raise SystemExit("SOURCE_MANIFEST_EMPTY")
for folder in sorted(artifact_root.glob("gramsetu-v7-*-shard-*")):
    report_path=folder/"results.json"
    if not report_path.exists():
        continue
    data=json.loads(report_path.read_text(encoding="utf-8"))
    reports.append(data)
    for item in data.get("published",[]):
        sku=item.get("product_id")
        src=folder/"images"/(str(sku)+".webp")
        if not sku or sku in seen_skus or not src.exists():
            pending.append({"product_id":sku,"result":"MISSING_OR_DUPLICATE_SKU_BINARY"})
            continue
        digest=hashlib.sha256(src.read_bytes()).hexdigest()
        if digest in seen_hashes:
            pending.append({"product_id":sku,"result":"DUPLICATE_BINARY"})
            continue
        seen_skus.add(sku); seen_hashes.add(digest)
        dst=images/(str(sku)+".webp"); shutil.copy2(src,dst)
        item["image_path"]=str(dst)
        item["public_image_url"]="./images/"+dst.name
        item["review_status"]="UNVERIFIED_CANDIDATE_ONLY"
        item["human_approval_required"]=False
        item["production_eligible"]=False
        candidates.append(item)
    pending.extend(data.get("pending",[]))
cards=[]
for x in candidates:
    cards.append('<article><img loading="lazy" src="'+html.escape(x["public_image_url"])+'" alt="'+html.escape(x.get("product_name",""))+'"><div><b>'+html.escape(x["product_id"])+'</b><p>'+html.escape(x.get("product_name",""))+'</p><small>Automated OCR/technical screen only · not production-approved</small><p><a href="'+html.escape(x.get("source_page_url",""),quote=True)+'" target="_blank" rel="noopener">Source page</a></p></div></article>')
requested=sum(int(x.get("requested_skus",0)) for x in reports)
candidate_ids={str(x.get("product_id")) for x in candidates}
pending_ids={str(x.get("product_id")) for x in pending if x.get("product_id") is not None}
reported_ids=candidate_ids | pending_ids
missing_ids=expected_ids - reported_ids
unexpected_ids=reported_ids - expected_ids
overlap_ids=candidate_ids & pending_ids
if len(reports)!=20 or requested!=len(expected_ids) or missing_ids or unexpected_ids or overlap_ids:
    raise SystemExit(json.dumps({"AGGREGATE_RECONCILIATION_FAILED":True,"reports":len(reports),"expected_shards":20,"requested":requested,"expected_skus":len(expected_ids),"missing":sorted(missing_ids)[:30],"unexpected":sorted(unexpected_ids)[:30],"candidate_pending_overlap":sorted(overlap_ids)[:30]}))
summary={"batch":"GRAMSETU-TARGETED-IMAGE-FACTORY-V7","run_id":run_id,"shards_completed":len(reports),"requested_skus":requested,"candidate_images":len(candidates),"pending_or_skipped":len(pending),"human_approval_required":False,"production_eligible":0,"candidate_only":True,"reports":reports,"published":candidates,"pending":pending}
page='<!doctype html><html lang="hi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GramSetu V3 Candidate Gallery</title><style>body{font-family:system-ui;margin:0;background:#f3f6f5;color:#19333b}header{background:#153747;color:white;padding:22px}main{max-width:1200px;margin:auto;padding:18px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px}article{background:white;border:1px solid #dce5e3;border-radius:12px;overflow:hidden}img{width:100%;height:210px;object-fit:contain;background:white}article div{padding:12px}small{color:#8a4d17}</style><header><h1>GramSetu · Targeted Image Factory V7</h1><p>Run '+run_id+' · '+str(len(reports))+' shard reports · '+str(requested)+' SKU requested</p><b>'+str(len(candidates))+' candidate files · '+str(len(pending))+' pending/skipped</b><p>Automatic candidate publication; no per-image human approval. OCR/technical screening is not semantic or rights clearance.</p></header><main><div class="grid">'+''.join(cards)+'</div></main></html>'
(out/"index.html").write_text(page,encoding="utf-8")
(out/"results.json").write_text(json.dumps(summary,ensure_ascii=False,indent=2),encoding="utf-8")

# Keep the canonical status snapshot in sync with each successful V7 aggregate.
status_path=Path("gramsetu/status.json")
status=json.loads(status_path.read_text(encoding="utf-8")) if status_path.exists() else {}
visual=list(status.get("visual_candidates",[]))
known={(str(x.get("product_id","")),str(x.get("image_url",""))) for x in visual}
added=[]
repo=os.environ.get("GITHUB_REPOSITORY","manish91082-coder/manish91082-coder.github.io")
owner=repo.split("/")[0]
for x in candidates:
    pid=str(x["product_id"])
    image_url=f"https://{owner}.github.io/gramsetu/parallel-image-factory-v3/runs/{run_id}/gallery/images/{pid}.webp"
    key=(pid,image_url)
    if key in known:
        continue
    known.add(key)
    added.append({
        "product_id":pid,"product_name":x.get("product_name",""),
        "category":x.get("category_group","other"),"image_url":image_url,
        "source_page_url":x.get("source_page_url",""),
        "source_image_url":x.get("source_image_url",""),
        "source_title":x.get("source_title",""),"asset_status":"WEBP_READY",
        "brand_status":"PENDING","product_form_status":"PENDING",
        "rights_status":"UNKNOWN","batch_id":f"GRAMSETU-V7-RUN-{run_id}",
        "review_status":"UNVERIFIED_CANDIDATE_ONLY"
    })
visual.extend(added)
status["visual_candidates"]=visual
status["updated_at"]=__import__("datetime").datetime.now(__import__("datetime").timezone.utc).isoformat()
for field in ["new_webp_files","new_html_embedded","review_webp_files","review_html_embedded","total_html_image_tags","visual_brand_screen_candidates"]:
    status[field]=int(status.get(field,0))+len(added)
status["latest_v7_run"]={
    "run_id":run_id,"requested_skus":requested,"candidate_images":len(candidates),
    "pending_or_skipped":len(pending),"dashboard_candidates_added":len(added),
    "production_eligible":0,"status":"CANDIDATE_ONLY_REVIEW_REQUIRED"
}
status_path.write_text(json.dumps(status,ensure_ascii=False,indent=2)+"\\n",encoding="utf-8")
print(json.dumps({k:summary[k] for k in ["run_id","shards_completed","requested_skus","candidate_images","pending_or_skipped","production_eligible"]}|{"dashboard_candidates_added":len(added)}))
