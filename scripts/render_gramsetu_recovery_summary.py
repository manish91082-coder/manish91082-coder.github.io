#!/usr/bin/env python3
"""Render the aggregate disposable recovery evidence in a CI job summary."""

import argparse
import json
import math
import re
from pathlib import Path


def render(recovery, load, commit):
    if not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise ValueError("Expected an exact source commit")
    for report in (recovery, load):
        if report.get("schema_version") != 1:
            raise ValueError("Unsupported recovery evidence format")
        if report.get("tested_commit") != commit or report.get("mode") != "DISPOSABLE_SYNTHETIC_QA":
            raise ValueError("Reports must describe this disposable recovery commit")
    if load.get("transport") != "LOOPBACK_POSTGREST":
        raise ValueError("Expected loopback read load evidence")

    labels = {
        "CITY_FRANCHISE": "City franchise Finance",
        "GAON_SAATHI": "Gaon Saathi Finance",
        "OPERATIONS": "Operations summary",
        "FINANCE_DENIED": "Operations denied Finance",
        "OPERATIONS_DENIED": "Finance denied Operations",
    }
    expected = {(label, clients) for clients in (1, 4, 8) for label in labels}
    metrics = {}
    for row in load["results"]:
        key = row["case"], row["clients"]
        if key not in expected or key in metrics or row["samples"] != row["clients"] * 20:
            raise ValueError("Invalid or repeated read load case")
        values = (row["p50_ms"], row["p95_ms"])
        if not all(type(value) in (float, int) and math.isfinite(value) for value in values):
            raise ValueError("Timing must be finite")
        if not 0 <= values[0] <= values[1]:
            raise ValueError("Timing percentiles are out of order")
        metrics[key] = row
    if set(metrics) != expected or load["timed_requests"] != sum(row["samples"] for row in metrics.values()):
        raise ValueError("Incomplete read load measurements")

    parity = recovery["storage_parity"]
    if parity.get("security_metadata") != "PASS" or not all(
        type(parity.get(field)) is int and parity[field] > 0 for field in ("rows", "tables")
    ):
        raise ValueError("Invalid storage parity evidence")
    if recovery.get("restored_support_handoff") != "PASS":
        raise ValueError("Missing restored Support handoff")
    times = ("backup_ms", "restore_ms", "verification_ms")
    if not all(type(recovery.get(key)) is int and recovery[key] >= 0 for key in times):
        raise ValueError("Invalid recovery timings")
    result = [
        "## Disposable GramSetu database recovery",
        "",
        f"Commit `{commit}` restored {parity['rows']} synthetic rows across {parity['tables']} tables.",
        "Security metadata parity and the restored Support handoff passed.",
        f"Backup took {recovery['backup_ms']} ms, restore took {recovery['restore_ms']} ms, "
        f"and post-restore verification took {recovery['verification_ms']} ms.",
        "",
        f"The loopback runner checked {load['timed_requests']:,} timed requests.",
        "Timings describe this CI runner.",
        "",
        "| Check | Clients | Requests | p50 (ms) | p95 (ms) |",
        "| --- | ---: | ---: | ---: | ---: |",
    ]
    for clients in (1, 4, 8):
        for key, label in labels.items():
            row = metrics[key, clients]
            result.append(f"| {label} | {clients} | {row['samples']} | {row['p50_ms']:.2f} | {row['p95_ms']:.2f} |")
    return "\n".join(result) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--recovery", type=Path, required=True)
    parser.add_argument("--read-load", type=Path, required=True)
    parser.add_argument("--commit", required=True)
    args = parser.parse_args()
    recovery = json.loads(args.recovery.read_text(encoding="utf-8"))
    load = json.loads(args.read_load.read_text(encoding="utf-8"))
    print(render(recovery, load, args.commit), end="")


if __name__ == "__main__":
    main()
