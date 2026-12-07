import hashlib, io, json, re, time, zipfile
from pathlib import Path
from urllib.parse import urljoin
import requests
from bs4 import BeautifulSoup
from PIL import Image, ImageDraw, ImageOps
from ddgs import DDGS

MANIFEST=Path("gramsetu/BATCH60-text-discovery-request.json")
OUT=Path("batch60-text-discovery")
IMG=OUT/"webp"
IMG.mkdir(parents=True,exist_ok=True)
session=requests.Session()
session.headers.update({"User-Agent":"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/124 Safari/537.36","Accept":"text/html,application/xhtml+xml,image/avif,image/webp,image/*,*/*;q=0.8"})
stop=set("the and for from with of in at to by made actual product photo image india no company logo a an on set kit based natural organic premium online buy best price".split())
def norm(t):
    t=t.lower()
    if len(t)>5 and t.endswith("ies"): return t[:-3]+"y"
    if len(t)>5 and t.endswith("es"): return t[:-2]
    if len(t)>4 and t.endswith("s"): return t[:-1]
    return t
def tokens(s):
    return set(norm(x) for x in re.findall(r"[a-z]{3,}",(s or "").lower()) if x not in stop)
def english_name(s):
    m=re.search(r"\(([^)]+)\)",s or "")
    return m.group(1).strip() if m else (s or "")
def query_variants(item):
    name=english_name(item["product_name"]); cat=item.get("category_group","")
    prefix={"gobar":"cow dung","gomutra":"gomutra cow urine","panchagavya":"panchagavya","biogas":"bio slurry manure","crafts":"handmade artisan Madhya Pradesh","textiles":"handloom Madhya Pradesh","spices":"Indian spice","produce":"Madhya Pradesh processed food","grains":"millet grain India"}.get(cat,"India village product")
    return [f"{name} India product",f"{prefix} {name} India",f"{name} manufacturer India"]
def flatten_jsonld(obj):
    if isinstance(obj,dict):
        yield obj
        for v in obj.values(): yield from flatten_jsonld(v)
    elif isinstance(obj,list):
        for v in obj: yield from flatten_jsonld(v)
def get_images(page_url, expected_tokens):
    r=session.get(page_url,timeout=(15,35)); r.raise_for_status()
    soup=BeautifulSoup(r.text,"html.parser")
    title=soup.title.get_text(" ",strip=True) if soup.title else ""
    text=soup.get_text(" ",strip=True)[:16000]
    page_tokens=tokens(title+" "+text)
    relevance=len(expected_tokens & page_tokens)
    images=[]
    for tag in soup.find_all("meta"):
        prop=(tag.get("property") or tag.get("name") or "").lower()
        if prop in ("og:image","twitter:image") and tag.get("content"):
            images.append(urljoin(page_url,tag["content"]))
    for tag in soup.find_all("script",type="application/ld+json"):
        try:
            data=json.loads(tag.string or tag.get_text())
            for obj in flatten_jsonld(data):
                im=obj.get("image")
                if isinstance(im,str): images.append(urljoin(page_url,im))
                elif isinstance(im,list): images.extend(urljoin(page_url,x) for x in im if isinstance(x,str))
                elif isinstance(im,dict) and im.get("url"): images.append(urljoin(page_url,im["url"]))
        except Exception: pass
    for tag in soup.find_all("img"):
        alt=(tag.get("alt") or "")
        src=tag.get("data-src") or tag.get("data-original") or tag.get("src")
        if not src: continue
        if expected_tokens and not (expected_tokens & tokens(alt+" "+src)):
            continue
        images.append(urljoin(page_url,src))
    out=[]
    for u in images:
        if not u.startswith("http"): continue
        low=u.lower()
        if any(x in low for x in ("logo","icon","avatar","sprite","banner","payment","badge")): continue
        if u not in out: out.append(u)
    return title,text,relevance,out
manifest=json.loads(MANIFEST.read_text(encoding="utf-8"))
rows=[]; tiles=[]
with DDGS() as ddgs:
  for idx,item in enumerate(manifest["items"],1):
    name=english_name(item["product_name"]); expected=tokens(name)
    queries=query_variants(item); row={"product_id":item["product_id"],"product_name":item["product_name"],"queries":queries,"pages":[],"search_results":[],"candidates":[]}
    allres=[]; seen=set()
    for query in queries:
      try:
        for res in ddgs.text(query,max_results=8):
          url=res.get("href") or res.get("url")
          if not url or url in seen: continue
          seen.add(url); allres.append((query,res))
      except Exception as e:
        row.setdefault("search_errors",[]).append(str(e)[:180])
      time.sleep(0.2)
    ranked=[]
    for query,res in allres:
      title=res.get("title",""); body=res.get("body",""); url=res.get("href") or res.get("url")
      haystack=title+" "+body+" "+url
      overlap=len(expected & tokens(haystack))
      phrase=name.lower().strip()
      title_text=(title+" "+url).lower()
      row["search_results"].append({"query":query,"title":title,"url":url,"snippet":body[:280],"overlap":overlap})
      # Strict semantic gate: reject unrelated search-engine leakage before page fetch.
      blocked=r"getty|alamy|istock|shutterstock|pinterest|stock photo|powerpoint|pptx|infographic|celebrity|actor|film|movie|sunglasses|sports medicine|fetus|medical case|checkpoint charlie|snorkel|tourism|weather report"
      if re.search(blocked,title+" "+url,re.I): continue
      min_overlap=1 if len(expected)<=2 else max(2,(len(expected)+1)//2)
      exact_phrase=phrase and phrase in title_text
      if overlap<min_overlap and not exact_phrase: continue
      ranked.append((overlap,res))
    ranked.sort(key=lambda x:x[0],reverse=True)
    for overlap,res in ranked[:6]:
      page=res.get("href") or res.get("url")
      try:
        ptitle,ptext,prel,imgs=get_images(page,expected)
        page_haystack=(ptitle+" "+ptext[:12000]).lower()
        exact_page=bool(phrase and phrase in page_haystack)
        page_overlap=len(expected & tokens(page_haystack))
        required=1 if len(expected)<=2 else max(2,(len(expected)+1)//2)
        if not exact_page and page_overlap<required:
          row["pages"].append({"url":page,"title":ptitle or res.get("title"),"search_title":res.get("title"),"search_overlap":overlap,"page_relevance":prel,"images_found":0,"rejected":"STRICT_PRODUCT_TEXT_RELEVANCE"})
          continue
        row["pages"].append({"url":page,"title":ptitle or res.get("title"),"search_title":res.get("title"),"search_overlap":overlap,"page_relevance":prel,"images_found":len(imgs)})
        if prel<1: continue
        for imurl in imgs:
          if len(row["candidates"])>=int(manifest.get("max_candidates_per_sku",3)): break
          try:
            ir=session.get(imurl,headers={"Referer":page},timeout=(15,40)); ir.raise_for_status()
            raw=ir.content
            if not raw or len(raw)>15*1024*1024: continue
            im=Image.open(io.BytesIO(raw)); im.load()
            if im.width<220 or im.height<220: continue
            srcsha=hashlib.sha256(raw).hexdigest()
            im=ImageOps.exif_transpose(im).convert("RGB")
            w,h=im.size; im.thumbnail((1800,1800),Image.Resampling.LANCZOS)
            n=len(row["candidates"])+1
            path=IMG/f'{item["product_id"]}__{n}.webp'
            im.save(path,"WEBP",quality=88,method=6)
            webp=path.read_bytes()
            row["candidates"].append({"rank":n,"image_url":imurl,"source_page_url":page,"source_title":ptitle or res.get("title"),"page_relevance":prel,"source_sha256":srcsha,"webp_sha256":hashlib.sha256(webp).hexdigest(),"width":w,"height":h,"webp_bytes":len(webp),"webp_path":str(path),"download_status":"DOWNLOADED_UNREVIEWED"})
            thumb=im.copy(); thumb.thumbnail((250,200))
            tile=Image.new("RGB",(280,255),"white"); tile.paste(thumb,((280-thumb.width)//2,5))
            d=ImageDraw.Draw(tile); d.text((6,210),f'{item["product_id"]} #{n}',fill="black"); d.text((6,228),(ptitle or "")[:36],fill="black"); tiles.append(tile)
          except Exception: continue
      except Exception as e:
        row["pages"].append({"url":page,"search_title":res.get("title"),"error":str(e)[:200]})
      if len(row["candidates"])>=int(manifest.get("max_candidates_per_sku",3)): break
    rows.append(row)
    print(f'{idx}/{len(manifest["items"])} {item["product_id"]}: {len(row["candidates"])} images; {len(row["pages"])} pages; {len(row["search_results"])} search results')
    time.sleep(0.3)
summary={"batch":manifest.get("batch"),"skus_requested":len(rows),"candidate_images_downloaded":sum(len(x["candidates"]) for x in rows),"skus_with_candidates":sum(bool(x["candidates"]) for x in rows),"rows":rows}
(OUT/"report.json").write_text(json.dumps(summary,ensure_ascii=False,indent=2),encoding="utf-8")
Path("gramsetu/BATCH60-text-discovery-results.json").write_text(json.dumps(summary,ensure_ascii=False,indent=2),encoding="utf-8")
if tiles:
  cols=3; h=((len(tiles)+cols-1)//cols)*255
  sheet=Image.new("RGB",(cols*280,h),(238,242,242))
  for i,t in enumerate(tiles): sheet.paste(t,((i%cols)*280,(i//cols)*255))
  sheet.save(OUT/"contact-sheet.jpg",quality=90)
with zipfile.ZipFile("BATCH60-text-discovery.zip","w",zipfile.ZIP_DEFLATED) as z:
  for p in OUT.rglob("*"):
    if p.is_file(): z.write(p,p.relative_to(OUT))
print(json.dumps({k:summary[k] for k in ("skus_requested","candidate_images_downloaded","skus_with_candidates")}))
