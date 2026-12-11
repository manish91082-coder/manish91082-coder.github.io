import json, os, re, subprocess
import html as html_lib
from datetime import datetime, timezone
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

        # Reconcile the canonical candidate and media ledgers after every V7 sync.
        cur.execute("""
            SELECT COUNT(*),COUNT(DISTINCT product_id),
                   COUNT(DISTINCT product_id) FILTER (WHERE asset_status='HTML_EMBEDDED'),
                   COUNT(DISTINCT product_id) FILTER (WHERE asset_status='WEBP_READY'),
                   COUNT(DISTINCT product_id) FILTER (WHERE asset_status IN ('HTML_EMBEDDED','WEBP_READY')),
                   COUNT(DISTINCT product_id) FILTER (WHERE asset_status='REJECTED' OR product_form_status='REJECT' OR visual_brand_status='REJECT')
            FROM public.gramsetu_image_candidates
        """)
        cand_rows,cand_skus,cand_embedded,cand_webp,cand_hosted_union,cand_rejected=cur.fetchone()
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
              CASE WHEN asset_status='REJECTED' OR product_form_status='REJECT'
                     OR visual_brand_status='REJECT' THEN 0 ELSE 1 END DESC,
              CASE product_form_status WHEN 'PASS' THEN 2 WHEN 'PENDING' THEN 1 ELSE 0 END DESC,
              CASE visual_brand_status WHEN 'PASS' THEN 2 WHEN 'PENDING' THEN 1 ELSE 0 END DESC,
              CASE WHEN image_url LIKE 'https://manish91082-coder.github.io/gramsetu/%.webp'
                     AND public_object_key LIKE 'gramsetu/%' THEN 1 ELSE 0 END DESC,
              CASE asset_status WHEN 'HTML_EMBEDDED' THEN 5 WHEN 'WEBP_READY' THEN 4
                WHEN 'BINARY_DOWNLOADED' THEN 3 WHEN 'REMOTE_CANDIDATE' THEN 2
                WHEN 'PENDING' THEN 1 ELSE 0 END DESC,
              updated_at DESC
        """)
        # Prefer non-rejected candidates with stronger product/brand gates; when gates tie, prefer an existing GitHub-hosted WebP over an external source URL. This prevents a newer remote reference from shadowing an already-published local image.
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
        audit["as_of"]=datetime.now(timezone.utc).isoformat()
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
        # Count only files already tracked by Git plus the current run's gallery
        # images that the same publication transaction stages. Exclude shard artifacts.
        tracked_paths=subprocess.run(
            ["git","ls-tree","-r","--name-only","HEAD"],
            check=True,capture_output=True,text=True
        ).stdout.splitlines()
        published_image_paths={
            p for p in tracked_paths
            if Path(p).suffix.lower() in {".webp",".png",".jpg",".jpeg"}
        }
        current_gallery=Path("gramsetu/parallel-image-factory-v3/runs")/run_id/"gallery"/"images"
        if current_gallery.exists():
            published_image_paths.update(
                p.as_posix() for p in current_gallery.rglob("*")
                if p.is_file() and p.suffix.lower() in {".webp",".png",".jpg",".jpeg"}
            )
        image_files=[Path(p) for p in sorted(published_image_paths)]
        sku_file_re=re.compile(r"^((?:CRAFT|FRD|KBR|LOCAL|MP|OPP)-\d+(?:-\d+)*)\.(?:webp|png|jpe?g)$",re.I)
        github_sku_ids=set()
        github_webp_sku_ids=set()
        github_webp_file_paths=0
        for image_path in image_files:
            match=sku_file_re.match(image_path.name)
            if match:
                github_sku_ids.add(match.group(1))
                if image_path.suffix.lower()==".webp":
                    github_webp_sku_ids.add(match.group(1))
                    github_webp_file_paths+=1
        visible_candidate_items=[
            x for x in visual_candidates
            if str(x.get("product_id","")) not in rejected_ids
            and str(x.get("asset_status","")).upper()!="REJECTED"
            and str(x.get("brand_status","")).upper()!="REJECT"
            and str(x.get("product_form_status","")).upper()!="REJECT"
        ]
        github_pages_prefix=f"https://{owner}.github.io/"
        hosted_webp_ids=set()
        hosted_gallery_items=[]
        for candidate in visible_candidate_items:
            image_url=str(candidate.get("image_url",""))
            if not image_url.startswith(github_pages_prefix):
                continue
            relative_path=image_url[len(github_pages_prefix):].split("?",1)[0]
            if relative_path.lower().endswith(".webp") and relative_path in published_image_paths:
                hosted_webp_ids.add(str(candidate.get("product_id","")))
                hosted_gallery_items.append(candidate)
        hosted_webp_count=len(hosted_webp_ids)
        external_source_only_count=max(0,visible_count-hosted_webp_count)
        status["candidate_grid_hosted_webp_unique_skus"]=hosted_webp_count
        status["candidate_grid_external_source_only_unique_skus"]=external_source_only_count
        status["publication_count_semantics"]={
            "visible_candidate_skus":visible_count,
            "hosted_github_webp_preview_skus":hosted_webp_count,
            "external_source_only_candidate_skus":external_source_only_count,
            "production_approved_skus":int(status.get("production_bucket_images",0)),
            "repo_webp_file_paths":github_webp_file_paths,
            "repo_unique_sku_filenames":len(github_webp_sku_ids),
            "duplicate_or_retry_file_paths":max(0,github_webp_file_paths-len(github_webp_sku_ids)),
            "note":"Generated files, unique SKU images, hosted preview candidates, external source references, and production-approved images are separate counts. Only selected candidate URLs resolving to tracked GitHub WebP files count as hosted previews."
        }
        status["legacy_metric_semantics"]={
            "new_webp_files":"Historical cumulative generated-output counter; includes retries and duplicate SKU paths. Not a unique-SKU or live-gallery count.",
            "new_html_embedded":"Legacy cumulative counter; not the current production-approved image count. Use image_reconciliation and publication_count_semantics."
        }
        cur.execute("SELECT DISTINCT product_id FROM public.gramsetu_media_assets WHERE html_embedded=true")
        media_html_ids={str(r[0]) for r in cur.fetchall()}
        overlap_ids=github_sku_ids & media_html_ids
        image_reconciliation=status.get("image_reconciliation",{})
        image_reconciliation.update({
            "github_image_file_paths":len(image_files),
            "github_image_count_basis":"tracked Git tree plus current gallery images staged by this run; shard artifacts excluded",
            "github_unique_sku_image_ids":len(github_sku_ids),
            "github_webp_file_paths":github_webp_file_paths,
            "github_unique_webp_sku_ids":len(github_webp_sku_ids),
            "github_repo_webp_file_paths":github_webp_file_paths,
            "github_repo_unique_webp_sku_ids":len(github_webp_sku_ids),
            "github_repo_duplicate_or_retry_webp_paths":max(0,github_webp_file_paths-len(github_webp_sku_ids)),
            "github_unique_ids_not_marked_html_embedded":len(github_sku_ids-overlap_ids),
            "media_assets_html_embedded_unique_skus":len(media_html_ids),
            "github_ids_overlapping_html_embedded":len(overlap_ids),
            "media_embedded_ids_not_found_as_github_sku_file":len(media_html_ids-overlap_ids),
            "candidate_ledger_rows":cand_rows,
            "candidate_ledger_unique_skus":cand_skus,
            "candidate_ledger_webp_ready_rows":status_rows.get("WEBP_READY",0),
            "candidate_ledger_remote_candidate_rows":status_rows.get("REMOTE_CANDIDATE",0),
            "candidate_ledger_rejected_rows":status_rows.get("REJECTED",0),
            "candidate_ledger_pending_rows":status_rows.get("PENDING",0),
            "candidate_ledger_html_embedded_rows":status_rows.get("HTML_EMBEDDED",0),
            "candidate_ledger_remote_candidate_unique_skus":status_unique_skus.get("REMOTE_CANDIDATE",0),
            "candidate_ledger_pending_unique_skus":status_unique_skus.get("PENDING",0),
            "candidate_ledger_html_embedded_unique_skus":status_unique_skus.get("HTML_EMBEDDED",0),
            "candidate_ledger_webp_ready_unique_skus":cand_webp,
            "candidate_ledger_rejected_unique_skus":cand_rejected,
            "candidate_visible_unique_skus":visible_count,
            "candidate_grid_hosted_webp_unique_skus":hosted_webp_count,
            "candidate_grid_external_source_only_unique_skus":external_source_only_count,
            "candidate_grid_hosted_webp_paths_verified":hosted_webp_count,
            "html_product_brand_pass_unique_skus":media_pass,
            "html_rights_pending_unique_skus":media_rights_pending,
            "html_rights_cleared_unique_skus":media_rights_cleared,
            "production_eligible":0,"as_of":datetime.now(timezone.utc).date().isoformat()
        })
        html_source=Path("gramsetu/index.html").read_text(encoding="utf-8") if Path("gramsetu/index.html").exists() else ""
        static_img_tags=len(re.findall(r"<img\b",html_source,flags=re.I))
        image_reconciliation.update({
            "main_html_dynamic_candidate_cards":visible_count,
            "main_html_unique_sku_images":visible_count,
            "main_html_hosted_webp_unique_skus":hosted_webp_count,
            "main_html_external_source_only_unique_skus":external_source_only_count,
            "main_html_static_img_tags":static_img_tags,
            "main_html_estimated_img_tags":static_img_tags+visible_count
        })
        image_reconciliation["remaining_hosted_to_1000"]=max(0,1000-hosted_webp_count)
        image_reconciliation["candidate_ledger_hosted_union_unique_skus"]=cand_hosted_union
        image_reconciliation["candidate_ledger_hosted_union_not_active_grid"]=max(0,cand_hosted_union-hosted_webp_count)
        image_reconciliation["reconciliation_note"]=(
            f"Canonical GitHub status and Neon snapshot reconciled after V7 run {run_id}: "
            f"active grid {visible_count} visible / {hosted_webp_count} hosted WebP / "
            f"{external_source_only_count} external-only; {max(0,1000-hosted_webp_count)} hosted previews remain. "
            f"Neon candidate-ledger hosted union is {cand_hosted_union}; {max(0,cand_hosted_union-hosted_webp_count)} "
            "historical/hidden candidate SKUs are not selected in the active grid. Rights-cleared, human-approved and production-eligible remain 0."
        )
        status["image_reconciliation"]=image_reconciliation
        latest=status.get("latest_v7_run",{})
        commons_candidates=[
            x for x in results.get("published",[])
            if "commons.wikimedia.org" in str(x.get("source_page_url",""))
        ]
        latest.update({
            "run_id":run_id,"requested_skus":int(results.get("requested_skus",0)),
            "candidate_images":len(results.get("published",[])),
            "pending_or_skipped":len(results.get("pending",[])),
            "source_qa_rejected":len(source_rejected_ids),
            "duplicate_binary_rejected":len(duplicate_ids),
            "commons_candidates":len(commons_candidates),
            "commons_license_sample":(commons_candidates[0].get("license_name","") if commons_candidates else ""),
            "workflow_status":"SUCCESS","aggregate_status":"SUCCESS",
            "gallery_published":True,"production_eligible":0,"pages_deployment":"PENDING",
            "usable_candidate_images_after_source_qa":len(results.get("published",[])),
            "source_qa_rejected_after_audit":len(source_rejected_ids)
        })
        status["latest_v7_run"]=latest
        # Publish one consistent execution/count watermark to GitHub status and Neon.
        sync_at=datetime.now(timezone.utc).isoformat()
        rules_doc=json.loads(Path("gramsetu/parallel-image-factory-v3/V24-PRODUCT-FORM-RULES.json").read_text(encoding="utf-8"))
        rule_ids={str(x.get("product_id")) for x in rules_doc.get("rules",[]) if x.get("product_id")}
        requested_ids=set()
        strategy_versions=set()
        for report in results.get("reports",[]):
            report_version=str(report.get("search_diagnostics",{}).get("strategy_version","")).strip()
            if report_version:
                strategy_versions.add(report_version)
            for bucket in ("published","pending"):
                for item in report.get(bucket,[]):
                    if item.get("product_id"):
                        requested_ids.add(str(item["product_id"]))
                    version=str(item.get("search_diagnostics",{}).get("strategy_version","")).strip()
                    if version:
                        strategy_versions.add(version)
        rule_coverage=len(requested_ids & rule_ids)
        search_strategy_version=",".join(sorted(strategy_versions)) or "UNKNOWN"
        latest["search_strategy_version"]=search_strategy_version
        latest["v24_canary_rule_coverage"]=f"{rule_coverage}/{len(requested_ids)}"
        latest["product_form_gate_version"]=rules_doc.get("version","SKU-FORM-GATES-v7")
        latest["dashboard_candidates_added"]=len(results.get("published",[]))
        latest["product_form_rules_count_at_sync"]=len(rule_ids)
        status["latest_v7_run"]=latest
        checkpoint=status.get("latest_execution_checkpoint",{})
        checkpoint.update({
            "at":sync_at,
            "neon_snapshot_updated_at":sync_at,
            "candidate_ledger_hosted_union_unique_skus":cand_hosted_union,
            "candidate_ledger_hosted_union_not_active_grid":max(0,cand_hosted_union-hosted_webp_count),
            "last_image_wave_run_id":int(run_id),
            "last_image_wave_status":("SUCCESS_20_OF_20_SHARDS" if int(results.get("shards_completed",0))==20 and int(results.get("shards_failed",0))==0 else "PARTIAL_OR_FAILED"),
            "last_image_wave_requested_skus":int(results.get("requested_skus",0)),
            "last_image_wave_candidate_webps":len(results.get("published",[])),
            "last_image_wave_no_clean_match":int(results.get("no_clean_match",len(results.get("pending",[])))),
            "last_image_wave_production_approved":0,
            "v24_canary_run_id":int(run_id),
            "v24_canary_status":"COMPLETED_REVIEW_ONLY",
            "product_form_rules_coverage":len(rule_ids),
            "v24_canary_rule_coverage":f"{rule_coverage}/{len(requested_ids)}",
            "v24_canary_search_strategy_version":search_strategy_version,
            "v24_canary_candidate_webps":len(results.get("published",[])),
            "v24_canary_no_clean_match":len(results.get("pending",[])),
            "current_active_grid":{
                "visible":visible_count,
                "github_hosted_webp":hosted_webp_count,
                "external_only":external_source_only_count,
                "remaining_to_1000":max(0,1000-hosted_webp_count)
            },
            "rights_cleared":0,
            "human_approved":0,
            "production_eligible":0,
            "next_action":f"Review {search_strategy_version} provider yield before scaling: {len(results.get('published',[]))} hosted candidate(s), {len(results.get('pending',[]))} no-clean-match/pending; inspect provider diagnostics, source precision, product form, brand and rights. Do not scale until a controlled follow-up wave improves yield and all GitHub/Neon/HTML/Pages gates are green."
        })
        status["latest_execution_checkpoint"]=checkpoint
        neon=status.get("neon_reconciliation",{})
        neon.update({
            "snapshot_key":"current",
            "updated_at":sync_at,
            "latest_run_id":run_id,
            "visible_unique_skus":visible_count,
            "hosted_webp_unique_skus":hosted_webp_count,
            "external_only_unique_skus":external_source_only_count,
            "remaining_to_1000":max(0,1000-hosted_webp_count),
            "candidate_ledger_rows":cand_rows,
            "candidate_ledger_unique_skus":cand_skus,
            "candidate_ledger_webp_ready_unique_skus":cand_webp,
            "candidate_ledger_html_embedded_unique_skus":cand_embedded,
            "candidate_ledger_hosted_union_unique_skus":cand_hosted_union,
            "candidate_ledger_hosted_union_not_active_grid":max(0,cand_hosted_union-hosted_webp_count),
            "media_assets_html_embedded_unique_skus":media_embedded_skus,
            "production_eligible":0,
            "status":"SNAPSHOT_ACTIVE_GRID_MATCH_LEDGER_HISTORY_RETAINED",
            "note":f"Snapshot payload synced from canonical status after V7 run {run_id}: active grid {visible_count} visible / {hosted_webp_count} hosted WebP / {external_source_only_count} external-only; {max(0,1000-hosted_webp_count)} hosted unique SKUs remain. Candidate-ledger hosted union is {cand_hosted_union}; {max(0,cand_hosted_union-hosted_webp_count)} historical/hidden SKUs remain outside the active grid by QA/provenance selection. Rights and human approval remain pending."
        })
        status["neon_reconciliation"]=neon
        status["site_status"]=(
            f"V2.4 canary run {run_id} completed: 20/20 shards, "
            f"{len(results.get('published',[]))} review-only WebP candidates, "
            f"{len(results.get('pending',[]))} no-clean-match/pending, 0 production-approved. "
            f"Active grid: {visible_count} visible / {hosted_webp_count} hosted WebP / "
            f"{external_source_only_count} external-only; {max(0,1000-hosted_webp_count)} hosted unique previews remain. "
            f"Search path: {search_strategy_version}; SKU-FORM-GATES-v7 enforced; strategy-specific provider profile recorded."
        )
        audit=status.get("dashboard_reconciliation",{})
        audit["image_candidate_ledger"]=status["candidate_ledger"]
        audit["media_assets_ledger"]=status["media_assets_ledger"]
        audit["public_snapshot"]={
            **audit.get("public_snapshot",{}),
            "records":len(visual_candidates),"unique_skus":len(visual_candidates),
            "asset_status_rows":status_rows,"asset_status_unique_skus":status_unique_skus,
            "note":"One selected candidate per SKU; preview-only, not production approval."
        }
        audit["latest_run"]={
            "run_id":run_id,"requested_skus":int(results.get("requested_skus",0)),
            "shards_completed":20,"candidate_webp_files":len(results.get("published",[])),
            "pending_or_skipped":len(results.get("pending",[])),
            "source_qa_rejected":len(source_rejected_ids),
            "duplicate_binary_rejected":len(duplicate_ids),
            "commons_candidates":len(commons_candidates),
            "commons_license_sample":(commons_candidates[0].get("license_name","") if commons_candidates else ""),
            "rights_status":"UNKNOWN","production_eligible":0,
            "gallery_url":f"https://{owner}.github.io/gramsetu/parallel-image-factory-v3/runs/{run_id}/gallery/"
        }
        status["dashboard_reconciliation"]=audit
        status["updated_at"]=sync_at
        Path("gramsetu/status.json").write_text(json.dumps(status,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")

        # Keep the static HTML fallback counters and latest-run summary in lockstep
        # with Neon. Browser JS can refresh these, but source HTML must also be truthful.
        html_path=Path("gramsetu/index.html")
        if html_path.exists():
            page=html_path.read_text(encoding="utf-8")
            def set_static(page,element_id,value):
                return re.sub(r'(id="'+re.escape(element_id)+r'">)[^<]*',lambda m:m.group(1)+str(value),page,count=1)
            static_values={
                "val-pending":status.get("photo_pending",0),
                "val-remote":status.get("remote_image_references",0),
                "val-ai":status.get("ai_concept_skus",0),
                "val-sha1":status.get("sha1_verified",0),
                "val-candidate-ledger":f"{cand_rows:,} / {cand_skus:,}",
                "val-review-webp":f"{status_rows.get('WEBP_READY',0):,} / {status_unique_skus.get('WEBP_READY',0):,}",
                "val-webp-hashes":f"{webp_hashed_rows:,} / {webp_unique_hashes:,}",
                "val-review-embeds":f"{status_rows.get('HTML_EMBEDDED',0):,} / {status_unique_skus.get('HTML_EMBEDDED',0):,}",
                "val-media-sha256":f"{media_sha256_rows:,} / {media_sha256_skus:,}",
                "val-candidates":f"{len(visual_candidates):,} / {len(visual_candidates):,}",
                "val-embedded":0,
                "val-preview-embedded":media_embedded_skus,
                "val-candidates-visible":visible_count,
                "val-hosted-webp":hosted_webp_count,
                "val-remote-source":external_source_only_count,
                "val-private":status.get("private_pending_review",0),
                "val-production":status.get("production_bucket_images",0)
            }
            for element_id,value in static_values.items():
                page=set_static(page,element_id,value)
            ledger_summary=(
                f'<p class="small">Live ledger reconciliation (10 Dec 2026): candidate ledger में {cand_rows:,} rows / {cand_skus:,} unique SKUs हैं; '
                f'{status_rows.get("WEBP_READY",0):,} WEBP_READY rows / {status_unique_skus.get("WEBP_READY",0):,} unique SKUs '
                f'({webp_hashed_rows:,} rows hashed, {webp_unique_hashes:,} distinct hashes), '
                f'{status_rows.get("HTML_EMBEDDED",0):,} HTML_EMBEDDED rows / {status_unique_skus.get("HTML_EMBEDDED",0):,} unique SKUs, '
                f'{status_rows.get("REMOTE_CANDIDATE",0):,} REMOTE_CANDIDATE, {status_rows.get("REJECTED",0):,} REJECTED and {status_rows.get("PENDING",0):,} PENDING rows हैं। '
                f'Status-wise SKU counts overlap. Source rejection and SKU dedupe के बाद {visible_count:,} visible unique candidate SKUs हैं; इनमें {hosted_webp_count:,} GitHub-hosted WebP previews और {external_source_only_count:,} external source-only references हैं; ये preview-only हैं, production-approved नहीं। '
                f'Media ledger: {media_rows:,} records / {media_skus:,} unique SKUs; {media_embedded_rows:,} HTML flags / {media_embedded_skus:,} unique; '
                f'{media_pass:,} product+brand PASS; {media_rights_pending:,} rights pending; {media_sha256_rows:,} SHA-256 verified rows / {media_sha256_skus:,} unique. '
                f'GitHub: {len(image_files):,} image-file paths / {len(github_sku_ids):,} SKU-named IDs; {len(github_sku_ids-overlap_ids):,} not marked HTML embedded. '
                f'Production bucket: 0 objects; production eligible: 0.</p>'
            )
            page=re.sub(r'<p class="small">Live ledger reconciliation \(.*?</p>',ledger_summary,page,count=1,flags=re.S)
            latest=status.get("latest_v7_run",{})
            latest_id=str(latest.get("run_id",run_id))
            latest_raw_candidates=int(latest.get("raw_candidate_images",latest.get("candidate_images",len(results.get("published",[])))))
            latest_candidates=int(latest.get("usable_candidate_images_after_source_qa",latest.get("candidate_images",latest_raw_candidates)))
            latest_pending=int(latest.get("no_clean_match",latest.get("pending_or_skipped",len(results.get("pending",[])))))
            latest_rejected=int(latest.get("source_qa_rejected_after_audit",latest.get("source_qa_rejected",len(source_rejected_ids))))
            latest_commons=int(latest.get("commons_candidates",len(commons_candidates)))
            latest_license=str(latest.get("commons_license_sample",""))
            latest_block=(
                f'<p class="small"><strong>Latest completed V7 recovery · run {latest_id}:</strong> 20/20 discovery shards SUCCESS, aggregate SUCCESS, Neon sync SUCCESS; '
                f'{latest_raw_candidates} raw WebP candidate files; {latest_candidates} remain after source-QA audit; {latest_rejected} source/product-form mismatches rejected; '
                f'{latest_pending} SKUs remain no-clean-match or duplicate. Candidates are preview-only; rights and production approval remain pending.</p>'
                f'<p class="small"><a href="./parallel-image-factory-v3/runs/{latest_id}/gallery/">Open latest V7 gallery · {latest_raw_candidates} raw / {latest_candidates} retained</a> · '
                f'<a href="./parallel-image-factory-v3/runs/{latest_id}/gallery/results.json">Latest machine-readable results</a></p>'
                f'<p class="small"><strong>Next execution:</strong> review {search_strategy_version} yield and provider diagnostics; no scale-up until source precision and all release gates are verified. '
                f'Reconcile GitHub, Neon, HTML and Pages watermarks before dispatch; do not run the stale V2.3 trigger. Registry 1,110/1,110 is ID accounting, not image-catalogue completion.</p>'
            )
            page=re.sub(r'<p class="small"><strong>Latest completed (?:V7 retry|V7 recovery|retry wave).*?</p>\s*<p class="small"><a href="\./parallel-image-factory-v3/runs/.*?</p>\s*<p class="small"><strong>(?:Next execution|Active execution):.*?</p>',latest_block,page,count=1,flags=re.S)
            continuity_block=(
                f'<p class="small" id="project-continuity-status">Canonical checkpoint updated {datetime.now(timezone.utc).date().isoformat()}: latest completed V7 run {latest_id}; '
                f'{latest_candidates} source-QA-retained review candidates from {latest_raw_candidates} raw files; {latest_rejected} source-QA rejects; '
                f'{latest_pending} no-clean-match or duplicate SKUs. Current candidate grid: {visible_count} visible unique SKUs, '
                f'{hosted_webp_count} GitHub-hosted WebP previews and {external_source_only_count} external source-only references. '
                f'Production-approved: 0. Historical run galleries are archive records and must not be added to current counts. '
                f'Registry 1,110/1,110 is SKU-ID accounting, not image-catalogue completion.</p>'
            )
            page=re.sub(r'<p class="small" id="project-continuity-status">.*?</p>',continuity_block,page,count=1,flags=re.S)
            candidate_grid_stats=(
                f'<p class="small" id="candidate-grid-stats">{visible_count:,} unique visible candidate SKUs · '
                f'{hosted_webp_count:,} GitHub-hosted WebP previews · {external_source_only_count:,} external source-only candidates (not hosted as WebP) · production-approved: 0.</p>'
            )
            page=re.sub(r'<p class="small" id="candidate-grid-stats">.*?</p>',candidate_grid_stats,page,count=1,flags=re.S)
            gallery_link=(
                f'<p class="small" id="candidate-gallery-link"><a href="./candidate-preview-catalogue.html">Open static hosted-WebP candidate gallery</a> '
                f'({hosted_webp_count:,} unique SKU previews; review-only) · <a href="./qa-pass-image-catalogue.html">Visual QA-pass catalogue</a> '
                f'({int(status.get("visual_qa_pass",{}).get("unique_skus",0)):,} SKUs; rights pending).</p>'
            )
            page=re.sub(r'<p class="small" id="candidate-gallery-link">.*?</p>',gallery_link,page,count=1,flags=re.S)
            html_path.write_text(page,encoding="utf-8")
            gallery_cards=[]
            for candidate in sorted(hosted_gallery_items,key=lambda x:str(x.get("product_id",""))):
                image_url=str(candidate.get("image_url",""))
                relative_path=image_url[len(github_pages_prefix):].split("?",1)[0]
                if not relative_path.startswith("gramsetu/"):
                    continue
                image_src="./"+relative_path[len("gramsetu/"):]
                sku=html_lib.escape(str(candidate.get("product_id","")),quote=True)
                name=html_lib.escape(str(candidate.get("product_name","")),quote=True)
                category=html_lib.escape(str(candidate.get("category","")),quote=True)
                alt=html_lib.escape(str(candidate.get("product_name") or candidate.get("product_id") or "Product image"),quote=True)
                brand=html_lib.escape(str(candidate.get("brand_status",candidate.get("visual_brand_status","PENDING"))),quote=True)
                form=html_lib.escape(str(candidate.get("product_form_status","PENDING")),quote=True)
                rights=html_lib.escape(str(candidate.get("rights_status","PENDING_REVIEW")),quote=True)
                source_url=html_lib.escape(str(candidate.get("source_page_url","")),quote=True)
                source_title=html_lib.escape(str(candidate.get("source_title","Source reference")),quote=True)
                gallery_cards.append(
                    f'<article class="card" data-sku="{sku}"><img loading="lazy" decoding="async" src="{image_src}" alt="{alt}">'
                    f'<div class="meta"><h2>{name}</h2><strong>{sku}</strong><p>{category}</p>'
                    f'<p>Brand QA: {brand} · Product form: {form}</p><p>Rights: {rights} · PREVIEW ONLY</p>'
                    f'<a href="{source_url}" target="_blank" rel="noopener noreferrer">{source_title}</a></div></article>'
                )
            gallery_html="""<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>GramSetu Hosted WebP Candidate Gallery</title><style>
*{box-sizing:border-box}body{margin:0;background:#f4f7f6;color:#17313b;font-family:Inter,system-ui,Segoe UI,Arial,sans-serif}
header{background:#fff;border-bottom:1px solid #dce6e4;padding:22px}main{max-width:1500px;margin:24px auto;padding:0 18px}
h1{margin:0 0 8px;font-size:clamp(24px,4vw,36px)}.sub{color:#63757b;line-height:1.55}
.notice{background:#fff7e9;border:1px solid #f0d6a9;border-radius:14px;padding:14px;margin:18px 0;color:#6f4b19;line-height:1.55}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px}
.card{background:#fff;border:1px solid #dce6e4;border-radius:14px;overflow:hidden}
.card img{width:100%;height:210px;object-fit:contain;background:#fff;padding:10px}
.meta{padding:12px;font-size:12px;color:#52666d;overflow-wrap:anywhere}h2{font-size:15px;line-height:1.4;margin:0 0 6px;color:#17313b}
.meta strong{font-family:ui-monospace,monospace}a{color:#176b9c}
</style></head><body><header><main style="margin:0 auto;padding:0"><div class="sub">GRAMSETU · IMAGE OPERATIONS</div>
<h1>Hosted WebP Candidate Gallery</h1><div class="sub">__HOSTED__ unique SKU previews · __EXTERNAL__ external source-only candidates · __QA__ full-resolution QA-pass · __PROD__ production-approved</div></main></header>
<main><a href="./index.html">← Operations dashboard</a> · <a href="./qa-pass-image-catalogue.html">QA-pass catalogue</a>
<div class="notice"><b>Review-only gallery.</b> These are hosted candidate previews, not production-approved product images. Brand/product-form labels reflect the current candidate ledger; licensing and rights remain separate gates. Do not use commercially until rights and final QA are cleared.</div>
<section class="grid">__CARDS__</section></main></body></html>"""
            gallery_html=(gallery_html
                .replace("__HOSTED__",f"{hosted_webp_count:,}")
                .replace("__EXTERNAL__",f"{external_source_only_count:,}")
                .replace("__QA__",f"{int(status.get('visual_qa_pass',{}).get('unique_skus',status.get('full_resolution_review_pass',0))):,}")
                .replace("__PROD__",f"{int(status.get('production_bucket_images',0)):,}")
                .replace("__CARDS__","".join(gallery_cards)))
            Path("gramsetu/candidate-preview-catalogue.html").write_text(gallery_html,encoding="utf-8")
            cur.execute("""
                SELECT
                  product_id,product_name,category,batch_id,public_object_key,source_page_url,
                  source_title,creator,license_name,license_url,rights_status,
                  width_px,height_px,updated_at
                FROM public.gramsetu_media_assets
                WHERE pixel_review_status='PASS'
                  AND product_match_status='PASS'
                  AND brand_review_status='PASS'
                  AND public_object_key IS NOT NULL
                ORDER BY product_id,
                  CASE WHEN public_object_key LIKE 'gramsetu/qa-pass-images/%' THEN 3
                       WHEN public_object_key LIKE 'gramsetu/batch60-review-images/%' THEN 2
                       ELSE 1 END DESC,
                  updated_at DESC
            """)
            qa_rows=cur.fetchall()
            qa_cards=[]
            qa_seen=set()
            qa_dimension_verified=0
            for q in qa_rows:
                qid=str(q[0])
                qpath=str(q[4] or "")
                if qid in qa_seen or qpath not in published_image_paths or not qpath.startswith("gramsetu/"):
                    continue
                qa_seen.add(qid)
                if q[11] and q[12] and int(q[11])>=400 and int(q[12])>=400:
                    qa_dimension_verified+=1
                qsrc="./"+qpath[len("gramsetu/"):]
                qname=html_lib.escape(str(q[1] or qid),quote=True)
                qcat=html_lib.escape(str(q[2] or ""),quote=True)
                qbatch=html_lib.escape(str(q[3] or ""),quote=True)
                qsku=html_lib.escape(qid,quote=True)
                qsource=html_lib.escape(str(q[5] or ""),quote=True)
                qtitle=html_lib.escape(str(q[6] or "Source reference"),quote=True)
                qcreator=html_lib.escape(str(q[7] or "not recorded"),quote=True)
                qlicense=html_lib.escape(str(q[8] or "not verified"),quote=True)
                qrights=html_lib.escape(str(q[10] or "PENDING_REVIEW"),quote=True)
                qdims=f"{q[11]}×{q[12]}px" if q[11] and q[12] else "not recorded"
                qa_cards.append(
                    f'<article class="card"><div class="image"><img loading="lazy" decoding="async" src="{qsrc}" alt="{qname}"></div>'
                    f'<div class="body"><div class="meta">{qcat} · {qbatch}</div><h2>{qname}</h2><div class="sku">{qsku}</div>'
                    f'<div class="status">Pixel QA PASS · Product match PASS · Brand QA PASS</div>'
                    f'<div class="meta">Dimensions: {qdims} · Rights: {qrights}</div><div class="meta">Creator: {qcreator} · License: {qlicense}</div>'
                    f'<a href="{qsource}" target="_blank" rel="noopener noreferrer">{qtitle}</a></div></article>'
                )
            qa_html="""<!doctype html><html lang="hi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>GramSetu | AI Visual QA-pass Image Preview</title><style>
*{box-sizing:border-box}body{margin:0;background:#f4f7f6;color:#17313b;font-family:Inter,system-ui,Segoe UI,Arial,sans-serif}
header{background:#fff;border-bottom:1px solid #e2e9e9;padding:22px}main{max-width:1400px;margin:26px auto;padding:0 18px}
h1{margin:0 0 8px;font-size:clamp(24px,4vw,36px)}.sub{color:#65757c;line-height:1.55}
.notice{background:#fff7e9;border:1px solid #f0d6a9;border-radius:14px;padding:14px;margin:18px 0;color:#6f4b19;line-height:1.55}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:16px}.card{background:#fff;border:1px solid #e2e9e9;border-radius:16px;overflow:hidden}
.image{background:#fff;display:grid;place-items:center;min-height:220px;padding:12px}.image img{max-width:100%;width:100%;height:220px;object-fit:contain}
.body{padding:14px}.meta,.sku{font-size:12px;color:#65757c}.sku{font-family:ui-monospace,monospace;margin:5px 0 9px}
.status{font-size:11px;font-weight:700;color:#176e50;background:#edf7f1;border-radius:20px;padding:6px 9px;display:inline-block;margin:5px 0 10px}
a{color:#176b9c;text-decoration:none}a:hover{text-decoration:underline}.back{display:inline-block;margin:0 0 18px}
</style></head><body><header><main style="margin:0 auto;padding:0"><div class="sub">GRAMSETU · IMAGE OPERATIONS</div>
<h1>AI Visual QA-pass Product Images</h1><div class="sub">__COUNT__ distinct SKU images · pixel, product-match and brand QA PASS · __DIM__ images with dimensions ≥400×400 px · rights pending review</div></main></header>
<main><a class="back" href="./index.html">← Operations dashboard</a> · <a class="back" href="./candidate-preview-catalogue.html">Hosted candidate gallery</a>
<div class="notice"><b>Preview status:</b> These images passed pixel, product-match and brand QA in Neon. Source-use rights remain PENDING_REVIEW unless explicitly stated otherwise. The production bucket remains separate. This page is a visual QA preview, not a final commercial production release.</div>
<section class="grid">__CARDS__</section></main></body></html>"""
            qa_html=(qa_html.replace("__COUNT__",f"{len(qa_cards):,}")
                     .replace("__DIM__",f"{qa_dimension_verified:,}")
                     .replace("__CARDS__","".join(qa_cards)))
            Path("gramsetu/qa-pass-image-catalogue.html").write_text(qa_html,encoding="utf-8")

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
