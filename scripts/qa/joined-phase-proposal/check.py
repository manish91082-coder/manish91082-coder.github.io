"""Exercise the actual composed verifier tail offline using fabricated output lines."""
import ast
import io
import json
from contextlib import redirect_stdout
from pathlib import Path
from textwrap import dedent
from types import SimpleNamespace

from compose import compose, COUNT, REPORT, BEFORE

root = Path(__file__).resolve().parents[3]
driver = (root / "gramsetu/marketplace/e2e/current-enrolled-commerce-journey.py").read_bytes()
original = driver.decode()
candidate = compose(driver)
compile(candidate, "<candidate>", "exec")
tail = candidate[candidate.index("    if result.returncode:",candidate.index("    lines = result.stdout.decode")):candidate.index('\n\nif __name__ == "__main__":')]
expressions = ast.parse(dedent(tail)).body
phases = ast.literal_eval(next(x.value for x in expressions if isinstance(x,ast.Assign) and x.targets[0].id=="phases"))
assert len(phases)==10
# Every original receipt check and final success projection remain identical and in order.
assert candidate.split(BEFORE,1)[1] == original.split(BEFORE,1)[1].replace(COUNT,"")
def require(value,reason):
    if not value:
        raise ValueError(reason)
widths=(390,1440)
catalogue=[f"PASS grouped catalogue readback /workspace/{r} {w}" for r in ("seller/add-product","seller/products","producer/products") for w in widths]
other=[f"PASS original franchise application readback {w}" for w in widths]
other += [f"PASS catalogue actor application readback /workspace/{r}/application {w}" for r in ("producer","seller") for w in widths]
other += [f"PASS original operations readback /workspace/ops/{r} {w}" for r in ("verification","partners") for w in widths]
other += [f"PASS original Ops published catalogue readback /workspace/ops/catalogue {w}" for w in widths]
full=[6,6]+[1]*8
def check(code,counts,receipts,expected,success=False):
    lines=["DO_NOT_PRINT"]+["PASS "+p+" DO_NOT_PRINT" for p,n in zip(phases,counts) for _ in range(n)]+receipts
    buf=io.StringIO()
    with redirect_stdout(buf):
        try:
            exec(dedent(tail),dict(result=SimpleNamespace(returncode=code),lines=lines,require=require,json=json,sha="fixture",manifest="fixture",archive="fixture"))
        except ValueError:
            print("JOINED_CALLER_FAILED")
            assert not success
        else:
            assert success
    output=buf.getvalue().splitlines()
    assert "DO_NOT_PRINT" not in buf.getvalue()
    prefix=["JOINED_OUTER_CHILD_SIGNAL"] if code<0 else ["JOINED_OUTER_CHILD_NONZERO"] if code else []
    assert output[:-1]==prefix+[expected],output
    if success: assert json.loads(output[-1])["phases"]==full
    else: assert output[-1]=="JOINED_CALLER_FAILED"

zero=[0]*10
partial=[6,2]+[0]*8
full_label="JOINED_PHASE_COUNTS_FULL "+",".join(map(str,full))
check(1,zero,[],"JOINED_PHASE_COUNTS_ZERO "+",".join(map(str,zero)))
check(-15,partial,[],"JOINED_PHASE_COUNTS_INCOMPLETE "+",".join(map(str,partial)))
check(0,partial,catalogue,"JOINED_PHASE_COUNTS_INCOMPLETE "+",".join(map(str,partial)))
check(1,full,catalogue+other,full_label)
check(0,full,[],full_label)
check(0,full,catalogue+other[:-1],full_label)
check(0,[7]+full[1:],catalogue+other,"JOINED_PHASE_COUNTS_OUT_OF_RANGE")
check(0,full,catalogue+other,full_label,True)
try: compose(driver+b" ")
except ValueError: pass
else: raise AssertionError("driver drift admitted")
print("PASS eight synthetic verifier-tail controls and driver-drift rejection")
