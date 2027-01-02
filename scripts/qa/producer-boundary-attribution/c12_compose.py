"""Exact source-only C12 composition; never executes a native driver."""
from pathlib import Path
from hashlib import sha256
import sys
HERE=Path(__file__).resolve().parent
PARENT=HERE.parent/'producer-body-attribution/runner.py'
TRANSFORM=HERE/'transform.py'
PARENT_SHA='6be3e62b8d25bd913a43481fbc4b47123fb5bd0157a80a841ca024d6a0fe93f7'
TRANSFORM_SHA='b1cdc3b68f11f010e618eea1921f9f4cb1952a029731993ddb38c7bd226b92e9'
C11_PROGRAM_SHA='dc83dcd462c8a016f8faf2a1dfa5d72c9cd438b3c06e6bc22fbaf92bb0db7202'
ANCHOR='    return source[:a]+part+source[b:]\ndef transform_stage6'
SUMMARY_MARK="        ('PRODUCER_BOUNDARY', 'PASS original producer supply consent foreign and signed-out boundary'),"

def need(ok, reason):
    if not ok:raise ValueError(reason)

def load_pinned(path,sha):
    raw=path.read_bytes();need(sha256(raw).hexdigest()==sha,'PIN_DRIFT')
    ns={'__file__':str(path),'__name__':'pinned_source_only'};exec(compile(raw,str(path),'exec'),ns);return ns

def prepare():
    prior=load_pinned(PARENT,PARENT_SHA);t=load_pinned(TRANSFORM,TRANSFORM_SHA);_,base=prior['prepare']()
    need(sha256(base.encode()).hexdigest()==C11_PROGRAM_SHA,'BASE_DRIFT')
    # The original C11 driver receives only after-assertion fixed markers, exactly matching the reviewed transform.
    insert=(f"    boundary_start={t['START']!r};boundary_end={t['END']!r}\n"
            "    if part.count(boundary_start)!=1 or part.count(boundary_end)!=1:raise ValueError('BOUNDARY_ANCHOR_DRIFT')\n"
            "    begin=part.index(boundary_start);finish=part.index(boundary_end,begin)+len(boundary_end);boundary=part[begin:finish]\n"
            f"    for anchor,label in {t['STAGES']!r}:\n"
            "        marker='      console.error(\\'JOINED_DIAG_STAGE '+label+'\\');\\n'\n"
            "        if boundary.count(anchor)!=1 or marker in part:raise ValueError('BOUNDARY_STAGE_DRIFT')\n"
            "        boundary=boundary.replace(anchor,anchor+marker,1)\n"
            "    part=part[:begin]+boundary+part[finish:]\n")
    labels=''.join(f"        ({label!r}, {'JOINED_DIAG_STAGE '+label!r}),\n" for label in t['LABELS'])
    need(base.count(ANCHOR)==base.count(SUMMARY_MARK)==1,'COMPOSITION_DRIFT')
    output=base.replace(ANCHOR,insert+ANCHOR,1).replace(SUMMARY_MARK,labels+SUMMARY_MARK,1)
    return base,output,insert,labels,t
