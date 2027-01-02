"""Dormant successor to the pinned outer-exit composer. No runner or CI binding."""
from hashlib import sha256
from pathlib import Path

PREVIOUS = "009dea9595861ee2299beb6a723dbb45cee182cafb7e591fac455751a076145a"
COUNT = '    counts = [sum(s.startswith("PASS " + p) for s in lines) for p in phases]\n'
BEFORE = '    expected_readbacks = '
REPORT = '''    phase_limits = [6, 6] + [1] * 8
    if any(n > limit for n, limit in zip(counts, phase_limits)):
        print("JOINED_PHASE_COUNTS_OUT_OF_RANGE", flush=True)
    else:
        if not any(counts):
            category = "ZERO"
        elif counts == phase_limits:
            category = "FULL"
        else:
            category = "INCOMPLETE"
        print("JOINED_PHASE_COUNTS_" + category + " " + ",".join(map(str, counts)), flush=True)
'''


def compose(driver):
    prior = Path(__file__).resolve().parents[1] / "joined-child-status/compose.py"
    raw = prior.read_bytes()
    if sha256(raw).hexdigest() != PREVIOUS:
        raise ValueError("JOINED_PRIOR_COMPOSER_MISMATCH")
    ns = {"__name__": "reviewed_outer_composer"}
    exec(compile(raw, "<reviewed-outer-composer>", "exec"), ns)
    program = ns["compose"](driver)
    if program.count(COUNT) != 1 or program.count(BEFORE) != 1 or program.index(COUNT) < program.index(BEFORE):
        raise ValueError("JOINED_PHASE_SITE_MISMATCH")
    # Move only the pure count expression before the first receipt check.
    return program.replace(COUNT, "").replace(BEFORE, COUNT + REPORT + BEFORE)
