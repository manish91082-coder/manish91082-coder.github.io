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
    run(sys.executable, "scripts/verify_gramsetu_reviewed_v6_1_source.py", "--sha", sha)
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
    result = subprocess.run(["node", "review-0251/verify-signed.mjs"], cwd=folder.parent,
                            env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                            text=True, timeout=420)
    stages = re.findall(r"^PASS actual signed rich E05 ([A-Z_]+) scoped DOM/native$", result.stdout, re.M)
    require(result.returncode == 0 and stages == STAGES,
            f"width {width} exit {result.returncode}, completed stages {stages}")
    for marker in ("PASS E05/E07/E09 exact canonical capture INR30/full refund INR30",
                   "PASS legitimate canonical TEST payment claim after SELLER_REJECTED denied",
                   "PASS E05 BUYER-only cancellation", "and whole native rollback"):
        require(result.stdout.count(marker) == 1, "missing or repeated evidence " + marker)
    print(json.dumps(dict(source=pins["source"], archive=pins["archive"], width=width,
                          driver=digest(browser), stages=stages, actors=7, rolled_back=True,
                          hosted=False, production_ready=False)), flush=True)


if __name__ == "__main__":
    sha = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    require(not os.environ.get("PYTHONOPTIMIZE"), "native fixture assertions required")
    with tempfile.TemporaryDirectory(prefix="gs-joined-") as scratch:
        work = Path(scratch)
        pins = prepare(work, sha)
        driver = (work / "source" / HARNESS / "batch-rich-browser.mjs").read_text()
        for width in (390, 1440):
            journey(work, pins, width, driver)
