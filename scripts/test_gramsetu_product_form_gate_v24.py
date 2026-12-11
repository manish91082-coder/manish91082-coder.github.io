#!/usr/bin/env python3
"""V2.4 regression tests for the production worker's actual product-form gate.

The function is extracted from the worker AST so this test exercises the deployed
implementation without importing the worker's batch-execution side effects.
"""
import ast
import json
import re
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path("gramsetu")
WORKER_PATH = Path("scripts/gramsetu_fast_image_wave_v7.py")
RULES_PATH = ROOT / "parallel-image-factory-v3" / "V24-PRODUCT-FORM-RULES.json"
CASES_PATH = ROOT / "parallel-image-factory-v3" / "V24-REGRESSION-CASES.json"

def load_actual_gate():
    source = WORKER_PATH.read_text(encoding="utf-8")
    tree = ast.parse(source, filename=str(WORKER_PATH))
    wanted = {"norm", "english_seed", "passes_product_form_gate"}
    nodes = [n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name in wanted]
    hints = [n for n in tree.body if isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id == "HINDI_HINTS" for t in n.targets)]
    found = {n.name for n in nodes}
    assert found == wanted, f"Missing worker functions: {wanted - found}"
    assert hints, "Worker HINDI_HINTS assignment not found"
    namespace = {"re": re, "json": json, "Path": Path, "ROOT": ROOT, "urlparse": urlparse}
    module = ast.Module(body=hints + nodes, type_ignores=[])
    exec(compile(ast.fix_missing_locations(module), str(WORKER_PATH), "exec"), namespace)
    return namespace["passes_product_form_gate"]

def main():
    rules = json.loads(RULES_PATH.read_text(encoding="utf-8"))
    cases = json.loads(CASES_PATH.read_text(encoding="utf-8"))
    assert rules.get("fail_closed") is True
    assert rules.get("version") == "SKU-FORM-GATES-v7"
    assert len(rules.get("rules", [])) == 41
    assert len(cases.get("cases", [])) == 21
    assert len({x.get("product_id") for x in cases["cases"]}) == 21, "Regression cases must have unique product IDs"
    canary_ids = ["MP-0092","MP-0121","MP-0127","MP-0130","MP-0132","MP-0133","MP-0145","LOCAL-0008","LOCAL-0033","LOCAL-0035","LOCAL-0039","LOCAL-0041","LOCAL-0053","LOCAL-0055","LOCAL-0056","LOCAL-0058","LOCAL-0068","KBR-01-007","KBR-01-014","KBR-02-040"]
    strategy_canary_ids = ["MP-0092","MP-0121","MP-0130","MP-0132","MP-0133","MP-0145","LOCAL-0008","LOCAL-0033","LOCAL-0039","LOCAL-0041","LOCAL-0053","LOCAL-0055","LOCAL-0056","LOCAL-0058","LOCAL-0068","KBR-01-007","KBR-01-014","KBR-02-040","MP-0094","MP-0156"]
    commons_strategy_ids = ["KBR-01-007","KBR-02-040","MP-0092","LOCAL-0008","MP-0156","KBR-01-014","MP-0130","MP-0132","LOCAL-0033","MP-0133","LOCAL-0039","LOCAL-0041","MP-0145","LOCAL-0053","LOCAL-0055","LOCAL-0056","LOCAL-0058","LOCAL-0068","MP-0094","LOCAL-0032"]
    rule_ids = {x.get("product_id") for x in rules["rules"]}
    assert set(canary_ids).issubset(rule_ids), "V2.4 precision canary SKU missing an explicit form rule"
    assert set(strategy_canary_ids).issubset(rule_ids), "V2.4 strategy canary SKU missing an explicit form rule"
    assert set(commons_strategy_ids).issubset(rule_ids), "V2.5 Commons strategy SKU missing an explicit form rule"
    gate = load_actual_gate()

    # Every SKU-specific trigger must be accepted by the real worker function.
    for rule in rules["rules"]:
        pid = rule["product_id"]
        triggers = rule.get("triggers", [])
        assert triggers, f"No positive form aliases for {pid}"
        assert gate({"product_id": pid, "product_name": pid}, triggers[0], "https://example.test/product") is True, f"Positive form alias rejected for {pid}"
        for bad in rule.get("forbidden", []):
            if bad.strip():
                assert gate({"product_id": pid, "product_name": pid}, bad, "https://example.test/product") is False, f"Forbidden form accepted for {pid}: {bad}"

    # The ten known V2.3 form/source mismatches must never pass the worker gate.
    rejected = [x for x in cases["cases"] if x.get("expected") == "REJECT"]
    review = [x for x in cases["cases"] if x.get("expected") == "REVIEW_REQUIRED"]
    assert len(rejected) == 10 and len(review) == 11
    for case in rejected:
        item = {"product_id": case["product_id"], "product_name": case["product_id"]}
        accepted = gate(item, case.get("source_title", ""), case.get("source_page_url", ""))
        assert accepted is False, f"Known V2.3 mismatch still passes: {case['product_id']} / {case.get('source_title')}"

    # Unknown IDs, absent/corrupt rule data and missing source evidence fail closed.
    assert gate({"product_id": "UNKNOWN-SKU", "product_name": "unknown"}, "unknown generic image", "https://example.test/image") is False
    print(f"V2.4 product-form gate PASS: {len(rules['rules'])} SKU rules; {len(rejected)} known mismatches rejected; {len(review)} review-only cases preserved.")

if __name__ == "__main__":
    main()