import ast
import dis
import json
import sys
from pathlib import Path
from types import CodeType
from proposal import (BROWSER_SHA, NATIVE_SHA, CHECKS, pinned, catalogue, classify,
                      rollback_probe, rollback_status, site_for_instruction)

if not __debug__:
    raise SystemExit("controls require assertions")
root = Path(sys.argv[1])
browser = pinned(root / "review-rich-dispatcher-refund-local/browser-refund-driver.py", BROWSER_SHA)
native = pinned(root / "increment-0231/native_service.py", NATIVE_SHA)
sites = catalogue(browser)
compiled = compile(browser, "<pinned-source>", "exec")
code, = [c for c in compiled.co_consts if isinstance(c, CodeType) and c.co_name == "run_browser"]
mapped = {site_for_instruction(ins, sites) for ins in dis.get_instructions(code)} - {"UNMAPPED"}
assert len([s for s in mapped if "_CALL_100_" in s]) >= 2
# Exercise real traceback offsets and shared-line calls using harmless functions only.
example = "def run_browser(a,b):\n a();b()"
env = {}
exec(example, env)
def fail():
    raise ValueError("private synthetic sentinel")
labels = []
for args in [(fail, lambda: None), (lambda: None, fail)]:
    try:
        env["run_browser"](*args)
    except ValueError as exc:
        labels.append(classify(exc.__traceback__, env["run_browser"].__code__, catalogue(example)))
        assert classify(exc.__traceback__, code, sites) == "UNMAPPED"
assert len(set(labels)) == 2 and "UNMAPPED" not in labels

# Execute the actual six compiled historical predicates against controlled fake values.
# Each control either passes all predicates or falsifies exactly one group.
probe = rollback_probe(native)
class Db:
    def __init__(self, fail):
        self.fail = fail
    def execute(self, query):
        assert query == "ROLLBACK"
        if self.fail:
            raise RuntimeError()

for fault in range(8):
    events = []
    def value(query):
        group = len(events)
        if group == 1:
            return fault == 1
        return int(fault == group)
    try:
        exec(probe, dict(db=Db(fault == 0), val=value, record=events.append, tables=["synthetic"], before=[0]))
    except (AssertionError, RuntimeError):
        pass
    assert rollback_status(tuple(events), 1, True) == ("VERIFIED" if fault == 7 else "UNVERIFIED")
proof = ("OUTER_ROLLBACK_RETURNED", *CHECKS)
for bad in ((), proof[:-1], proof[::-1], proof + proof, ("CLEANUP",), ("OUTER_ROLLBACK_RETURNED",)):
    assert rollback_status(bad, 1, True) == "UNVERIFIED"
for code_value in (124, -9, 137, None, True, "1", 2):
    assert rollback_status(proof, code_value, True) == "UNVERIFIED"
for status, witness in ((1, False), (1, None), (1, 1), (0, True)):
    assert rollback_status(proof, status, witness) == "UNVERIFIED"
assert rollback_status(proof, 0, False) == "VERIFIED"
print(json.dumps(dict(static_sites=len(sites),exact_opcode_labels=len(mapped),
    same_line_labels=len(set(labels)),rollback_controls=8,malformed_sequences=6,
    rejected_exit_types_or_codes=7, exit_witness_controls=5, browser_run=False,database_run=False)))
Path(sys.argv[2]).write_text(json.dumps(sorted(mapped),indent=2)+"\n")
