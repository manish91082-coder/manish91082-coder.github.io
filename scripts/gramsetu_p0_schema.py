"""Replay and check P0 schema contracts on a disposable PostgreSQL database."""

from pathlib import Path
from uuid import uuid4

import psycopg
from psycopg.types.json import Jsonb

from gramsetu_city_p0_site_test import exercise_city_p0_seller_draft_site
from gramsetu_city_p0_variant_evidence_test import exercise_city_p0_variant_evidence
from gramsetu_city_p0_inbound_stock_test import exercise_city_p0_inbound_stock
from gramsetu_city_p0_canonical_order_test import exercise_city_p0_canonical_order
from gramsetu_city_p0_payment_statement_test import exercise_city_p0_payment_statement
from gramsetu_city_p0_franchise_admission_test import exercise_city_p0_franchise_admission
from gramsetu_city_p0_distributor_admission_test import exercise_city_p0_distributor_admission
from gramsetu_city_commercial_private_evidence_intake_test import exercise_city_commercial_private_evidence_intake
from gramsetu_city_commercial_membership_documents_test import exercise_city_commercial_membership_documents, exercise_city_commercial_membership_request_backfill
from gramsetu_city_commercial_support_test import exercise_city_commercial_support
from gramsetu_city_commercial_pickup_batch_test import exercise_city_commercial_pickup_batch
from gramsetu_city_commercial_enrollment_test import exercise_city_commercial_enrollment
from gramsetu_city_commercial_actor_activation_test import exercise_city_commercial_actor_activation
from gramsetu_city_commercial_pickup_test import exercise_city_commercial_pickup_default_off
from gramsetu_city_commercial_checkout_integration_test import exercise_city_commercial_checkout
from gramsetu_city_commercial_catalogue_publication_test import exercise_city_commercial_catalogue_publication
from gramsetu_city_commercial_catalogue_context_test import exercise_city_commercial_catalogue_context
from gramsetu_city_commercial_delivery_admission_test import exercise_city_commercial_delivery_admission
from gramsetu_city_commercial_catalogue_evidence_runtime_test import exercise_city_commercial_catalogue_evidence_runtime
from gramsetu_city_franchise_retail_scope_test import exercise_city_commercial_franchise_retail_scope
from gramsetu_city_commercial_wholesale_title_test import exercise_city_commercial_wholesale_title
from gramsetu_city_commercial_franchise_owned_retail_test import exercise_city_commercial_franchise_owned_retail


DB_FILES = Path(__file__).resolve().parents[1] / "gramsetu" / "marketplace" / "db"
CHECKS = DB_FILES / "checks"


def check_p0_checkout_schema(db):
    query = (CHECKS / "p0_checkout_schema.sql").read_text(encoding="utf-8")

    def scan():
        return {(kind, name): state for kind, name, state in db.execute(query)}

    expected_sizes = {"rpc": 25, "table": 7, "trigger": 3}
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
        db.execute("ALTER TABLE marketplace.registration_intakes DISABLE TRIGGER suspend_rejected_city_p0_test_seller")
        changed = scan()
        assert changed[("rpc", "read_my_franchise_p0_receipt(uuid)")] == "PUBLIC_EXECUTE"
        assert changed[("rpc", "list_franchise_p0_seller_queue()")] == "UNEXPECTED_EXECUTE"
        assert changed[("table", "franchise_p0_buyer_terms")] == "DIRECT_CLIENT_GRANT"
        assert changed[("trigger", "franchise_p0_approval_before_payment")] == "DISABLED_FOR_CLIENT_WRITES"
        assert changed[("trigger", "suspend_rejected_city_p0_test_seller")] == "DISABLED_FOR_CLIENT_WRITES"
    assert scan() == intact
    print("PASS: P0 schema scan verifies required grants and detects fixture guards, altered access and disabled payment approval")


def exercise_city_p0_seller_admission(db):
    """Use the real synthetic signup, review and separate admission RPCs."""
    applicant, other, reviewer, operations = (uuid4() for _ in range(4))
    admit = "SELECT marketplace.admit_city_p0_test_seller(%s,%s,true)"
    read = "SELECT marketplace.read_my_city_p0_seller_admission()"
    review = "SELECT marketplace.review_registration(%s,%s,%s,%s,%s)"
    tables = """SELECT (SELECT count(*) FROM marketplace.organisations),
        (SELECT count(*) FROM marketplace.organisation_members),
        (SELECT count(*) FROM marketplace.seller_profiles),
        (SELECT count(*) FROM marketplace.seller_listings),
        (SELECT count(*) FROM marketplace.inventory_lots),
        (SELECT count(*) FROM marketplace.payments)"""
    baseline = db.execute(tables).fetchone()

    def switch(actor):
        db.execute("SET LOCAL ROLE authenticated")
        db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (str(actor),))

    def deny(query, params, state, reason=None):
        with db.transaction(force_rollback=True):
            try:
                db.execute(query, params)
            except psycopg.Error as exc:
                assert exc.sqlstate == state, repr(exc)
                assert reason is None or exc.diag.message_primary == reason, repr(exc)
            else:
                raise AssertionError(f"Expected denial: {reason}")

    with db.transaction(force_rollback=True):
        db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s),(%s),(%s),(%s)',
                   (applicant, other, reviewer, operations))
        db.execute("""INSERT INTO marketplace.platform_roles(user_id,platform_role)
            VALUES (%s,'VERIFIER'),(%s,'OPERATIONS_ADMIN'),(%s,'OPERATIONS_ADMIN'),(%s,'OPERATIONS_ADMIN')""",
                   (reviewer, reviewer, operations, applicant))
        db.execute("SET LOCAL ROLE anonymous")
        deny(read, (), "42501")
        deny(admit, (uuid4(), uuid4()), "42501")
        switch(applicant)
        intake = db.execute("SELECT marketplace.submit_my_franchise_p0_intake('SELLER',%s,true)",
                            (uuid4(),)).fetchone()[0]["intake_id"]
        key = uuid4()
        deny(admit, (intake, key), "42501", "city_seller_admission_intake_unavailable")
        assert db.execute(read).fetchone() == (None,)
        switch(operations)
        deny(admit, (intake, key), "55000", "city_seller_admission_review_required")
        switch(reviewer)
        db.execute(review, (intake, "STARTED_REVIEW", "REVIEW_STARTED", uuid4(), Jsonb({}))).fetchone()
        db.execute(review, (intake, "APPROVED_IN_PRINCIPLE", "PRELIMINARY_REVIEW_PASSED", uuid4(), Jsonb({}))).fetchone()
        deny(admit, (intake, key), "42501", "city_seller_admission_independent_review_required")
        switch(operations)
        deny(admit, (intake, key), "55000", "city_seller_admission_agreement_required")
        db.execute("RESET ROLE")
        assert db.execute(tables).fetchone() == baseline
        switch(applicant)
        db.execute("SELECT marketplace.accept_my_franchise_p0_seller_agreement(%s,'P0-SELLER-1',true)", (intake,))
        switch(other)
        deny(admit, (intake, key), "42501", "city_seller_admission_operations_required")
        switch(operations)
        first, = db.execute(admit, (intake, key)).fetchone()
        assert first["synthetic_only"] and not first["replayed"]
        assert db.execute(admit, (intake, key)).fetchone() == (dict(first, replayed=True),)
        deny(admit, (intake, uuid4()), "22023", "city_seller_admission_already_recorded")
        org = first["organisation_id"]
        switch(other)
        assert db.execute(read).fetchone() == (None,)
        assert db.execute("SELECT organisation_id FROM marketplace.seller_profiles WHERE organisation_id=%s",
                          (org,)).fetchall() == []
        deny("SELECT intake_id FROM marketplace.city_p0_seller_admissions", (), "42501")
        switch(applicant)
        own, = db.execute(read).fetchone()
        assert (own["organisation_id"],own["seller_status"],own["membership_status"]) == (org,"VERIFIED","ACTIVE")
        assert db.execute("SELECT verification_status FROM marketplace.seller_profiles WHERE organisation_id=%s",
                          (org,)).fetchone() == ("VERIFIED",)
        deny("UPDATE marketplace.seller_profiles SET verification_status='VERIFIED' WHERE organisation_id=%s",
             (org,), "42501")
        db.execute("RESET ROLE")
        after = db.execute(tables).fetchone()
        assert after == tuple(n + 1 if i < 3 else n for i,n in enumerate(baseline)), after
        assert db.execute("SELECT count(*) FROM marketplace.audit_events WHERE action='CITY_P0_SYNTHETIC_SELLER_ADMITTED'").fetchone() == (1,)
        switch(reviewer)
        db.execute(review, (intake, "REJECTED", "OTHER", uuid4(), Jsonb({}))).fetchone()
        switch(applicant)
        suspended, = db.execute(read).fetchone()
        assert (suspended["intake_status"],suspended["organisation_status"],suspended["seller_status"],
                suspended["membership_status"]) == ("REJECTED","SUSPENDED","SUSPENDED","SUSPENDED")
        switch(operations)
        deny(admit, (intake, key), "55000", "city_seller_admission_review_required")
        db.execute("RESET ROLE")
        assert db.execute("SELECT count(*) FROM marketplace.audit_events WHERE action='CITY_P0_SYNTHETIC_SELLER_SUSPENDED'").fetchone() == (1,)
        assert db.execute("SELECT count(*) FROM marketplace.city_p0_seller_admissions").fetchone() == (1,)
    assert db.execute(tables).fetchone() == baseline
    print("PASS: applicant signup and terms, independent reviewer/operations admission, replay, cross-account denial, suspension and rollback; no sales records")


def replay_p0_checkout_schema(db):
    paths = [Path(entry) for entry in (CHECKS / "p0_checkout_replay_order.txt").read_text(encoding="utf-8").splitlines()]
    allowed_directories = {Path("migrations"), Path("proposed")}
    assert paths and len(paths) == len(set(paths)), "P0 replay requires unique migration paths"
    assert all(path.parent in allowed_directories and path.suffix == ".sql" for path in paths), (
        "P0 replay paths must be SQL files directly under migrations/ or proposed/"
    )
    for path in paths:
        try:
            migration_sql=(DB_FILES / path).read_text(encoding="utf-8")
            if path.name == "0204_city_commercial_membership_request_binding.sql":
                exercise_city_commercial_membership_request_backfill(db,migration_sql)
            db.execute(migration_sql)
            if path.name == "0144_commercial_payment_bridge.sql":
                db.execute((CHECKS / "0144_commercial_payment_bridge_contract.sql").read_text(encoding="utf-8"))
            if path.name == "0151_commercial_payment_runtime_boundary.sql":
                db.execute((CHECKS / "0151_commercial_payment_runtime_contract.sql").read_text(encoding="utf-8"))
            if path.name == "0158_commercial_runtime_rate_limits.sql":
                db.execute((CHECKS / "0158_commercial_runtime_rate_contract.sql").read_text(encoding="utf-8"))
        except Exception as exc:
            raise RuntimeError(f"P0 schema replay failed at {path}") from exc
    check_p0_checkout_schema(db)
    exercise_city_p0_seller_admission(db)
    exercise_city_p0_seller_draft_site(db)
    exercise_city_p0_variant_evidence(db)
    exercise_city_p0_inbound_stock(db)
    exercise_city_p0_canonical_order(db,exercise_city_p0_payment_statement)
    exercise_city_p0_franchise_admission(db)
    exercise_city_p0_distributor_admission(db)
    exercise_city_commercial_enrollment(db)
    exercise_city_commercial_actor_activation(db)
    from gramsetu_city_commercial_enrollment_review_workqueue_test import exercise_city_commercial_enrollment_review_workqueue
    exercise_city_commercial_enrollment_review_workqueue(db)
    with db.transaction():
        exercise_city_commercial_pickup_default_off(db)
    exercise_city_commercial_checkout(db)
    exercise_city_commercial_franchise_retail_scope(db)
    exercise_city_commercial_wholesale_title(db)
    exercise_city_commercial_franchise_owned_retail(db)
    from gramsetu_city_commercial_business_chain_test import exercise_city_commercial_business_chain
    exercise_city_commercial_business_chain(db)
    exercise_city_commercial_catalogue_publication(db)
    exercise_city_commercial_catalogue_context(db)
    exercise_city_commercial_delivery_admission(db)
    exercise_city_commercial_catalogue_evidence_runtime(db)
    exercise_city_commercial_pickup_batch(db)
    exercise_city_commercial_pickup_batch(db, mixed_food=True)
    exercise_city_commercial_support(db)
    exercise_city_commercial_membership_documents(db)
    exercise_city_commercial_private_evidence_intake(db)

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
