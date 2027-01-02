#!/usr/bin/env python3
"""Index existing GramSetu discovery leads and LGD exceptions for offline review."""

import argparse
import json
import re
import unicodedata
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit

from gramsetu_build_village_coverage import STATE_CODE, provenance, write_new_json
from gramsetu_discovery_coverage import build_coverage


def district_label(value):
    return " ".join(unicodedata.normalize("NFC", value).casefold().split())


def source_locator(value):
    if not isinstance(value, str) or not value.strip():
        return None
    value = value.strip()
    try:
        url = urlsplit(value)
        if url.scheme in {"http", "https"} and url.hostname and url.username is None and url.password is None:
            return value
    except ValueError:
        pass
    return None


def load_geographic_evidence(path, master, registry, locators):
    evidence = json.loads(path.read_text(encoding="utf-8"))
    if evidence["schema_version"] != "gramsetu-discovery-evidence/1.0":
        raise ValueError("Unsupported geographic evidence format")
    districts = {row["code"] for row in master["districts"]}
    villages = {row["lgd_village_code"]: row for row in registry["villages"]}
    collections = {"VILLAGE", "MP_FOOD", "MP_ARTS_HANDLOOM"}
    seen = set()
    for row in evidence["records"]:
        ref = row["reference_id"]
        district = row["lgd_district_code"]
        village = row.get("lgd_village_code")
        url = row["source_url"]
        if ref not in locators or district not in districts:
            raise ValueError(f"{ref}: evidence needs a known product reference and MP district")
        if not source_locator(url) or not re.fullmatch("[0-9a-f]{64}", row["snapshot_sha256"]):
            raise ValueError(f"{ref}: evidence needs an HTTP(S) source and snapshot SHA-256")
        date.fromisoformat(row["observed_on"])
        if not row["activity"].strip() or not row["observation"].strip():
            raise ValueError(f"{ref}: evidence needs an activity and observation")
        candidates = row["candidate_collections"]
        if not candidates or len(set(candidates)) != len(candidates) or set(candidates) - collections:
            raise ValueError(f"{ref}: invalid candidate collections")
        if village is not None:
            geographic_row = villages.get(village)
            if (
                geographic_row is None
                or geographic_row["district_code"] != district
                or geographic_row["lgd_category"] != "Rural"
                or geographic_row["mapping_issues"]
            ):
                raise ValueError(f"{ref}: village code must match a rural LGD row in the recorded district without mapping exceptions")
        elif "VILLAGE" in candidates:
            raise ValueError(f"{ref}: Village collection evidence needs an exact LGD village code")
        identity = (ref, district, village, url)
        if identity in seen:
            raise ValueError(f"{ref}: duplicate geographic evidence")
        seen.add(identity)
    return evidence["records"]


def build_review_queue(
    master_path, registry_path, catalogue_path, evidence_path=None, coverage_path=None, demand_path=None,
):
    master, registry, catalogue = (
        json.loads(path.read_text(encoding="utf-8"))
        for path in (master_path, registry_path, catalogue_path)
    )
    if master["state"]["code"] != STATE_CODE or registry["state_code"] != STATE_CODE:
        raise ValueError("The administrative master and village register must both use MP LGD code 23")
    if provenance(master_path) not in registry["snapshot"]["inputs"]:
        raise ValueError("The village register must be based on the supplied administrative master")

    aliases = defaultdict(set)
    for district in master["districts"]:
        for name in (district["name"], district["ui_name"]):
            aliases[district_label(name)].add(district["code"])

    records = catalogue["records"]
    ids = {record["id"] for record in records}
    if len(ids) != len(records) or any(not isinstance(value, str) or not value.strip() for value in ids):
        raise ValueError("Catalogue reference IDs must be unique and nonempty")
    products = [record for record in records if record["kind"] != "service"]
    locators = {record["id"]: source_locator(record.get("source_url")) for record in products}
    uses = Counter(url for url in locators.values() if url is not None)
    reviews = []
    for record in sorted(products, key=lambda product: product["id"]):
        location = record.get("district") or ""
        candidates = sorted(aliases.get(district_label(location), ()), key=int)
        url = locators[record["id"]]
        reference_kind = "MISSING"
        if url is not None:
            reference_kind = "SHARED_POINTER" if uses[url] > 1 else "RECORDED"
        reviews.append({
            "reference_id": record["id"],
            "recorded_location": location,
            "district_candidate_codes": candidates,
            "location_status": (
                "DISTRICT_LABEL_MATCH" if len(candidates) == 1 else
                "AMBIGUOUS_LABEL" if candidates else "UNRESOLVED_LOCATION"
            ),
            "source_url": url,
            "source_status": reference_kind,
            "discovery_status": "PENDING",
        })

    mapping_exceptions = [
        {"lgd_village_code": row["lgd_village_code"], "issues": row["mapping_issues"]}
        for row in registry["villages"] if row["mapping_issues"]
    ]
    evidence = load_geographic_evidence(evidence_path, master, registry, locators) if evidence_path else []
    inputs = [master_path, registry_path, catalogue_path]
    if evidence_path:
        inputs.append(evidence_path)
    demand_evidence = []
    if demand_path:
        if not coverage_path:
            raise ValueError("Demand evidence requires the coverage review input")
        demand_input = json.loads(demand_path.read_text(encoding="utf-8"))
        if demand_input["lgd_snapshot_date"] != registry["snapshot"]["source_date"]:
            raise ValueError("Demand evidence must target the supplied LGD snapshot")
        demand_evidence = demand_input["records"]
        if any(not source_locator(row["source_url"]) for row in demand_evidence):
            raise ValueError("Demand evidence requires an HTTP(S) source URL")
        inputs.append(demand_path)
    coverage = None
    if coverage_path:
        coverage_input = json.loads(coverage_path.read_text(encoding="utf-8"))
        if coverage_input["lgd_snapshot_date"] != registry["snapshot"]["source_date"]:
            raise ValueError("Coverage reviews must target the supplied LGD snapshot")
        if any(not source_locator(row["source_url"]) for row in coverage_input["reviews"]):
            raise ValueError("Coverage reviews require an HTTP(S) source URL")
        coverage = build_coverage(master, registry, coverage_input["reviews"], evidence, demand_evidence)
        inputs.append(coverage_path)
    report = {
        "schema_version": "gramsetu-mp-discovery-review/1.1",
        "snapshot": {
            "state_code": STATE_CODE,
            "source_date": registry["snapshot"]["source_date"],
            "inputs": [provenance(path) for path in inputs],
        },
        "summary": {
            "catalogue_references": len(records),
            "product_leads": len(reviews),
            "excluded_service_references": len(records) - len(reviews),
            "location_states": dict(Counter(row["location_status"] for row in reviews)),
            "source_states": dict(Counter(row["source_status"] for row in reviews)),
            "lgd_mapping_review_needed": len(mapping_exceptions),
            "geographic_evidence_records": len(evidence),
            "village_activity_records": sum(row.get("lgd_village_code") is not None for row in evidence),
            "discovery_reviews_completed": 0,
        },
        "geographic_evidence_records": evidence,
        "lgd_mapping_exceptions": mapping_exceptions,
        "product_leads": reviews,
    }
    if coverage is not None:
        report["coverage"] = coverage
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--master", type=Path, required=True)
    parser.add_argument("--village-register", type=Path, required=True)
    parser.add_argument("--catalogue", type=Path, required=True)
    parser.add_argument("--evidence", type=Path)
    parser.add_argument("--coverage-reviews", type=Path)
    parser.add_argument("--demand-evidence", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()

    try:
        report = build_review_queue(
            args.master, args.village_register, args.catalogue, args.evidence, args.coverage_reviews, args.demand_evidence,
        )
        write_new_json(report, args.output)
    except (ValueError, FileExistsError) as error:
        parser.error(str(error))

    print(json.dumps(report["summary"]))


if __name__ == "__main__":
    main()
