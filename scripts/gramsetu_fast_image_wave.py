import hashlib, io, json, re, time, html, concurrent.futures, threading, os
from pathlib import Path
from urllib.parse import urlparse, quote
import requests
from PIL import Image, ImageOps, ImageDraw
import pytesseract
from ddgs import DDGS

ROOT=Path("gramsetu")
REQ=Path(os.environ.get("GRAMSETU_MANIFEST", str(ROOT/"FAST-IMAGE-WAVE-001.json")) )
OUT=ROOT/os.environ.get("GRAMSETU_OUTPUT_DIR", "fast-image-wave-001")
IMG=OUT/"images"
IMG.mkdir(parents=True,exist_ok=True)
manifest=json.loads(REQ.read_text(encoding="utf-8"))
BATCH=manifest.get("batch","FAST-IMAGE-WAVE-001")
OUT.mkdir(parents=True,exist_ok=True)
STOP=set("the and for from with of in at to by made actual product photo image india no company logo a an on set kit based natural organic premium online buy best price handmade plain unbranded isolated studio".split())
BAD=re.compile(r"watermark|logo|banner|sprite|icon|avatar|infographic|collage|poster|label|packaging|package|brand|mockup|portrait|hairstyle|hair[- ]?color|anatomy|diagram|illustration|clipart|stock[- ]?image|vector|wallpaper",re.I)
# V4 quality gate: reject stock libraries and general marketplaces/vendor directories
# as image evidence. Keep this configurable via GRAMSETU_SOURCE_DENYLIST.
DEFAULT_DENYLIST={"dreamstime.com","freepik.com","vecteezy.com","pikbest.com","istockphoto.com","rawpixel.com","tradeindia.com","indiamart.com","amazon.in","amazon.com","flipkart.com","rs-online.com","printish.com","homedepot.com","exportersindia.com","made-in-china.com","alibaba.com","etsy.com"}
DENYLIST={x.strip().lower() for x in os.environ.get("GRAMSETU_SOURCE_DENYLIST",",".join(sorted(DEFAULT_DENYLIST))).split(",") if x.strip()}
def source_blocked(page_url,image_url):
    for value in (page_url or "", image_url or ""):
        host=(urlparse(value).hostname or "").lower()
        if any(host==d or host.endswith("."+d) for d in DENYLIST):
            return True
    return False
def material_evidence_required(item):
    raw=(item.get("product_name","")+" "+item.get("category_group","")).lower()
    return any(k in raw for k in ("गोमय","गोबर","gobar","gomay","panchagavya","पंचगव्य","gomutra","गोमूत्र"))
def has_material_evidence(item,title,page_url,image_url):
    if not material_evidence_required(item): return True
    evidence=norm(" ".join([title or "",page_url or "",image_url or ""]))
    terms={"gomay","gobar","cow dung","cow-dung","panchagavya","panchgavya","gomutra","cow urine","cow-urine"}
    return any(norm(t) in evidence for t in terms)
def norm(s): return re.sub(r"[^a-z0-9]+"," ",(s or "").lower())
def toks(s): return {x for x in norm(s).split() if len(x)>2 and x not in STOP}
def ocr_text(im):
    # Upscale small text and inspect all regions; any legible commercial text is a skip.
    probe=im.copy()
    probe.thumbnail((1800,1800))
    if probe.width<900:
        scale=min(3,900/max(1,probe.width))
        probe=probe.resize((int(probe.width*scale),int(probe.height*scale)))
    text=pytesseract.image_to_string(probe,config="--oem 3 --psm 11",timeout=8)
    words=re.findall(r"[A-Za-z]{3,}|[0-9]{3,}",text)
    return [w for w in words if w.lower() not in {"the","and","for","with","from","this","that"}]
def search_item(item):
    name=item["product_name"]
    english=re.search(r"\(([^)]+)\)",name)
    query_name=english.group(1) if english else name
    expected=toks(query_name)
    queries=[f'"{query_name}" unbranded product photo isolated white background',f'{query_name} plain product image no label no logo',f'{query_name} {item.get("category_group","")} exact product close-up no logo']
    results=[]; seen=set()
    for q in queries:
        try:
            with DDGS(timeout=8) as ddgs:
                found=list(ddgs.images(q,max_results=8))
        except Exception as e:
            # Bound provider latency so one stalled image-search request cannot freeze the full 100-SKU wave.
            continue
        for x in found:
            image_url=x.get("image") or x.get("thumbnail")
            page_url=x.get("url") or x.get("source")
            title=x.get("title") or ""
            if not image_url or image_url in seen: continue
            seen.add(image_url)
            if source_blocked(page_url,image_url): continue
            if BAD.search(title+" "+image_url): continue
            if not has_material_evidence(item,title,page_url,image_url): continue
            title_tokens=toks(title+" "+urlparse(image_url).path.replace("-"," "))
            overlap=len(expected & title_tokens)
            # Require strong lexical agreement and an explicit product-form token.
            # A generic face/desk/liquid/soil photo must not pass merely by sharing
            # one broad noun with a SKU such as face wash, hair tonic or soil conditioner.
            min_overlap=2 if len(expected)>1 else 1
            if overlap<min_overlap: continue
            form_groups = [
                {"spray","deodorant","deo"}, {"soap","handwash","wash"},
                {"shampoo"}, {"tonic"}, {"oil"}, {"cream","lotion"},
                {"balm"}, {"powder"}, {"flour"}, {"grain","wheat","rice","millet"},
                {"seed","seeds"}, {"granule","granules","pellet","pellets"},
                {"fertilizer","manure","compost"}, {"extract","distillate","ark"},
                {"pulp","puree"}, {"flake","flakes"}, {"slice","slices"},
                {"candle","diya"}, {"holder","stand"}, {"coaster"},
                {"folder"}, {"basket"}, {"textile","fabric","cloth"},
                {"durrie","rug"}, {"gamcha","towel"}
            ]
            sku_forms=[g for g in form_groups if expected & g]
            if sku_forms and not any(title_tokens & g for g in sku_forms): continue
            results.append({"image_url":image_url,"source_page_url":page_url or image_url,"title":title,"query":q,"overlap":overlap})
    return item,results[:6]
def process(payload):
    item, candidates=payload
    sku=item["product_id"]; tried=0
    for cand in candidates:
        tried+=1
        try:
            r=requests.get(cand["image_url"],headers={"User-Agent":"Mozilla/5.0 (compatible; GramSetuImageBot/1.0)"},timeout=(12,30))
            r.raise_for_status()
            raw=r.content
            if not raw or len(raw)>15*1024*1024: continue
            sha=hashlib.sha256(raw).hexdigest()
            im=Image.open(io.BytesIO(raw)); im.load()
            if im.width<400 or im.height<400: continue
            im=ImageOps.exif_transpose(im).convert("RGB")
            words=ocr_text(im)
            if words: continue
            # Only simple product shots: avoid extreme panoramas and tiny thumbnails.
            ratio=im.width/max(1,im.height)
            if ratio>2.2 or ratio<0.42: continue
            im.thumbnail((1600,1600),Image.Resampling.LANCZOS)
            b=io.BytesIO(); im.save(b,"WEBP",quality=88,method=6)
            webp=b.getvalue(); wsha=hashlib.sha256(webp).hexdigest()
            target=IMG/f"{sku}.webp"
            return {"product_id":sku,"product_name":item["product_name"],"category_group":item["category_group"],"image_path":str(target),"image_bytes":webp,"source_page_url":cand["source_page_url"],"source_image_url":cand["image_url"],"source_title":cand["title"],"source_sha256":sha,"webp_sha256":wsha,"width":im.width,"height":im.height,"ocr_text":[],"candidates_checked":tried,"review_status":"UNVERIFIED_CANDIDATE_ONLY","human_approved":False,"production_eligible":False}
        except Exception:
            continue
    return {"product_id":sku,"product_name":item["product_name"],"category_group":item["category_group"],"result":"NO_CLEAN_MATCH","candidates_checked":tried}
items=manifest["items"]
with concurrent.futures.ThreadPoolExecutor(max_workers=int(os.environ.get("GRAMSETU_SEARCH_WORKERS","8"))) as ex:
    search_payload=list(ex.map(search_item,items))
accepted=[]; failures=[]; seen=set()
with concurrent.futures.ThreadPoolExecutor(max_workers=int(os.environ.get("GRAMSETU_DOWNLOAD_WORKERS","12"))) as ex:
    for result in ex.map(process,search_payload):
        if "image_bytes" not in result:
            failures.append(result); continue
        if result["source_sha256"] in seen or result["webp_sha256"] in seen:
            failures.append({"product_id":result["product_id"],"result":"DUPLICATE_BINARY"}); continue
        seen.add(result["source_sha256"]); seen.add(result["webp_sha256"])
        target=Path(result.pop("image_path")); data=result.pop("image_bytes")
        target.write_bytes(data); result["image_path"]=str(target)
        result["public_image_url"]="./"+os.environ.get("GRAMSETU_OUTPUT_DIR", "fast-image-wave-001")+"/images/"+target.name
        result["published"]=True
        accepted.append(result)
# Build directly served HTML gallery with one clean image per successful SKU.
cards=[]
for x in accepted:
    cards.append(f'<article><img loading="lazy" src="{html.escape(x["public_image_url"])}" alt="{html.escape(x["product_name"])}"><div><b>{html.escape(x["product_id"])}</b><p>{html.escape(x["product_name"])}</p><small>{x["width"]}×{x["height"]} px · OCR clear · UNVERIFIED CANDIDATE · visual QA required</small><p><a href="{html.escape(x["source_page_url"],quote=True)}" target="_blank" rel="noopener">Source</a></p></div></article>')
page='<!doctype html><html lang="hi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GramSetu Fast Image Wave 001</title><style>body{font-family:system-ui;margin:0;background:#f3f6f5;color:#19333b}header{background:#153747;color:#fff;padding:24px}main{max-width:1200px;margin:auto;padding:20px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px}article{background:white;border:1px solid #dce5e3;border-radius:12px;overflow:hidden}img{width:100%;height:210px;object-fit:contain;background:#fff}article div{padding:12px}p{margin:6px 0}small{color:#61737a}</style><header><h1>GramSetu · '+BATCH+'</h1><p>100 live pending SKU · OCR-screened candidate images · human visual QA pending</p><b>'+str(len(accepted))+' candidate images · '+str(len(failures))+' pending/skip</b></header><main><div class="grid">'+''.join(cards)+'</div></main></html>'
(OUT/"index.html").write_text(page,encoding="utf-8")
report={"batch":BATCH,"requested_skus":len(items),"candidate_images":len(accepted),"human_approved":0,"production_eligible":0,"skus_without_clean_match":len(failures),"policy":manifest["policy"],"published":accepted,"pending":failures}
(OUT/"results.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
# A compact contact sheet for quick operational verification.
tiles=[]
for x in accepted:
    im=Image.open(x["image_path"]); im.thumbnail((180,150))
    tile=Image.new("RGB",(220,190),"white"); tile.paste(im,((220-im.width)//2,4))
    ImageDraw.Draw(tile).text((5,160),x["product_id"],fill="black"); tiles.append(tile)
if tiles:
    cols=5; sheet=Image.new("RGB",(cols*220,((len(tiles)+cols-1)//cols)*190),(235,240,238))
    for i,t in enumerate(tiles): sheet.paste(t,((i%cols)*220,(i//cols)*190))
    sheet.save(OUT/"contact-sheet.jpg",quality=88)
print(json.dumps({"batch":BATCH,"requested":len(items),"published":len(accepted),"pending":len(failures)}))
