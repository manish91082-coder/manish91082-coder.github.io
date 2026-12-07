import json, shutil, hashlib
from pathlib import Path
ROOT=Path("gramsetu"); BASE=ROOT/"parallel-image-factory-002"; SHARDS=BASE/"shards"; OUT=BASE/"images"; OUT.mkdir(parents=True,exist_ok=True)
reports=[]
for p in sorted(SHARDS.glob("gramsetu-image-shard-*/results.json")):
    reports.append(json.loads(p.read_text(encoding="utf-8")))
merged=[]; pending=[]; seen=set()
for data in reports:
    for item in data.get("published",[]):
        src=Path(item["image_path"])
        if not src.exists(): pending.append({"product_id":item.get("product_id"),"result":"ARTIFACT_IMAGE_MISSING"}); continue
        sha=hashlib.sha256(src.read_bytes()).hexdigest()
        if sha in seen: pending.append({"product_id":item.get("product_id"),"result":"DUPLICATE_BINARY_GLOBAL"}); continue
        seen.add(sha); target=OUT/(item["product_id"]+".webp"); shutil.copy2(src,target)
        item["image_path"]=str(target); item["public_image_url"]="./images/"+target.name; merged.append(item)
    pending.extend(data.get("pending",[]))
requested=sum(int(x.get("requested_skus",0)) for x in reports)
cards=[]
for x in merged:
    name=x["product_name"].replace("&","&amp;").replace("<","&lt;").replace(">","&gt;")
    cards.append('<article><img loading="lazy" src="'+x["public_image_url"]+'" alt="'+name+'"><div><b>'+x["product_id"]+'</b><p>'+name+'</p><small>'+str(x["width"])+'×'+str(x["height"])+' px · OCR screen clear</small><p><a href="'+x["source_page_url"]+'" target="_blank" rel="noopener">Source</a></p></div></article>')
page='<!doctype html><html lang="hi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GramSetu Wave 002</title><style>body{font-family:system-ui;margin:0;background:#f3f6f5;color:#19333b}header{background:#153747;color:white;padding:24px}main{max-width:1200px;margin:auto;padding:20px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px}article{background:white;border:1px solid #dce5e3;border-radius:12px;overflow:hidden}img{width:100%;height:210px;object-fit:contain;background:white}article div{padding:12px}</style><header><h1>GramSetu · FAST-IMAGE-WAVE-002</h1><p>'+str(requested)+' disjoint pending SKUs · '+str(len(merged))+' accepted · '+str(len(pending))+' pending/skip</p></header><main><div class="grid">'+''.join(cards)+'</div></main></html>'
(BASE/"index.html").write_text(page,encoding="utf-8")
(BASE/"results.json").write_text(json.dumps({"batch":"FAST-IMAGE-WAVE-002","requested_skus":requested,"images_published":len(merged),"skus_without_clean_match":len(pending),"published":merged,"pending":pending},ensure_ascii=False,indent=2),encoding="utf-8")
print(json.dumps({"batch":"FAST-IMAGE-WAVE-002","requested":requested,"published":len(merged),"pending":len(pending)}))
