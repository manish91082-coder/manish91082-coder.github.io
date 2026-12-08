#!/usr/bin/env python3
"""Zero-cost retry dispatcher for GramSetu V7.

Reads the latest completed V7 gallery result, retries only no-clean-match SKU IDs,
caps each retry wave at 200 SKUs, and allows at most three additional retries/SKU.
An active V7 run always blocks dispatch to prevent duplicate work.
"""
import json, os, subprocess, sys
from datetime import datetime, timezone
from pathlib import Path

ROOT=Path("gramsetu/parallel-image-factory-v3")
MASTER=ROOT/"MANIFEST-1110.json"
EXECUTE=ROOT/"EXECUTE-V7.json"
STATE=ROOT/"AUTO-RETRY-STATE.json"
MAX_RETRIES=3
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
    print('{"dispatch":"SKIPPED_NO_PRIOR_V7_RUN"}')
    sys.exit(0)

latest=next((r for r in runs if r.get("status")=="completed" and r.get("conclusion")=="success"),None)
if not latest:
    print('{"dispatch":"SKIPPED_NO_SUCCESSFUL_V7_RUN"}')
    sys.exit(0)
run_id=str(latest["databaseId"])
result_path=ROOT/"runs"/run_id/"gallery"/"results.json"
if not result_path.exists():
    print(json.dumps({"dispatch":"SKIPPED_RESULTS_NOT_PUBLISHED","run_id":run_id}))
    sys.exit(0)

master=json.loads(MASTER.read_text(encoding="utf-8"))
master_by_id={str(x["product_id"]):x for x in master.get("items",[])}
results=json.loads(result_path.read_text(encoding="utf-8"))
state=json.loads(STATE.read_text(encoding="utf-8")) if STATE.exists() else {"schema_version":1,"attempts":{},"last_source_run":None}
attempts=state.setdefault("attempts",{})
pending_ids=sorted({str(x.get("product_id")) for x in results.get("pending",[]) if x.get("product_id") and str(x.get("product_id")) in master_by_id})
retry=[]
exhausted=[]
for pid in pending_ids:
    n=int(attempts.get(pid,0))
    if n<MAX_RETRIES:
        attempts[pid]=n+1
        retry.append(master_by_id[pid] | {"selection_reason":f"no clean match in prior run {run_id}; autonomous retry {n+1}/{MAX_RETRIES}"})
    else:
        exhausted.append(pid)

state["last_source_run"]=run_id
state["last_evaluated_at"]=datetime.now(timezone.utc).isoformat()
state["pending_ids_seen"]=len(pending_ids)
state["retry_ids_selected"]=min(len(retry),MAX_WAVE)
state["retry_ids_exhausted"]=sorted(set(state.get("retry_ids_exhausted",[])) | set(exhausted))
if not retry:
    STATE.write_text(json.dumps(state,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print(json.dumps({"dispatch":"NO_RETRY_IDS","source_run":run_id,"pending":len(pending_ids),"exhausted":len(exhausted)}))
    sys.exit(0)

selected=retry[:MAX_WAVE]
wave=f"AUTO-RETRY-{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')}"
manifest_path=ROOT/f"MANIFEST-{wave}.json"
manifest={
 "batch":f"GRAMSETU-{wave}",
 "created_at":datetime.now(timezone.utc).isoformat(),
 "source":f"Autonomous retry queue generated from successful V7 run {run_id}; only pending/no-clean-match IDs from canonical 1,110-SKU master.",
 "baseline_release":master.get("baseline_release"),
 "baseline_total_skus":master.get("baseline_total_skus",1203),
 "eligible_refresh_queue":1110,
 "source_queue_size":len(selected),
 "requested_skus":len(selected),
 "retry_attempt_limit":MAX_RETRIES,
 "retry_wave":wave,
 "policy":master.get("policy",{}),
 "items":selected
}
manifest_path.write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
execute={
 "request_id":f"gramsetu-{wave.lower()}",
 "manifest_path":str(manifest_path),
 "requested_skus":len(selected),
 "worker":"scripts/gramsetu_fast_image_wave_v7.py",
 "aggregator":"scripts/gramsetu_parallel_wave_aggregate_v7.py",
 "incremental_shard_sync":"scripts/gramsetu_sync_v7_shard_neon.py",
 "final_neon_sync":"scripts/gramsetu_sync_v7_neon.py",
 "dashboard":"gramsetu/index.html",
 "source_scope":f"{len(selected)} no-clean-match SKUs from prior successful run {run_id}; retry wave {wave}.",
 "purpose":"Zero-cost bounded autonomous retry. Incremental Neon sync per shard, consolidated Neon sync, GitHub gallery and Pages publication. No fake images or production promotion.",
 "dispatch_mode":"workflow_dispatch_from_scheduled_retry_controller",
 "updated_at":datetime.now(timezone.utc).isoformat()
}
EXECUTE.write_text(json.dumps(execute,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
STATE.write_text(json.dumps(state,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
print(json.dumps({"dispatch":"READY","source_run":run_id,"pending_ids":len(pending_ids),"selected":len(selected),"exhausted":len(exhausted),"manifest":str(manifest_path),"wave":wave}))
