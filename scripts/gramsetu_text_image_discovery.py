import hashlib, io, json, re, time, zipfile
from pathlib import Path
from urllib.parse import urljoin, urlparse
import requests
from bs4 import BeautifulSoup
from PIL import Image, ImageDraw, ImageOps
from ddgs import DDGS

ROOT=Path("gramsetu")
manifest_path=ROOT/"BATCH62-strict-discovery-request.json"
manifest=json.loads(manifest_path.read_text(encoding="utf-8"))
batch=manifest["batch"]
slug=batch.lower().replace("_","-")
out=Path(f"gramsetu/{slug}-output")
imgdir=out/"webp"
imgdir.mkdir(parents=True,exist_ok=True)
report_path=ROOT/f"{batch}-results.json"
zip_path=Path(f"{batch}-discovery.zip")
session=requests.Session()
session.headers.update({"User-Agent":"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/124 Safari/537.36","Accept":"text/html,application/xhtml+xml,image/avif,image/webp,image/*,*/*;q=0.8"})
STOP=set("the and for from with of in at to by made actual product photo image india no company logo a an on set kit based natural organic premium online buy best price handmade".split())
COLLECTION=re.compile(r"/(collections?|categories|category|search|tag|tags|market|shop)(/|$)",re.I)
BLOCKED=re.compile(r"getty|alamy|istock|shutterstock|pinterest|stock photo|infographic|wallpaper|banner|logo|icon|avatar|sprite|badge|payment",re.I)
def norm(s):
    s=s.lower()
    return re.sub(r"[^a-z0-9]+"," ",s)
def tokens(s):
    return {x for x in norm(s).split() if len(x)>2 and x not in STOP}
def english_name(s):
    m=re.search(r"\(([^)]+)\)",s or "")
    return m.group(1).strip() if m else s
def jsonld_nodes(x):
    if isinstance(x,dict):
        yield x
        for v in x.values(): yield from jsonld_nodes(v)
    elif isinstance(x,list):
        for v in x: yield from jsonld_nodes(v)
def page_data(url, expected):
    r=session.get(url,timeout=(12,25)); r.raise_for_status()
    soup=BeautifulSoup(r.text,"html.parser")
    title=soup.title.get_text(" ",strip=True) if soup.title else ""
    canonical=soup.find("link",rel="canonical")
    canonical_url=urljoin(url,canonical.get("href")) if canonical and canonical.get("href") else url
    if COLLECTION.search(urlparse(canonical_url).path): return None
    body=soup.get_text(" ",strip=True)[:18000]
    nodes=[]
    for tag in soup.find_all("script",type="application/ld+json"):
        try: nodes.extend(list(jsonld_nodes(json.loads(tag.string or tag.get_text()))))
        except Exception: pass
    products=[]
    for n in nodes:
        typ=n.get("@type",[])
        if isinstance(typ,str): typ=[typ]
        if any(str(t).lower()=="product" for t in typ): products.append(n)
    product_match=False
    for prod in products:
        pname=str(prod.get("name",""))
        if len(expected & tokens(pname)) >= max(1,min(2,len(expected))):
            product_match=True
            break
    # Product detail schema is required; collection/category pages never qualify.
    if not product_match: return None
    images=[]
    for prod in products:
        im=prod.get("image",[])
        if isinstance(im,str): images.append(urljoin(canonical_url,im))
        elif isinstance(im,dict) and im.get("url"): images.append(urljoin(canonical_url,im["url"]))
        elif isinstance(im,list):
            for x in im:
                if isinstance(x,str): images.append(urljoin(canonical_url,x))
                elif isinstance(x,dict) and x.get("url"): images.append(urljoin(canonical_url,x["url"]))
    for meta in soup.find_all("meta"):
        key=(meta.get("property") or meta.get("name") or "").lower()
        if key in ("og:image","twitter:image") and meta.get("content"): images.append(urljoin(canonical_url,meta["content"]))
    unique=[]
    for u in images:
        if u.startswith("http") and not BLOCKED.search(urlparse(u).path) and u not in unique: unique.append(u)
    return {"title":title,"canonical":canonical_url,"product_name":pname if products else title,"images":unique[:12]}
rows=[]; tiles=[]; global_hashes=set()
with DDGS() as ddgs:
  for ix,item in enumerate(manifest["items"],1):
    name=english_name(item["product_name"]); expected=tokens(name)
    prefix={"panchagavya":"panchagavya cow based","biogas":"bio fertilizer organic manure","crafts":"Madhya Pradesh handmade artisan","textiles":"Indian handloom","gobar":"cow dung handmade","gomutra":"gomutra based"}.get(item.get("category_group"),"India village made")
    queries=[f'"{name}" product India',f'{prefix} "{name}" product',f'"{name}" manufacturer product page India']
    row={"product_id":item["product_id"],"product_name":item["product_name"],"queries":queries,"pages":[],"candidates":[]}
    seen_pages=set()
    for query in queries:
      try: results=list(ddgs.text(query,max_results=10))
      except Exception as e:
        row.setdefault("search_errors",[]).append(str(e)[:180]); continue
      for res in results:
        url=res.get("href") or res.get("url")
        if not url or url in seen_pages: continue
        seen_pages.add(url)
        if COLLECTION.search(urlparse(url).path): 
          row["pages"].append({"url":url,"rejected":"COLLECTION_OR_CATEGORY_URL"}); continue
        if BLOCKED.search((res.get("title","")+" "+url)): continue
        try: page=page_data(url,expected)
        except Exception as e:
          row["pages"].append({"url":url,"rejected":"PAGE_FETCH_OR_SCHEMA_FAILURE","error":str(e)[:150]}); continue
        if not page:
          row["pages"].append({"url":url,"rejected":"NO_EXACT_PRODUCT_SCHEMA"}); continue
        accepted=0
        for image_url in page["images"]:
          if len(row["candidates"])>=int(manifest.get("max_candidates_per_sku",3)): break
          try:
            ir=session.get(image_url,headers={"Referer":page["canonical"]},timeout=(12,30)); ir.raise_for_status()
            raw=ir.content
            if not raw or len(raw)>12*1024*1024: continue
            sha=hashlib.sha256(raw).hexdigest()
            if sha in global_hashes: continue
            im=Image.open(io.BytesIO(raw)); im.load()
            if im.width<300 or im.height<300: continue
            im=ImageOps.exif_transpose(im).convert("RGB")
            w,h=im.size; im.thumbnail((1800,1800),Image.Resampling.LANCZOS)
            rank=len(row["candidates"])+1
            f=imgdir/f'{item["product_id"]}__{rank}.webp'
            im.save(f,"WEBP",quality=90,method=6)
            webp=f.read_bytes()
            global_hashes.add(sha)
            candidate={"rank":rank,"image_url":image_url,"source_page_url":page["canonical"],"source_title":page["title"],"source_sha256":sha,"webp_sha256":hashlib.sha256(webp).hexdigest(),"width":w,"height":h,"webp_path":str(f),"download_status":"DOWNLOADED_UNREVIEWED","product_schema_match":True}
            row["candidates"].append(candidate); accepted+=1
            thumb=im.copy(); thumb.thumbnail((250,190))
            tile=Image.new("RGB",(280,245),"white"); tile.paste(thumb,((280-thumb.width)//2,4))
            d=ImageDraw.Draw(tile); d.text((6,202),f'{item["product_id"]} #{rank}',fill="black"); d.text((6,220),page["title"][:35],fill="black"); tiles.append(tile)
          except Exception: continue
        row["pages"].append({"url":page["canonical"],"title":page["title"],"product_schema_match":True,"images_found":len(page["images"]),"candidates_downloaded":accepted})
        if len(row["candidates"])>=int(manifest.get("max_candidates_per_sku",3)): break
      if len(row["candidates"])>=int(manifest.get("max_candidates_per_sku",3)): break
      time.sleep(0.2)
    rows.append(row)
    print(f'{ix}/{len(manifest["items"])} {item["product_id"]}: {len(row["candidates"])} exact product-page images')
summary={"batch":batch,"skus_requested":len(rows),"candidate_images_downloaded":sum(len(x["candidates"]) for x in rows),"skus_with_candidates":sum(bool(x["candidates"]) for x in rows),"policy":{"product_schema_required":True,"collection_pages_rejected":True,"minimum_dimensions_px":300,"source_binary_dedup":True,"no_auto_publish":True},"rows":rows}
report_path.write_text(json.dumps(summary,ensure_ascii=False,indent=2),encoding="utf-8")
if tiles:
    cols=3; sheet=Image.new("RGB",(cols*280,((len(tiles)+cols-1)//cols)*245),(238,242,242))
    for i,t in enumerate(tiles): sheet.paste(t,((i%cols)*280,(i//cols)*245))
    sheet.save(out/"contact-sheet.jpg",quality=92)
with zipfile.ZipFile(zip_path,"w",zipfile.ZIP_DEFLATED) as z:
    for f in out.rglob("*"):
        if f.is_file(): z.write(f,f.relative_to(out))
print(json.dumps({k:summary[k] for k in ("batch","skus_requested","candidate_images_downloaded","skus_with_candidates")}))
