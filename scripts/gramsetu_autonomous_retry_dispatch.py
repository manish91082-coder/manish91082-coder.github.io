#!/usr/bin/env python3
"""Zero-cost bounded retry dispatcher for the GramSetu V7 20-worker matrix."""
# Dashboard, source-QA regression SKUs and candidate publication contracts are preflight-tested alongside this dispatcher.
import json, subprocess, sys
from datetime import datetime, timezone
from pathlib import Path

ROOT=Path("gramsetu/parallel-image-factory-v3")
MASTER=ROOT/"MANIFEST-1110.json"
EXECUTE=ROOT/"EXECUTE-V7.json"
STATE=ROOT/"AUTO-RETRY-STATE.json"
MAX_RETRIES=6
MAX_WAVE=200

def gh(*args):
    p=subprocess.run(["gh",*args],text=True,capture_output=True)
    if p.returncode:
        raise RuntimeError(f"gh {' '.join(args)} failed: {p.stderr[-1500:]}")
    return p.stdout

runs=json.loads(gh("run","list","--workflow","gramsetu-image-factory-v7.yml","--branch","main","--limit","10","--json","databaseId,status,conclusion"))
active=[r for r in runs if r.get("status") in ("queued","in_progress","waiting","requested")]
if active:
    print(json.dumps({"dispatch":"SKIPPED_ACTIVE_RUN","active_runs":active}))
    sys.exit(0)
if not runs:
    print(json.dumps({"dispatch":"SKIPPED_NO_PRIOR_V7_RUN"}))
    sys.exit(0)

latest=runs[0]
latest_run_id=str(latest["databaseId"])
# A V7 run may finish discovery + aggregate + Neon sync successfully, then fail
# only because its final git push races another main-branch commit. The recovery
# workflow records an explicit SUCCESS checkpoint after publishing that exact run.
dashboard=json.loads(Path("gramsetu/status.json").read_text(encoding="utf-8"))
recovered=dashboard.get("latest_v7_run",{})
if latest.get("status")=="completed" and latest.get("conclusion")=="success":
    run_id=latest_run_id
elif (
    str(recovered.get("run_id",""))==latest_run_id
    and recovered.get("workflow_status") in ("SUCCESS","SUCCESS_PARTIAL")
    and recovered.get("gallery_published") is True
):
    run_id=latest_run_id
elif (
    str(dashboard.get("retry_dispatcher",{}).get("requeue_failed_run_id",""))==latest_run_id
    and dashboard.get("retry_dispatcher",{}).get("requeue_allowed") is True
):
    # Known worker-code failure: reuse the most recent completed successful run
    # for backlog reconciliation. Failed-run IDs remain in the persistent queue.
    prior_success=next((r for r in runs if r.get("status")=="completed" and r.get("conclusion")=="success"),None)
    if not prior_success:
        print(json.dumps({"dispatch":"SKIPPED_NO_PRIOR_SUCCESS_FOR_REQUEUE","latest":latest}))
        sys.exit(0)
    run_id=str(prior_success["databaseId"])
elif (
    str(dashboard.get("strategy_v2_canary",{}).get("blocked_run_id",""))==latest_run_id
    and dashboard.get("strategy_v2_canary",{}).get("status")=="BLOCKED_PREPARE_GATE_RETRYABLE"
    and dashboard.get("strategy_v2_canary",{}).get("worker_discovery_started") is False
):
    # A prepare-only validation failure is not an image attempt. Reuse the last
    # successful source run so the isolated strategy canary can be rebuilt.
    prior_success=next((r for r in runs if r.get("status")=="completed" and r.get("conclusion")=="success"),None)
    if not prior_success:
        print(json.dumps({"dispatch":"SKIPPED_NO_PRIOR_SUCCESS_FOR_PREPARE_RECOVERY","latest":latest}))
        sys.exit(0)
    run_id=str(prior_success["databaseId"])
else:
    print(json.dumps({"dispatch":"SKIPPED_LATEST_RUN_NOT_SUCCESSFUL","latest":latest,"recovery_checkpoint":recovered}))
    sys.exit(0)
result_path=ROOT/"runs"/run_id/"gallery"/"results.json"
if not result_path.exists():
    print(json.dumps({"dispatch":"SKIPPED_RESULTS_NOT_PUBLISHED","run_id":run_id}))
    sys.exit(0)

master=json.loads(MASTER.read_text(encoding="utf-8"))
master_by_id={str(x["product_id"]):x for x in master.get("items",[])}
results=json.loads(result_path.read_text(encoding="utf-8"))
state=json.loads(STATE.read_text(encoding="utf-8")) if STATE.exists() else {"schema_version":1,"attempts":{},"backlog":[]}
trigger_path=ROOT/"AUTO-RETRY-TRIGGER.json"
trigger_config=json.loads(trigger_path.read_text(encoding="utf-8")) if trigger_path.exists() else {}
if trigger_config.get("pause_dispatch") is True or trigger_config.get("enabled") is False:
    print(json.dumps({"dispatch":"PAUSED_BY_TRIGGER_CONFIG","pause_reason":trigger_config.get("pause_reason","")}))
    raise SystemExit(0)
strategy_version=str(trigger_config.get("strategy_version") or "OPENVERSE-COMMONS-V2")
strategy_canary_state=state.setdefault("strategy_canaries",{}).setdefault(strategy_version,{})
strategy_wave_requested=bool(trigger_config.get("dispatch_strategy_wave"))
v24_strategy=strategy_version.startswith("OPENVERSE-COMMONS-V2.4")
v25_strategy=strategy_version.startswith("COMMONS-FOCUSED-V2.5")
rule_gated_strategy=v24_strategy or v25_strategy
v24_rule_ids=set()
v24_rule_version=""
retryable_prior_ids=set()
additional_strategy_ids=set()
v25_selected_scope=set()
if rule_gated_strategy:
    rule_path=ROOT/"V24-PRODUCT-FORM-RULES.json"
    if not rule_path.exists():
        print(json.dumps({"dispatch":"BLOCKED_STRATEGY_RULE_FILE_MISSING","strategy_version":strategy_version}))
        sys.exit(0)
    rules_doc=json.loads(rule_path.read_text(encoding="utf-8"))
    v24_rule_version=str(rules_doc.get("version",""))
    if rules_doc.get("fail_closed") is not True or v24_rule_version!="SKU-FORM-GATES-v7":
        print(json.dumps({"dispatch":"BLOCKED_STRATEGY_RULE_FILE_INVALID","strategy_version":strategy_version,"rule_version":v24_rule_version}))
        sys.exit(0)
    v24_rule_ids={str(x.get("product_id")) for x in rules_doc.get("rules",[]) if x.get("product_id")}
    if not v24_rule_ids:
        print(json.dumps({"dispatch":"BLOCKED_STRATEGY_RULE_SET_EMPTY","strategy_version":strategy_version}))
        sys.exit(0)
if v25_strategy:
    previous_strategy=str(dashboard.get("latest_v7_run",{}).get("search_strategy_version",""))
    complete_previous_run=(
        previous_strategy=="OPENVERSE-COMMONS-V2.4"
        and int(results.get("shards_completed",0))==int(results.get("expected_shards",20))
        and int(results.get("shards_failed",0))==0
        and int(results.get("source_qa_rejected",0))==0
    )
    if not complete_previous_run:
        print(json.dumps({"dispatch":"BLOCKED_V25_PREVIOUS_RUN_NOT_CLEAN","previous_strategy":previous_strategy,"shards_completed":results.get("shards_completed"),"expected_shards":results.get("expected_shards"),"shards_failed":results.get("shards_failed"),"source_qa_rejected":results.get("source_qa_rejected")}))
        sys.exit(0)
    retryable_prior_ids={str(x.get("product_id")) for x in results.get("pending",[]) if x.get("product_id")}
    additional_strategy_ids={str(x) for x in trigger_config.get("additional_strategy_ids",[]) if str(x) in master_by_id}
    if len(retryable_prior_ids)!=19 or len(additional_strategy_ids)!=1:
        print(json.dumps({"dispatch":"BLOCKED_V25_COHORT_SIZE_MISMATCH","retryable_no_clean_match":len(retryable_prior_ids),"additional_fresh_ids":len(additional_strategy_ids)}))
        sys.exit(0)
    v25_selected_scope=retryable_prior_ids|additional_strategy_ids
    if not v25_selected_scope.issubset(v24_rule_ids):
        print(json.dumps({"dispatch":"BLOCKED_V25_RULE_COVERAGE_MISSING","missing_ids":sorted(v25_selected_scope-v24_rule_ids)}))
        sys.exit(0)
if strategy_wave_requested and strategy_canary_state.get("dispatched") is True and trigger_config.get("one_canary_only",True):
    STATE.write_text(json.dumps(state,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print(json.dumps({"dispatch":"NO_STRATEGY_CANARY_ALREADY_DISPATCHED","strategy_version":strategy_version,"source_run":run_id}))
    sys.exit(0)
attempts=state.setdefault("attempts",{})
backlog=set(str(x) for x in state.get("backlog",[]) if str(x) in master_by_id)
pending_rows=[x for x in results.get("pending",[]) if x.get("product_id") and str(x.get("product_id")) in master_by_id]
# Worker-shard failures are not exhausted search attempts: those SKUs were never
# processed, so reset their retry budget and keep them in the backlog.
worker_failed_ids={str(x["product_id"]) for x in pending_rows if x.get("result")=="WORKER_SHARD_FAILED"}
for pid in worker_failed_ids:
    attempts[pid]=0
    backlog.add(pid)
state["worker_failure_retry_reset_ids"]=sorted(set(state.get("worker_failure_retry_reset_ids",[])) | worker_failed_ids)
state["worker_failure_retry_reset_at"]=datetime.now(timezone.utc).isoformat() if worker_failed_ids else state.get("worker_failure_retry_reset_at")
# A source-QA rejection is a terminal hold for this candidate, not a no-match
# retry. Re-running the same SKU without a new source only burns worker capacity.
terminal_qa_hold_ids={str(x) for x in dashboard.get("qa_rejected_product_ids",[])}
manual_qa_rejected_ids={str(x) for x in dashboard.get("manual_source_reject_ids",[])} - terminal_qa_hold_ids
# A manual source rejection is not a terminal SKU rejection. Reset its retry budget once per newly rejected source URL so an alternative source can be searched.
manual_source_map=dashboard.get("manual_source_reject_sources",{})
reset_keys=set(state.get("manual_source_retry_reset_sources",[]))
new_manual_source_keys=set()
for pid in manual_qa_rejected_ids:
    srcs=manual_source_map.get(pid,[])
    urls={str(x.get("source_page_url","")).strip() for x in srcs if x.get("source_page_url")}
    if urls:
        new_manual_source_keys.update(f"{pid}|{url}" for url in urls)
    else:
        new_manual_source_keys.add(f"{pid}|LEGACY")
new_manual_source_keys -= reset_keys
manual_retry_reset_ids={key.split("|",1)[0] for key in new_manual_source_keys}
for pid in manual_retry_reset_ids:
    if pid in master_by_id:
        attempts[pid]=0
        backlog.add(pid)
state["manual_source_retry_reset_sources"]=sorted(reset_keys | new_manual_source_keys)
state["manual_source_retry_reset_ids"]=sorted(set(state.get("manual_source_retry_reset_ids",[])) | manual_retry_reset_ids)
state["manual_source_retry_reset_at"]=datetime.now(timezone.utc).isoformat() if manual_retry_reset_ids else state.get("manual_source_retry_reset_at")
state["retry_ids_exhausted"]=[str(x) for x in state.get("retry_ids_exhausted",[]) if str(x) not in (manual_retry_reset_ids | worker_failed_ids)]
existing_source_qa_hold_ids={str(x) for x in state.get("source_qa_hold_ids",[])} - manual_qa_rejected_ids
new_source_qa_hold_ids={str(x["product_id"]) for x in pending_rows if x.get("result")=="REJECTED_SOURCE_QA" and str(x["product_id"]) not in manual_qa_rejected_ids}
source_qa_hold_ids=existing_source_qa_hold_ids | new_source_qa_hold_ids
# Unique-SKU growth takes priority over creating more files for the same SKU.
# Existing files are never enough to count as hosted previews; only the selected,
# QA-non-rejected URL resolving to a tracked WebP path is a preview already served.
repo_existing_webp_ids={p.stem for p in Path("gramsetu").rglob("*.webp") if p.is_file() and p.stem in master_by_id}
repo_existing_skip_ids=repo_existing_webp_ids - manual_retry_reset_ids
# Do not spend discovery attempts on SKUs whose selected candidate already points
# to an existing, non-rejected GitHub-hosted WebP in the checked-out repository.
github_pages_prefix="https://manish91082-coder.github.io/"
hosted_preview_ids=set()
for candidate in dashboard.get("visual_candidates",[]):
    pid=str(candidate.get("product_id","")).strip()
    image_url=str(candidate.get("image_url","")).strip()
    if not pid or not image_url.startswith(github_pages_prefix):
        continue
    if str(candidate.get("asset_status","")).upper()=="REJECTED":
        continue
    if str(candidate.get("brand_status",candidate.get("visual_brand_status",""))).upper()=="REJECT":
        continue
    if str(candidate.get("product_form_status","")).upper()=="REJECT":
        continue
    relative_path=image_url[len(github_pages_prefix):].split("?",1)[0]
    if relative_path.lower().endswith(".webp") and Path(relative_path).is_file():
        hosted_preview_ids.add(pid)
# Existing but unselected files may be poor matches; keep them eligible for
# replacement and record these metrics only after hosted_preview_ids is built.
state["repo_existing_webp_sku_ids_observed"]=len(repo_existing_webp_ids)
state["repo_existing_webp_sku_ids_not_selected"]=len(repo_existing_webp_ids - hosted_preview_ids)
# One-time hydration wave: reprocess external image URLs already discovered in Neon,
# using the existing V7 download/OCR/product-form/brand/source QA pipeline. This is
# a different operation from repeating the same web-search retry.

backlog.difference_update(hosted_preview_ids)
state["already_hosted_preview_ids_skipped"]=len(hosted_preview_ids)
state["already_hosted_preview_ids_sample"]=sorted(hosted_preview_ids)[:50]
# One-time hydration wave: reprocess external image URLs already discovered in Neon,
# using the existing V7 download/OCR/product-form/brand/source QA pipeline. This is
# a different operation from repeating the same web-search retry.
PRESEED_HYDRATION_VERSION="NEON-REMOTE-CANDIDATE-HYDRATE-v1"
preseed_candidates_by_id={}
if state.get("preseed_hydration_version") != PRESEED_HYDRATION_VERSION:
    for candidate in dashboard.get("visual_candidates",[]):
        pid=str(candidate.get("product_id","")).strip()
        image_url=str(candidate.get("image_url","")).strip()
        if not pid or pid not in master_by_id or pid in hosted_preview_ids:
            continue
        if str(candidate.get("asset_status","")).upper()=="REJECTED":
            continue
        if str(candidate.get("brand_status",candidate.get("visual_brand_status",""))).upper()=="REJECT":
            continue
        if str(candidate.get("product_form_status","")).upper()=="REJECT":
            continue
        path_only=image_url.split("?",1)[0].lower()
        if not path_only.endswith((".jpg",".jpeg",".png",".webp",".avif")):
            continue
        if not candidate.get("source_page_url") or not candidate.get("source_title"):
            continue
        preseed_candidates_by_id[pid]={
            "image_url":image_url,
            "source_page_url":str(candidate.get("source_page_url","")),
            "title":str(candidate.get("source_title","")),
            "license_name":str(candidate.get("license_name","")),
            "license_url":str(candidate.get("license_url","")),
            "artist":str(candidate.get("artist","")),
            "provider":"Neon preseed candidate"
        }
    preseed_hydration_ids=set(preseed_candidates_by_id)
    preseed_hydration_ids -= terminal_qa_hold_ids | source_qa_hold_ids
    for pid in preseed_hydration_ids:
        attempts[pid]=0
        backlog.add(pid)
    state["retry_ids_exhausted"]=[str(x) for x in state.get("retry_ids_exhausted",[]) if str(x) not in preseed_hydration_ids]
    state["preseed_hydration_version"]=PRESEED_HYDRATION_VERSION
    state["preseed_hydration_ids"]=sorted(preseed_hydration_ids)
    state["preseed_hydration_ids_added"]=len(preseed_hydration_ids)
else:
    preseed_hydration_ids=set()
# Do not strand master SKUs that have never entered the attempt ledger.
# The retry-only queue previously considered only the latest run pending IDs and
# persisted backlog; this omitted untouched IDs from the canonical 1,110-SKU manifest.
fresh_unattempted_ids=set(master_by_id) - set(attempts) - terminal_qa_hold_ids - source_qa_hold_ids - hosted_preview_ids
backlog.update(fresh_unattempted_ids)
state["fresh_unattempted_ids_seen"]=len(fresh_unattempted_ids)
state["fresh_unattempted_ids_added"]=sorted(fresh_unattempted_ids)
state["fresh_queue_source"]="canonical MANIFEST-1110 IDs absent from retry attempt ledger"
pending_ids={str(x["product_id"]) for x in pending_rows if x.get("result")!="REJECTED_SOURCE_QA"} - hosted_preview_ids
backlog.update(manual_retry_reset_ids)
backlog.update(manual_qa_rejected_ids.intersection({str(x["product_id"]) for x in pending_rows}))
published_ids={str(x.get("product_id")) for x in results.get("published",[]) if x.get("product_id") and str(x.get("product_id")) not in manual_qa_rejected_ids}
backlog.update(pending_ids)
backlog.difference_update(hosted_preview_ids)
backlog.difference_update(published_ids)
backlog.difference_update(source_qa_hold_ids)
backlog.difference_update(terminal_qa_hold_ids)
state["source_qa_hold_ids"]=sorted(source_qa_hold_ids)
state["source_qa_hold_reasons"]={k:v for k,v in state.get("source_qa_hold_reasons",{}).items() if str(k) not in manual_qa_rejected_ids}
state["source_qa_hold_reasons"].update({str(x["product_id"]):str(x.get("reason","REJECTED_SOURCE_QA")) for x in pending_rows if x.get("result")=="REJECTED_SOURCE_QA" and str(x["product_id"]) not in manual_qa_rejected_ids})

eligible=[]
exhausted=[]
for pid in sorted(backlog):
    if pid in terminal_qa_hold_ids or pid in source_qa_hold_ids:
        continue
    if int(attempts.get(pid,0)) >= MAX_RETRIES:
        exhausted.append(pid)
    else:
        eligible.append(pid)

eligible.sort(key=lambda pid: (int(attempts.get(pid,0)), 0 if master_by_id[pid].get("source_page_url") else 1, pid))
selected_ids=eligible[:MAX_WAVE]
strategy_v2_active=False
strategy_wave_limit=min(max(int(trigger_config.get("max_wave",50)),1),50)

# Explicit strategy-scale trigger takes priority over a non-empty legacy backlog.
# Select fresh SKU IDs across all prior strategy versions; preserve legacy counters.
if strategy_wave_requested and not strategy_canary_state.get("dispatched"):
    strategy_attempts=state.setdefault("strategy_attempts",{}).setdefault(strategy_version,{})
    prior_strategy_attempted=set()
    for version_attempts in state.get("strategy_attempts",{}).values():
        prior_strategy_attempted.update(str(pid) for pid in version_attempts)
    candidates=[]
    for pid,item in master_by_id.items():
        # Manual source rejection is URL-scoped, not a terminal SKU rejection.
        # The exact rejected URLs are copied into the manifest and excluded by the worker;
        # the SKU remains eligible for a different source.
        if pid in hosted_preview_ids or pid in terminal_qa_hold_ids or pid in source_qa_hold_ids:
            continue
        if v25_strategy and pid not in v25_selected_scope:
            continue
        if pid in prior_strategy_attempted and not (v25_strategy and pid in retryable_prior_ids):
            continue
        if rule_gated_strategy and pid not in v24_rule_ids:
            continue
        candidates.append(pid)
    groups={}
    for pid in candidates:
        cat=str(master_by_id[pid].get("category_group","other") or "other")
        groups.setdefault(cat,[]).append(pid)
    for cat in groups:
        groups[cat].sort(key=lambda pid: (
            0 if str(master_by_id[pid].get("priority","P3")).upper()=="P1" else
            1 if str(master_by_id[pid].get("priority","P3")).upper()=="P2" else 2,
            0 if master_by_id[pid].get("source_page_url") else 1,
            pid
        ))
    selected_ids=[]
    while groups and len(selected_ids)<strategy_wave_limit:
        for cat in sorted(list(groups)):
            if groups[cat] and len(selected_ids)<strategy_wave_limit:
                selected_ids.append(groups[cat].pop(0))
            if not groups[cat]:
                groups.pop(cat,None)
    if rule_gated_strategy and len(selected_ids)<strategy_wave_limit:
        STATE.write_text(json.dumps(state,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
        block_code="BLOCKED_V25_RULE_COVERAGE_INSUFFICIENT" if v25_strategy else "BLOCKED_V24_RULE_COVERAGE_INSUFFICIENT"
        print(json.dumps({"dispatch":block_code,"strategy_version":strategy_version,"selected_rule_covered":len(selected_ids),"required":strategy_wave_limit,"available_rule_ids":len(v24_rule_ids)}))
        sys.exit(0)
    if not selected_ids:
        STATE.write_text(json.dumps(state,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
        print(json.dumps({"dispatch":"NO_STRATEGY_SCALE_SAFE_IDS","strategy_version":strategy_version,"fresh_strategy_eligible":len(candidates),"prior_strategy_attempted":len(prior_strategy_attempted)}))
        sys.exit(0)
    for pid in selected_ids:
        strategy_attempts[pid]=1
    dispatched_at=datetime.now(timezone.utc).isoformat()
    strategy_canary_state.update({"dispatched":True,"status":"QUEUED","selected_ids":selected_ids,"requested_skus":len(selected_ids),"dispatched_at":dispatched_at,"source_run":run_id,"new_strategy_version_only":True,"prior_strategy_attempts_excluded":len(prior_strategy_attempted-retryable_prior_ids),"retryable_previous_no_clean_match_ids":len(retryable_prior_ids),"sku_form_rule_version":v24_rule_version if rule_gated_strategy else "LEGACY","sku_form_rule_coverage":f"{sum(1 for pid in selected_ids if pid in v24_rule_ids)}/{len(selected_ids)}" if rule_gated_strategy else "NOT_REQUIRED","sku_form_rules_required":rule_gated_strategy})
    state["strategy_v2_canary_dispatched"]=True
    state["strategy_v2_canary_status"]="QUEUED"
    state["strategy_v2_canary_selected_ids"]=selected_ids
    state["strategy_v2_canary_dispatched_at"]=dispatched_at
    state["strategy_v2_canary_source_run"]=run_id
    state["retry_ids_selected"]=0
    strategy_v2_active=True
else:
    for pid in selected_ids:
        attempts[pid]=int(attempts.get(pid,0))+1
    if not selected_ids:
        if strategy_canary_state.get("dispatched") is True:
            STATE.write_text(json.dumps(state,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
            print(json.dumps({"dispatch":"NO_STRATEGY_CANARY_ALREADY_DISPATCHED","strategy_version":strategy_version,"source_run":run_id}))
            sys.exit(0)
        strategy_attempts=state.setdefault("strategy_attempts",{}).setdefault(strategy_version,{})
        candidates=[]
        for pid,item in master_by_id.items():
            if pid in hosted_preview_ids or pid in terminal_qa_hold_ids or pid in manual_qa_rejected_ids:
                continue
            if int(strategy_attempts.get(pid,0))>=1:
                continue
            candidates.append(pid)
        groups={}
        for pid in candidates:
            cat=str(master_by_id[pid].get("category_group","other") or "other")
            groups.setdefault(cat,[]).append(pid)
        for cat in groups:
            groups[cat].sort(key=lambda pid: (
                0 if str(master_by_id[pid].get("priority","P3")).upper()=="P1" else
                1 if str(master_by_id[pid].get("priority","P3")).upper()=="P2" else 2,
                0 if master_by_id[pid].get("source_page_url") else 1,
                pid
            ))
        selected_ids=[]
        while groups and len(selected_ids)<20:
            for cat in sorted(list(groups)):
                if groups[cat] and len(selected_ids)<20:
                    selected_ids.append(groups[cat].pop(0))
                if not groups[cat]:
                    groups.pop(cat,None)
        if not selected_ids:
            STATE.write_text(json.dumps(state,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
            print(json.dumps({"dispatch":"NO_STRATEGY_V2_SAFE_IDS","source_run":run_id,"hosted_preview_ids":len(hosted_preview_ids),"terminal_qa_holds":len(terminal_qa_hold_ids),"manual_qa_rejected":len(manual_qa_rejected_ids)}))
            sys.exit(0)
        for pid in selected_ids:
            strategy_attempts[pid]=1
        dispatched_at=datetime.now(timezone.utc).isoformat()
        strategy_canary_state.update({"dispatched":True,"status":"QUEUED","selected_ids":selected_ids,"requested_skus":len(selected_ids),"dispatched_at":dispatched_at,"source_run":run_id})
        state["strategy_v2_canary_dispatched"]=True
        state["strategy_v2_canary_status"]="QUEUED"
        state["strategy_v2_canary_selected_ids"]=selected_ids
        state["strategy_v2_canary_dispatched_at"]=dispatched_at
        state["strategy_v2_canary_source_run"]=run_id
        strategy_v2_active=True

backlog.difference_update(exhausted)
state["backlog"]=sorted(backlog)
state["last_source_run"]=run_id
state["last_evaluated_at"]=datetime.now(timezone.utc).isoformat()
state["pending_ids_seen"]=len(pending_ids)
if not strategy_v2_active:
    state["retry_ids_selected"]=len(selected_ids)
state["retry_ids_remaining"]=len(backlog)
state["retry_ids_exhausted"]=sorted(set(state.get("retry_ids_exhausted",[])) | set(exhausted))
state["source_qa_hold_ids"]=sorted(source_qa_hold_ids)
state["source_qa_hold_reasons"]={k:v for k,v in state.get("source_qa_hold_reasons",{}).items() if str(k) not in manual_qa_rejected_ids}
state["source_qa_hold_reasons"].update({str(x["product_id"]):str(x.get("reason","REJECTED_SOURCE_QA")) for x in pending_rows if x.get("result")=="REJECTED_SOURCE_QA" and str(x["product_id"]) not in manual_qa_rejected_ids})

wave=(f"STRATEGY-V2-CANARY-V25-{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')}"
      if strategy_v2_active and v25_strategy else
      f"STRATEGY-V2-CANARY-V24-{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')}"
      if strategy_v2_active and v24_strategy else
      f"STRATEGY-V2-CANARY-{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')}"
      if strategy_v2_active else
      f"AUTO-RETRY-{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')}")
manifest_path=ROOT/f"MANIFEST-{wave}.json"
items=[]
for pid in selected_ids:
    item=dict(master_by_id[pid])
    rejected_sources=dashboard.get("manual_source_reject_sources",{}).get(pid,[])
    if pid in preseed_candidates_by_id:
        item["preseed_candidates"]=[preseed_candidates_by_id[pid]]
        item["preseed_hydration"]=True
    item["manual_rejected_source_urls"]=[str(x.get("source_page_url","")) for x in rejected_sources if x.get("source_page_url")]
    item["manual_rejected_source_titles"]=[str(x.get("source_title","")) for x in rejected_sources if x.get("source_title")]
    if strategy_v2_active:
        item["search_strategy_version"]=strategy_version
        item["selection_reason"]=(f"Commons-focused V2.5 concise-query strategy; retry of previous V2.4 no-clean-match cohort; Openverse disabled after zero-result provider run; exact manually rejected source URLs excluded; preview-only" if v25_strategy else f"new strategy-version canary {strategy_version}; legacy retry counters preserved; exact manually rejected source URLs excluded; Openverse broad licensed search + Wikimedia Commons simplified search; preview-only")
    else:
        item["selection_reason"]=f"pending or worker-shard recovery from prior run {run_id}; autonomous retry {attempts[pid]}/{MAX_RETRIES}; exact rejected source URLs excluded; curated source-page first when present; Bing Images fallback enabled"
    items.append(item)
manifest={
 "batch":f"GRAMSETU-{wave}",
 "created_at":datetime.now(timezone.utc).isoformat(),
 "source":(f"Strategy-version canary {strategy_version} with explicit SKU-form rules from successful V7 run {run_id}; separate strategy counter; legacy retry history preserved." if strategy_v2_active else f"Autonomous retry queue from successful V7 run {run_id}; bounded backlog from canonical 1,110-SKU master."),
 "baseline_release":master.get("baseline_release"),
 "baseline_total_skus":master.get("baseline_total_skus",1203),
 "eligible_refresh_queue":1110,
 "source_queue_size":len(items),
 "requested_skus":len(items),
 "retry_attempt_limit":1 if strategy_v2_active else MAX_RETRIES,
 "retry_wave":wave,
 "strategy_version":strategy_version if strategy_v2_active else "LEGACY-RETRY",
 "search_strategy_version":strategy_version if strategy_v2_active else "V7-LEGACY",
 "policy":{**master.get("policy",{}),"human_approval_required":True,"candidate_gallery_auto_publish":True,"review_only":True,"production_eligible":False,"rights_blocks_production":True,"rights_blocks_preview":False,"product_form_gate_version":"SKU-FORM-GATES-v7" if rule_gated_strategy else "SKU-FORM-GATES-v6"},
 "items":items
}
manifest_path.write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
execute={
 "request_id":f"gramsetu-{wave.lower()}",
 "manifest_path":str(manifest_path),
 "requested_skus":len(items),
 "worker":"scripts/gramsetu_fast_image_wave_v7.py",
 "aggregator":"scripts/gramsetu_parallel_wave_aggregate_v7.py",
 "incremental_shard_sync":"scripts/gramsetu_sync_v7_shard_neon.py",
 "final_neon_sync":"scripts/gramsetu_sync_v7_neon.py",
 "dashboard":"gramsetu/index.html",
 "source_scope":(f"{len(items)} category-diversified SKUs with an isolated strategy-version counter with explicit SKU-form rule coverage {len(items)}/{len(items)}; legacy six-attempt history untouched; source run {run_id}; canary only." if strategy_v2_active else f"{len(items)} retryable pending, no-clean-match and worker-shard recovery SKUs from prior reconciled run {run_id}; retry wave {wave}."),
 "purpose":"Zero-cost bounded autonomous retry; incremental Neon sync, consolidated Neon sync, GitHub gallery and Pages publication. No fake images or production promotion.",
 "dispatch_mode":"workflow_dispatch_from_scheduled_retry_controller",
 "updated_at":datetime.now(timezone.utc).isoformat()
}
EXECUTE.write_text(json.dumps(execute,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
STATE.write_text(json.dumps(state,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
dashboard["active_v7_wave"]={"run_id":None,"manifest_path":str(manifest_path),"requested_skus":len(items),"shards_total":20,"shards_completed":0,"status":"QUEUED","dispatcher_run_id":None,"policy_version":"BRAND-FREE-v2","product_form_gate_version":"SKU-FORM-GATES-v7" if v24_strategy else "SKU-FORM-GATES-v6","source_qa_gate":"SOURCE_QA_REJECT-v2","commons_fallback":"WIKIMEDIA-COMMONS-v2","filter_reasons_version":"V7-FILTER-REASONS-v1","strategy_version":strategy_version if strategy_v2_active else "LEGACY-RETRY","previous_wave_overlap":0}
dashboard["retry_dispatcher"]={**dashboard.get("retry_dispatcher",{}),"last_dispatcher_source_run_id":run_id,"active_v7_run_status":"QUEUED","active_manifest_path":str(manifest_path),"next_wave_limit":len(items) if strategy_v2_active else MAX_WAVE,"retry_backlog":len(backlog),"source_qa_hold_count":len(state.get("source_qa_hold_ids",[])),"next_wave_policy":(strategy_version+" + BRAND-FREE-v2 + SKU-FORM-GATES-v7 + COMMERCIAL-CC-PUBLIC-DOMAIN + SOURCE-QA-v2" if rule_gated_strategy else "BRAND-FREE-v2 + PRODUCT-ONLY-v1 + SKU-FORM-GATES-v6 + SOURCE_QA_REJECT-v2 + WIKIMEDIA-COMMONS-v1 + V7-FILTER-REASONS-v1")}
dashboard["strategy_v2_canary"]={"status":"QUEUED","strategy_version":strategy_version,"requested_skus":len(items),"selected_ids":selected_ids,"legacy_attempt_counters_preserved":True,"automatic_scale_up":False,"sku_form_rule_version":v24_rule_version if rule_gated_strategy else "LEGACY","sku_form_rule_coverage":f"{len(items)}/{len(items)}" if rule_gated_strategy else "NOT_REQUIRED"} if strategy_v2_active else dashboard.get("strategy_v2_canary",{})
dashboard["site_status"]=(f"Strategy {strategy_version} canary queued: {len(items)} SKUs; SKU-form rule coverage {len(items)}/{len(items)}; Commons-focused concise queries; Openverse disabled; 20 workers; preview-only; production eligible 0." if strategy_v2_active else f"Next retry wave queued: {len(items)} pending/no-clean-match SKUs from successful source run {run_id}; 20 workers; recovery backlog {len(backlog)}. These are bounded retry attempts, not untouched SKUs. Preview-only, production eligible 0.")
dashboard["updated_at"]=datetime.now(timezone.utc).isoformat()
Path("gramsetu/status.json").write_text(json.dumps(dashboard,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
print(json.dumps({"dispatch":"READY","source_run":run_id,"strategy_version":strategy_version if strategy_v2_active else "LEGACY-RETRY","strategy_v2_canary":strategy_v2_active,"pending_ids":len(pending_ids),"fresh_unattempted_ids_added":len(fresh_unattempted_ids),"already_hosted_preview_ids_skipped":len(hosted_preview_ids),"repo_existing_webp_sku_ids_observed":len(repo_existing_webp_ids),"preseed_hydration_ids_added":len(preseed_hydration_ids),"selected":len(items),"backlog_remaining":len(backlog),"exhausted":len(exhausted),"source_qa_hold":len(source_qa_hold_ids),"worker_failure_retry_reset":len(worker_failed_ids),"manifest":str(manifest_path),"wave":wave}))
