import hashlib, html, io, json, time
from pathlib import Path
from urllib.parse import urlparse
import requests
from PIL import Image, ImageOps

REQ=Path("gramsetu/BULK-PREVIEW-PUBLISH-MANIFEST.json")
OUT=Path("gramsetu/bulk-review-images")
OUT.mkdir(parents=True,exist_ok=True)
manifest=json.loads(REQ.read_text(encoding="utf-8"))
items=manifest.get("items",[])
if not 1 <= len(items) <= 25: raise SystemExit("Publish chunk must contain 1..25 items")
seen_ids=set(); seen_urls=set(); seen_hashes=set(); cards=[]; report=[]
session=requests.Session()
session.headers.update({"User-Agent":"Mozilla/5.0 (compatible; GramSetuPreviewPublisher/1.0)","Accept":"image/avif,image/webp,image/apng,image/*,*/*;q=0.8"})
for item in items:
    sku=item["product_id"]
    if sku in seen_ids: raise ValueError(f"Duplicate SKU in manifest: {sku}")
    seen_ids.add(sku)
    for gate in ("visual_qa_status","product_match_status","brand_free_status","distinctness_status"):
        if item.get(gate)!="PASS": raise ValueError(f"{sku}: {gate} must be PASS before preview publish")
    image_url=item["image_url"]; source_url=item["source_page_url"]
    if urlparse(image_url).scheme!="https" or urlparse(source_url).scheme!="https": raise ValueError(f"{sku}: HTTPS required")
    if image_url in seen_urls: raise ValueError(f"Duplicate source URL in chunk: {image_url}")
    seen_urls.add(image_url)
    last=None
    for attempt in range(4):
        try:
            r=session.get(image_url,headers={"Referer":source_url},timeout=(20,90)); r.raise_for_status()
            raw=r.content
            if not raw or len(raw)>20*1024*1024: raise ValueError(f"{sku}: invalid payload bytes={len(raw)}")
            src_sha=hashlib.sha256(raw).hexdigest()
            if src_sha in seen_hashes: raise ValueError(f"{sku}: duplicate binary in chunk")
            im=Image.open(io.BytesIO(raw)); im.load()
            if im.width<300 or im.height<300: raise ValueError(f"{sku}: image too small {im.size}")
            im=ImageOps.exif_transpose(im).convert("RGB"); width,height=im.size
            im.thumbnail((1800,1800),Image.Resampling.LANCZOS)
            buf=io.BytesIO(); im.save(buf,"WEBP",quality=90,method=6); webp=buf.getvalue()
            webp_sha=hashlib.sha256(webp).hexdigest()
            if webp_sha in seen_hashes: raise ValueError(f"{sku}: duplicate WebP binary in chunk")
            seen_hashes.add(src_sha); seen_hashes.add(webp_sha)
            target=OUT/f"{sku}.webp"; target.write_bytes(webp)
            last=None; break
        except requests.exceptions.RequestException as e:
            last=e
            if attempt<3: time.sleep(2**attempt)
    if last: raise last
    cards.append(f'<article><img loading="lazy" src="bulk-review-images/{html.escape(sku)}.webp" alt="{html.escape(item["product_name"])}"><section><b>{html.escape(sku)}</b><p>{html.escape(item["product_name"])}</p><small>{width}×{height}px · WebP · {len(webp):,} bytes</small><p><a href="{html.escape(source_url,quote=True)}" target="_blank" rel="noopener">Source evidence</a></p></section></article>')
    report.append({"product_id":sku,"product_name":item["product_name"],"image_path":str(target),"source_page_url":source_url,"source_image_url":image_url,"source_sha256":src_sha,"webp_sha256":webp_sha,"byte_size":len(webp),"width":width,"height":height,"visual_qa_status":"PASS","product_match_status":"PASS","brand_free_status":"PASS","distinctness_status":"PASS","rights_status":"PENDING_REVIEW","preview_only":True,"production_embedded":False})
idx=Path("gramsetu/bulk-review-index.json")
old=json.loads(idx.read_text(encoding="utf-8")) if idx.exists() else {"preview_only":True,"items":[]}
old_ids={x["product_id"] for x in old["items"]}
for x in report:
    if x["product_id"] in old_ids: raise ValueError("SKU already exists in bulk review index: "+x["product_id"])
old["items"].extend(report); old["updated_at"]="2026-12-07"; idx.write_text(json.dumps(old,ensure_ascii=False,indent=2),encoding="utf-8")
page=Path("gramsetu/bulk-review-gallery.html")
existing=page.read_text(encoding="utf-8") if page.exists() else '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GramSetu Bulk Image Preview</title><style>body{font-family:system-ui;margin:0;background:#f3f6f8;color:#17212b}header{background:#102a43;color:white;padding:22px}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px;padding:18px}article{background:white;border:1px solid #d9e2ec;border-radius:12px;overflow:hidden}img{width:100%;height:230px;object-fit:contain;background:white}section{padding:12px}small{color:#52606d}a{color:#176b87}</style></head><body><header><h1>GramSetu · Bulk Image Preview</h1><p>SKU-specific images. Preview-only. Rights review pending. Not production approved.</p></header><main>__CARDS__</main></body></html>'
existing=existing.replace("</main>", "".join(cards)+"</main>") if "</main>" in existing else existing.replace("</body>", "<main>"+"".join(cards)+"</main></body>")
page.write_text(existing,encoding="utf-8")
print(json.dumps({"published_preview_images":len(report),"gallery_total_images":len(old["items"]),"rights_pending":len(report),"production_embedded":0}))
