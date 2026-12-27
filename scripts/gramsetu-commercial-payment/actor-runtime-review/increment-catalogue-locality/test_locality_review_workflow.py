"""Authorized locality review transitions on one real disposable TEST claim."""
from datetime import timedelta
from uuid import uuid4

from psycopg import Error

from gramsetu_city_commercial_actual_browser_test import require_disposable_fixture


def exercise_locality_review_workflow(db, *, scope, site, claim, supply, buyer, verifier, ops):
    require_disposable_fixture(db)
    propose_sql = "SELECT marketplace.propose_city_test_locality_review(%s,%s,%s,%s,%s,%s,%s)"
    approve_sql = "SELECT marketplace.approve_city_test_locality_review(%s,%s)"
    read_sql = "SELECT marketplace.read_city_test_locality_review(%s)"
    revoke_sql = "SELECT marketplace.revoke_city_test_locality_review(%s,%s)"

    def call(user, sql, args, role="authenticated"):
        with db.transaction():
            db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (str(user),))
            db.execute("SET LOCAL ROLE " + role)
            result = db.execute(sql, args).fetchone()[0]
            db.execute("RESET ROLE")
            db.execute("SELECT set_config('request.jwt.claim.sub','',true)")
            return result

    def denied(code, user, sql, args, role="authenticated"):
        try:
            call(user, sql, args, role)
        except Error as exc:
            assert exc.sqlstate == code, exc.sqlstate
        else:
            raise AssertionError("unexpected review allowance")

    def browse(collection):
        result = call(
            buyer, "SELECT marketplace.list_city_commercial_pickup_collection_offers('456001',%s,'test',5)",
            (collection,), "anonymous",
        )
        return [row["id"] for row in result["offers"]]

    def proposed(request, jurisdiction="RURAL", valid_until=None, confirmed=True):
        return (supply, request, jurisdiction, "Synthetic jurisdiction register", "b" * 64,
                expiry if valid_until is None else valid_until, confirmed)

    expiry = db.execute("SELECT clock_timestamp()+interval '1 hour'").fetchone()[0]
    first, stale, next_review, withdrawn = uuid4(), uuid4(), uuid4(), uuid4()
    denied("42501", buyer, propose_sql, proposed(first))
    denied("42501", verifier, propose_sql, proposed(first), "anonymous")
    denied("22023", verifier, propose_sql, proposed(first, confirmed=False))
    denied("22023", verifier, propose_sql, proposed(first, valid_until=expiry-timedelta(days=1)))
    denied("22023", verifier, propose_sql, proposed(first, valid_until=expiry+timedelta(days=2)))
    denied("42501", ops, propose_sql, proposed(first))
    assert call(verifier, propose_sql, proposed(first)) == first
    assert call(verifier, propose_sql, proposed(first)) == first
    denied("22023", verifier, propose_sql, proposed(first, jurisdiction="MUNICIPAL"))
    assert call(verifier, propose_sql, proposed(stale)) == stale
    denied("42501", buyer, read_sql, (first,))
    denied("42501", verifier, read_sql, (first,), "anonymous")
    pending = call(ops, read_sql, (first,))
    assert pending["scope"]["claim"] == str(claim) and pending["scope"]["site"] == str(site)
    assert pending["jurisdiction"] == "RURAL" and pending["reviewed_at"] is None
    assert pending["evidence_sha256"] == "b" * 64
    assert browse("VILLAGE_ORIGIN") == []
    denied("42501", verifier, approve_sql, (first, True))
    denied("42501", buyer, approve_sql, (first, True))
    denied("42501", ops, approve_sql, (first, False))
    denied("55000", ops, revoke_sql, (first, True))

    with db.transaction(force_rollback=True):
        db.execute("UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s AND platform_role='VERIFIER'", (verifier,))
        denied("42501", ops, approve_sql, (first, True))
    with db.transaction(force_rollback=True):
        db.execute("UPDATE marketplace.producer_sites SET gram_panchayat='Synthetic changed panchayat' WHERE id=%s", (site,))
        denied("55000", ops, approve_sql, (first, True))

    approved_at = call(ops, approve_sql, (first, True))
    assert call(ops, approve_sql, (first, True)) == approved_at
    assert call(verifier, read_sql, (first,))["reviewed_at"] is not None
    denied("55000", ops, approve_sql, (stale, True))
    assert browse("VILLAGE_ORIGIN") == [str(scope)] == browse("MP_ART_HANDLOOM")
    denied("42501", verifier, revoke_sql, (first, True))
    denied("42501", buyer, revoke_sql, (first, True))
    denied("42501", ops, revoke_sql, (first, False))
    assert call(verifier, propose_sql, proposed(next_review, jurisdiction="MUNICIPAL")) == next_review
    call(ops, approve_sql, (next_review, True))
    assert browse("VILLAGE_ORIGIN") == []
    assert browse("MP_ART_HANDLOOM") == [str(scope)]

    assert call(verifier, propose_sql, proposed(withdrawn)) == withdrawn
    call(ops, approve_sql, (withdrawn, True))
    assert browse("VILLAGE_ORIGIN") == [str(scope)]
    with db.transaction(force_rollback=True):
        # Revoking the exact review remains possible after its supporting link closes.
        db.execute("UPDATE marketplace.city_commercial_origin_supply_links SET revoked_at=clock_timestamp() WHERE id=%s", (supply,))
        revoked_at = call(ops, revoke_sql, (withdrawn, True))
        assert call(ops, revoke_sql, (withdrawn, True)) == revoked_at
    revoked_at = call(ops, revoke_sql, (withdrawn, True))
    assert call(ops, revoke_sql, (withdrawn, True)) == revoked_at
    assert browse("VILLAGE_ORIGIN") == []
    assert browse("MP_ART_HANDLOOM") == [str(scope)]
    assert call(ops, read_sql, (withdrawn,))["revoked_at"] is not None
    rows = db.execute(
        "SELECT jurisdiction,revoked_at IS NOT NULL FROM marketplace.city_commercial_origin_locality_reviews WHERE origin_claim_id=%s ORDER BY reviewed_at",
        (claim,),
    ).fetchall()
    assert rows == [("RURAL", False), ("MUNICIPAL", False), ("RURAL", True)]
    assert db.execute(
        "SELECT revoked_by FROM marketplace.city_test_locality_review_proposals WHERE request_id=%s", (withdrawn,),
    ).fetchone() == (ops,)
    assert db.execute("SELECT count(*) FROM marketplace.stock_reservations").fetchone() == (0,)
    denied("42501", buyer, "SELECT count(*) FROM marketplace.city_test_locality_review_proposals", ())
    print("PASS test-only two-person proposal/approval/revocation, replay, wrong role, stale and drift denial; identical offer, no stock change")
