import ast
import collections
import dis
import json
import platform
import sys
from pathlib import Path
from types import CodeType
from proposal import BROWSER_SHA, catalogue, classify, pinned, site_for_instruction

if not __debug__ or platform.python_implementation() != "CPython" or sys.version_info[:3] != (3, 12, 16):
    raise SystemExit("UNREVIEWED_COMPILER")
source = pinned(Path(sys.argv[1]), BROWSER_SHA)
fn, = [c for c in compile(source, "<pinned>", "exec").co_consts if isinstance(c, CodeType) and c.co_name == "run_browser"]
sites = catalogue(source)
assigned = {site_for_instruction(i, sites) for i in dis.get_instructions(fn)} - {"UNMAPPED"}
account = {kind: {key: sorted(label for (k, _), label in sites.items() if k == kind and
                              (label in assigned) == mapped)
                  for key, mapped in (("mapped", True), ("unmapped", False))}
           for kind in ("CALL", "ASSERT")}
def check(body, args, expected):
    src = "def run_browser(x):\n" + "\n".join(" "+line for line in body.splitlines())
    env = {}
    exec(src, env)
    try:
        env["run_browser"](args)
    except Exception as err:
        label = classify(err.__traceback__, env["run_browser"].__code__, catalogue(src))
        assert label == expected, (label, expected)
    else:
        raise AssertionError("fixture did not raise")
check("assert False", 0, "PREFLIGHT_ASSERT_2_1")
check("assert x; assert not x", True, "PREFLIGHT_ASSERT_2_11")
check("assert x; assert not x", False, "PREFLIGHT_ASSERT_2_1")
check("assert (\n x\n), 'private'", False, "PREFLIGHT_ASSERT_2_1")
check("raise AssertionError", False, "UNMAPPED")
check("assert x[2]", [], "UNMAPPED")
op = next(i for i in dis.get_instructions(compile('assert False', '', 'exec')) if i.opname == 'RAISE_VARARGS')
assert site_for_instruction(op, {("ASSERT",(1,1,0,13)):"ONE",("ASSERT",(1,1,0,15)):"TWO"}) == "UNMAPPED"
assert site_for_instruction(op._replace(positions=None), sites) == "UNMAPPED"
assert site_for_instruction(op._replace(arg=2), sites) == "UNMAPPED"
Path(sys.argv[2]).write_text(json.dumps(account, indent=2)+"\n")
print({k:{n:len(v) for n,v in bins.items()} for k,bins in account.items()}, "9 assertion controls")
