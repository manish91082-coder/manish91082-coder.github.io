"""One private observation of the reviewed historic fixture; stdout is fixed vocabulary."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import signal
import stat
import subprocess
import sys
import tempfile

from attachment import Attempt, COMPILER, COVERAGE_HASH
from compose_binding import build

HERE = Path(__file__).resolve().parent
sys.path.append(str(HERE.parent / "refund-7d4-observer-v2"))
from compose import NAME, PINS, compose_driver, compose_verifier

FAILED = {"result": "FAILED", "phase": "UNMAPPED", "outer_rollback": "UNVERIFIED"}
HIST = "08f654279c6596e310c7023c5c4270fb4725dad9"
ACTOR = "scripts/gramsetu-commercial-payment/actor-runtime-review"


def require(ok):
    if not ok:
        raise ValueError("SETUP_MISMATCH")


def file_identity(path, directory=False):
    st = path.lstat()
    require(st.st_uid == os.geteuid())
    if directory:
        require(stat.S_ISDIR(st.st_mode) and stat.S_IMODE(st.st_mode) == 0o700)
    else:
        require(stat.S_ISREG(st.st_mode) and stat.S_IMODE(st.st_mode) == 0o600 and st.st_nlink == 1)
    return st.st_dev, st.st_ino


def supervise(command, cwd, env, temp, labels, deadline=540):
    attempt = Attempt(temp)
    try:
        directory = Path(attempt.folder.name)
        owner = file_identity(directory, True), file_identity(attempt.path)
        child_env = dict(env, GS_OBSERVER_PRIVATE_EVENTS=str(attempt.path), GS_OBSERVER_ATTEMPT=attempt.token)
        proc = subprocess.Popen(command, cwd=cwd, env=child_env, stdout=subprocess.DEVNULL,
                                stderr=subprocess.DEVNULL, start_new_session=True)
        try:
            code = proc.wait(timeout=deadline)
        except subprocess.TimeoutExpired:
            code = 124
        finally:
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            proc.wait()
        require(owner == (file_identity(directory, True), file_identity(attempt.path)))
        site, rollback = attempt.collect(code, labels)
        ok = code == 0 and rollback == "VERIFIED"
        return {"result":"FULL_FIXTURE_PASS" if ok else "FAILED", "phase":site, "outer_rollback":rollback}
    finally:
        attempt.close()


def prepared():
    require(__debug__ and (sys.implementation.name,sys.version_info[:3]) == COMPILER)
    require(not any(os.getenv(k) for k in ("PYTHONOPTIMIZE","GS_PICKUP_PINS_ONLY","GS_CURRENT_SOURCE_ONLY")))
    root = Path(os.environ["GS_HIST_ROOT"]).resolve(strict=True)
    tmp = Path(os.environ["RUNNER_TEMP"]).resolve(strict=True)
    actor = root / ACTOR
    require(root.name=="source" and root.parent.name.startswith("gs-historical-ui.") and root.parent.parent==tmp)
    require(Path(os.environ["GS_HIST_ACTOR"]).resolve(strict=True)==actor and
            Path(os.environ["GS_SOURCE_ROOT"]).resolve(strict=True)==root)
    require(subprocess.check_output(["git","-C",str(root),"rev-parse","HEAD"],text=True).strip()==HIST)
    require(Path(os.environ["GS_CURRENT_BROWSER_DRIVER"])==actor/"review-rich-dispatcher-refund-local/browser-refund-driver.py")
    for path,digest in PINS.items():
        require(hashlib.sha256((actor/path).read_bytes()).hexdigest()==digest)
    historical = actor / NAME
    for inventory in ("SHA256SUMS","SOURCE-PINS.txt"):
        subprocess.run(["sha256sum","--strict","--check",inventory],cwd=historical,check=True,
                       stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    coverage=HERE/"coverage.json"
    require(hashlib.sha256(coverage.read_bytes()).hexdigest()==COVERAGE_HASH)
    sites={label for group in json.loads(coverage.read_bytes()).values() for label in group["mapped"]}
    with tempfile.TemporaryDirectory(prefix="refund-observer-",dir=actor) as owned:
        work=Path(owned)
        shutil.copyfile(historical/"emit-native-contract.mjs",work/"emit-native-contract.mjs")
        for name in ("attachment.py","proposal.py"):
            shutil.copyfile(HERE/name,work/name)
        (work/"drive.py").write_text(compose_driver((historical/"drive.py").read_text()))
        (work/"verify.mjs").write_text(compose_verifier((historical/"verify.mjs").read_text()))
        (work/"current-native-hook.py").write_text(build(actor))
        child_temp=work/"tmp"
        child_temp.mkdir(mode=0o700)
        env=dict(os.environ, TMPDIR=str(child_temp), GS_OBSERVER_COVERAGE=str(coverage), PYTHONDONTWRITEBYTECODE="1")
        return supervise(["node",str(work/"verify.mjs")],actor,env,work,sites)


if __name__=="__main__":
    try:
        report=prepared()
    except Exception:
        report=FAILED
    print(json.dumps(report))
    sys.exit(0 if report["result"]=="FULL_FIXTURE_PASS" else 1)
