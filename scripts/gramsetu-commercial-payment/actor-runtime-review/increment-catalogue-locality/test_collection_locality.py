"""Exercise real collection RPCs on one synthetic, rollback-only offer."""
from uuid import uuid4

import psycopg
from psycopg.types.json import Jsonb

from gramsetu_city_commercial_actual_browser_test import require_disposable_fixture, scoped_rpc


def exercise_collection_locality(db, *, scope, lot, slot, buyer, site, claim, verifier, ops, activity):
    require_disposable_fixture(db)

    def ids(response):
        return [row["id"] for row in response["offers"]]

    def page(collection, origin="ANY"):
        return ids(db.execute(
            "SELECT marketplace.list_city_commercial_pickup_collection_page('456001',%s,'test','',%s,NULL,5)",
            (collection, origin),
        ).fetchone()[0])

    def legacy(collection):
        try:
            db.execute("SET LOCAL ROLE anonymous")
            return ids(db.execute(
                "SELECT marketplace.list_city_commercial_pickup_collection_offers('456001',%s,'test',5)",
                (collection,),
            ).fetchone()[0])
        finally:
            db.execute("RESET ROLE")

    def assert_placement(expected, unrestricted=(str(scope),)):
        assert page("VILLAGE_ORIGIN") == list(expected)
        assert legacy("VILLAGE_ORIGIN") == list(expected)
        assert page("MP_ART_HANDLOOM") == list(unrestricted)
        assert legacy("MP_ART_HANDLOOM") == list(unrestricted)
        assert page("ALL") == list(unrestricted)

    def review(jurisdiction, lifetime="1 hour", recorded_activity=activity, reviewer=verifier):
        return db.execute(
            """INSERT INTO marketplace.city_commercial_origin_locality_reviews
            (origin_claim_id, producer_site_id, product_sku_id, activity_claim, state, district, locality,
             gram_panchayat, block_or_tehsil, pincode, jurisdiction, authority_reference,
             evidence_sha256, verifier_id, approver_id, reviewed_at, valid_until)
            SELECT claim.id,site.id,claim.product_sku_id,%s,site.state,site.district,site.village,
             site.gram_panchayat,site.block_or_tehsil,site.pincode,%s,'synthetic jurisdiction register',
             repeat('a',64),%s,%s,statement_timestamp(),statement_timestamp()+%s::interval
            FROM marketplace.origin_claims claim JOIN marketplace.producer_sites site ON site.id=%s
            WHERE claim.id=%s RETURNING reviewed_at""",
            (recorded_activity, jurisdiction, reviewer, ops, lifetime, site, claim),
        ).fetchone()[0]

    def deny(statement):
        with db.transaction(force_rollback=True):
            db.execute("SET LOCAL ROLE anonymous")
            try:
                db.execute(statement)
            except psycopg.errors.InsufficientPrivilege:
                return
            raise AssertionError("unexpected anonymous privilege")

    assert_placement(())
    deny("SELECT count(*) FROM marketplace.city_commercial_origin_locality_reviews")
    deny("SELECT marketplace.city_commercial_origin_is_reviewed_rural(NULL)")
    deny("SELECT marketplace.list_city_commercial_pickup_collection_page('456001','ALL','test')")
    deny("SELECT gramsetu_public_collection_runtime.collection_page(NULL,NULL,'456001','ALL','test','','ANY',NULL,5)")

    with db.transaction(force_rollback=True):
        review("RURAL", recorded_activity="GROWN", reviewer=verifier)
        assert_placement(())
    with db.transaction(force_rollback=True):
        review("RURAL", reviewer=buyer)
        assert_placement(())

    if activity == "MADE":
        review("MUNICIPAL")
        assert_placement(())
        review("UNKNOWN")
        assert_placement(())
        print("PASS no review, municipal, unknown, unrelated reviewer and wrong activity exclude Village only")
        return

    review("RURAL")
    assert_placement((str(scope),))
    assert page("VILLAGE_ORIGIN", "PACKED") == [str(scope)]
    assert page("VILLAGE_ORIGIN", "MADE_OR_PROCESSED") == []
    assert page("MP_LOCAL_FOOD") == [] and page("VILLAGE_COW_BASED") == []

    with db.transaction(force_rollback=True):
        db.execute("UPDATE marketplace.producer_sites SET gram_panchayat='synthetic changed locality' WHERE id=%s", (site,))
        assert_placement(())
    with db.transaction(force_rollback=True):
        review("MUNICIPAL")
        assert_placement(())
    with db.transaction(force_rollback=True):
        review("RURAL", lifetime="1 microsecond")
        assert_placement(())
    with db.transaction(force_rollback=True):
        newest = review("RURAL")
        db.execute(
            "UPDATE marketplace.city_commercial_origin_locality_reviews SET revoked_at=clock_timestamp() WHERE origin_claim_id=%s AND reviewed_at=%s",
            (claim, newest),
        )
        assert_placement(())

    quote = scoped_rpc(
        db, "read_my_city_commercial_pickup_quote", str(buyer), False, (str(scope), str(slot), 1),
    )
    entry = {
        "request_id": str(uuid4()), "offer_scope_id": str(scope), "pickup_slot_id": str(slot),
        "quantity": 1, "reviewed_quote": quote, "proof_sha256": "a" * 64,
    }
    scoped_rpc(
        db, "submit_my_city_commercial_pickup_batch", str(buyer), False,
        (str(uuid4()), Jsonb([entry]), True),
    )
    assert db.execute("SELECT inventory_lot_id,quantity FROM marketplace.stock_reservations").fetchall() == [(lot, 1)]
    assert db.execute("SELECT count(*) FROM marketplace.payments").fetchone() == (0,)
    assert_placement((), ())
    print("PASS rural PACKED uses the same offer in both collections; address drift, supersession, expiry and revocation close Village; last-unit reservation closes both")
