"""Check a reviewed release packet locally. This command cannot authorize a deployment."""

import argparse
import hashlib
import json
import re
from datetime import datetime, timezone
from pathlib import Path


JOURNEYS = {"CITY_FRANCHISE", "GAON_SAATHI"}
EVIDENCE = {(kind, journey) for kind in ("HOSTED_E2E", "FIELD_REHEARSAL") for journey in JOURNEYS}
ROLES = {"TECH", "OPERATIONS"}
INTEGRATED = "INTEGRATED"
CITY_MVP = "CITY_MVP"


def fingerprint(value):
    canonical = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)
    return hashlib.sha256(canonical.encode()).hexdigest()


def label(value):
    return isinstance(value, str) and bool(value.strip()) and value == value.strip()


def timestamp(value):
    if not isinstance(value, str):
        return None
    try:
        result = datetime.fromisoformat(value)
    except ValueError:
        return None
    return result if result.utcoffset() is not None else None


def check_packet(packet, reviewer_roster, expected_commit, expected_deployment, now, *, milestone=INTEGRATED):
    if milestone not in (INTEGRATED, CITY_MVP):
        return ["Select a supported release milestone."]
    required_journeys = {"CITY_FRANCHISE"} if milestone == CITY_MVP else JOURNEYS
    required_evidence = {key for key in EVIDENCE if key[1] in required_journeys}
    if not isinstance(packet, dict) or not isinstance(reviewer_roster, dict):
        return ["Packet and trusted reviewer roster must be JSON objects."]
    errors = []
    candidate = packet.get("candidate")
    if not isinstance(candidate, dict):
        return ["Candidate is missing."]
    if candidate.get("milestone", INTEGRATED) != milestone:
        errors.append("Candidate milestone must match the independently selected milestone.")
    if not label(candidate.get("version")):
        errors.append("Candidate version is missing.")
    if not re.fullmatch(r"[0-9a-f]{40}", expected_commit) or candidate.get("commit") != expected_commit:
        errors.append("Candidate commit must match the independently checked full Git SHA.")
    if not re.fullmatch(r"dpl_[A-Za-z0-9]+", expected_deployment) or candidate.get("deployment") != expected_deployment:
        errors.append("Candidate deployment must match the independently checked Preview deployment.")

    scope = candidate.get("scope")
    keys = set()
    if not isinstance(scope, list) or not scope:
        errors.append("Candidate pilot scope is missing.")
        scope = []
    for position, entry in enumerate(scope, 1):
        if not isinstance(entry, dict) or not all(label(entry.get(field)) for field in (
            "journey", "pin", "locality", "service", "payment_method"
        )) or entry["journey"] not in JOURNEYS or not re.fullmatch(r"[1-9][0-9]{5}", entry["pin"]) or (
            type(entry.get("daily_limit")) is not int or entry["daily_limit"] <= 0
        ):
            errors.append(f"Scope row {position} needs a supported journey, exact PIN, locality, service, payment method and positive daily limit.")
            continue
        key = (entry["journey"], entry["pin"], entry["service"].casefold())
        if key in keys:
            errors.append(f"Scope row {position} repeats the same journey, PIN and service.")
        keys.add(key)
    if {key[0] for key in keys} != required_journeys:
        required_scope = "city franchise only" if milestone == CITY_MVP else "city franchise and Gaon Saathi"
        errors.append(f"The pilot scope must cover {required_scope}.")

    candidate_key = fingerprint(candidate)
    evidence = packet.get("evidence")
    if not isinstance(evidence, list):
        evidence = []
    evidence_keys, evidence_refs, evidence_times = set(), set(), []
    for position, item in enumerate(evidence, 1):
        if not isinstance(item, dict) or not all(label(item.get(field)) for field in ("kind", "journey", "reference")):
            errors.append(f"Evidence row {position} needs a kind, journey and original report reference.")
            continue
        key = item["kind"], item["journey"]
        reviewed_at = timestamp(item.get("completed_at"))
        if (key not in required_evidence or item.get("result") != "PASS" or item.get("candidate_fingerprint") != candidate_key
            or not reviewed_at or reviewed_at > now):
            errors.append(f"Evidence row {position} must be passing, dated and tied to the exact candidate.")
            continue
        if key in evidence_keys or item["reference"] in evidence_refs:
            errors.append(f"Evidence row {position} duplicates a report or evidence category.")
        evidence_keys.add(key)
        evidence_refs.add(item["reference"])
        evidence_times.append(reviewed_at)
    if evidence_keys != required_evidence:
        errors.append("Hosted E2E and field rehearsal reports are required for each journey.")

    approvals = packet.get("approvals")
    if not isinstance(approvals, list):
        approvals = []
    approval_roles, approval_people, approval_refs = set(), set(), set()
    evidence_key = fingerprint(evidence)
    for position, approval in enumerate(approvals, 1):
        if not isinstance(approval, dict) or not all(label(approval.get(field)) for field in (
            "role", "reviewer_id", "name", "written_reference"
        )):
            errors.append(f"Approval row {position} needs the role, responsible person's identity and written record.")
            continue
        role, person, reference = approval["role"], approval["reviewer_id"], approval["written_reference"]
        reviewer = reviewer_roster.get(person)
        if (role not in ROLES or not isinstance(reviewer, dict) or reviewer.get("name") != approval["name"]
            or reviewer.get("role") != role):
            errors.append(f"Approval row {position} does not match the trusted roster for that role.")
            continue
        person_key = person.casefold()
        if role in approval_roles or person_key in approval_people or reference in approval_refs or reference in evidence_refs:
            errors.append(f"Approval row {position} must come from a separate person, role and written record.")
            continue
        approved_at = timestamp(approval.get("approved_at"))
        if (approval.get("decision") != "APPROVED" or approval.get("candidate_fingerprint") != candidate_key
            or approval.get("evidence_fingerprint") != evidence_key or not approved_at or approved_at > now
            or any(approved_at < completed for completed in evidence_times)):
            errors.append(f"Approval row {position} must follow the reviewed evidence and cover the exact candidate and evidence.")
            continue
        approval_roles.add(role)
        approval_people.add(person_key)
        approval_refs.add(reference)
    if approval_roles != ROLES:
        errors.append("Independent written approvals from Tech and Operations are required.")
    return errors


def check_city_readiness_binding(packet, readiness):
    """Cross-check two prepared packets without certifying their report contents."""
    candidate = packet.get("candidate") if isinstance(packet, dict) else None
    source = readiness.get("candidate") if isinstance(readiness, dict) else None
    if (not isinstance(candidate, dict) or candidate.get("milestone") != CITY_MVP
            or not isinstance(source, dict) or source.get("mode") != "CITY_COMMERCIAL_CANDIDATE"
            or readiness.get("packet_version") != 2):
        return ["City rehearsal and current City readiness packets are required."]

    errors = []
    if any(candidate.get(field) != source.get(field) for field in ("commit", "deployment")):
        errors.append("City readiness must use the same commit and deployment as the rehearsal.")
    source_key = fingerprint(source)
    if candidate.get("readiness_candidate_fingerprint") != source_key:
        errors.append("City rehearsal must bind the complete readiness candidate, including its origin.")
    scope, source_scope = candidate.get("scope"), source.get("scope")
    if (not isinstance(scope, list) or not isinstance(source_scope, list) or not scope
            or sorted(map(fingerprint, scope)) != sorted(map(fingerprint, source_scope))):
        errors.append("City readiness and rehearsal must use the same complete scope rows.")

    reports, coverage = readiness.get("evidence"), readiness.get("scope_evidence")
    evidence = packet.get("evidence")
    if not all(isinstance(rows, list) and all(isinstance(row, dict) for row in rows)
               for rows in (reports, coverage, evidence)):
        return errors + ["City readiness and rehearsal evidence lists are required."]
    if candidate.get("readiness_evidence_fingerprint") != fingerprint({"evidence": reports, "scope_evidence": coverage}):
        errors.append("City rehearsal must bind the complete readiness evidence set.")

    def same_report(kind, layer, expected_ref=None):
        matches = [row for row in reports if row.get("kind") == kind]
        if len(matches) != 1:
            return False
        row = matches[0]
        return (row.get("candidate_fingerprint") == source_key and row.get("layer") == layer
                and row.get("result") == "PASS" and label(row.get("reference"))
                and (expected_ref is None or row["reference"] == expected_ref))

    for kind, readiness_kind, layer in (
        ("HOSTED_E2E", "HOSTED_CITY_E2E", "HOSTED_SYNTHETIC"),
        ("FIELD_REHEARSAL", "REAL_FIELD_REHEARSAL", "PHYSICAL_FIELD"),
    ):
        rows = [row for row in evidence if row.get("kind") == kind and row.get("journey") == "CITY_FRANCHISE"]
        if len(rows) != 1 or not label(rows[0].get("reference")) or not same_report(readiness_kind, layer, rows[0]["reference"]):
            errors.append(f"City readiness and rehearsal must reference the same {kind} report.")
    if isinstance(source_scope, list) and any(isinstance(row, dict) and row.get("payment_method") == "ONLINE"
                                             for row in source_scope):
        if not same_report("ACTUAL_PROVIDER_SANDBOX", "PROVIDER_SANDBOX"):
            errors.append("Online City scope requires actual provider sandbox evidence in the readiness packet.")
    return errors


def read_json(path):
    def object_from_pairs(pairs):
        value = dict(pairs)
        if len(value) != len(pairs):
            raise ValueError("JSON contains duplicate object keys.")
        return value

    return json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=object_from_pairs)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("packet", type=Path)
    parser.add_argument("reviewer_roster", type=Path)
    parser.add_argument("--expected-commit", required=True)
    parser.add_argument("--expected-deployment", required=True)
    parser.add_argument("--milestone", choices=(INTEGRATED, CITY_MVP), default=INTEGRATED)
    parser.add_argument("--readiness-packet", type=Path, help="Cross-check a City MVP rehearsal with its readiness packet.")
    args = parser.parse_args()
    if args.readiness_packet and args.milestone != CITY_MVP:
        parser.error("--readiness-packet is only for the CITY_MVP rehearsal.")
    fingerprints = {}
    try:
        packet = read_json(args.packet)
        if isinstance(packet, dict) and isinstance(packet.get("candidate"), dict):
            fingerprints["candidate_fingerprint"] = fingerprint(packet["candidate"])
        if isinstance(packet, dict) and isinstance(packet.get("evidence"), list):
            fingerprints["evidence_fingerprint"] = fingerprint(packet["evidence"])
        errors = check_packet(packet, read_json(args.reviewer_roster), args.expected_commit,
                              args.expected_deployment, datetime.now(timezone.utc), milestone=args.milestone)
        if args.readiness_packet:
            errors.extend(check_city_readiness_binding(packet, read_json(args.readiness_packet)))
    except (OSError, ValueError) as error:
        errors = [f"Release packet could not be checked: {error}"]
    complete_status = ("CITY_MVP_PACKET_COMPLETE_FOR_MANUAL_REHEARSAL" if args.milestone == CITY_MVP
                       else "PACKET_COMPLETE_FOR_MANUAL_RELEASE_REVIEW")
    print(json.dumps({"status": "INCOMPLETE" if errors else complete_status,
                      "milestone": args.milestone, "production_ready": False,
                      "issues": errors, **fingerprints}, ensure_ascii=False, indent=2))
    return int(bool(errors))


if __name__ == "__main__":
    raise SystemExit(main())
