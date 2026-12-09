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
        # Reconcile the canonical candidate and media ledgers after every V7 sync.
        cur.execute("""
            SELECT COUNT(*),COUNT(DISTINCT product_id),
                   COUNT(DISTINCT product_id) FILTER (WHERE asset_status='HTML_EMBEDDED'),
                   COUNT(DISTINCT product_id) FILTER (WHERE asset_status='WEBP_READY'),
                   COUNT(DISTINCT product_id) FILTER (WHERE asset_status='REJECTED' OR product_form_status='REJECT' OR visual_brand_status='REJECT')
            FROM public.gramsetu_image_candidates
        """)
        cand_rows,cand_skus,cand_embedded,cand_webp,cand_rejected=cur.fetchone()
        cur.execute("""
            SELECT asset_status,COUNT(*),COUNT(DISTINCT product_id)
            FROM public.gramsetu_image_candidates GROUP BY asset_status
        """)
        status_rows={}; status_unique_skus={}
        for asset_status,row_count,sku_count in cur.fetchall():
            status_rows[str(asset_status)]=row_count
            status_unique_skus[str(asset_status)]=sku_count
        cur.execute("""
            SELECT COUNT(*) FILTER (WHERE binary_sha256 IS NOT NULL),
                   COUNT(DISTINCT binary_sha256) FILTER (WHERE binary_sha256 IS NOT NULL),
                   COUNT(*) FILTER (WHERE asset_status='HTML_EMBEDDED' AND binary_sha256 IS NOT NULL)
            FROM public.gramsetu_image_candidates
        """)
        webp_hashed_rows,webp_unique_hashes,html_embedded_hashed_rows=cur.fetchone()
        cur.execute("""
            SELECT COUNT(*) FILTER (WHERE sha256_verified=true),
                   COUNT(DISTINCT product_id) FILTER (WHERE sha256_verified=true),
                   COUNT(*) FILTER (WHERE preview_only=true),
                   COUNT(DISTINCT product_id) FILTER (WHERE preview_only=true)
            FROM public.gramsetu_media_assets
        """)
        media_sha256_rows,media_sha256_skus,media_preview_rows,media_preview_skus=cur.fetchone()
        cur.execute("""
            SELECT COUNT(*),COUNT(DISTINCT product_id),
                   COUNT(*) FILTER (WHERE html_embedded=true),
                   COUNT(DISTINCT product_id) FILTER (WHERE html_embedded=true),
                   COUNT(DISTINCT product_id) FILTER (WHERE html_embedded=true AND product_match_status='PASS' AND brand_review_status='PASS'),
                   COUNT(DISTINCT product_id) FILTER (WHERE html_embedded=true AND rights_status='PENDING_REVIEW'),
                   COUNT(DISTINCT product_id) FILTER (WHERE html_embedded=true AND rights_status='PERMISSION_CONFIRMED')
            FROM public.gramsetu_media_assets
        """)
        media_rows,media_skus,media_embedded_rows,media_embedded_skus,media_pass,media_rights_pending,media_rights_cleared=cur.fetchone()
        cur.execute("""
            SELECT DISTINCT ON (product_id)
              product_id,product_name,category,image_url,source_page_url,source_title,
              asset_status,visual_brand_status,product_form_status,rights_status,batch_id,public_object_key
            FROM public.gramsetu_image_candidates
            WHERE image_url IS NOT NULL
            ORDER BY product_id,
              CASE asset_status WHEN 'HTML_EMBEDDED' THEN 5 WHEN 'WEBP_READY' THEN 4
                WHEN 'BINARY_DOWNLOADED' THEN 3 WHEN 'REMOTE_CANDIDATE' THEN 2
                WHEN 'PENDING' THEN 1 ELSE 0 END DESC,
              CASE product_form_status WHEN 'PASS' THEN 2 WHEN 'PENDING' THEN 1 ELSE 0 END DESC,
              CASE visual_brand_status WHEN 'PASS' THEN 2 WHEN 'PENDING' THEN 1 ELSE 0 END DESC,
              updated_at DESC
        """)
        visual_candidates=[]
        for row in cur.fetchall():
            (pid,pname,category,image_url,source_page_url,source_title,asset_status,
             brand_status,form_status,rights_status,batch_id,object_key)=row
            visual_candidates.append({
                "product_id":pid,"product_name":pname,"category":category,
                "image_url":image_url,"source_page_url":source_page_url,"source_title":source_title,
                "asset_status":asset_status,"visual_brand_status":brand_status,
                "brand_status":brand_status,"product_form_status":form_status,
                "rights_status":rights_status,"batch_id":batch_id,"public_object_key":object_key
            })
        rejected_ids=set(str(x) for x in status.get("qa_rejected_product_ids",[]))
        visible_count=sum(
            1 for x in visual_candidates
            if str(x.get("product_id","")) not in rejected_ids
            and str(x.get("asset_status","")).upper()!="REJECTED"
            and str(x.get("brand_status","")).upper()!="REJECT"
            and str(x.get("product_form_status","")).upper()!="REJECT"
        )
        status["visual_candidates"]=visual_candidates
        status["candidate_ledger"]={
            "rows":cand_rows,"unique_skus":cand_skus,
            "html_embedded_unique_skus":cand_embedded,
            "webp_ready_unique_skus":cand_webp,"rejected_unique_skus":cand_rejected,
            "status_rows":status_rows,"status_unique_skus":status_unique_skus,
            "webp_hashed_rows":webp_hashed_rows,"webp_unique_hashes":webp_unique_hashes,
            "html_embedded_hashed_rows":html_embedded_hashed_rows
        }
        status["media_assets_ledger"]={
            "rows":media_rows,"unique_skus":media_skus,
            "html_embedded_rows":media_embedded_rows,
            "html_embedded_unique_skus":media_embedded_skus,
            "product_brand_pass_unique_skus":media_pass,
            "rights_pending_unique_skus":media_rights_pending,
            "rights_cleared_unique_skus":media_rights_cleared,
            "sha256_verified_rows":media_sha256_rows,
            "sha256_verified_unique_skus":media_sha256_skus,
            "preview_only_rows":media_preview_rows,
            "preview_only_unique_skus":media_preview_skus,
            "production_bucket_objects":0
        }
        audit=status.get("dashboard_reconciliation",{})
        audit["image_candidate_ledger"]=status["candidate_ledger"]
        audit["media_assets_ledger"]=status["media_assets_ledger"]
        audit["public_snapshot"]={
            **audit.get("public_snapshot",{}),
            "records":len(visual_candidates),"unique_skus":len(visual_candidates),
            "asset_status_rows":status_rows,"asset_status_unique_skus":status_unique_skus,
            "note":"Live unique-SKU candidate snapshot; preview-only, not production approval."
        }
        status["dashboard_reconciliation"]=audit
        status["main_html_image_unique_skus"]=media_embedded_skus
        status["preview_html_embedded_unique_skus"]=media_embedded_skus
        status["preview_candidate_visible_unique_skus"]=visible_count
        status["production_embedded_images"]=0
        status["html_embedded_new"]=0
        status["production_eligible"]=0
        status["rights_status"]="UNKNOWN"

        # Incremental shard sync can contain binaries rejected by the final cross-shard deduper.
        # Mark these explicitly so Neon never advertises them as live candidates.
        duplicate_ids=[
            str(x.get("product_id")) for x in results.get("pending",[])
            if x.get("product_id") and x.get("result")=="DUPLICATE_BINARY"
        ]
        source_rejected_ids=[
            str(x.get("product_id")) for x in results.get("pending",[])
            if x.get("product_id") and x.get("result") in ("REJECTED_SOURCE_QA","SOURCE_QA_REJECTED")
        ]
        if duplicate_ids:
            cur.execute("""
                UPDATE public.gramsetu_image_candidates
                SET asset_status='REJECTED',product_form_status='PENDING',
                    visual_brand_status='PENDING',rights_status='UNKNOWN',
                    edit_notes='Rejected by final cross-shard SHA256 deduplication; not eligible for gallery publication.',
                    updated_at=now()
                WHERE batch_id LIKE %s AND product_id = ANY(%s)
            """,(f"GRAMSETU-V7-RUN-{run_id}-SHARD-%",duplicate_ids))
        if source_rejected_ids:
            cur.execute("""
                UPDATE public.gramsetu_image_candidates
                SET asset_status='REJECTED',product_form_status='REJECT',
                    visual_brand_status='PENDING',rights_status='UNKNOWN',
                    edit_notes='Rejected by final SOURCE_QA_REJECT-v1 before gallery publication.',
                    updated_at=now()
                WHERE batch_id LIKE %s AND product_id = ANY(%s)
            """,(f"GRAMSETU-V7-RUN-{run_id}-SHARD-%",source_rejected_ids))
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
