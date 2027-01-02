"""Source-only checks; never execute the native child or browser."""
import hashlib
import subprocess
from pathlib import Path
import textwrap
from compose import compose, FINAL, ROOT

def require(value, reason):
    if not value:
        raise ValueError(reason)

driver = ROOT / "gramsetu/marketplace/e2e/current-enrolled-commerce-journey.py"
raw = driver.read_bytes()
program = compose(raw)
require(hashlib.sha256(program.encode()).hexdigest() == FINAL, "final exact hash")
compile(program, "<reviewed-program>", "exec")
for invalid in (raw+b" ",raw.replace(b"producerOrdersPhase",b"producerOrdersAltered",1)):
    try:
        compose(invalid)
    except ValueError:
        pass
    else:
        raise ValueError("unexpected source drift admitted")
receipt_start = program.index("    producer_orders = [line")
delivery_start = program.index("    delivery_prefix =")
receipt_end = program.index("    print(json.dumps(dict(delivery_application=")
checks = textwrap.dedent(program[receipt_start:receipt_end])
p = "PASS original producer supply consent "
d = "PASS original partner delivery application readback "
positive = [p+"readback 390",p+"readback 1440",p+"foreign and signed-out boundary",d+"390",d+"1440"]
variants = [positive,[],positive[1:],positive[:-1],[positive[1],positive[0],*positive[2:]],[*positive,positive[0]],[*positive[:-2],positive[-1],positive[-2]],[*positive[:-1],d+"1441"]]
for i,lines in enumerate(variants):
    try:
        exec(checks,dict(lines=lines,require=require))
    except ValueError:
        require(i!=0,"correct receipt sequence rejected")
    else:
        require(i==0,"invalid receipt sequence admitted")
# Prior phase marker and strict counts/rollback and old delivery insertion remain.
for marker in ("JOINED_PHASE_COUNTS_OUT_OF_RANGE","six-role exit=","joined six-role browser enrollment, catalogue/stock fixture rolled back","exact joined source fixture rollback","producer supply consent readback receipts incomplete","delivery application receipts incomplete","JOINED_OUTER_CHILD_NONZERO"):
    require(marker in program,"missing preserved gate")
fixture = ROOT / "scripts/gramsetu-commercial-payment/actor-runtime-review/review-joined-e02-e09-c13-portable-v2/browser.cjs"
body_start = program.index('    browser = files["browser.cjs"]')
body_end = program.index('    files["browser.cjs"] = browser',body_start)
ctx=dict(files={"browser.cjs":fixture.read_text()},hashlib=hashlib,require=require)
exec("if True:\n"+program[body_start:body_end],ctx)
subprocess.run(["node","--check"],input=ctx["browser"],text=True,check=True)
print("PASS exact final composition, source drift rejection, ordered producer/delivery receipt controls 8/8, prior phase/rollback gates and composed browser syntax; native/browser NOT_RUN")
