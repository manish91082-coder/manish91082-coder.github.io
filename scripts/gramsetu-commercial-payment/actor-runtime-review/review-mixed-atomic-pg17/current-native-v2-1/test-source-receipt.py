"""Negative raw commit identity and missing-witness tests, no Git/network mutation."""
import argparse,runpy,subprocess
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);a=p.parse_args();root=a.source_root.resolve()
here=Path(__file__).resolve().parent
ns=runpy.run_path(str(here/'native-contention.py'))
verify=ns['verify_source_receipt'];g=verify.__globals__;original=g['git_bytes'];raw=(here/'SOURCE059.commit').read_bytes()
assert verify(root,raw)
def reject(fn,message=None):
 try:fn()
 except (AssertionError,subprocess.CalledProcessError) as e:
  if message:assert message in str(e),(message,e)
 else:raise AssertionError('negative source receipt accepted')
reject(lambda:verify(root,raw+b'altered message\n'),'raw source receipt SHA256 mismatch')
reject(lambda:ns['commit_tree'](raw.replace(b'tree ',b'parent ',1)),'commit header denied')
reject(lambda:ns['commit_tree'](raw.replace(b'parent ',b'tree ',1)),'exact single tree denied')
reject(lambda:ns['commit_tree'](raw.replace(ns['TREE'].encode(),b'a'*40,1)),'exact single tree denied')
# Simulate only the unavailable local source lookup; actual witness reads,
# the raw commit hash, exact tree and all source checks are never mocked.
def missing_local(root,*args,input=None):
 if args==('cat-file','--batch-check'):return (ns['SOURCE']+' missing\n').encode()
 return original(root,*args,input=input)
g['git_bytes']=missing_local
try:assert verify(root,raw)
finally:g['git_bytes']=original
# A missing/wrong explicit witness fails regardless of valid raw source receipt.
def missing_witness(root,*args,input=None):
 if args==('rev-parse','--verify',ns['WITNESS']+'^{commit}'):raise subprocess.CalledProcessError(128,['git','rev-parse'])
 return original(root,*args,input=input)
g['git_bytes']=missing_witness
try:reject(lambda:verify(root,raw))
finally:g['git_bytes']=original
def wrong_witness(root,*args,input=None):
 if args==('cat-file','commit',ns['WITNESS']):return raw
 return original(root,*args,input=input)
g['git_bytes']=wrong_witness
try:reject(lambda:verify(root,raw))
finally:g['git_bytes']=original
print('PASS exact raw source identity, four tamper/header negatives, simulated absent original with actual witness, two required-witness negatives; no write or network')
