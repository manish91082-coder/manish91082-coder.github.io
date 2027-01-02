import json
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from check_gramsetu_release_packet import CITY_MVP, EVIDENCE, check_city_readiness_binding, check_packet, fingerprint


class ReleasePacketTest(unittest.TestCase):
    def setUp(self):
        self.commit = "b" * 40
        self.deployment = "dpl_SyntheticPreview"
        self.now = datetime(2026, 12, 20, 12, tzinfo=timezone.utc)
        self.roster = {
            "synthetic-tech": {"role": "TECH", "name": "Synthetic Technical Reviewer"},
            "synthetic-ops": {"role": "OPERATIONS", "name": "Synthetic Operations Reviewer"},
        }
        candidate = {
            "version": "synthetic-rc1", "commit": self.commit, "deployment": self.deployment,
            "scope": [
                {"journey": "CITY_FRANCHISE", "pin": "456001", "locality": "Synthetic city", "service": "Pickup",
                 "payment_method": "Test payment", "daily_limit": 3},
                {"journey": "GAON_SAATHI", "pin": "456550", "locality": "Synthetic village", "service": "Supplies",
                 "payment_method": "Test payment", "daily_limit": 2},
            ],
        }
        candidate_key = fingerprint(candidate)
        evidence = [
            {"kind": kind, "journey": journey, "result": "PASS", "completed_at": "2026-12-20T09:00:00+00:00",
             "reference": f"synthetic-evidence/{kind}/{journey}", "candidate_fingerprint": candidate_key}
            for kind, journey in sorted(EVIDENCE)
        ]
        approvals = [
            {**reviewer, "reviewer_id": reviewer_id, "decision": "APPROVED", "approved_at": "2026-12-20T11:00:00+00:00",
             "written_reference": f"synthetic-approval/{reviewer_id}", "candidate_fingerprint": candidate_key,
             "evidence_fingerprint": fingerprint(evidence)}
            for reviewer_id, reviewer in self.roster.items()
        ]
        self.packet = {"candidate": candidate, "evidence": evidence, "approvals": approvals}

    def check(self):
        return check_packet(self.packet, self.roster, self.commit, self.deployment, self.now)

    def test_complete_packet_only_requests_manual_review(self):
        self.assertEqual(self.check(), [])
        now = datetime.now(timezone.utc)
        for item in self.packet["evidence"]:
            item["completed_at"] = (now - timedelta(hours=1)).isoformat()
        for approval in self.packet["approvals"]:
            approval["approved_at"] = now.isoformat()
            approval["evidence_fingerprint"] = fingerprint(self.packet["evidence"])
        with tempfile.TemporaryDirectory() as directory:
            packet, roster = (Path(directory) / name for name in ("packet.json", "roster.json"))
            packet.write_text(json.dumps(self.packet), encoding="utf-8")
            roster.write_text(json.dumps(self.roster), encoding="utf-8")
            result = subprocess.run([sys.executable, str(Path(__file__).with_name("check_gramsetu_release_packet.py")),
                                     str(packet), str(roster), "--expected-commit", self.commit,
                                     "--expected-deployment", self.deployment], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stdout)
        verdict = json.loads(result.stdout)
        self.assertEqual(verdict["status"], "PACKET_COMPLETE_FOR_MANUAL_RELEASE_REVIEW")
        self.assertIs(verdict["production_ready"], False)

    def prepare_city_rehearsal(self):
        candidate = self.packet["candidate"]
        candidate["milestone"] = CITY_MVP
        candidate["scope"] = candidate["scope"][:1]
        candidate_key = fingerprint(candidate)
        self.packet["evidence"] = [row for row in self.packet["evidence"] if row["journey"] == "CITY_FRANCHISE"]
        for row in self.packet["evidence"]:
            row["candidate_fingerprint"] = candidate_key
        for approval in self.packet["approvals"]:
            approval["candidate_fingerprint"] = candidate_key
            approval["evidence_fingerprint"] = fingerprint(self.packet["evidence"])

    def test_city_only_is_explicit_and_cannot_satisfy_the_integrated_gate(self):
        self.prepare_city_rehearsal()
        self.assertEqual(check_packet(self.packet, self.roster, self.commit, self.deployment,
                                      self.now, milestone=CITY_MVP), [])
        errors = self.check()
        self.assertTrue(any("milestone" in issue for issue in errors))
        self.assertTrue(any("Gaon Saathi" in issue for issue in errors))
        self.assertTrue(any("Hosted E2E and field rehearsal" in issue for issue in errors))

    def test_city_rehearsal_still_requires_named_milestone_field_proof_and_two_people(self):
        self.prepare_city_rehearsal()
        self.packet["candidate"].pop("milestone")
        self.packet["evidence"] = [row for row in self.packet["evidence"] if row["kind"] != "FIELD_REHEARSAL"]
        self.packet["approvals"] = self.packet["approvals"][:1]
        errors = check_packet(self.packet, self.roster, self.commit, self.deployment, self.now, milestone=CITY_MVP)
        self.assertTrue(any("milestone" in issue for issue in errors))
        self.assertTrue(any("field rehearsal" in issue for issue in errors))
        self.assertTrue(any("Independent written" in issue for issue in errors))

    def link_city_readiness_fixture(self):
        self.prepare_city_rehearsal()
        candidate = self.packet["candidate"]
        candidate["scope"][0].update({"payment_method": "ONLINE", "category": "VILLAGE_NONFOOD"})
        source = {"mode": "CITY_COMMERCIAL_CANDIDATE", "commit": self.commit,
                  "deployment": self.deployment, "origin": "https://candidate.invalid",
                  "scope": [dict(candidate["scope"][0])]}
        source_key = fingerprint(source)
        evidence = {row["kind"]: row for row in self.packet["evidence"]}
        reports = [
            {"kind": "HOSTED_CITY_E2E", "layer": "HOSTED_SYNTHETIC", "reference": evidence["HOSTED_E2E"]["reference"]},
            {"kind": "REAL_FIELD_REHEARSAL", "layer": "PHYSICAL_FIELD", "reference": evidence["FIELD_REHEARSAL"]["reference"]},
            {"kind": "ACTUAL_PROVIDER_SANDBOX", "layer": "PROVIDER_SANDBOX", "reference": "synthetic/provider-report"},
        ]
        for row in reports:
            row.update({"candidate_fingerprint": source_key, "result": "PASS"})
        candidate.update({"readiness_candidate_fingerprint": source_key,
                          "readiness_evidence_fingerprint": fingerprint({"evidence": reports, "scope_evidence": []})})
        for row in self.packet["evidence"]:
            row["candidate_fingerprint"] = fingerprint(candidate)
        return {"packet_version": 2, "candidate": source, "evidence": reports, "scope_evidence": []}

    def test_city_readiness_binding_rejects_changed_scope_and_mock_provider_report(self):
        readiness = self.link_city_readiness_fixture()
        self.assertEqual(check_city_readiness_binding(self.packet, readiness), [])
        readiness["candidate"]["scope"][0]["daily_limit"] += 1
        self.assertTrue(any("same complete scope" in error for error in check_city_readiness_binding(self.packet, readiness)))
        readiness["candidate"]["scope"][0]["daily_limit"] -= 1
        readiness["evidence"][2]["layer"] = "MOCK_PROVIDER"
        errors = check_city_readiness_binding(self.packet, readiness)
        self.assertTrue(any("actual provider sandbox" in error for error in errors))
        self.assertTrue(any("complete readiness evidence" in error for error in errors))

    def test_city_readiness_binding_rejects_another_origin_and_report(self):
        readiness = self.link_city_readiness_fixture()
        readiness["candidate"]["origin"] = "https://different.invalid"
        self.assertTrue(any("including its origin" in error for error in check_city_readiness_binding(self.packet, readiness)))
        readiness["candidate"]["origin"] = "https://candidate.invalid"
        readiness["evidence"][0]["reference"] = "synthetic/another-hosted-run"
        self.assertTrue(any("same HOSTED_E2E" in error for error in check_city_readiness_binding(self.packet, readiness)))

    def test_city_rehearsal_cli_reports_a_non_release_status(self):
        readiness = self.link_city_readiness_fixture()
        now = datetime.now(timezone.utc)
        for row in self.packet["evidence"]:
            row["completed_at"] = (now - timedelta(hours=1)).isoformat()
        for approval in self.packet["approvals"]:
            approval["approved_at"] = now.isoformat()
            approval["candidate_fingerprint"] = fingerprint(self.packet["candidate"])
            approval["evidence_fingerprint"] = fingerprint(self.packet["evidence"])
        with tempfile.TemporaryDirectory() as directory:
            packet, roster = (Path(directory) / name for name in ("packet.json", "roster.json"))
            packet.write_text(json.dumps(self.packet), encoding="utf-8")
            roster.write_text(json.dumps(self.roster), encoding="utf-8")
            readiness_path = Path(directory) / "readiness.json"
            readiness_path.write_text(json.dumps(readiness), encoding="utf-8")
            result = subprocess.run([sys.executable, str(Path(__file__).with_name("check_gramsetu_release_packet.py")),
                                     str(packet), str(roster), "--expected-commit", self.commit,
                                     "--expected-deployment", self.deployment, "--milestone", CITY_MVP,
                                     "--readiness-packet", str(readiness_path)],
                                    capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stdout)
        verdict = json.loads(result.stdout)
        self.assertEqual(verdict["status"], "CITY_MVP_PACKET_COMPLETE_FOR_MANUAL_REHEARSAL")
        self.assertEqual(verdict["milestone"], CITY_MVP)
        self.assertIs(verdict["production_ready"], False)

    def test_missing_field_evidence_and_missing_second_approval_are_independent(self):
        self.packet["evidence"] = [row for row in self.packet["evidence"] if row["kind"] != "FIELD_REHEARSAL"]
        self.packet["approvals"] = self.packet["approvals"][:1]
        self.assertTrue(any("field rehearsal" in issue for issue in self.check()))
        self.assertTrue(any("Independent written" in issue for issue in self.check()))

    def test_new_build_and_scope_do_not_inherit_approvals(self):
        self.packet["candidate"]["commit"] = "c" * 40
        self.packet["candidate"]["scope"][0]["daily_limit"] += 1
        errors = self.check()
        self.assertTrue(any("full Git SHA" in issue for issue in errors))
        self.assertTrue(any("Approval row" in issue for issue in errors))

    def test_wrong_preview_and_changed_payment_method_require_new_evidence(self):
        self.packet["candidate"]["deployment"] = "dpl_Wrong"
        self.packet["candidate"]["scope"][0]["payment_method"] = "Another synthetic mode"
        self.assertTrue(any("Preview deployment" in issue for issue in self.check()))
        self.assertTrue(any("Evidence row" in issue for issue in self.check()))

    def test_same_person_or_written_record_cannot_fill_both_roles(self):
        ops = self.packet["approvals"][1]
        self.roster["SYNTHETIC-TECH"] = self.roster["synthetic-ops"]
        ops["reviewer_id"] = "SYNTHETIC-TECH"
        self.assertTrue(any("separate person" in issue for issue in self.check()))
        ops["reviewer_id"] = "synthetic-ops"
        ops["written_reference"] = self.packet["approvals"][0]["written_reference"]
        self.assertTrue(any("separate person" in issue for issue in self.check()))

    def test_replaced_report_or_early_signature_needs_review(self):
        self.packet["evidence"][0]["reference"] = "synthetic-alternate-report"
        self.assertTrue(any("exact candidate and evidence" in issue for issue in self.check()))
        approval = self.packet["approvals"][0]
        approval["evidence_fingerprint"] = fingerprint(self.packet["evidence"])
        approval["approved_at"] = "2026-12-20T08:00:00+00:00"
        self.assertTrue(any("Approval row 1" in issue for issue in self.check()))

    def test_malformed_scope_invalid_role_and_booleans_are_rejected(self):
        self.packet["candidate"]["scope"][0]["daily_limit"] = True
        self.packet["candidate"]["scope"][1]["journey"] = []
        self.packet["approvals"][0]["role"] = "FRANCHISE"
        errors = self.check()
        self.assertTrue(any("Scope row 1" in issue for issue in errors))
        self.assertTrue(any("Scope row 2" in issue for issue in errors))
        self.assertTrue(any("trusted roster" in issue for issue in errors))


if __name__ == "__main__":
    unittest.main()
