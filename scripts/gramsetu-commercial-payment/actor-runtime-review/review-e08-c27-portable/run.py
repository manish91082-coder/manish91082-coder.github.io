#!/usr/bin/env python3
"""Reproduce exact c27 detached E08 proofs; no remote operations, no live service."""
from __future__ import annotations
import argparse, hashlib, json, os, shutil, subprocess, tempfile
from pathlib import Path
HERE=Path(__file__).resolve().parent
COMMIT="c27ff918b2b34c17dae3c031d73fb3840ea9b86b"
ACTOR=Path("source/scripts/gramsetu-commercial-payment/actor-runtime-review")
FIXTURE=ACTOR/"review-0254-browser"
OVERLAYS=("browser.mjs","center-cash-reviewed-ui.js","typed-rich-binding.mjs","managed-synthetic-session.mjs","typed-http.mjs","typed-dispatch.sql","original-typed-dispatch.sql","center-cash-shift-review.sql")
TESTS=("native.py","committed.py","verify.mjs","verify-committed.mjs")
def sha(b):return hashlib.sha256(b).hexdigest()
def checked_package(env,name,version):
    raw=os.environ.get(env)
    if not raw or not Path(raw).is_absolute():raise RuntimeError(env+" must be explicit absolute reviewed package.json path")
    m=Path(raw).resolve(strict=True);p=json.loads(m.read_text())
    if m.name!="package.json" or p.get("name")!=name or p.get("version")!=version:raise RuntimeError(env+" wrong package/version")
    return m
def git(repo,*args):
    return subprocess.check_output(["git","-C",str(repo),*args])
def write(path,data):
    path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(data)
def verify_origin():
    prior={path:dig for dig,path in (line.split(maxsplit=1) for line in (HERE/"ORIGIN-SHA256SUMS").read_text().splitlines())}
    for name in OVERLAYS:
        if name=="browser.mjs":continue # sole dependency-loader derivation; package pins separately
        if sha((HERE/name).read_bytes())!=prior[name]:raise RuntimeError("Frozen overlay hash mismatch: "+name)
    for name in TESTS:
        origin=str(FIXTURE/name)
        if sha((HERE/"fixture"/name).read_bytes())!=prior[origin]:raise RuntimeError("Frozen fixture hash mismatch: "+name)
def main():
    ap=argparse.ArgumentParser();ap.add_argument("--repo",required=True,type=Path,help="existing local canonical repository containing c27 commit; no checkout/fetch");ap.add_argument("--lane",choices=("both","browser","committed"),default="both");a=ap.parse_args()
    repo=a.repo.resolve(strict=True)
    if git(repo,"rev-parse",COMMIT+"^{commit}").decode().strip()!=COMMIT:raise RuntimeError("Exact c27 source not available")
    verify_origin()
    pglite=checked_package("GS_PGLITE_MODULE","@electric-sql/pglite","0.6.4")
    pw=None;chromium=None
    if a.lane!="committed":
        pw=checked_package("GS_PLAYWRIGHT_MODULE","playwright","1.56.1")
        c=os.environ.get("GRAMSETU_TEST_CHROMIUM_EXECUTABLE","")
        if not c or not Path(c).is_absolute():raise RuntimeError("Explicit reviewed Chromium 1194 executable path required")
        chromium=Path(c).resolve(strict=True)
        if not chromium.is_file() or not os.access(chromium,os.X_OK):raise RuntimeError("Invalid Chromium executable")
    manifest=json.loads((HERE/"SOURCE-PINS.json").read_text())
    if manifest["commit"]!=COMMIT or len(manifest["files"])!=217:raise RuntimeError("Source manifest identity/count mismatch")
    with tempfile.TemporaryDirectory(prefix="gs-e08-portable-") as t:
        stage=Path(t);seen=set()
        for f in manifest["files"]:
            rel=Path(f["path"])
            if rel.is_absolute() or ".." in rel.parts or rel in seen or not rel.parts or rel.parts[0] not in ("gramsetu","scripts"):raise RuntimeError("Unsafe/duplicate pin")
            seen.add(rel)
            # Git verifies source commit, we verify every tracked source SHA256.
            data=git(repo,"show",COMMIT+":"+str(rel))
            if sha(data)!=f["sha256"]:raise RuntimeError("Source pin mismatch: "+str(rel))
            write(stage/"source"/rel,data)
        for n in OVERLAYS:write(stage/n,(HERE/n).read_bytes())
        for n in TESTS:write(stage/FIXTURE/n,(HERE/"fixture"/n).read_bytes())
        # Read-only reviewed dependency reference. Nothing is installed, and
        # no network fetch occurs in this executor.
        dest=stage/ACTOR/"node_modules"/"@electric-sql"/"pglite";dest.parent.mkdir(parents=True);dest.symlink_to(pglite.parent,target_is_directory=True)
        print("PASS exact c27 source pins 217; frozen overlays/fixtures; version-checked PGlite/Playwright; private temporary stage",flush=True)
        env={**os.environ,"GS_E08_SHIFT_SQL":str(stage/"center-cash-shift-review.sql"),"PYTHONDONTWRITEBYTECODE":"1","PYTHONUNBUFFERED":"1"}
        if pw:env.update(GS_PLAYWRIGHT_MODULE=str(pw),GRAMSETU_TEST_CHROMIUM_EXECUTABLE=str(chromium))
        if a.lane in ("both","browser"):
            env["GS_E08_TYPED_SQL"]=str(stage/"typed-dispatch.sql")
            subprocess.run(["node",str(stage/FIXTURE/"verify.mjs")],cwd=stage,env=env,check=True)
        if a.lane in ("both","committed"):
            env["GS_E08_TYPED_SQL"]=str(stage/"original-typed-dispatch.sql")
            subprocess.run(["node",str(stage/FIXTURE/"verify-committed.mjs")],cwd=stage,env=env,check=True)
        print("PASS portable E08 lane "+a.lane+"; disposable stage and DB lifecycle complete",flush=True)
if __name__=="__main__":main()
