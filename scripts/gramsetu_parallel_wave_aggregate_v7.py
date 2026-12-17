import hashlib, html, json, os, shutil, re
from pathlib import Path
from urllib.parse import urlparse

SOURCE_QA_REJECT = re.compile(
    r"png image|transparent png|pngplay|free download|svg .*symbol|interdiction|marketing: definition|web.story|"
    r"valentine.*cheesecake|list of dairy products|around the world|lactaid pills|nars cosmetics|setting powder|"
    r"anti moisture powder|mustard flower|dairy and egg free|dairy free foods|homework help|skating buffalo|"
    r"pakistan atlas|clay crafts pottery projects|press release|news article|postmodernism|chromed brass|"
    r"frozen yogurt|gobar kande|cow dung manure.*dried powder|curd powder|detergent powder|"
    r"rajasthan innovation|can help you earn lakhs|here.s how|sustainable handcrafted cow dung products|"
    r"hard plastic.*farm animals|commercial cooking range|gomutra ark|climate.smart agriculture|"
    r"wood spork|product certification services|embodied carbon|solar builder|"
    r"eco.friendly farming products canada|white bio.active pack|impact driver|unbranded skincare|"
    r"panchagavya diya|gomaya atari gama|charoli.*almond|pulses.*noana|"
    r"sustainable wood sourcing|apricot chutney|banana fibre paper|dehydrated powder|"
    r"interior design ideas|name tags|badges in|fio papier|crochelicidade|"
    r"artificial plant|wheat stalks|broken heart images|dark red solid color|"
    r"dill pickle|life sciences|cold chain|milling products|green millet flour|"
    r"ai generated textile|free photo|facts?\\.net|3d model|"
    r"product category|category page|how to|tutorial|blog post|eco-friendly cow dung products|"
    r"sustainable sacred handcrafted|global lifestyle collection|international home collection|"
    r"designer export series|green brand portfolio|products collection",
    re.I
)
def source_qa_reason(item, manual_source_reject_sources=None, terminal_qa_hold_ids=None):
    title=str(item.get("source_title",""))
    page=str(item.get("source_page_url",""))
    pid=str(item.get("product_id",""))
    if pid in (terminal_qa_hold_ids or set()):
        return "TERMINAL_PRODUCT_QA_HOLD"
    source_text=title+" "+page
    if re.search(r"pixabay\.com/images/search|free (?:stock )?images?|stock photos?|stock images?|image search|search results|image gallery|combo pack|pack of [0-9]+|bundle pack|gift set|retail pack|packaging|biomedical.*waste|waste treatment plant|esg policy|agrierp\.com/company/esg",source_text,re.I):
        return "SOURCE_QA_NON_PRODUCT_OR_PACKAGING_PAGE"
    if re.search(r"\b(?:patanjali|cowpathy|hetha|sdf india|sdfindia|macwins|relishinc|modernist pantry|happy soils|vedalex|coracao|daraz|khuvi organics|hunters products|agrierp)\b|hetha\.in|sdfindia\.co\.in",source_text,re.I):
        return "SOURCE_QA_BRANDED_RETAIL_SOURCE"
    # Reject only the exact previously audited source for this SKU; different sources remain eligible.
    def _source_key(value):
        parsed=urlparse(str(value or ""))
        return (parsed.netloc.lower()+parsed.path.rstrip("/")).strip()
    def _title_key(value):
        return re.sub(r"\s+"," ",str(value or "").strip().casefold()).rstrip(" .…")
    for rejected in (manual_source_reject_sources or {}).get(pid,[]):
        old_url=_source_key(rejected.get("source_page_url",""))
        old_title=_title_key(rejected.get("source_title",""))
        if old_url and _source_key(page)==old_url:
            return "MANUAL_SOURCE_URL_ALREADY_REJECTED"
        if old_title and _title_key(title)==old_title:
            return "MANUAL_SOURCE_TITLE_ALREADY_REJECTED"
    # Source-level exclusions discovered during Wave 5-12 audits; pinned by code preflight.
    if SOURCE_QA_REJECT.search(title):
        return "SOURCE_TITLE_NON_PRODUCT_OR_UNRELATED"
    exact_bad={

      "MP-0053":"orange juice/squash matched a generic PNG image",
      "MP-0058":"mahua soap matched an unrelated SVG icon",
      "MP-0066":"branded Colombina ginger candy",
      "MP-0073":"mustard oil cake matched a marketing article",
      "MP-0107":"green millet flour is not graded green peas",
      "MP-0109":"cold-chain article is not frozen peas",
      "MP-0135":"branded Deep Spices coriander powder",
      "MP-0142":"branded Madhura aonla pickle",
      "MP-0159":"recipe web-story is not dessert base",
      "MP-0165":"branded Hayashi onion powder",
      "MP-0171":"branded Engineered Garments waistcoat",
      "MP-0180":"branded Sugar Bear ginger candy",
      "MP-0244":"generic interior design inspiration is not Ujjain batik linen",
      "MP-0249":"generic metal name tags are not Bharewa craft",
      "MP-0250":"yarn/thread is not papier-mache decor",
      "MP-0253":"goat metal craft is not a justified Khajuraho craft match",
      "MP-0254":"bamboo-form lamp does not establish bamboo material",
      "OPP-0001":"decorative wheat stalks are not whole wheat grain",
      "OPP-0038":"rice flour mixture is not water-chestnut flour",
      "OPP-0039":"generic milling category is not thalipeeth mix",
      "OPP-0041":"broken-heart imagery is not broken wheat",
      "OPP-0043":"plain red background is not chilli",
      "OPP-0060":"dill pickle bucket is not requested Indian pickle/chutney",
      "OPP-0077":"generic dried leaves are not the specified leaves",
      "OPP-0078":"skimmed milk powder is not fresh milk",
      "OPP-0110":"generic AI textile image is not laundry bar",
      "CRAFT-0003":"DPLA ebonyte serving tray is not Gond-painted serving tray",
      "CRAFT-0004":"Almeida Junior painting is unrelated to Pithora/Bhil folk art",
      "CRAFT-0033":"German chromed brass postmodern figurine is not Dokra craft",
      "CRAFT-0056":"generic pottery tutorial is not a Sanchi stupa miniature",
      "CRAFT-0088":"Florida press release/article is not Jhabua lacquerware product",
      "FRD-001":"Britannica homework article is not a product-only wheat image source",
      "KBR-01-013":"dairy-product list article is not buttermilk product image",
      "KBR-01-035":"frozen yogurt is not drinking yogurt",
      "KBR-01-044":"transparent PNG asset is not an authentic cheese-slice product photo",
      "KBR-01-055":"generic dairy manufacturer category page does not identify dairy whitener SKU",
      "KBR-01-072":"Shreeji-branded Rasmalai source is not brand-free",
      "KBR-01-076":"Amul-branded Rabri source is not brand-free",
      "KBR-01-080":"Pakistan Atlas editorial page is not a product-only Phirni source",
      "KBR-01-088":"Skating Buffalo milk article is unrelated to milk cake",
      "KBR-01-095":"dairy-free foods page does not match dairy dessert",
      "KBR-01-097":"cheesecake inspiration article is not cheesecake filling product",
      "KBR-01-107":"Lactaid pills are unrelated to dairy beverage base",
      "KBR-02-023":"guggal dhoop product source does not establish dhoop powder form",
      "OPP-0044":"industrial anti-moisture powder is not coriander",
      "OPP-0047":"mustard flower is not mustard seed",
      "OPP-0049":"NARS cosmetic setting powder is not ginger powder",
      "OPP-0058":"detergent powder is not jaggery",
      "OPP-0079":"curd powder is not fresh curd",
      "OPP-0093":"gobar kande fuel cakes are not gobar pots",
      "OPP-0101":"dried cow-dung manure powder is not bio-slurry",
      "OPP-0123":"generic metal bell is not Dhokra bell-metal craft",
      "KBR-02-077":"editorial story about cow-dung paper is not a product-only handmade-paper source",
      "KBR-02-100":"generic Cowmade home page does not identify an eco multipurpose block SKU",
      "KBR-03-010":"Panchgavya pain-relief product is not a general Panchgavya solution",
      "KBR-02-055":"cow-dung manure source does not establish microbial compost form",
      "KBR-04-073":"plastic farm-animal replicas are unrelated to smart farm input",
      "KBR-04-014":"commercial cooking range is not a community cooking-gas service",
      "KBR-03-042":"Gomutra Ark is unrelated to herbal hair-oil base",
      "KBR-04-082":"climate-smart agriculture editorial article is not a bio-input product",
      "KBR-04-019":"wooden spork is unrelated to rural energy pack",
      "KBR-04-084":"certification service page is not a physical green-certification product",
      "KBR-04-085":"embodied-carbon editorial article is not a carbon-credit agri kit",
      "KBR-04-093":"generic Canadian farming category page does not identify a climate-resilient farming pack",
      "KBR-04-096":"Phyts skincare bio-active pack is unrelated to nature-positive bio kit",
      "KBR-06-012":"incense cones are not an incense holder",
      "KBR-05-020":"panchagavya dhoop sticks are not a premium farm pack",
      "KBR-05-046":"branded finished Oxygen Panchagavya Dhoop is not an unbranded dhoop base",
      "KBR-04-099":"skincare combo is unrelated to a global organic combo SKU",
      "KBR-04-100":"3D impact-driver model is unrelated to bio-slurry mega impact kit",
      "KBR-05-072":"Panchagavya diya is not an eco-restoration pack",
      "KBR-06-100":"Gomaya Atari Gama fodder/food listing is not an ultimate master collection",
      "LOCAL-0043":"raw Chironji nuts are not Chironji barfi",
      "LOCAL-0045":"generic pulses category is not Nimadi dal-bati",
      "MP-0070":"wood-sourcing editorial article is not an actual wood off-cut craft product",
      "MP-0256":"Jamdani fabric source does not establish Sarangpur handloom identity",
      "LOCAL-0077":"apricot chutney is not Nimadi sesame chutney",
      "MP-0076":"banana-fibre paper is not the requested banana-fibre craft product",
      "OPP-0048":"generic dehydrated powder page does not identify garlic powder"
    }
    source_text=(title+" "+page).lower().replace("_"," ").replace("-"," ")
    source_specific_bad={
      "CRAFT-0057":(("working in miniature","contemporary architectural practice"),"Khajuraho miniature SKU matched an editorial article, not a specific Khajuraho model."),
      "KBR-04-004":(("skyscrapercity.com",),"Biogas heat-energy SKU matched a general forum thread without exact product evidence."),
      "KBR-04-005":(("commercial compressed biogas plant","biogas plant"),"Compressed biogas SKU matched a plant/equipment listing, not the compressed biogas product."),
      "KBR-04-006":(("linkedin.com/pulse","revolutionizing the transport sector"),"Bio-CNG SKU matched an editorial article, not an exact product photograph."),
      "FRD-056":(("leek powder","leek powder suppliers"),"Detergent powder SKU matched leek powder, a different commodity.")
    }
    if pid in source_specific_bad:
        terms,reason=source_specific_bad[pid]
        if any(term in source_text for term in terms):
            return reason

    source_specific_bad={
      "FRD-063":(("green gram","moong"),"Peanut SKU matched a Green Gram/Moong source page."),
      "KBR-01-047":(("lets talk liquid whey","let’s talk liquid whey"),"Liquid-whey SKU matched the audited editorial page, not a product listing."),
      "KBR-02-114":(("briquetting machine",),"Biomass-block SKU matched a briquetting-machine source page."),
      "KBR-04-008":(("bio ethanol",),"Bio-CNG SKU matched a bio-ethanol plant source page."),
      "KBR-04-078":(("esg advantage in agriculture","esg advantage"),"ESG agriculture pack SKU matched an editorial article."),
      "KBR-04-091":(("packaging trends",),"Sustainable agriculture pack SKU matched a packaging-trends article."),
      "KBR-04-063":(("biological treatments",),"Waste-treatment bio solution SKU matched a generic biological-treatment category page."),
      "OPP-0012":(("paddy rice",),"Poha SKU matched raw paddy rice, not flattened rice."),
      "OPP-0085":(("rasgulla gift pack","gift pack"),"Chhena/rasgulla-base SKU matched a ready-made gift pack."),
      "OPP-0029":(("moong dal",),"Moong-badi SKU matched loose moong dal."),
      "KBR-06-097":(("cow dung cake mega pack",),"Village-industry mega pack SKU matched a cow-dung-cake-only pack."),
      "MP-0029":(("mustard oil",),"Morena mustard SKU matched mustard oil, not mustard seed.")
    }
    if pid=="MP-0176" and "kodo millet flour" in source_text and "kutki" not in source_text:
        return "Kodo-kutki flour SKU matched single-ingredient kodo millet flour."
    if pid in source_specific_bad:
        terms,reason=source_specific_bad[pid]
        if any(term in source_text for term in terms):
            return reason
    return exact_bad.get(pid)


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
status_path=Path("gramsetu/status.json")
status_snapshot=json.loads(status_path.read_text(encoding="utf-8")) if status_path.exists() else {}
manual_source_reject_sources=status_snapshot.get("manual_source_reject_sources",{})
terminal_qa_hold_ids={str(x) for x in status_snapshot.get("qa_rejected_product_ids",[])}
for folder in sorted(artifact_root.glob("gramsetu-v7-*-shard-*")):
    report_path=folder/"results.json"
    if not report_path.exists():
        continue
    data=json.loads(report_path.read_text(encoding="utf-8"))
    reports.append(data)
    for item in data.get("published",[]):
        sku=item.get("product_id")
        source_reason=source_qa_reason(item,manual_source_reject_sources,terminal_qa_hold_ids)
        if source_reason:
            pending.append({"product_id":sku,"result":"REJECTED_SOURCE_QA","reason":source_reason})
            continue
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
        item["human_approval_required"]=True
        item["production_eligible"]=False
        candidates.append(item)
    pending.extend(data.get("pending",[]))
cards=[]
for x in candidates:
    # Do not publish candidate thumbnails while visual-brand, product-form,
    # rights and human review are still pending.
    x["review_asset_path"]=x.get("image_path","")
    x["public_image_url"]=None
    x["public_gallery_image"]=False
    # The root `published` array is a historical name for retained candidates.
    # Never let its name imply that the image binary is public or consumer-ready.
    x["published"]=False
    x["metadata_record_published"]=True
    x["publication_status"]="METADATA_ONLY_REVIEW_RECORD"
    x["review_asset_storage"]="SHORT_LIVED_GITHUB_ACTIONS_ARTIFACT"
    x["consumer_catalogue_embedded"]=False
    cards.append('<article class="candidate-metadata-only" data-product-id="'+html.escape(str(x.get("product_id","")))+'"><div><b>'+html.escape(str(x.get("product_id","")))+'</b><p>'+html.escape(x.get("product_name",""))+'</p><small>WEBP_READY · FULL-RESOLUTION VISUAL REVIEW REQUIRED · IMAGE THUMBNAIL SUPPRESSED</small><p>Brand: PENDING · Product form: PENDING · Rights: UNKNOWN · Human approval: PENDING</p><p><a href="'+html.escape(x.get("source_page_url",""),quote=True)+'" target="_blank" rel="noopener">Source evidence</a></p></div></article>')
requested_reported=sum(int(x.get("requested_skus",0)) for x in reports)
candidate_ids={str(x.get("product_id")) for x in candidates}
pending_ids={str(x.get("product_id")) for x in pending if x.get("product_id") is not None}
reported_ids=candidate_ids | pending_ids
missing_ids=expected_ids - reported_ids
unexpected_ids=reported_ids - expected_ids
overlap_ids=candidate_ids & pending_ids
# Match the V7 dispatcher: dynamic matrix width is min(20, requested SKU count).
# Empty shards are not launched for small immutable canaries.
expected_shards=min(20,len(expected_ids))
if expected_shards < 1:
    raise SystemExit("SOURCE_MANIFEST_HAS_NO_WORKER_SHARDS")
failed_shards=max(0,expected_shards-len(reports))
# A failed worker must not erase the successful shards. Missing SKU IDs are
# explicitly recorded as retryable WORKER_SHARD_FAILED rows and never counted
# as candidates. Publish partial output only when the manifest accounting is
# otherwise exact and no candidate/pending overlap or unexpected SKU exists.
if not reports or len(reports)>expected_shards or requested_reported>len(expected_ids) or unexpected_ids or overlap_ids or requested_reported+len(missing_ids)!=len(expected_ids):
    raise SystemExit(json.dumps({"AGGREGATE_RECONCILIATION_FAILED":True,"reports":len(reports),"expected_shards":expected_shards,"requested_reported":requested_reported,"expected_skus":len(expected_ids),"missing":sorted(missing_ids)[:30],"unexpected":sorted(unexpected_ids)[:30],"candidate_pending_overlap":sorted(overlap_ids)[:30]}))
for sku in sorted(missing_ids):
    pending.append({"product_id":sku,"result":"WORKER_SHARD_FAILED","reason":"SHARD_REPORT_MISSING_AFTER_WORKER_FAILURE","retryable":True})
requested=len(expected_ids)
summary={"batch":"GRAMSETU-TARGETED-IMAGE-FACTORY-V7","run_id":run_id,"shards_completed":len(reports),"expected_shards":expected_shards,"shards_failed":failed_shards,"missing_shard_skus":len(missing_ids),"requested_skus":requested,"reported_requested_skus":requested_reported,"raw_candidate_images":sum(len(x.get("published",[])) for x in reports),"candidate_images":len(candidates),"source_qa_rejected":sum(1 for x in pending if x.get("result")=="REJECTED_SOURCE_QA"),"worker_shard_failed":sum(1 for x in pending if x.get("result")=="WORKER_SHARD_FAILED"),"no_clean_match":sum(1 for x in pending if x.get("result") not in ("REJECTED_SOURCE_QA","WORKER_SHARD_FAILED")),"pending_or_skipped":len(pending),"human_approval_required":True,"production_eligible":0,"candidate_only":True,
         "gallery_mode":"METADATA_ONLY_REVIEW_GALLERY","public_gallery_images":0,
         "public_candidate_binaries":0,"consumer_catalogue_embeds":0,
         "published_collection_semantics":"Retained candidate metadata records only; no public image binary and no consumer-catalogue embed.",
         "reports":reports,"published":candidates,"pending":pending}
page='<!doctype html><html lang="hi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GramSetu V3 Candidate Gallery</title><style>body{font-family:system-ui;margin:0;background:#f3f6f5;color:#19333b}header{background:#153747;color:white;padding:22px}main{max-width:1200px;margin:auto;padding:18px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px}article{background:white;border:1px solid #dce5e3;border-radius:12px;overflow:hidden}img{width:100%;height:210px;object-fit:contain;background:white}article div{padding:12px}small{color:#8a4d17}</style><header><h1>GramSetu · Targeted Image Factory V7</h1><p>Run '+run_id+' · '+str(len(reports))+' shard reports · '+str(requested)+' SKU requested</p><b>'+str(summary["raw_candidate_images"])+' raw candidates · '+str(len(candidates))+' retained · '+str(summary["source_qa_rejected"])+' source-QA rejected · '+str(len(pending))+' pending/skipped</b><p>Preview-only candidates; human approval, product-form/brand verification and rights clearance are required before production use.</p></header><main><div class="grid">'+''.join(cards)+'</div></main></html>'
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
    # Candidate binaries are retained in short-lived workflow evidence, not public Pages.
    # No public image URL exists until full-resolution visual approval.
    image_url=""
    key=(pid,f"V7-REVIEW-ARTIFACT:{run_id}:{pid}")
    if key in known:
        continue
    known.add(key)
    added.append({
        "product_id":pid,"product_name":x.get("product_name",""),
        "category":x.get("category_group","other"),"image_url":"",
        "review_asset_path":x.get("image_path",""),"public_gallery_image":False,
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
# A V7 gallery candidate is not a main-catalogue HTML embed, pixel-brand pass,
# rights clearance, or human approval. Count only files actually published here.
for field in ["new_webp_files","review_webp_files"]:
    status[field]=int(status.get(field,0))+len(added)
# Keep embed counters tied to the independently reconciled media-assets ledger.
# Never inflate HTML counters when only a standalone review gallery was created.
# Manual source rejects remain retryable until an explicit post-publication QA pass clears them.
partial=failed_shards>0
workflow_checkpoint="SUCCESS_PARTIAL" if partial else "SUCCESS"
aggregate_checkpoint="SUCCESS_WITH_MISSING_SHARDS" if partial else "SUCCESS"
status["latest_v7_run"]={
    "run_id":run_id,"requested_skus":requested,
    "raw_candidate_images":summary["raw_candidate_images"],
    "candidate_images":len(candidates),"usable_candidate_images_after_source_qa":len(candidates),
    "source_qa_rejected":summary["source_qa_rejected"],
    "source_qa_rejected_after_audit":summary["source_qa_rejected"],
    "worker_shard_failed":summary["worker_shard_failed"],
    "missing_shard_skus":len(missing_ids),
    "no_clean_match":summary["no_clean_match"],
    "pending_or_skipped":len(pending),"dashboard_candidates_added":len(added),
    "production_eligible":0,"status":"CANDIDATE_ONLY_REVIEW_REQUIRED",
    "workflow_status":workflow_checkpoint,"aggregate_status":aggregate_checkpoint,
    "gallery_published":True,"gallery_mode":"METADATA_ONLY_REVIEW_GALLERY",
    "public_gallery_images":0,"public_candidate_binaries":0,"consumer_catalogue_embeds":0,
    "shards_completed":len(reports),"shards_total":expected_shards,"shards_failed":failed_shards,
    "source_qa_gate":"SOURCE_QA_REJECT-v2",
    "product_form_gate_version":"SKU-FORM-GATES-v7","search_strategy_version":source_manifest.get("search_strategy_version",source_manifest.get("strategy_version","V7-LEGACY")),"strategy_version":source_manifest.get("strategy_version","V7-LEGACY"),"product_form_rules_count_at_sync":len(json.loads(Path("gramsetu/parallel-image-factory-v3/V24-PRODUCT-FORM-RULES.json").read_text(encoding="utf-8")).get("rules",[])),"pages_deployment":"PENDING"
}
active=status.get("active_v7_wave",{})
active.update({
    "run_id":run_id,"manifest_path":os.environ.get("GRAMSETU_SOURCE_MANIFEST",""),
    "requested_skus":requested,"status":"COMPLETED_PARTIAL" if partial else "COMPLETED",
    "shards_completed":len(reports),"shards_total":expected_shards,"shards_failed":failed_shards,
    "missing_shard_skus":len(missing_ids),
    "candidate_images":len(candidates),"pending_or_skipped":len(pending),
    "shards_total":expected_shards,"shards_failed":failed_shards,
    "aggregate_status":aggregate_checkpoint,"gallery_published":True,
    "strategy_version":source_manifest.get("strategy_version","V7-LEGACY"),
    "search_strategy_version":source_manifest.get("search_strategy_version",source_manifest.get("strategy_version","V7-LEGACY")),
    "product_form_gate_version":"SKU-FORM-GATES-v7"
})
status["active_v7_wave"]=active
status_path.write_text(json.dumps(status,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
print(json.dumps({k:summary[k] for k in ["run_id","shards_completed","requested_skus","candidate_images","pending_or_skipped","production_eligible"]}|{"dashboard_candidates_added":len(added)}))
