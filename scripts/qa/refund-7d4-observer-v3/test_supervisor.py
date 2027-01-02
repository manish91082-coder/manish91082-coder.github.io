"""Real harmless OS children only. No database, browser, historical replay or remote I/O."""
import os
import sys
import tempfile
from pathlib import Path
from supervisor import supervise, FAILED
from attachment import CHECKS
if not __debug__:raise SystemExit("unreviewed optimized mode")
with tempfile.TemporaryDirectory() as root:
    tmp=Path(root)
    for mode in ("success","ordinary","signal","deadline","incomplete","substitute","no_stage"):
        labels=["OUTER_ROLLBACK_RETURNED",*CHECKS]
        if mode in ("ordinary","signal","deadline","incomplete"):labels.insert(0,"KNOWN")
        if mode=="incomplete":labels.pop()
        child=("import os,json,signal,time,pathlib,sys\n"
               "p=pathlib.Path(os.environ['GS_OBSERVER_PRIVATE_EVENTS'])\n"
               "token=os.environ['GS_OBSERVER_ATTEMPT']\n"
               "p.write_text(''.join(json.dumps([token,s])+'\\n' for s in "+repr(labels)+"))\n")
        if mode=="substitute":child+="q=p.with_suffix('.new');q.write_bytes(p.read_bytes());q.chmod(0o600);q.replace(p)\n"
        if mode=="signal":child+="os.kill(os.getpid(),signal.SIGTERM)\n"
        if mode=="deadline":child+="time.sleep(5)\n"
        if mode in ("ordinary","incomplete","no_stage"):child+="sys.exit(1)\n"
        try:
            r=supervise([sys.executable,"-c",child],tmp,os.environ,tmp,{"KNOWN"},deadline=0.4 if mode=="deadline" else 5)
        except ValueError:
            assert mode=="substitute"
            r=FAILED
        assert (r["result"]=="FULL_FIXTURE_PASS")== (mode=="success")
        assert (r["outer_rollback"]=="VERIFIED")== (mode in ("success","ordinary"))
        assert list(tmp.iterdir())==[]
print("PASS 7 private supervisor / child-exit controls")
