import json, os
from pathlib import Path
import psycopg

run_id=os.environ["GRAMSETU_RUN_ID"]
repo=os.environ.get("GITHUB_REPOSITORY","manish91082-coder/manish91082-coder.github.io")
owner=repo.split("/")[0]
result_path=Path("gramsetu/parallel-image-factory-v3/runs")/run_id/"gallery"/"results.json"
results=json.loads(result_path.read_text(encoding="utf-8"))
status=json.loads(Path("gramsetu/status.json").read_text(encoding="utf-8"))
rows=[]
for x in results.get("published",[]):
    pid=str(x["product_id"])
    rows.append((
        pid,x.get("product_name",""),x.get("category_group","other"),
        f"https://{owner}.github.io/gramsetu/parallel-image-factory-v3/runs/{run_id}/gallery/images/{pid}.webp",
        x.get("source_page_url",""),x.get("source_title",""),
        "PENDING","PENDING","UNKNOWN","WEBP_READY",
        f'{x.get("width",0)}x{x.get("height",0)}',x.get("webp_sha256",""),
        f"gramsetu/parallel-image-factory-v3/runs/{run_id}/gallery/images/{pid}.webp",
        f"GRAMSETU-V7-RUN-{run_id}"
    ))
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
                  binary_sha256=EXCLUDED.binary_sha256, public_object_key=EXCLUDED.public_object_key,
                  updated_at=now()
            """,row)
        cur.execute("""
            INSERT INTO public.gramsetu_media_batches
            (batch_id,source_release,expected_skus,candidates_found,binaries_uploaded,
             approved_assets,embedded_assets,status,notes)
            VALUES (%s,%s,%s,%s,%s,0,%s,'IN_REVIEW',%s)
            ON CONFLICT (batch_id) DO UPDATE SET
              candidates_found=EXCLUDED.candidates_found,
              binaries_uploaded=EXCLUDED.binaries_uploaded,
              embedded_assets=EXCLUDED.embedded_assets,status=EXCLUDED.status,
              notes=EXCLUDED.notes,updated_at=now()
        """,(f"GRAMSETU-V7-RUN-{run_id}",f"GitHub Actions V7 run {run_id}",
             int(results.get("requested_skus",0)),len(rows),len(rows),len(rows),
             f"{len(rows)} candidate-only review images; brand/form pending, rights unknown, production eligible 0."))
        cur.execute("""
            UPDATE public.gramsetu_public_dashboard_snapshot
            SET payload = payload || %s::jsonb, updated_at=now()
            WHERE snapshot_key='current'
        """,(json.dumps(status,ensure_ascii=False),))
print(json.dumps({"run_id":run_id,"candidate_rows_upserted":len(rows),"production_eligible":0}))
