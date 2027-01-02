"""Compose the actual historical program, stopping immediately before native execution."""
import ast
import hashlib
import os
from pathlib import Path
import sys
from compose_binding import build
from proposal import CHECKS

if not __debug__: raise SystemExit("controls require assertions")
actor=Path(sys.argv[1]).resolve()
hook=build(actor)
code=ast.parse(hook)
last=code.body.pop()
assert isinstance(last,ast.Expr) and isinstance(last.value,ast.Call) and last.value.func.id=="exec"
assert ast.unparse(last.value.args[0])=="compile(s, 'exact-current-0231-native-browser-branch', 'exec')"
os.environ["GS_LOCAL_ARCHIVE_SHA256"]="b80d4b2a4a22a5aec6403799a53ef3e59d2759e786c5606ca7259512d800dbbd"
env={"__file__":str(actor/"review-current-native-refund-7d4/current-native-hook.py")}
old_path=sys.path[:]
try:
    exec(compile(code,"<composition only>","exec"),env)
finally:
    sys.path[:]=old_path
native=env["s"]
compile(native,"<compiled only>","exec")
for mark in ("OUTER_ROLLBACK_RETURNED",*CHECKS):
    assert native.count("record("+repr(mark)+")")==2
assert native.count("db.execute('ROLLBACK')")==2
print("PASS composed historical success/failure paths and six ordered predicate marks",hashlib.sha256(native.encode()).hexdigest())
