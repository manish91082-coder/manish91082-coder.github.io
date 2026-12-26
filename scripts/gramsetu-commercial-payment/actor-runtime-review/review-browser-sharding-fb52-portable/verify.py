#!/usr/bin/env python3
"""Offline exact source/listing and aggregate-negative verification; not a GitHub or browser run."""
from pathlib import Path
import collections, json, os, re, subprocess, tempfile, yaml
P=Path(__file__).parent
old=yaml.safe_load((P/'original.yml').read_text()); new=yaml.safe_load((P/'candidate.yml').read_text())
assert all(old[k]==new[k] for k in old if k!='jobs')
assert set(new['jobs'])=={'city-preview-access','city-receipt-replay','browser-preflight','browser-e2e-shard','browser-e2e'}
assert all(old['jobs'][k]==new['jobs'][k] for k in ['city-preview-access','city-receipt-replay'])
original=old['jobs']['browser-e2e']; pre=new['jobs']['browser-preflight']; shard=new['jobs']['browser-e2e-shard']; gate=new['jobs']['browser-e2e']
assert original['if']==pre['if']==shard['if']
assert shard['needs']=='browser-preflight'
assert shard['strategy']=={'fail-fast':False,'matrix':{'device':['desktop','mobile']}}
assert shard['env']==original['env']
assert shard['timeout-minutes']==original['timeout-minutes']
assert gate['name']==original['name'] and gate['needs']==['browser-preflight','browser-e2e-shard']
assert gate['if']=="$"+"{{ always() && (github.event_name != 'workflow_dispatch' || (!inputs.city_preview_access && !inputs.city_receipt_replay)) }}"
def step(j,name):return next(x for x in j['steps'] if x.get('name')==name)
for name in ['Verify exact Vercel Preview origin gate','Verify exact-SKU staging image set in checked-out PR tree','Install pinned browser test dependencies','Install pinned Neon SDK for anonymous discovery smoke','Verify anonymous discovery access and private registration denials on Neon development']:
 assert step(original,name)==step(pre,name)
 if name.startswith('Install pinned'):assert step(original,name)==step(shard,name)
assert sum('neon-discovery-smoke.mjs' in str(j) for j in new['jobs'].values())==1
assert not any('continue-on-error' in j for j in (pre,shard,gate))
run=step(shard,'Run checked-out site acceptance tests in pinned Playwright image')['run']
assert 'npm test -- --project="${BROWSER_DEVICE}-chromium"' in run
assert 'npm run test:webkit -- --project="${BROWSER_DEVICE}-webkit"' in run
assert '--env BROWSER_DEVICE' in run and 'bash -euc' in run
assert step(shard,'Upload exact successful device completion marker')['with']['if-no-files-found']=='error'
for browser, expected_count in (('chromium',482),('webkit',6)):
 def read(variant):return [x.strip() for x in (P/f'{browser}-{variant}.txt').read_text().splitlines() if re.match(r'^  \[',x)]
 all_,desktop,mobile=map(read,('all','desktop','mobile'))
 assert len(all_)==expected_count and len(set(all_))==len(all_)
 assert set(desktop).isdisjoint(mobile) and collections.Counter(all_)==collections.Counter(desktop+mobile)
 print(f'{browser}: {len(all_)} = {len(desktop)} + {len(mobile)} exact disjoint union')
# Execute actual gate shell script in negative cases, not a rewritten predicate.
env=dict(os.environ)
r=gate['steps'][0]['run']
for case,expected in (({'browser-preflight':{'result':'success'},'browser-e2e-shard':{'result':'success'}},True),({'browser-preflight':{'result':'failure'},'browser-e2e-shard':{'result':'success'}},False),({'browser-preflight':{'result':'success'},'browser-e2e-shard':{'result':'skipped'}},False),({'browser-preflight':{'result':'success'},'browser-e2e-shard':{'result':'cancelled'}},False),({'browser-preflight':{'result':'success'}},False)):
 out=subprocess.run(['bash','-e','-c',r],env={**env,'RESULTS':json.dumps(case)},capture_output=True)
 assert (out.returncode==0)==expected
sha='fb52d76fb79eba6496941f4769e8f3e21df8e4dc'
with tempfile.TemporaryDirectory(dir=P) as tmp:
 root=Path(tmp)/'gramsetu-browser-completion'; root.mkdir()
 def mark(device,text):
  d=root/f'gramsetu-browser-completion-{device}';d.mkdir(exist_ok=True);(d/'completed.txt').write_text(text)
 def check(expected):
  out=subprocess.run(['bash','-e','-c',gate['steps'][2]['run']],env={**env,'RUNNER_TEMP':tmp,'EXPECTED_SHA':sha},capture_output=True)
  assert (out.returncode==0)==expected,out.stderr
 mark('desktop',f'{sha} desktop\n');check(False)
 mark('mobile',f'{sha} mobile\n');check(True)
 mark('mobile',f'{"0"*40} mobile\n');check(False)
 mark('mobile',f'{sha} desktop\n');check(False)
 mark('mobile',f'{sha} mobile\n');mark('other',f'{sha} other\n');check(False)
 print('actual aggregate script: missing/wrong/extra markers and non-success dependencies denied')
print('offline static/union/aggregate verification PASS')
