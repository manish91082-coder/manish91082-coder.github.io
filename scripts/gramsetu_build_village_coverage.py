#!/usr/bin/env python3
"""Build a read-only MP village discovery baseline from matching LGD CSV exports."""

import argparse
import csv
import hashlib
import json
import tempfile
from collections import defaultdict
from pathlib import Path

STATE_CODE = "23"

VILLAGE_FIELDS = (
    "State Code", "Village Code", "Village Version", "Village Name (In English)",
    "Village Name (In Local)", "Village Category", "Village Status",
    "District Code", "Sub-District Code",
)
BLOCK_FIELDS = (
    "State Code", "Village Code", "District Code", "Subdistrict Code",
    "Development Block Code", "District Code of Development Block",
)


def mp_rows(path, fields):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        missing = set(fields) - set(reader.fieldnames or ())
        if missing:
            raise ValueError(f"{path.name}: missing columns {', '.join(sorted(missing))}")
        for line, row in enumerate(reader, start=2):
            if row["State Code"] == STATE_CODE:
                if any(row[field] is None for field in fields):
                    raise ValueError(f"{path.name}:{line}: incomplete row")
                yield {field: row[field].strip() for field in fields}


def provenance(path):
    with path.open("rb") as stream:
        return {"file": path.name, "sha256": hashlib.file_digest(stream, "sha256").hexdigest()}


def build_register(master_path, villages_path, blocks_path):
    master = json.loads(master_path.read_text(encoding="utf-8"))
    if master["state"]["code"] != STATE_CODE:
        raise ValueError("Administrative master must be for Madhya Pradesh (LGD 23)")
    snapshot_date = master["snapshot"]["source_date"]
    if any(snapshot_date not in path.name for path in (villages_path, blocks_path)):
        raise ValueError("Use LGD extracts dated to the administrative master snapshot")

    districts = {row["code"] for row in master["districts"]}
    subdistricts = {row["code"]: row["district_code"] for row in master["subdistricts"]}
    blocks = {row["code"]: row["district_code"] for row in master["blocks"]}
    links = defaultdict(set)
    for row in mp_rows(blocks_path, BLOCK_FIELDS):
        links[row["Village Code"]].add((
            row["District Code"], row["Subdistrict Code"],
            row["Development Block Code"], row["District Code of Development Block"],
        ))

    records = {}
    for row in mp_rows(villages_path, VILLAGE_FIELDS):
        village_id = row["Village Code"]
        if not village_id.isdigit() or village_id in records:
            raise ValueError(f"Invalid or duplicate LGD village code: {village_id!r}")

        district = row["District Code"]
        subdistrict = row["Sub-District Code"]
        issues = []
        if district not in districts or subdistricts.get(subdistrict) != district:
            issues.append("DISTRICT_SUBDISTRICT_UNVERIFIED")

        block_candidates = links.get(village_id, set())
        block_code = None
        if not block_candidates:
            issues.append("BLOCK_MAPPING_MISSING")
        elif len(block_candidates) > 1:
            issues.append("BLOCK_MAPPING_AMBIGUOUS")
        else:
            link_district, link_subdistrict, candidate, block_district = next(iter(block_candidates))
            if (
                link_district == district
                and link_subdistrict == subdistrict
                and block_district == district
                and blocks.get(candidate) == district
            ):
                block_code = candidate
            else:
                issues.append("BLOCK_MAPPING_CONFLICT")

        records[village_id] = {
            "lgd_village_code": village_id,
            "lgd_village_version": row["Village Version"],
            "district_code": district,
            "subdistrict_code": subdistrict,
            "development_block_code": block_code,
            "name_en": row["Village Name (In English)"],
            "name_local": row["Village Name (In Local)"] or None,
            "lgd_category": row["Village Category"],
            "lgd_status": row["Village Status"],
            "mapping_issues": issues,
            "discovery_status": "PENDING",
        }

    if not records or {row["district_code"] for row in records.values()} != districts:
        raise ValueError("MP village extract must contain records for every district in the master")

    return {
        "schema_version": "gramsetu-mp-village-discovery/1.0",
        "state_code": STATE_CODE,
        "snapshot": {
            "source_date": snapshot_date,
            "attribution": master["snapshot"]["attribution"],
            "authority_url": master["snapshot"]["authority_url"],
            "data_license": master["snapshot"]["data_license"],
            "inputs": [provenance(path) for path in (master_path, villages_path, blocks_path)],
        },
        "summary": {
            "districts": len(districts),
            "reference_villages": len(records),
            "mapping_review_needed": sum(bool(row["mapping_issues"]) for row in records.values()),
            "orphaned_block_mapping_ids": sorted(links.keys() - records.keys(), key=int),
            "discovery_reviewed": 0,
        },
        "villages": [records[key] for key in sorted(records, key=int)],
    }


def write_new_json(report, output):
    # Keep existing records intact and publish the new file only after writing it in full.
    with tempfile.NamedTemporaryFile(
        mode="w", encoding="utf-8", dir=output.parent, delete=False
    ) as stream:
        temporary_path = Path(stream.name)
        try:
            json.dump(report, stream, ensure_ascii=False, separators=(",", ":"))
            stream.write("\n")
            stream.close()
            output.hardlink_to(temporary_path)
        finally:
            temporary_path.unlink()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--master", type=Path, required=True)
    parser.add_argument("--villages", type=Path, required=True)
    parser.add_argument("--villages-by-block", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()

    try:
        report = build_register(args.master, args.villages, args.villages_by_block)
    except ValueError as error:
        parser.error(str(error))

    try:
        write_new_json(report, args.output)
    except FileExistsError:
        parser.error(f"Output already exists: {args.output}")

    print(json.dumps(report["summary"]))


if __name__ == "__main__":
    main()
