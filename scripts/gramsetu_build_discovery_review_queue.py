#!/usr/bin/env python3
"""Index existing GramSetu discovery leads and LGD exceptions for offline review."""

import argparse
import json
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import urlsplit

from gramsetu_build_village_coverage import STATE_CODE, provenance, write_new_json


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


def build_review_queue(master_path, registry_path, catalogue_path):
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
    return {
        "schema_version": "gramsetu-mp-discovery-review/1.0",
        "snapshot": {
            "state_code": STATE_CODE,
            "source_date": registry["snapshot"]["source_date"],
            "inputs": [provenance(path) for path in (master_path, registry_path, catalogue_path)],
        },
        "summary": {
            "catalogue_references": len(records),
            "product_leads": len(reviews),
            "excluded_service_references": len(records) - len(reviews),
            "location_states": dict(Counter(row["location_status"] for row in reviews)),
            "source_states": dict(Counter(row["source_status"] for row in reviews)),
            "lgd_mapping_review_needed": len(mapping_exceptions),
            "discovery_reviews_completed": 0,
        },
        "lgd_mapping_exceptions": mapping_exceptions,
        "product_leads": reviews,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--master", type=Path, required=True)
    parser.add_argument("--village-register", type=Path, required=True)
    parser.add_argument("--catalogue", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()

    try:
        report = build_review_queue(args.master, args.village_register, args.catalogue)
        write_new_json(report, args.output)
    except (ValueError, FileExistsError) as error:
        parser.error(str(error))

    print(json.dumps(report["summary"]))


if __name__ == "__main__":
    main()
