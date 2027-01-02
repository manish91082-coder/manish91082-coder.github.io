"""Validate the approved GramSetu scope ledger and optionally reconcile the source ZIP."""

import argparse
from collections import Counter
from pathlib import Path
import re
from zipfile import ZipFile


TRACKER = Path(__file__).resolve().parents[1] / "gramsetu/marketplace/REQUIREMENTS-EVIDENCE.md"


def table_rows(markdown, id_pattern):
    pattern = re.compile(id_pattern)
    return [
        [cell.strip() for cell in line.strip().strip("|").split("|")]
        for line in markdown.splitlines()
        if line.startswith("| ") and pattern.fullmatch(line.split("|", 2)[1].strip())
    ]


def indexed(rows):
    result = {}
    for row in rows:
        key = row[0]
        if key in result:
            raise ValueError(f"Duplicate scope ID: {key}")
        result[key] = row[1:]
    return result


def check_ledger(markdown, source_zip):
    decisions = indexed(table_rows(markdown, r"#\d{2,3}"))
    benchmark = indexed(table_rows(markdown, r"[A-D]\d{2}"))
    dashboard = indexed(table_rows(markdown, r"(?:customer|producer|seller|partner|franchise|ops)/[a-z0-9-]+"))
    if set(decisions) != {f"#{number:02d}" for number in range(1,118)}:
        raise ValueError("The ledger must include all 117 approved decision IDs")
    if len(benchmark) != 57 or len(dashboard) != 47:
        raise ValueError("Expected 57 separate benchmark ideas and 47 original dashboard options")

    valid_milestones = {}
    for row in table_rows(markdown, r"H[0-7]"):
        phase, milestones = row[:2]
        valid_milestones[phase] = set(re.findall(r"\bM(?:10|[0-9])\b", milestones))
    if set(valid_milestones) != {f"H{phase}" for phase in range(8)}:
        raise ValueError("The milestone crosswalk must include H0–H7")
    if set().union(*valid_milestones.values()) != {f"M{milestone}" for milestone in range(11)}:
        raise ValueError("The milestone crosswalk must include M0–M10")

    evidence = Counter()
    for key,(title, path, proof, condition, lead) in decisions.items():
        phase, milestone = lead.split("/")
        if milestone not in valid_milestones.get(phase, set()):
            raise ValueError(f"{key}: unmapped lead milestone {lead}")
        if not all([title, path, proof, condition]):
            raise ValueError(f"{key}: incomplete coverage row")
        evidence["no requirement-specific passing evidence" if proof.startswith("GAP") else "related or partial evidence"] += 1

    if source_zip:
        with ZipFile(source_zip) as archive:
            blueprint, = (name for name in archive.namelist() if name.endswith("Research-Blueprint-Hindi.md"))
            research, = (name for name in archive.namelist() if name.endswith("Ecommerce-AI-Benchmark-Hindi.md"))
            source_decisions = {
                f"#{key}": (title,condition)
                for key,title,condition in table_rows(archive.read(blueprint).decode(), r"\d{2,3}")
            }
            source_benchmark = {
                key: title for key,_,title,_ in table_rows(archive.read(research).decode(), r"[A-D]\d{2}")
            }
            if {key: (row[0],row[3]) for key,row in decisions.items()} != source_decisions:
                raise ValueError("A decision ID, title or acceptance condition differs from the approved blueprint")
            if {key: row[0] for key,row in benchmark.items()} != source_benchmark:
                raise ValueError("A benchmark ID or title differs from the separate research source")
        print("PASS: all approved decisions and benchmark titles match the Source Pack")

    print(f"PASS: {len(decisions)} decisions, {len(benchmark)} benchmark ideas, {len(dashboard)} dashboard options")
    for label,count in sorted(evidence.items()):
        print(f"{count}: {label}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-pack", type=Path, help="Original GramSetu Post-v2.2 Source Pack ZIP")
    args = parser.parse_args()
    check_ledger(TRACKER.read_text(encoding="utf-8"),args.source_pack)
