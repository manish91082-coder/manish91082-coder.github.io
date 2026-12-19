"""Calculate offline search coverage for the pinned LGD locations."""

import re
from collections import Counter
from datetime import date

MARKETPLACE_TOPICS = ("VILLAGE", "MP_FOOD", "MP_ARTS_HANDLOOM")
DEMAND_TOPICS = (
    "GAON_SAATHI_EQUIPMENT_AND_PARTS",
    "GAON_SAATHI_FARM_INPUTS",
    "GAON_SAATHI_HOUSEHOLD_ESSENTIALS",
    "GAON_SAATHI_REPAIR_AND_RENTAL",
    "GAON_SAATHI_AUTHORIZED_REFERRALS",
)
TOPICS = MARKETPLACE_TOPICS + DEMAND_TOPICS
REVIEWED = {"EVIDENCE_FOUND", "NO_EVIDENCE_YET"}
OPEN = {"NEEDS_FOLLOW_UP", "SOURCE_UNAVAILABLE"}


def evidence_key(row, topic, checksum):
    return (row["lgd_district_code"], row.get("lgd_village_code"), topic, row["source_url"], checksum)


def build_coverage(master, registry, reviews, geographic_evidence, demand_evidence=()):
    """Keep an effective search review per exact location and topic."""
    districts = {
        row["code"]: {"lgd_district_code": row["code"], "name": row["ui_name"], "topics": {}}
        for row in master["districts"]
    }
    villages = {
        row["lgd_village_code"]: {
            "lgd_village_code": row["lgd_village_code"],
            "lgd_district_code": row["district_code"],
            "name": row["name_en"],
            "lgd_category": row["lgd_category"],
            "lgd_status": row["lgd_status"],
            "topics": {},
        }
        for row in registry["villages"]
    }
    if len(districts) != len(master["districts"]) or len(villages) != len(registry["villages"]):
        raise ValueError("Coverage needs unique district and village codes")

    evidence_keys = {
        evidence_key(row, topic, row["snapshot_sha256"])
        for row in geographic_evidence for topic in row["candidate_collections"]
    }
    demand_keys = set()
    for signal in demand_evidence:
        district = signal["lgd_district_code"]
        village = signal.get("lgd_village_code")
        location = districts.get(district) if village is None else villages.get(village)
        if location is None or location["lgd_district_code"] != district:
            raise ValueError(f"Demand evidence has an unknown or conflicting LGD location: {district}/{village}")
        kind = signal["evidence_kind"]
        if signal["topic"] not in DEMAND_TOPICS or kind not in {"PROGRAMME_CONTEXT", "DIRECT_DEMAND_SIGNAL"}:
            raise ValueError("Demand evidence needs a Gaon Saathi topic and recognised evidence kind")
        date.fromisoformat(signal["observed_on"])
        if not signal["observation"].strip() or not re.fullmatch("[0-9a-f]{64}", signal["snapshot_sha256"]):
            raise ValueError("Demand evidence needs an observation and source snapshot SHA-256")
        key = evidence_key(signal, signal["topic"], signal["snapshot_sha256"])
        if key in demand_keys:
            raise ValueError("Duplicate demand evidence for this location and topic")
        demand_keys.add(key)
        if kind == "DIRECT_DEMAND_SIGNAL":
            evidence_keys.add(key)
    for review in reviews:
        district = review["lgd_district_code"]
        village = review.get("lgd_village_code")
        topic = review["topic"]
        status = review["status"]
        location = districts.get(district) if village is None else villages.get(village)
        if location is None or location["lgd_district_code"] != district:
            raise ValueError(f"Coverage review has an unknown or conflicting LGD location: {district}/{village}")
        if topic not in TOPICS or status not in REVIEWED | OPEN:
            raise ValueError(f"Invalid coverage topic or status: {topic}/{status}")
        if topic in location["topics"]:
            raise ValueError(f"Duplicate effective coverage review: {district}/{village}/{topic}")
        date.fromisoformat(review["searched_on"])
        if not review["method"].strip() or not review["result_note"].strip() or not review["source_url"]:
            raise ValueError("Coverage review needs a method, source and result note")
        checksum = review.get("snapshot_sha256", "")
        if status in REVIEWED and not re.fullmatch("[0-9a-f]{64}", checksum):
            raise ValueError("Reviewed search needs a source snapshot SHA-256")
        if status == "EVIDENCE_FOUND" and evidence_key(review, topic, checksum) not in evidence_keys:
            raise ValueError("Evidence-found review needs a matching source snapshot at this location and topic")
        location["topics"][topic] = review

    return {
        "topics": TOPICS,
        "default_search_status": "PENDING",
        "demand_evidence": list(demand_evidence),
        "districts": list(districts.values()),
        "village_references": list(villages.values()),
        "summary": {
            "districts": summarize(districts.values()),
            "village_references": summarize(villages.values()),
            "rural_inhabitant_cohort": summarize([
                row for row in villages.values()
                if row["lgd_category"] == "Rural" and row["lgd_status"] == "Inhabitant"
            ]),
        },
    }


def summarize(locations):
    counts = {topic: Counter() for topic in TOPICS}
    any_review = 0
    for row in locations:
        has_review = False
        for topic, review in row["topics"].items():
            status = review["status"]
            counts[topic][status] += 1
            has_review |= status in REVIEWED
        any_review += has_review
    total = len(locations)
    for topic in TOPICS:
        counts[topic]["PENDING"] = total - sum(counts[topic].values())
    return {
        "canonical_ids": total,
        "ids_with_at_least_one_reviewed_topic": any_review,
        "topics": counts,
    }
