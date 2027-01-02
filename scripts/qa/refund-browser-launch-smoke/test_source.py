import ast
import hashlib
import signal
import sys
from pathlib import Path
from unittest.mock import Mock
from smoke import PROXY, launch_once, observe

if not __debug__: raise SystemExit("controls require nonoptimized mode")
root=Path(__file__).resolve().parents[3]
driver=root/"scripts/gramsetu-commercial-payment/actor-runtime-review/review-rich-dispatcher-refund-local/browser-refund-driver.py"
raw=driver.read_bytes()
assert hashlib.sha256(raw).hexdigest()=="454867c76185fe02a956e290c1cdb49cc3bd88dc3a52cce3c21f26c8d12b12a7"
orig,=[n for n in ast.walk(ast.parse(raw)) if isinstance(n,ast.Call) and (n.lineno,n.col_offset)==(30,10)]
assert ast.unparse(orig.func)=="p.chromium.launch"
assert [(k.arg,ast.unparse(k.value)) for k in orig.keywords]==[
    ("executable_path","os.environ['GS_TEST_CHROMIUM']"),("args","['--no-sandbox']"),("proxy","{'server': proxy}")]
class Closed(Exception):pass
for err,close_err,code in [(None,None,0),(TimeoutError(),None,14),(Closed(),None,15),(RuntimeError(),None,16),(None,ValueError(),17)]:
    chrom=Mock()
    chrom.launch.side_effect=err
    chrom.launch.return_value.close.side_effect=close_err
    assert launch_once(chrom,"/synthetic",TimeoutError,Closed)==code
    chrom.launch.assert_called_once_with(executable_path="/synthetic",args=["--no-sandbox"],proxy={"server":PROXY})
    assert chrom.launch.return_value.close.call_count==(err is None)
for body,limit,expect in [
    ("print('private fixture text');exit(0)",3,"LAUNCH_AND_CLOSE_OK"),
    ("raise RuntimeError('private fixture text')",3,"UNCLASSIFIED_EXIT"),
    ("import os,signal;os.kill(os.getpid(),signal.SIGTERM)",3,"CHILD_SIGNAL"),
    ("import time;time.sleep(3)",0.1,"SUPERVISOR_TIMEOUT")]:
    assert observe([sys.executable,"-c",body],limit)==expect
print("PASS historical argument pin, five mock launch/close cases, four harmless child controls")
