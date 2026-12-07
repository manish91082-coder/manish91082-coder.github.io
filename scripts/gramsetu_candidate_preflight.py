import hashlib,io,json,zipfile
from pathlib import Path
import requests
from PIL import Image,ImageOps,ImageDraw
M=Path("gramsetu/BULK-CANDIDATE-PREFLIGHT-MANIFEST.json")
O=Path("bulk-candidate-preflight"); O.mkdir(exist_ok=True)
IMG=O/"images"; IMG.mkdir(exist_ok=True)
rows=[]; tiles=[]; seen=set()
s=requests.Session(); s.headers.update({"User-Agent":"Mozilla/5.0 (compatible; GramSetuCandidatePreflight/1.0)"})
for x in json.loads(M.read_text(encoding="utf-8"))["items"]:
 sku=x["product_id"]; u=x["image_url"]
 try:
  r=s.get(u,headers={"Referer":x["source_page_url"]},timeout=(20,90)); r.raise_for_status()
  raw=r.content
  if not raw or len(raw)>20*1024*1024: raise ValueError("payload size invalid")
  sha=hashlib.sha256(raw).hexdigest()
  if sha in seen: raise ValueError("duplicate binary")
  seen.add(sha)
  im=Image.open(io.BytesIO(raw)); im.load()
  im=ImageOps.exif_transpose(im).convert("RGB")
  if im.width<300 or im.height<300: raise ValueError(f"low resolution {im.size}")
  w,h=im.size; target=IMG/f"{sku}.jpg"; im.thumbnail((1200,1200),Image.Resampling.LANCZOS); im.save(target,"JPEG",quality=92)
  tile=im.copy(); tile.thumbnail((360,280)); canvas=Image.new("RGB",(400,340),"white"); canvas.paste(tile,((400-tile.width)//2,5)); d=ImageDraw.Draw(canvas); d.text((8,295),sku,fill="black"); d.text((8,315),x["product_name"][:55],fill="black"); tiles.append(canvas)
  rows.append({**x,"preflight":"DOWNLOADED_AWAITING_FULL_RESOLUTION_PIXEL_QA","source_sha256":sha,"bytes":len(raw),"width":w,"height":h,"local_preview":str(target)})
 except Exception as e: rows.append({**x,"preflight":"FAILED","error":str(e)[:300]})
if tiles:
 cols=3; sheet=Image.new("RGB",(cols*400,((len(tiles)+cols-1)//cols)*340),(235,240,242))
 for i,t in enumerate(tiles): sheet.paste(t,((i%cols)*400,(i//cols)*340))
 sheet.save(O/"contact-sheet.jpg",quality=92)
(O/"report.json").write_text(json.dumps({"requested":len(rows),"downloaded":sum(r["preflight"].startswith("DOWNLOADED") for r in rows),"rows":rows},ensure_ascii=False,indent=2),encoding="utf-8")
with zipfile.ZipFile("GRAMSETU-CANDIDATE-PREFLIGHT.zip","w",zipfile.ZIP_DEFLATED) as z:
 for f in O.rglob("*"):
  if f.is_file(): z.write(f,f.relative_to(O))
print(json.dumps({"requested":len(rows),"downloaded":sum(r["preflight"].startswith("DOWNLOADED") for r in rows),"failed":sum(r["preflight"]=="FAILED" for r in rows)}))
