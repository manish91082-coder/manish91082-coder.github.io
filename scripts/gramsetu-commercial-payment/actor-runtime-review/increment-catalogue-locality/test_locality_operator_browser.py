"""Loopback TLS browser against the exact local scoped route and PostgreSQL."""
from datetime import datetime
import json
import os
from pathlib import Path
import selectors
import subprocess
from time import monotonic
from uuid import uuid4

import psycopg

from gramsetu_city_commercial_actual_browser_test import require_disposable_fixture


def exercise_locality_operator_browser(db, *, scope, claim, supply, buyer, verifier, ops):
    require_disposable_fixture(db)
    test_dir = Path(__file__).resolve().parent
    root = Path.cwd()
    sha = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
    request = str(uuid4())
    role = {str(verifier): "verifier", str(ops): "operations"}
    methods = {
        "read_city_test_locality_review": ("p_request",),
        "propose_city_test_locality_review": (
            "p_link", "p_request", "p_jurisdiction", "p_authority", "p_evidence_sha256", "p_valid_until",
            "p_confirmed",
        ),
        "approve_city_test_locality_review": ("p_request", "p_confirmed"),
        "revoke_city_test_locality_review": ("p_request", "p_confirmed"),
    }

    def sql_call(frame):
        actor, method, args = (frame[key] for key in ("actor", "method", "args"))
        assert actor in role and method in methods and set(args) == set(methods[method])
        assert args["p_request"] == request
        if method == "propose_city_test_locality_review":
            assert role[actor] == "verifier" and args["p_link"] == str(supply)
        if method in ("approve_city_test_locality_review", "revoke_city_test_locality_review"):
            assert role[actor] == "operations"
        values = tuple(args[key] for key in methods[method])
        with db.transaction():
            db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (actor,))
            assert db.execute("SELECT auth.uid()::text").fetchone() == (actor,)
            db.execute("SET LOCAL ROLE authenticated")
            value = db.execute("SELECT marketplace." + method + "(" + ",".join(["%s"] * len(values)) + ")", values).fetchone()[0]
            db.execute("RESET ROLE")
            db.execute("SELECT set_config('request.jwt.claim.sub','',true)")
        return value

    def inspect(stage):
        expected = {
            "empty": (0, None, []),
            "proposed": (1, None, []),
            "approved": (1, False, [str(scope)]),
            "revoked": (1, True, []),
        }
        count, revoked, offers = expected[stage]
        proposals = db.execute("SELECT count(*) FROM marketplace.city_test_locality_review_proposals WHERE origin_claim_id=%s", (claim,))
        assert proposals.fetchone() == (count,)
        review = db.execute(
            "SELECT revoked_at IS NOT NULL FROM marketplace.city_commercial_origin_locality_reviews WHERE origin_claim_id=%s",
            (claim,),
        ).fetchall()
        assert review == ([] if revoked is None else [(revoked,)])
        db.execute("SET LOCAL ROLE anonymous")
        for collection, results in (("VILLAGE_ORIGIN", offers), ("MP_ART_HANDLOOM", [str(scope)])):
            page = db.execute(
                "SELECT marketplace.list_city_commercial_pickup_collection_offers('456001',%s,'test',5)", (collection,)
            ).fetchone()[0]
            assert [item["id"] for item in page["offers"]] == results
        db.execute("RESET ROLE")
        assert db.execute("SELECT count(*) FROM marketplace.stock_reservations").fetchone() == (0,)

    cert_dir = Path(os.environ["TMPDIR"])
    assert cert_dir.parent == Path("/tmp") and cert_dir.name.startswith("gs-city-native-recall.")
    cert, key = cert_dir/"locality-fixture.crt", cert_dir/"locality-fixture.key"
    subprocess.run(
        ["openssl", "req", "-new", "-x509", "-nodes", "-newkey", "rsa:2048", "-days", "1",
         "-subj", "/CN=127.0.0.1", "-addext", "subjectAltName=IP:127.0.0.1",
         "-out", str(cert), "-keyout", str(key)],
        check=True, timeout=15, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    env = {k:os.environ[k] for k in ("PATH","TMPDIR","NODE_PATH","GRAMSETU_TEST_CHROMIUM_EXECUTABLE") if k in os.environ}
    with subprocess.Popen(
        ["node", str(test_dir/"locality-operator-native.cjs"), str(cert), str(key)],
        cwd=root, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, bufsize=0,
    ) as proc, selectors.DefaultSelector() as sel:
        assert proc.stdin and proc.stdout
        sel.register(proc.stdout, selectors.EVENT_READ)
        def write(value):
            proc.stdin.write((json.dumps(value, default=lambda v: v.isoformat() if isinstance(v,datetime) else str(v))+"\n").encode())
        write({"sha":sha,"request":request,"supply":str(supply),"verifier":str(verifier),"ops":str(ops),"buyer":str(buyer)})
        deadline=monotonic()+75
        complete=False
        try:
            while not complete:
                if not sel.select(max(0, deadline-monotonic())):
                    raise TimeoutError("locality operator test timed out")
                raw = proc.stdout.readline()
                if not raw:
                    raise RuntimeError(f"locality operator browser exited early ({proc.poll()})")
                frame = json.loads(raw)
                if frame["kind"] == "complete":
                    complete=True
                    continue
                try:
                    if frame["kind"] == "inspect":
                        value = inspect(frame["stage"])
                    elif frame["kind"] == "rpc":
                        value = sql_call(frame)
                    else:
                        raise AssertionError("unexpected fixture command")
                    write({"ok":True,"value":value})
                except psycopg.Error as err:
                    write({"ok":False,"code":err.sqlstate})
            proc.stdin.close()
            assert proc.wait(timeout=10) == 0
        finally:
            if proc.poll() is None:
                proc.kill()
                proc.wait()
    inspect("revoked")
    print("PASS V8 browser → protected route → managed Auth/Data API protocol fixture → native PostgreSQL: role/scope, deployment and session denial, proposal readback, approval and revocation")
