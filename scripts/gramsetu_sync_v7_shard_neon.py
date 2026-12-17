import json, os, sys
from pathlib import Path
import psycopg

run_id=os.environ["GRAMSETU_RUN_ID"]
shard=os.environ["GRAMSETU_SHARD"]
repo=os.environ.get("GITHUB_REPOSITORY","manish91082-coder/manish91082-coder.github.io")
owner=repo.split("/")[0]
base=Path("gramsetu/parallel-image-factory-v3/runs")/run_id/"shards"/f"shard-{shard}"
results_path=base/"results.json"
manifest_path=Path(os.environ["GRAMSETU_MANIFEST"])
if not results_path.exists():
    raise SystemExit(f"SHARD_RESULTS_NOT_FOUND: {results_path}")
results=json.loads(results_path.read_text(encoding="utf-8"))
manifest=json.loads(manifest_path.read_text(encoding="utf-8"))
published=results.get("published",[])
pending=results.get("pending",[])
batch_id=f"GRAMSETU-V7-RUN-{run_id}-SHARD-{shard}"
rows=[]
for x in published:
    source_image=x.get("source_image_url")
    if not source_image:
        continue
    rows.append((
        str(x["product_id"]),x.get("product_name",""),x.get("category_group","other"),
        source_image,x.get("source_page_url",""),x.get("source_title",""),
        "PENDING","PENDING","UNKNOWN","REMOTE_CANDIDATE",
        f'{x.get("width",0)}x{x.get("height",0)}',x.get("webp_sha256",""),
        None,batch_id
    ))
visual=[]
for x in published:
    source_image=x.get("source_image_url")
    if not source_image: continue
    visual.append({
        "product_id":str(x["product_id"]),
        "product_name":x.get("product_name",""),
        "category":x.get("category_group","other"),
        "image_url":source_image,
        "source_page_url":x.get("source_page_url",""),
        "source_image_url":source_image,
        "source_title":x.get("source_title",""),
        "asset_status":"REMOTE_CANDIDATE",
        "brand_status":"PENDING",
        "product_form_status":"PENDING",
        "rights_status":"UNKNOWN",
        "batch_id":batch_id,
        "review_status":"UNVERIFIED_CANDIDATE_ONLY"
    })
with psycopg.connect(os.environ["NEON_DATABASE_URL"]) as conn:
    with conn.cursor() as cur:
        for row in rows:
            cur.execute("""
                INSERT INTO public.gramsetu_image_candidates
                (product_id,product_name,category,image_url,source_page_url,source_title,
                 visual_brand_status,product_form_status,rights_status,asset_status,
                 image_dimensions,binary_sha256,public_object_key,batch_id)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                ON CONFLICT (product_id,image_url) DO UPDATE SET
                  product_name=EXCLUDED.product_name, source_page_url=EXCLUDED.source_page_url,
                  source_title=EXCLUDED.source_title, image_dimensions=EXCLUDED.image_dimensions,
                  binary_sha256=EXCLUDED.binary_sha256,
                  asset_status=EXCLUDED.asset_status,
                  visual_brand_status=EXCLUDED.visual_brand_status,
                  product_form_status=EXCLUDED.product_form_status,
                  rights_status=EXCLUDED.rights_status,
                  public_object_key=EXCLUDED.public_object_key, updated_at=now()
            """,row)
        cur.execute("""
            INSERT INTO public.gramsetu_media_batches
            (batch_id,source_release,expected_skus,candidates_found,binaries_uploaded,
             approved_assets,embedded_assets,status,notes)
            VALUES (%s,%s,%s,%s,0,0,0,'IN_REVIEW',%s)
            ON CONFLICT (batch_id) DO UPDATE SET
              candidates_found=EXCLUDED.candidates_found,
              notes=EXCLUDED.notes,status='IN_REVIEW',updated_at=now()
        """,(batch_id,f"GitHub Actions V7 run {run_id} shard {shard}",
             len(manifest.get("items",[])),len(rows),
             f"Incremental shard sync: {len(rows)} remote candidate previews, {len(pending)} pending/no-clean-match. All brand/form pending, rights unknown; not production approved."))
        cur.execute("""
            UPDATE public.gramsetu_public_dashboard_snapshot s
            SET payload = jsonb_set(
                s.payload,
                '{visual_candidates}',
                COALESCE((
                    SELECT jsonb_agg(v)
                    FROM (
                        SELECT DISTINCT ON (COALESCE(e.v->>'product_id','') || '|' || COALESCE(e.v->>'image_url','')) e.v AS v
                        FROM jsonb_array_elements(
                            COALESCE(s.payload->'visual_candidates','[]'::jsonb) || %s::jsonb
                        ) AS e(v)
                        ORDER BY COALESCE(e.v->>'product_id','') || '|' || COALESCE(e.v->>'image_url','')
                    ) q
                ), '[]'::jsonb),
                true
            ) || jsonb_build_object(
                'last_incremental_v7_shard',jsonb_build_object(
                    'run_id',%s::text,'shard',%s::text,'batch_id',%s::text,
                    'requested_skus',%s,'candidate_images',%s,'pending_or_skipped',%s,
                    'synced_at',now(),'production_eligible',0
                )
            ),
            updated_at=now()
            WHERE snapshot_key='current'
        """,(json.dumps(visual,ensure_ascii=False),run_id,shard,batch_id,
             len(manifest.get("items",[])),len(rows),len(pending)))
print(json.dumps({"run_id":run_id,"shard":shard,"candidate_rows_upserted":len(rows),
                  "pending":len(pending),"production_eligible":0}))
