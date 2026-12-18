"""Search coverage follows canonical locations, explicit reviews and topics."""

import unittest

from gramsetu_discovery_coverage import build_coverage


class GeographicCoverageTest(unittest.TestCase):
    def setUp(self):
        self.master = {"districts": [
            {"code": "391", "ui_name": "Ashoknagar"},
            {"code": "429", "ui_name": "Shahdol"},
        ]}
        self.registry = {"villages": [
            {
                "lgd_village_code": "500197", "district_code": "391",
                "name_en": "Pranpur", "lgd_category": "Rural", "lgd_status": "Inhabitant",
            },
            {
                "lgd_village_code": "501328", "district_code": "429",
                "name_en": "Chatwai", "lgd_category": "Rural", "lgd_status": "Inhabitant",
            },
        ]}
        self.evidence = [{
            "lgd_district_code": "391", "lgd_village_code": "500197",
            "candidate_collections": ["VILLAGE", "MP_ARTS_HANDLOOM"],
            "source_url": "https://example.org/pranpur", "snapshot_sha256": "a" * 64,
        }]
        self.review = {
            "lgd_district_code": "391", "lgd_village_code": "500197",
            "topic": "VILLAGE", "status": "EVIDENCE_FOUND", "searched_on": "2026-12-18",
            "method": "DIRECT_OFFICIAL_SOURCE_REVIEW_WITH_LGD_CROSS_CHECK",
            "result_note": "The source documents weaving in this location.",
            "source_url": "https://example.org/pranpur", "snapshot_sha256": "a" * 64,
        }

    def build(self, reviews):
        return build_coverage(self.master, self.registry, reviews, self.evidence)

    def test_source_alone_leaves_all_locations_pending(self):
        report = self.build([])
        self.assertEqual(report["summary"]["village_references"]["ids_with_at_least_one_reviewed_topic"], 0)
        self.assertEqual(report["summary"]["village_references"]["topics"]["VILLAGE"]["PENDING"], 2)

    def test_two_topics_at_one_village_count_one_canonical_id(self):
        report = self.build([self.review, dict(self.review, topic="MP_ARTS_HANDLOOM")])
        self.assertEqual(report["summary"]["village_references"]["ids_with_at_least_one_reviewed_topic"], 1)
        self.assertEqual(report["summary"]["districts"]["ids_with_at_least_one_reviewed_topic"], 0)
        self.assertEqual(report["summary"]["village_references"]["topics"]["GAON_SAATHI_REPAIR_AND_RENTAL"]["PENDING"], 2)

    def test_open_search_does_not_increase_review_count(self):
        report = self.build([dict(self.review, status="SOURCE_UNAVAILABLE")])
        coverage = report["summary"]["village_references"]
        self.assertEqual(coverage["ids_with_at_least_one_reviewed_topic"], 0)
        self.assertEqual(coverage["topics"]["VILLAGE"]["SOURCE_UNAVAILABLE"], 1)

    def test_wrong_scope_and_unmatched_evidence_are_rejected(self):
        with self.assertRaisesRegex(ValueError, "conflicting LGD location"):
            self.build([dict(self.review, lgd_district_code="429")])
        with self.assertRaisesRegex(ValueError, "matching source snapshot"):
            self.build([dict(self.review, lgd_village_code=None)])
        with self.assertRaisesRegex(ValueError, "matching source snapshot"):
            self.build([dict(self.review, snapshot_sha256="b" * 64)])

    def test_review_with_no_evidence_still_needs_a_source_snapshot(self):
        with self.assertRaisesRegex(ValueError, "source snapshot SHA-256"):
            self.build([dict(self.review, status="NO_EVIDENCE_YET", snapshot_sha256="")])
        coverage = self.build([dict(self.review, status="NO_EVIDENCE_YET")])
        rural = coverage["summary"]["rural_inhabitant_cohort"]
        self.assertEqual(rural["topics"]["VILLAGE"]["NO_EVIDENCE_YET"], 1)

    def test_programme_context_is_retained_as_follow_up_without_demand_credit(self):
        topic = "GAON_SAATHI_EQUIPMENT_AND_PARTS"
        signal = {
            "lgd_district_code": "391", "topic": topic, "evidence_kind": "PROGRAMME_CONTEXT",
            "observed_on": "2026-12-18", "observation": "A district equipment programme is listed.",
            "source_url": self.review["source_url"], "snapshot_sha256": "a" * 64,
        }
        review = dict(self.review, lgd_village_code=None, topic=topic, status="NEEDS_FOLLOW_UP")
        report = build_coverage(self.master, self.registry, [review], self.evidence, [signal])
        self.assertEqual(report["demand_evidence"], [signal])
        self.assertEqual(report["summary"]["districts"]["topics"][topic]["NEEDS_FOLLOW_UP"], 1)
        self.assertEqual(report["summary"]["districts"]["ids_with_at_least_one_reviewed_topic"], 0)
        self.assertEqual(report["summary"]["village_references"]["topics"][topic]["PENDING"], 2)
        with self.assertRaisesRegex(ValueError, "matching source snapshot"):
            build_coverage(self.master, self.registry, [dict(review, status="EVIDENCE_FOUND")], self.evidence, [signal])

    def test_direct_demand_requires_exact_geography_and_keeps_marketplace_separate(self):
        topic = "GAON_SAATHI_REPAIR_AND_RENTAL"
        signal = {
            "lgd_district_code": "391", "lgd_village_code": "500197", "topic": topic,
            "evidence_kind": "DIRECT_DEMAND_SIGNAL", "observed_on": "2026-12-18",
            "observation": "Synthetic example of a documented local repair need.",
            "source_url": self.review["source_url"], "snapshot_sha256": "a" * 64,
        }
        review = dict(self.review, topic=topic)
        report = build_coverage(self.master, self.registry, [review], self.evidence, [signal])
        self.assertEqual(report["summary"]["village_references"]["topics"][topic]["EVIDENCE_FOUND"], 1)
        self.assertEqual(report["summary"]["village_references"]["topics"]["VILLAGE"]["PENDING"], 2)
        with self.assertRaisesRegex(ValueError, "matching source snapshot"):
            build_coverage(self.master, self.registry, [dict(review, lgd_village_code=None)], self.evidence, [signal])
        with self.assertRaisesRegex(ValueError, "conflicting LGD location"):
            build_coverage(self.master, self.registry, [], self.evidence, [dict(signal, lgd_district_code="429")])

    def test_duplicate_search_review_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "Duplicate effective coverage review"):
            self.build([self.review, self.review.copy()])


if __name__ == "__main__":
    unittest.main()
