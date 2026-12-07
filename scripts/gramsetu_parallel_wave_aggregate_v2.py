import json, shutil, html
from pathlib import Path
root=Path('gramsetu/parallel-image-factory-v2'); root.mkdir(parents=True,exist_ok=True)
reports=[]; candidates=[]; pending=[]; seen=set(); images=root/'images'; images.mkdir(exist_ok=True)
for p in sorted((root/'shard-results').glob('shard-*/results.json')):
 r=json.loads(p.read_text(encoding='utf-8')); reports.append(r)
 for x in r.get('published',[]):
  sku=x.get('product_id')
  if not sku or sku in seen: continue
  seen.add(sku); src=Path(x.get('image_path',''))
  if src.exists():
   dst=images/(sku+'.webp'); shutil.copy2(src,dst); x['image_path']=str(dst); x['public_image_url']='./images/'+dst.name; candidates.append(x)
 for x in r.get('pending',[]): pending.append(x)
cards=[]
for x in candidates: cards.append('<article><img loading="lazy" src="'+html.escape(x['public_image_url'])+'"><b>'+html.escape(x['product_id'])+'</b><p>'+html.escape(x['product_name'])+'</p><small>OCR-screened candidate; visual review required</small></article>')
total=sum(r.get('requested_skus',0) for r in reports)
page='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GramSetu Factory V2</title><style>body{font-family:system-ui;margin:0;background:#f4f7f6;color:#17343c}header{padding:22px;background:#153747;color:white}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:14px;padding:18px}article{background:white;padding:10px;border-radius:10px}img{width:100%;height:180px;object-fit:contain}small{color:#8a4d17}</style><header><h1>GramSetu Image Factory V2</h1><p>Requested '+str(total)+' · Candidates '+str(len(candidates))+' · Pending '+str(len(pending))+' · Human approved 0</p></header><main class="grid">'+''.join(cards)+'</main></html>'
(root/'index.html').write_text(page,encoding='utf-8')
summary={'batch':'FACTORY-V2-BULK-WAVE-001','shards_completed':len(reports),'requested_skus':total,'candidate_images':len(candidates),'pending_or_skipped':len(pending),'human_approved':0,'production_eligible':0,'reports':reports,'published':candidates,'pending':pending}
(root/'results.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({k:summary[k] for k in ['shards_completed','requested_skus','candidate_images','pending_or_skipped','human_approved','production_eligible']}))
