"""Single-use parent-owned evidence channel for one disposable child. No process launcher."""
import dis
import hashlib
import json
import os
import secrets
import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace
from proposal import BROWSER_SHA, CHECKS, catalogue, classify, pinned, rollback_status, site_for_instruction

COMPILER = ("cpython", (3, 12, 16))
COVERAGE_HASH = "34cf6e954fea00bcd5a5c1c52f0d42fe3d8bf57c199a17e38eef2be992809d95"


def load_driver(path, coverage):
    if not __debug__ or (sys.implementation.name, sys.version_info[:3]) != COMPILER:
        raise ValueError("UNREVIEWED_COMPILER")
    raw = Path(coverage).read_bytes()
    if hashlib.sha256(raw).hexdigest() != COVERAGE_HASH:
        raise ValueError("MAP_MISMATCH")
    source = pinned(path, BROWSER_SHA)
    sites = catalogue(source)
    module = compile(source, str(path), "exec", dont_inherit=True, optimize=0)
    code, = [c for c in module.co_consts if getattr(c, "co_name", None) == "run_browser"]
    live = {site_for_instruction(i, sites) for i in dis.get_instructions(code)} - {"UNMAPPED"}
    expected = {s for v in json.loads(raw).values() for s in v["mapped"]}
    if live != expected:
        raise ValueError("COMPILER_POSITIONS_MISMATCH")
    namespace = {"__name__":"current_browser_driver", "__file__":str(path)}
    exec(module, namespace)
    if namespace["run_browser"].__code__ is not code:
        raise ValueError("DRIVER_BINDING")
    return SimpleNamespace(run_browser=namespace["run_browser"]), sites


class Attempt:
    def __init__(self, parent):
        self.folder = tempfile.TemporaryDirectory(dir=parent)
        self.path = Path(self.folder.name) / "events"
        self.path.touch(mode=0o600, exist_ok=False)
        self.token = secrets.token_hex(16)
        self.consumed = False

    def collect(self, code, allowed_sites):
        if self.consumed:
            raise ValueError("ALREADY_CONSUMED")
        self.consumed = True
        unknown = ("UNMAPPED", "UNVERIFIED")
        with self.path.open("rb") as f:
            raw = f.read(2049)
        if len(raw) > 2048 or not raw.endswith(b"\n"):
            return unknown
        try:
            rows = [json.loads(line) for line in raw.splitlines()]
        except (ValueError, UnicodeError, RecursionError):
            return unknown
        if not all(type(row) is list and len(row)==2 and row[0]==self.token and type(row[1]) is str for row in rows):
            return unknown
        labels = [row[1] for row in rows]
        failed = bool(labels and labels[0] in allowed_sites | {"UNMAPPED"})
        site = labels.pop(0) if failed else "UNMAPPED"
        return site, rollback_status(tuple(labels), code, failed)

    def close(self):
        self.folder.cleanup()


def record(value):
    with Path(os.environ["GS_OBSERVER_PRIVATE_EVENTS"]).open("a", encoding="ascii") as f:
        f.write(json.dumps([os.environ["GS_OBSERVER_ATTEMPT"],value])+"\n")
