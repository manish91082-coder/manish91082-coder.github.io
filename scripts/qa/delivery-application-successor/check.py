import hashlib, runpy, subprocess, textwrap
from pathlib import Path
from compose import compose
root=Path(__file__).resolve().parents[3]
raw=(root/'gramsetu/marketplace/e2e/current-enrolled-commerce-journey.py').read_bytes()
base=runpy.run_path(str(root/'scripts/qa/joined-phase-proposal/compose.py'))['compose'](raw)
program=compose(base)
compile(program,'delivery','exec')
try:compose(base+' ')
except ValueError:pass
else:raise AssertionError('drift accepted')
def require(value,reason):
    if not value: raise ValueError(reason)
prefix='PASS original partner delivery application readback '
check=textwrap.dedent(program[program.index('    delivery_prefix ='):program.index('    print(json.dumps(dict(delivery_application=')])
for widths,ok in [([390,1440],True),([],False),([390],False),([1440,390],False),([390,390,1440],False),([390,1441],False)]:
    try:exec(check,dict(lines=[prefix+str(w) for w in widths],require=require))
    except ValueError:assert not ok
    else:assert ok
assert base[base.index('    phases ='):base.index('    print(json.dumps(dict(ops_published=')] in program
fixture=root/'scripts/gramsetu-commercial-payment/actor-runtime-review/review-joined-e02-e09-c13-portable-v2/browser.cjs'
ctx=dict(files={'browser.cjs':fixture.read_text()},hashlib=hashlib,require=require)
body=program[program.index('    browser = files["browser.cjs"]'):program.index('    files["browser.cjs"] = browser')]
exec('if True:\n'+body,ctx)
js=ctx['browser']
subprocess.run(['node','--check'],input=js,text=True,check=True)
for line in fixture.read_text().splitlines():
    if 'await raw(' in line and '403' in line:assert line in js
assert 'assert.equal(await reference.innerText(),deliveryReference)' in js and 'assert.equal(repeatSubmissions,0)' in js
print('PASS ordered receipt controls 6/6, drift rejection, composed browser syntax and existing scope/rollback guard preservation')
