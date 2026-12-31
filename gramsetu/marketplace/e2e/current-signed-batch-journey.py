"""Exact closed V6.1, isolated signed batch journey at both widths.

Run with Python 3.11+, Node 24, the locked actor npm dependencies, installed
marketplace e2e Playwright and Chromium. No live provider, ordinary catalogue
or enrollment step is exercised. The reviewed adapter starts at a TEST cart.
"""
import hashlib
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[3]
ACTOR = Path("scripts/gramsetu-commercial-payment/actor-runtime-review")
MARKET = Path("gramsetu/marketplace")
E2E = MARKET / "e2e"
HARNESS = ACTOR / "review-0251"
REBIND = ACTOR / "review-batch-current-v3-rebind-portable/rebind-current.py"
PACKAGE = ACTOR / "review-batch-current-v3-b9c11cf-portable"
STAGES = """SUBMIT ACCEPT STATUS DECLINE_READ STATUS PAY_CONFIRM RECEIPT RECEIPT
PACK RECOVER HANDOVER RECEIPT RETURN_REQUEST RETURN_REVIEW RETURN_RECEIVE
SUPPORT_OPEN SUPPORT_ASSIGN SUPPORT_START REFUND_FINANCE RETURN_STATUS
SUPPORT_RESOLVE SUPPORT_CLOSE SUPPORT_STATUS RETURN_STATUS RECEIPT""".split()


def require(ok, reason):
    if not ok:
        raise RuntimeError(reason)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def run(*args, **kwargs):
    subprocess.run(args, check=True, cwd=ROOT, **kwargs)


def prepare(work, sha):
    run(sys.executable, "scripts/verify_gramsetu_producer_orders_reload_readback_diagnostics.py", "--repo", ROOT, "--sha", sha)
    review = work / "closed.zip"
    run(sys.executable, "scripts/package_gramsetu_rich_city_closed_v6_1.py",
        "--repo", ROOT, "--sha", sha, "--out", review)
    source = work / "source"
    run("git", "archive", "--format=zip", "-o", work / "source.zip",
        sha, MARKET, "scripts/gramsetu-commercial-payment")
    with zipfile.ZipFile(work / "source.zip") as z:
        z.extractall(source)
    with zipfile.ZipFile(review) as z:
        z.extractall(work / "closed")
    require(digest(source / REBIND) ==
            "d68739166cfef589c6cafe84c0219cd6b00bdc6c86c27be8dc61a13a44dd38c4",
            "unexpected rebind harness")
    manifest = work / "closed" / MARKET / "review-manifest.json"
    bound = work / "bound"
    run(sys.executable, source / REBIND, "--verified-package", source / PACKAGE,
        "--source-root", source, "--source-sha", sha, "--archive", review,
        "--archive-sha", digest(review), "--manifest-sha", digest(manifest), "--out", bound)
    pins = json.loads((bound / "REBIND-PINS.json").read_text())
    for name, expected in pins["files"].items():
        f = bound / "source-overlay" / HARNESS / name
        require(digest(f) == expected, "derived harness differs")
        (source / HARNESS / name).write_bytes(f.read_bytes())
    for folder, package, version in [(ACTOR, "@electric-sql/pglite", "0.6.4"),
                                     (E2E, "playwright", "1.56.1")]:
        deps = ROOT / folder / "node_modules"
        require(json.loads((deps / package / "package.json").read_text())["version"] == version,
                "install reviewed dependencies before running")
        (source / folder / "node_modules").symlink_to(deps, target_is_directory=True)
    return pins


def replace_once(source, original, replacement):
    require(source.count(original) == 1, "review derived worker lifecycle again")
    return source.replace(original, replacement)


def isolate(work, driver):
    # In the disposable copy only, launch Chromium before the native child.
    # A failed launch must never leave a child opening an already removed DB.
    lines = driver.splitlines(keepends=True)
    worker, launch = lines[10:12]
    require(worker.startswith("const proc=spawn('python3'") and
            launch.startswith("const browser=await chromium.launch("), "review spawn order")
    driver = replace_once(driver, worker + launch,
        "console.error('GS_PHASE browser-launch');\n" + launch +
        "console.error('GS_PHASE native-start');\n" + worker +
        "const nativeClosed=new Promise(resolve=>proc.once('close',resolve));\n")
    driver = replace_once(driver, "if(!done)proc.kill()",
        "if(!done&&!proc.stdin.destroyed)proc.stdin.end();"
        "const exit=await nativeClosed;console.error('GS_NATIVE_EXIT',exit);"
        "if(exit!==0)process.exitCode=1;")
    # The Python owner removes the width directory after process and pipe
    # completion. The original DB close and 300s child deadline stay intact.
    verify = work / "source" / HARNESS / "verify-signed.mjs"
    verify.write_text(replace_once(verify.read_text(), "await rm(D,{recursive:true,force:true})",
                                   "console.error('GS_PHASE verifier-closed')"))
    return driver


def execute(folder, env, script, deadline):
    with subprocess.Popen(["node", script], cwd=folder.parent, env=env, start_new_session=True,
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True) as proc:
        try:
            output, _ = proc.communicate(timeout=deadline)
        except subprocess.TimeoutExpired:
            # Only this isolated process group. Drain inherited pipes before cleanup.
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            proc.communicate()
            raise RuntimeError(f"isolated {script} deadline {deadline}s exceeded") from None
        return proc.returncode, output


def diagnostic(output, width, code, stages):
    # Never forward child text, absolute paths, request bodies or synthetic proofs.
    phase = "compile"
    for marker, name in [
        ("PASS detached signed", "compiled"),
        ("GS_PHASE browser-launch", "browser-launch"),
        ("GS_PHASE native-start", "native-start"),
        ("PASS actual signed rich E05", "browser-stage"),
        ("and whole native rollback", "rollback"),
    ]:
        if marker in output:
            phase = name
    exits = re.findall(r"^GS_NATIVE_EXIT (null|-?\d{1,3})$", output, re.M)
    reasons = [token for token in ("ENOENT", "EACCES", "ETIMEDOUT", "TimeoutError",
               "SyntaxError", "AssertionError", "browserType.launch", "Executable doesn't exist",
               "native stream ended", "Strict isolated local database only") if token in output]
    return json.dumps(dict(width=width, phase=phase, exit=code, native_exit=exits[-1:] or None,
                           completed=len(stages), reasons=reasons,
                           db_realpath_missing=bool(re.search(
                               r"ENOENT.*realpath.*gs-0212-review-", output))))


def journey(work, pins, width, driver):
    # Change only the viewport expression of the derived browser test.
    selector = "width:op==='SUBMIT'||op==='STATUS'&&statusCount===0?1440:390"
    require(driver.count(selector) == 1, "review viewport selection again")
    folder = work / "source" / HARNESS
    browser = folder / "batch-rich-browser.mjs"
    browser.write_text(driver.replace(selector, f"width:{width}"))
    tmp = work / str(width)
    tmp.mkdir()
    env = {k: os.environ[k] for k in ("PATH", "HOME", "LANG", "PLAYWRIGHT_BROWSERS_PATH",
           "GRAMSETU_TEST_CHROMIUM_EXECUTABLE") if k in os.environ}
    env.update(TMPDIR=str(tmp), GS_CLOSED_ROOT=str(work / "closed" / MARKET))
    # Material negative control: missing browser must fail before spawning Python.
    bad = dict(env, GRAMSETU_TEST_CHROMIUM_EXECUTABLE=str(tmp / "absent-browser"))
    code, output = execute(folder, bad, "review-0251/batch-rich-browser.mjs", 30)
    require(code != 0 and "GS_PHASE browser-launch" in output and
            "browserType.launch" in output and "GS_PHASE native-start" not in output and
            "gs-0212-review-" not in output, "unsafe browser startup ordering " + diagnostic(output, width, code, []))
    print("PASS missing-browser isolation", diagnostic(output, width, code, []), flush=True)
    code, output = execute(folder, env, "review-0251/verify-signed.mjs", 420)
    stages = re.findall(r"^PASS actual signed rich E05 ([A-Z_]+) scoped DOM/native$", output, re.M)
    require(code == 0 and stages == STAGES and output.count("GS_NATIVE_EXIT 0") == 1,
            diagnostic(output, width, code, stages))
    for marker in ("PASS E05/E07/E09 exact canonical capture INR30/full refund INR30",
                   "PASS legitimate canonical TEST payment claim after SELLER_REJECTED denied",
                   "PASS E05 BUYER-only cancellation", "and whole native rollback"):
        require(output.count(marker) == 1, "missing or repeated evidence " + marker)
    print(json.dumps(dict(source=pins["source"], archive=pins["archive"], width=width,
                          verifier=digest(folder / "verify-signed.mjs"),
                          driver=digest(browser), stages=stages, actors=7, rolled_back=True,
                          hosted=False, production_ready=False)), flush=True)


if __name__ == "__main__":
    sha = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    require(not os.environ.get("PYTHONOPTIMIZE"), "native fixture assertions required")
    with tempfile.TemporaryDirectory(prefix="gs-joined-") as scratch:
        work = Path(scratch)
        pins = prepare(work, sha)
        driver = (work / "source" / HARNESS / "batch-rich-browser.mjs").read_text()
        driver = isolate(work, driver)
        for width in (390, 1440):
            journey(work, pins, width, driver)
