import json
import tempfile
from attachment import Attempt, CHECKS

if not __debug__: raise SystemExit("controls require assertions")
with tempfile.TemporaryDirectory() as root:
    for mode in ("valid", "cross", "truncated", "duplicate", "timeout", "no_stage", "cleanup", "reorder", "oversize"):
        attempt=Attempt(root)
        events=["KNOWN","OUTER_ROLLBACK_RETURNED",*CHECKS]
        key=attempt.token if mode!="cross" else "different"
        if mode=="no_stage":events=events[1:]
        if mode=="cleanup":events=["KNOWN","CLEANUP"]
        if mode=="reorder":events[-2:]=events[-2:][::-1]
        if mode=="duplicate":events.extend(events[:])
        raw="".join(json.dumps([key,e])+"\n" for e in events)
        if mode=="truncated":raw=raw[:-2]
        if mode=="oversize":raw+=" "*2049
        attempt.path.write_text(raw)
        site,proof=attempt.collect(124 if mode=="timeout" else 1,{"KNOWN"})
        assert (proof=="VERIFIED")== (mode=="valid")
        try:attempt.collect(1,{"KNOWN"})
        except ValueError:pass
        else:raise AssertionError("duplicate collection")
        attempt.close()
print("9 per-attempt controls passed; second collection refused in each")
