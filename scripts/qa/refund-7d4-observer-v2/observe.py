"""Separate observer for a future admitted, already-prepared historical CI job."""
import json
import os
from pathlib import Path
import shutil
import signal
import subprocess
import sys
import tempfile

from compose import NAME, compose, compose_driver, compose_verifier
from diagnostic import BROWSER_PHASES

HIST = "08f654279c6596e310c7023c5c4270fb4725dad9"
ACTOR = Path("scripts/gramsetu-commercial-payment/actor-runtime-review")


def summarize(records, exit_code):
    """Accept only the closed event vocabulary. Do not return raw input."""
    report = {"result": "FAILED", "phase": "UNOBSERVED", "category": "UNOBSERVED",
              "request_ordinal": None, "outer_rollback": "UNVERIFIED"}
    phases = set(BROWSER_PHASES.values()) | {"OTHER_BROWSER_STEP", "NATIVE_OR_FIXTURE"}
    categories = {"ASSERTION", "TIMEOUT", "KNOWN_DB_ERROR", "OTHER_ERROR"}
    if len(records) in (1, 2) and isinstance(records[0], dict) and records[0].get("event") == "STAGE_FAILURE":
        failure = records[0]
        if (type(failure) is not dict or set(failure) != {"event", "phase", "category", "request_ordinal"}
                or failure["event"] != "STAGE_FAILURE" or type(failure["phase"]) is not str
                or failure["phase"] not in phases or type(failure["category"]) is not str
                or failure["category"] not in categories):
            return report
        ordinal = failure["request_ordinal"]
        if ordinal is not None and (type(ordinal) is not int or not 1 <= ordinal <= 100):
            return report
        report.update(phase=failure["phase"], category=failure["category"], request_ordinal=ordinal)
        if len(records) == 1:
            return report
    elif len(records) != 1:
        return report
    # Only a normal observer exit or the fixture's ordinary failure exit can
    # establish cleanup. Signals, timeout, and all unrecognized exits cannot.
    if type(exit_code) is not int or exit_code not in (0, 1) or (exit_code == 1 and len(records) != 2):
        return report
    if records[-1] == {"event": "OUTER_ROLLBACK", "state": "VERIFIED"}:
        report["outer_rollback"] = "VERIFIED"
        if exit_code == 0 and len(records) == 1:
            report["result"] = "FULL_FIXTURE_PASS"
    return report


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate field")
        result[key] = value
    return result


def read_record(raw, code):
    if len(raw) > 2048:
        return summarize([], 1)
    records = []
    for line in raw.splitlines():
        try:
            records.append(json.loads(line, object_pairs_hook=unique_object))
        except (UnicodeError, ValueError, RecursionError):
            if len(records) == 1 and isinstance(records[0], dict) and records[0].get("event") == "STAGE_FAILURE":
                return summarize(records, 1)
            return summarize([], 1)
    return summarize(records, code)


def run_prepared():
    if not __debug__ or os.getenv("PYTHONOPTIMIZE") or os.getenv("GS_PICKUP_PINS_ONLY") or os.getenv("GS_CURRENT_SOURCE_ONLY"):
        raise ValueError("unsupported mode")
    root = Path(os.environ["GS_HIST_ROOT"]).resolve(strict=True)
    temp = Path(os.environ["RUNNER_TEMP"]).resolve(strict=True)
    actor = root / ACTOR
    if (root.parent.parent != temp or not root.parent.name.startswith("gs-historical-ui.")
            or root.name != "source" or Path(os.environ["GS_HIST_ACTOR"]).resolve(strict=True) != actor
            or Path(os.environ["GS_SOURCE_ROOT"]).resolve(strict=True) != root):
        raise ValueError("disposable historical worktree required")
    head = subprocess.check_output(["git", "-C", str(root), "rev-parse", "HEAD"], text=True).strip()
    browser = actor / "review-rich-dispatcher-refund-local/browser-refund-driver.py"
    if head != HIST or Path(os.environ["GS_CURRENT_BROWSER_DRIVER"]) != browser:
        raise ValueError("historical source mismatch")
    hook = compose(actor)
    historical = actor / NAME
    for inventory in ("SHA256SUMS", "SOURCE-PINS.txt"):
        subprocess.run(["sha256sum", "--strict", "--check", inventory], cwd=historical, check=True,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    with tempfile.TemporaryDirectory(prefix="refund-diagnostic-", dir=actor) as folder:
        work = Path(folder)
        shutil.copyfile(historical / "emit-native-contract.mjs", work / "emit-native-contract.mjs")
        shutil.copyfile(Path(__file__).with_name("diagnostic.py"), work / "diagnostic.py")
        (work / "drive.py").write_text(compose_driver((historical / "drive.py").read_text()))
        (work / "verify.mjs").write_text(compose_verifier((historical / "verify.mjs").read_text()))
        (work / "current-native-hook.py").write_text(hook)
        receipt = work / "events.jsonl"
        receipt.touch(mode=0o600, exist_ok=False)
        child_temp = work / "tmp"
        child_temp.mkdir(mode=0o700)
        env = dict(os.environ, TMPDIR=str(child_temp), GS_7D4_DIAGNOSTIC_RECORD=str(receipt), PYTHONDONTWRITEBYTECODE="1")
        proc = subprocess.Popen(["node", str(work / "verify.mjs")], cwd=actor, env=env,
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                start_new_session=True)
        try:
            code = proc.wait(timeout=540)
        except subprocess.TimeoutExpired:
            code = 124
        finally:
            # Kill only children belonging to this disposable process group.
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            proc.wait()
        with receipt.open("rb") as stream:
            raw = stream.read(2049)
        return read_record(raw, code)


if __name__ == "__main__":
    try:
        report = run_prepared()
    except Exception:
        report = summarize([], 1)
    print(json.dumps(report))
    sys.exit(0 if report["result"] == "FULL_FIXTURE_PASS" else 1)
