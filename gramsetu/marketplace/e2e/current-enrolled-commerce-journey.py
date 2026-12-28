"""Run the reviewed six-enrolment → one SKU → native pickup fixture.
Browser enrolment and catalogue, then signed native calls, no guest bag or returns.
Uses the same closed build and dependency checks as the separate batch test.
"""
import json
import os
from pathlib import Path
import runpy
import subprocess
import tempfile

shared = runpy.run_path(str(Path(__file__).with_name("current-signed-batch-journey.py")))
digest, require = shared["digest"], shared["require"]
ROOT = shared["ROOT"]


def replay(work, sha):
    shared["prepare"](work, sha)
    source = work / "source"
    market = work / "closed" / shared["MARKET"]
    actor = source / shared["ACTOR"]
    fixture = actor / "review-joined-e02-e09-c13-portable-v2"
    require(digest(fixture / "SOURCE-SHA256SUMS") ==
            "abe9b08b0e8922c226e040ef3d12c13a13c7ec71cbe6eb26ded7071a52706d25",
            "unexpected six-role fixture")
    require(digest(actor / "review-0247/run.mjs") ==
            "e91caff50548c6ae93e56c8263bb5a4d918f4cb4442f9759eaf30d5b49554d22",
            "unexpected native runner")
    subprocess.run(["sha256sum", "--check", "SOURCE-SHA256SUMS"], cwd=fixture, check=True)
    subprocess.run(["patch", "--batch", "--fuzz=0", "-p0"], cwd=actor,
                   input=(fixture / "runner.patch").read_bytes(), check=True)
    target = actor / "review-six-enroll"
    target.mkdir()
    archive = digest(work / "closed.zip")
    manifest = digest(market / "review-manifest.json")
    files = {p.name: p.read_text() for p in [*fixture.glob("*.py"), fixture / "browser.cjs"]}
    for old, new, count in [
        ("c13e0adec6e2424a416834f6f28167cd5285134e", sha, 3),
        ("153b927689c407a3fabd667b8652e53d8cdd8e2f1526947d2577b1a27c81934a", archive, 2),
        ("d35f6b486cb67308526496aa7883f709ac8eead2da3d7a320153e97c48967ad4", manifest, 1),
    ]:
        require(sum(s.count(old) for s in files.values()) == count, "unexpected pin count")
        files = {name: s.replace(old, new) for name, s in files.items()}
    for name, body in files.items():
        (target / name).write_text(body)
    tmp = work / "tmp"
    tmp.mkdir()
    env = {k: os.environ[k] for k in ("PATH", "HOME", "LANG", "PLAYWRIGHT_BROWSERS_PATH")
           if k in os.environ}
    env.update(GS_REPO_ROOT=str(source), GS_MARKET_ROOT=str(market), TMPDIR=str(tmp))
    if os.getenv("GRAMSETU_TEST_CHROMIUM_EXECUTABLE"):
        env["GS_CHROMIUM_EXECUTABLE"] = os.environ["GRAMSETU_TEST_CHROMIUM_EXECUTABLE"]
    # The pinned runner owns the child deadline. Do not echo session-bearing logs.
    result = subprocess.run(["node", "review-0247/run.mjs"], cwd=actor, env=env,
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    lines = result.stdout.decode(errors="replace").splitlines()
    phases = ["actual signed browser enrollment ", "actual V8 enrollment+documents ",
              "actual native six enrollments", "joined same accepted SKU transferred",
              "joined same browser-enrolled buyer ordered", "joined actual signed TEST preflight",
              "joined same browser-enrolled franchise independently handed over",
              "joined six-role browser enrollment, catalogue/stock fixture rolled back",
              "exact joined source fixture rollback"]
    counts = [sum(s.startswith("PASS " + p) for s in lines) for p in phases]
    require(result.returncode == 0 and counts == [6, 6] + [1] * 7,
            f"six-role exit={result.returncode} phase counts={counts}")
    print(json.dumps(dict(source=sha, archive=archive, manifest=manifest, phases=counts,
                          enrolled=6, scoped_documents=18, native_pickup=1, rollback=True,
                          guest_bag=False, returns=False, hosted=False)))


if __name__ == "__main__":
    head = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    with tempfile.TemporaryDirectory(prefix="gs-enrolled-") as folder:
        replay(Path(folder).resolve(), head)
