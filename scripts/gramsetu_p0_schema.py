"""Replay and check P0 schema contracts on a disposable PostgreSQL database."""

from pathlib import Path
from uuid import uuid4


DB_FILES = Path(__file__).resolve().parents[1] / "gramsetu" / "marketplace" / "db"
CHECKS = DB_FILES / "checks"


def check_p0_checkout_schema(db):
    query = (CHECKS / "p0_checkout_schema.sql").read_text(encoding="utf-8")

    def scan():
        return {(kind, name): state for kind, name, state in db.execute(query)}

    expected_sizes = {"rpc": 22, "table": 6, "trigger": 1}
    intact = scan()
    for kind, expected_size in expected_sizes.items():
        results = [state for (row_kind, _), state in intact.items() if row_kind == kind]
        assert results == ["OK"] * expected_size, intact
    assert intact[("fixture_guard", "lock_franchise_sandbox_pickup_context(uuid)")] == "DISPOSABLE_ONLY"
    assert intact[("fixture_guard", "list_franchise_p0_catalogue()")] == "DISPOSABLE_ONLY"

    with db.transaction(force_rollback=True):
        db.execute("GRANT EXECUTE ON FUNCTION marketplace.read_my_franchise_p0_receipt(uuid) TO PUBLIC")
        db.execute("REVOKE EXECUTE ON FUNCTION marketplace.list_franchise_p0_seller_queue() FROM authenticated")
        db.execute("GRANT SELECT (version) ON marketplace.franchise_p0_buyer_terms TO anonymous")
        db.execute("ALTER TABLE marketplace.payments DISABLE TRIGGER franchise_p0_approval_before_payment")
        changed = scan()
        assert changed[("rpc", "read_my_franchise_p0_receipt(uuid)")] == "PUBLIC_EXECUTE"
        assert changed[("rpc", "list_franchise_p0_seller_queue()")] == "UNEXPECTED_EXECUTE"
        assert changed[("table", "franchise_p0_buyer_terms")] == "DIRECT_CLIENT_GRANT"
        assert changed[("trigger", "franchise_p0_approval_before_payment")] == "DISABLED_FOR_CLIENT_WRITES"
    assert scan() == intact
    print("PASS: P0 schema scan verifies required grants and detects fixture guards, altered access and disabled payment approval")


def replay_p0_checkout_schema(db):
    paths = [Path(entry) for entry in (CHECKS / "p0_checkout_replay_order.txt").read_text(encoding="utf-8").splitlines()]
    allowed_directories = {Path("migrations"), Path("proposed")}
    assert paths and len(paths) == len(set(paths)), "P0 replay requires unique migration paths"
    assert all(path.parent in allowed_directories and path.suffix == ".sql" for path in paths), (
        "P0 replay paths must be SQL files directly under migrations/ or proposed/"
    )
    for path in paths:
        try:
            db.execute((DB_FILES / path).read_text(encoding="utf-8"))
        except Exception as exc:
            raise RuntimeError(f"P0 schema replay failed at {path}") from exc
    check_p0_checkout_schema(db)

    counts = """SELECT
        (SELECT count(*) FROM neon_auth."user"),
        (SELECT count(*) FROM marketplace.registration_intakes),
        (SELECT count(*) FROM marketplace.customer_profiles),
        (SELECT count(*) FROM marketplace.seller_listings),
        (SELECT count(*) FROM marketplace.orders),
        (SELECT count(*) FROM marketplace.payments)"""
    assert db.execute(counts).fetchone() == (0, 0, 0, 0, 0, 0)

    buyer, other, applicant = uuid4(), uuid4(), uuid4()
    with db.transaction(force_rollback=True):
        db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s),(%s),(%s)', (buyer, other, applicant))
        db.execute("SET LOCAL ROLE anonymous")
        assert db.execute("SELECT marketplace.list_franchise_p0_catalogue()").fetchone() == ([],)
        assert db.execute("SELECT count(*) FROM marketplace.public_catalogue").fetchone() == (0,)

        db.execute("SET LOCAL ROLE authenticated")
        db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (str(buyer),))
        terms_sql = "SELECT marketplace.register_my_franchise_p0_buyer('P0-BUYER-1',true)"
        terms, = db.execute(terms_sql).fetchone()
        assert terms["owner_id"] == str(buyer) and terms["version"] == "P0-BUYER-1"
        assert db.execute(terms_sql).fetchone() == (terms,)
        assert db.execute("SELECT marketplace.list_my_franchise_p0_orders()").fetchone() == ([],)

        db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (str(other),))
        assert db.execute("SELECT marketplace.read_my_franchise_p0_buyer()").fetchone() == (None,)
        assert db.execute("SELECT marketplace.read_my_franchise_p0_intake('SELLER')").fetchone() == (None,)

        db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (str(applicant),))
        application, = db.execute(
            "SELECT marketplace.submit_my_franchise_p0_intake('SELLER',%s,true)", (uuid4(),)
        ).fetchone()
        assert application["owner_id"] == str(applicant) and application["status"] == "SUBMITTED"
        assert db.execute("SELECT marketplace.read_my_franchise_p0_intake('SELLER')").fetchone() == (application,)

        db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (str(other),))
        assert db.execute("SELECT marketplace.read_my_franchise_p0_intake('SELLER')").fetchone() == (None,)

    assert db.execute(counts).fetchone() == (0, 0, 0, 0, 0, 0)
    print(f"PASS: {len(paths)} P0 migrations replay on an empty database with isolated buyer and intake checks")
