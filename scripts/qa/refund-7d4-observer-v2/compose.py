"""Source-only composition; never imports or executes the historical fixture."""
import ast
import hashlib
import sys
from pathlib import Path

NAME = "review-current-native-refund-7d4"
PINS = {
    NAME + "/SHA256SUMS": "bf0ffffa277c5076ed9303bba9397fca4ae683f2e1f7f76b2d53aa5947754859",
    NAME + "/SOURCE-PINS.txt": "ccdc66bd0324e9a9be6a244fd250d3ed7fc3ea8bbe31955aaa067d9e2efab071",
    NAME + "/emit-native-contract.mjs": "8eb60934e8d6e0cab142d3e7e2ec53bae4aae8fd75125eb95b0106fc666fd284",
    NAME + "/current-native-hook.py": "8d5213fe77acbd92d42993e40b9287dc9b156968219ca5660096275b7eec45ab",
    NAME + "/drive.py": "affb810b9abe51988af74f1797b2b793ea295da379f42db8deb15c2e76018c6a",
    NAME + "/verify.mjs": "ac68f1170ef1a866cf61c526512d973c46e75b64d11fc071affa23d8f44ea7be",
    "increment-0231/native_service.py": "dcb4200a9196ce1684522415f9ab508e4b0973d326ae70584d915f43e4cc24d4",
    "review-rich-dispatcher-refund-local/browser-refund-driver.py": "454867c76185fe02a956e290c1cdb49cc3bd88dc3a52cce3c21f26c8d12b12a7",
}


# These additions affect only copies owned by the disposable observer.
# Keep the native child's interruption visible across both process boundaries.
NATIVE_EXIT_CHECK = """ try:
  native_status = proc.wait(timeout=5)
 except subprocess.TimeoutExpired:
  raise SystemExit(124)
 if native_status < 0 or native_status == 124 or native_status >= 128:
  raise SystemExit(124)
"""
NODE_EXIT_CLASS = "(e.signal||e.code==='ETIMEDOUT'||e.status===124||e.status>=128)?124:1"


def compose_driver(source):
    end = " if proc.poll() is None:proc.kill()\n"
    if not source.endswith(end) or source.count(end) != 1:
        raise ValueError("driver cleanup changed")
    return source + NATIVE_EXIT_CHECK


def compose_verifier(source):
    anchor = "process.exitCode=1}finally{"
    if source.count(anchor) != 1:
        raise ValueError("unexpected verifier")
    return source.replace(anchor, "process.exitCode=" + NODE_EXIT_CLASS + "}finally{")


def compose(root):
    sources = {}
    for path, digest in PINS.items():
        raw = (root / path).read_bytes()
        if hashlib.sha256(raw).hexdigest() != digest:
            raise ValueError("historical source mismatch")
        sources[path] = raw.decode()
    native = sources["increment-0231/native_service.py"]
    start = " assert val('SELECT gramsetu_ops_private.reviewed_aftercare_test_wiring()')"
    end = " emit({'closed':True,'count':count,'rolledBack':True})"
    if native.count(start) != 1 or native.count(end) != 1:
        raise ValueError("historical rollback checks changed")
    checks = native[native.index(start):native.index(end)]
    if len(ast.parse("if True:\n" + checks).body[0].body) != 6:
        raise ValueError("expected six original post-rollback checks")
    # Keep the original exception handling (including re-raise), close, 100-stage
    # assertion and success-path cleanup intact. Probe failure cleanup first,
    # before the driver sees the error response and may kill its child.
    failure_anchor = "  except BaseException as e:\n   print('LOCAL_0231_DIAGNOSTIC'"
    ordinal_anchor = "   assert stage is not None and set(req)"
    failure_insert = (
        "  except BaseException as e:\n"
        "   diagnostic.failure(e,os.environ['GS_CURRENT_BROWSER_DRIVER'],diagnostic_ordinal)\n"
        "   try:\n"
        "    db.execute('ROLLBACK')\n"
        + "".join("   " + line for line in checks.splitlines(keepends=True))
        + "   except Exception:\n    diagnostic.rollback(False)\n"
          "   else:\n    diagnostic.rollback(True)\n"
          "   print('LOCAL_0231_DIAGNOSTIC'"
    )
    replacements = [
        (ordinal_anchor, "   diagnostic_ordinal=count+1\n" + ordinal_anchor),
        (failure_anchor, failure_insert),
        (end, " diagnostic.rollback(True)\n" + end),
    ]
    for old, new in replacements:
        if native.count(old) != 1:
            raise ValueError("native anchor mismatch")
        native = native.replace(old, new)
    compile(native, "<diagnostic source only>", "exec")
    hook = sources[NAME + "/current-native-hook.py"]
    anchor = "exec(compile(s,'exact-current-0231-native-browser-branch','exec'),ns)"
    if hook.count(anchor) != 1:
        raise ValueError("hook anchor mismatch")
    statements = ["import diagnostic", "if not __debug__: raise RuntimeError('optimized interpreter')",
                  "ns['diagnostic']=diagnostic"]
    for old, new in replacements:
        statements += [f"if s.count({old!r}) != 1: raise ValueError('composed anchor mismatch')",
                       f"s=s.replace({old!r},{new!r})"]
    hook = hook.replace(anchor, "\n".join(statements) + "\n" + anchor)
    compile(hook, "<diagnostic hook source only>", "exec")
    return hook


if __name__ == "__main__":
    print(hashlib.sha256(compose(Path(sys.argv[1])).encode()).hexdigest())
