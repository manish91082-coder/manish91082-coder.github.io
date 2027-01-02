"""Regression tests for the offline geographic evidence boundary."""

import json
import tempfile
import unittest
from pathlib import Path

from gramsetu_build_discovery_review_queue import load_geographic_evidence


class GeographicEvidenceTest(unittest.TestCase):
    def setUp(self):
        self.master = {"districts": [{"code": "391"}, {"code": "639"}]}
        self.registry = {"villages": [{
            "lgd_village_code": "500197",
            "district_code": "391",
            "lgd_category": "Rural",
            "mapping_issues": [],
        }]}
        self.products = {"MP-0004": None}
        self.record = {
            "reference_id": "MP-0004",
            "lgd_district_code": "391",
            "lgd_village_code": "500197",
            "activity": "WEAVING",
            "observation": "The source describes village weaving activity.",
            "candidate_collections": ["VILLAGE", "MP_ARTS_HANDLOOM"],
            "source_url": "https://example.org/handloom",
            "observed_on": "2026-12-18",
            "snapshot_sha256": "a" * 64,
        }

    def load(self, records):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "evidence.json"
            path.write_text(json.dumps({
                "schema_version": "gramsetu-discovery-evidence/1.0",
                "records": records,
            }), encoding="utf-8")
            return load_geographic_evidence(path, self.master, self.registry, self.products)

    def test_exact_rural_activity_can_be_reviewed_for_both_collections(self):
        self.assertEqual(self.load([self.record]), [self.record])

    def test_district_context_does_not_qualify_for_village(self):
        del self.record["lgd_village_code"]
        with self.assertRaisesRegex(ValueError, "exact LGD village code"):
            self.load([self.record])
        self.record["candidate_collections"] = ["MP_ARTS_HANDLOOM"]
        self.assertEqual(self.load([self.record]), [self.record])

    def test_unresolved_or_conflicting_village_is_rejected(self):
        for field, value in (
            ("lgd_category", "Urban"),
            ("district_code", "639"),
            ("mapping_issues", ["BLOCK_MAPPING_CONFLICT"]),
        ):
            with self.subTest(field=field):
                row = self.registry["villages"][0]
                original = row[field]
                row[field] = value
                try:
                    with self.assertRaisesRegex(ValueError, "village code must match"):
                        self.load([self.record])
                finally:
                    row[field] = original

    def test_duplicate_evidence_does_not_count_twice(self):
        with self.assertRaisesRegex(ValueError, "duplicate geographic evidence"):
            self.load([self.record, self.record.copy()])


if __name__ == "__main__":
    unittest.main()
