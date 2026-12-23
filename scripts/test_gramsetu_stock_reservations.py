#!/usr/bin/env python3
"""Exercise proposed stock, finance and site operations on disposable PostgreSQL."""

import argparse
import json
import re
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from math import ceil
from pathlib import Path
from threading import Barrier
from time import monotonic, perf_counter, sleep
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

import psycopg
from psycopg import sql
from psycopg.types.json import Jsonb

from gramsetu_p0_schema import replay_p0_checkout_schema
from gramsetu_city_pos_reconciliation_work_test import exercise_city_pos_reconciliation_work
from gramsetu_city_inventory_custody_gateway_test import exercise_city_inventory_custody_gateway
from gramsetu_registration_fixture import registration_request


DB_FILES = Path(__file__).resolve().parents[1] / "gramsetu" / "marketplace" / "db"
RESERVE = "SELECT id, held_until, released_at FROM marketplace.reserve_order_line_stock(%s, %s, %s)"
RELEASE = "SELECT id, released_at, release_reason FROM marketplace.release_order_line_stock(%s)"
RECORD_PICKUP_RATING = "SELECT marketplace.record_my_verified_pickup_rating(%s,%s,%s,%s,%s)"
LIST_PICKUP_RATINGS = "SELECT marketplace.list_my_verified_pickup_ratings(%s)"
READ_PICKUP_RATING_PANEL = "SELECT marketplace.read_my_verified_pickup_rating_panel(%s)"


def seed(db):
    actor = uuid4()
    other_actor = uuid4()
    district = "Ujjain"
    db.execute('INSERT INTO neon_auth."user" (id) VALUES (%s), (%s)', (actor, other_actor))

    def insert(query, values):
        return db.execute(query + " RETURNING id", values).fetchone()[0]

    seller = insert("""INSERT INTO marketplace.organisations
        (organisation_type, public_name, organisation_status, created_by)
        VALUES ('SELLER', 'Synthetic seller', 'VERIFIED', %s)""", (actor,))
    other_seller = insert("""INSERT INTO marketplace.organisations
        (organisation_type, public_name, organisation_status, created_by)
        VALUES ('SELLER', 'Other synthetic seller', 'VERIFIED', %s)""", (other_actor,))
    db.execute("INSERT INTO marketplace.seller_profiles (organisation_id, verification_status) VALUES (%s, 'VERIFIED')", (seller,))
    site = insert("""INSERT INTO marketplace.producer_sites (organisation_id, village, district)
        VALUES (%s, 'Synthetic village', %s)""", (seller, district))
    sku = insert("""INSERT INTO marketplace.product_skus (sku_code, product_name, category_code, product_status)
        VALUES ('TEST-STOCK-001', 'Synthetic handloom', 'ART', 'ACTIVE')""", ())
    db.execute("""INSERT INTO marketplace.product_specifications (product_sku_id,reviewed_status)
        VALUES (%s,'APPROVED')""", (sku,))
    claim = insert("""INSERT INTO marketplace.origin_claims
        (organisation_id, producer_site_id, product_sku_id, activity_claim, village, district)
        VALUES (%s,%s,%s,'MADE','Synthetic village',%s)""", (seller, site, sku, district))
    db.execute("""INSERT INTO marketplace.product_compliance_records
        (organisation_id,product_sku_id,compliance_type,review_status)
        VALUES (%s,%s,'FIXTURE_CERTIFICATE','ACCEPTED')""", (seller,sku))
    listing = insert("""INSERT INTO marketplace.seller_listings
        (organisation_id, product_sku_id, origin_claim_id, listing_status, unit_price)
        VALUES (%s,%s,%s,'PUBLISHED',12.00)""", (seller, sku, claim))

    def lot(owner, code, status, expired=False):
        location = insert("""INSERT INTO marketplace.inventory_locations
            (organisation_id, location_name, district, location_status)
            VALUES (%s,'Synthetic shelf',%s,'ACTIVE')""", (owner, district))
        return insert("""INSERT INTO marketplace.inventory_lots
            (organisation_id, product_sku_id, inventory_location_id, lot_code, lot_status,
             quantity_received, quantity_available, expires_on)
            VALUES (%s,%s,%s,%s,%s,1,1, CASE WHEN %s THEN current_date - 2 END)""",
                      (owner, sku, location, code, status, expired))

    stock = lot(seller, "last unit", "AVAILABLE")
    expired = lot(seller, "expired", "AVAILABLE", True)
    recalled = lot(seller, "recalled", "RECALLED")
    foreign_lot = lot(other_seller, "cross-organisation", "AVAILABLE")

    lines = []
    orders = []
    for index, user in enumerate((actor, other_actor, actor, other_actor), start=1):
        customer = db.execute("""INSERT INTO marketplace.customer_profiles (user_id) VALUES (%s)
            ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id RETURNING id""", (user,)).fetchone()[0]
        order = insert("""INSERT INTO marketplace.orders
            (order_number, customer_profile_id, seller_organisation_id, delivery_address_snapshot,
             subtotal, grand_total, idempotency_key)
            VALUES (%s,%s,%s,'{}',12.00,12.00,%s)""", (f"TEST-{index}", customer, seller, f"test-key-{index}"))
        orders.append(order)
        lines.append(insert("""INSERT INTO marketplace.order_lines
            (order_id, product_sku_id, seller_listing_id, product_name_snapshot, sku_code_snapshot,
             quantity, unit_price_snapshot, line_total)
            VALUES (%s,%s,%s,'Synthetic handloom','TEST-STOCK-001',1,12.00,12.00)""", (order, sku, listing)))
    return stock, expired, recalled, foreign_lot, lines, orders, listing


def assert_rejected(db, query, values, sqlstate, message=None):
    try:
        db.execute(query, values)
    except psycopg.Error as error:
        assert error.sqlstate == sqlstate, repr(error)
        assert message is None or error.diag.message_primary == message, repr(error)
    else:
        raise AssertionError(f"Expected SQLSTATE {sqlstate}")


def exercise_registration_review(db):
    schema, payload, consent = registration_request()
    submit = "SELECT marketplace.submit_registration('PRODUCER', %s, %s, %s, %s)"
    intakes = "SELECT id, application_status FROM marketplace.registration_intakes ORDER BY id"
    events = "SELECT id FROM marketplace.registration_review_events"
    queue = "SELECT intake_id FROM marketplace.list_registration_review_queue(20)"
    review = "SELECT marketplace.review_registration(%s, %s, %s, %s, %s)"
    applicant, unrelated, reviewer = uuid4(), uuid4(), uuid4()
    intake_key, review_key = uuid4(), uuid4()
    submission = (schema, Jsonb(payload), Jsonb(consent), intake_key)

    with db.transaction(force_rollback=True):
        db.execute('INSERT INTO neon_auth."user" (id) VALUES (%s), (%s), (%s)', (applicant, unrelated, reviewer))
        db.execute("INSERT INTO marketplace.platform_roles (user_id, platform_role) VALUES (%s, 'VERIFIER')", (reviewer,))
        commerce = """SELECT (SELECT count(*) FROM marketplace.organisations),
            (SELECT count(*) FROM marketplace.producer_profiles),
            (SELECT count(*) FROM marketplace.seller_profiles),
            (SELECT count(*) FROM marketplace.seller_listings)"""
        baseline = db.execute(commerce).fetchone()

        with db.transaction():
            db.execute("SET LOCAL ROLE anonymous")
            for query, params in ((intakes, ()), (events, ()), (queue, ()),
                                  (submit, submission)):
                with db.transaction(force_rollback=True):
                    assert_rejected(db, query, params, "42501")
            db.execute("RESET ROLE")

        with db.transaction():
            db.execute("SET LOCAL ROLE authenticated")
            db.execute("SELECT set_config('request.jwt.claim.sub', %s, true)", (str(applicant),))
            mismatched = dict(payload, consent=dict(payload["consent"], application_processing=False))
            with db.transaction(force_rollback=True):
                assert_rejected(db, submit, (schema, Jsonb(mismatched), Jsonb(consent), intake_key),
                                "42501", "CONSENT_SNAPSHOT_MISMATCH")
            intake, = db.execute(submit, submission).fetchone()
            assert db.execute(submit, submission).fetchone() == (intake,)
            assert db.execute(intakes).fetchall() == [(intake, "SUBMITTED")]
            with db.transaction(force_rollback=True):
                assert_rejected(db, "UPDATE marketplace.registration_intakes SET application_status = 'WITHDRAWN'",
                                (), "42501")

            action = (intake, "STARTED_REVIEW", "REVIEW_STARTED", review_key, Jsonb({}))
            with db.transaction(force_rollback=True):
                assert_rejected(db, review, action, "42501", "REVIEWER_REQUIRED")

            db.execute("SELECT set_config('request.jwt.claim.sub', %s, true)", (str(unrelated),))
            assert db.execute(intakes).fetchall() == []
            with db.transaction(force_rollback=True):
                assert_rejected(db, queue, (), "42501", "REVIEWER_REQUIRED")

            db.execute("SELECT set_config('request.jwt.claim.sub', %s, true)", (str(reviewer),))
            assert db.execute(queue).fetchall() == [(intake,)]
            first, = db.execute(review, action).fetchone()
            replay, = db.execute(review, action).fetchone()
            assert first["application_status"] == "UNDER_REVIEW" and first["replayed"] is False
            assert replay == dict(first, replayed=True)
            event_id = UUID(first["review_event_id"])
            assert db.execute(events).fetchall() == [(event_id,)]
            with db.transaction(force_rollback=True):
                assert_rejected(db, "DELETE FROM marketplace.registration_review_events WHERE id = %s",
                                (event_id,), "42501")
            with db.transaction(force_rollback=True):
                assert_rejected(db, review,
                                (intake, "NOTE_ADDED", "OTHER", review_key, Jsonb({})),
                                "22023", "REVIEW_IDEMPOTENCY_KEY_CONFLICT")

            approved, = db.execute(review, (intake, "APPROVED_IN_PRINCIPLE", "PRELIMINARY_REVIEW_PASSED",
                                            uuid4(), Jsonb({}))).fetchone()
            assert approved["application_status"] == "APPROVED_IN_PRINCIPLE"
            assert all(approved[key] is False for key in (
                "organisation_created", "profile_created", "listing_created", "seller_verified"))
            assert db.execute(queue).fetchall() == []

            db.execute("SELECT set_config('request.jwt.claim.sub', %s, true)", (str(applicant),))
            assert db.execute(events).fetchall() == []
            assert db.execute(intakes).fetchall() == [(intake, "APPROVED_IN_PRINCIPLE")]
            db.execute("RESET ROLE")
        assert db.execute(commerce).fetchone() == baseline
        assert db.execute("SELECT count(*) FROM marketplace.audit_events WHERE target_id = %s", (intake,)).fetchone() == (3,)

    assert db.execute(intakes).fetchall() == []
    assert db.execute(events).fetchall() == []
    print("PASS: synthetic Producer intake and reviewer workflow with idempotency, role scope and rollback")


def wait_for_transaction_lock(monitor, outcome, application="stock-contender"):
    deadline = monotonic() + 5
    while monotonic() < deadline:
        blocked = monitor.execute("""SELECT wait_event_type = 'Lock' FROM pg_stat_activity
            WHERE application_name = %s""", (application,)).fetchone()
        if blocked == (True,):
            return
        if outcome.done():
            outcome.result()
            raise AssertionError("Contender did not wait for the winner")
        sleep(0.03)
    raise AssertionError("Contender never waited on the transaction lock")


def exercise(db, connect):
    stock, expired, recalled, foreign_lot, lines, orders, listing = seed(db)
    for lot in (expired, recalled, foreign_lot):
        assert_rejected(db, RESERVE, (lines[1], lot, 10), "55000", "stock_unavailable_or_lot_ineligible")
    assert_rejected(db, RESERVE, (lines[1], stock, 31), "22023", "invalid_stock_hold_duration")
    db.execute("UPDATE marketplace.order_lines SET unit_price_snapshot = 11.00 WHERE id = %s", (lines[1],))
    assert_rejected(db, RESERVE, (lines[1], stock, 5), "55000", "listing_ineligible_or_terms_changed")
    db.execute("UPDATE marketplace.order_lines SET unit_price_snapshot = 12.00 WHERE id = %s", (lines[1],))

    # Prove the contender reaches the lock while the winner still holds its transaction.
    with (
        connect(application_name="stock-contender", autocommit=True) as contender,
        connect(autocommit=True) as monitor,
    ):
        def contend():
            assert_rejected(contender, RESERVE, (lines[1], stock, 5), "55000", "stock_unavailable_or_lot_ineligible")

        with ThreadPoolExecutor(max_workers=1) as pool:
            with db.transaction():
                first = db.execute(RESERVE, (lines[0], stock, 5)).fetchone()
                outcome = pool.submit(contend)
                wait_for_transaction_lock(monitor, outcome)
            outcome.result(timeout=5)

    assert db.execute(RESERVE, (lines[0], stock, 10)).fetchone() == first
    assert_rejected(db, RESERVE, (lines[0], expired, 5), "22023", "stock_hold_replay_mismatch")
    assert_rejected(db, RELEASE, (lines[0],), "55000", "stock_hold_cannot_release")
    assert db.execute("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s", (stock,)).fetchone() == (Decimal(0),)

    db.execute("UPDATE marketplace.orders SET order_status = 'CONFIRMED' WHERE id = %s", (orders[0],))
    db.execute("UPDATE marketplace.stock_reservations SET held_until = clock_timestamp() - interval '1 sec' WHERE id = %s", (first[0],))
    assert_rejected(db, RELEASE, (lines[0],), "55000", "stock_hold_cannot_release")
    db.execute("UPDATE marketplace.orders SET order_status = 'PAYMENT_PENDING' WHERE id = %s", (orders[0],))
    db.execute("UPDATE marketplace.inventory_lots SET lot_status = 'RECALLED' WHERE id = %s", (stock,))
    released = db.execute(RELEASE, (lines[0],)).fetchone()
    assert released[2] == "EXPIRED"
    assert db.execute(RELEASE, (lines[0],)).fetchone() == released
    assert db.execute(RESERVE, (lines[0], stock, 10)).fetchone()[2] == released[1]
    assert_rejected(db, RESERVE, (lines[2], stock, 5), "55000", "stock_unavailable_or_lot_ineligible")
    assert db.execute("SELECT quantity_available, lot_status FROM marketplace.inventory_lots WHERE id=%s", (stock,)).fetchone() == (Decimal(1), "RECALLED")
    assert db.execute("""SELECT count(*), sum(quantity_delta) FROM marketplace.inventory_movements
        WHERE inventory_lot_id=%s""", (stock,)).fetchone() == (2, Decimal(0))

    # The inventory lock can outlast a valid quote. A failed recheck rolls back the decrement.
    db.execute("UPDATE marketplace.inventory_lots SET lot_status = 'AVAILABLE' WHERE id = %s", (stock,))
    with (
        connect(application_name="stock-contender", autocommit=True) as contender,
        connect(autocommit=True) as monitor,
        ThreadPoolExecutor(max_workers=1) as pool,
    ):
        with db.transaction():
            db.execute("SELECT id FROM marketplace.inventory_lots WHERE id = %s FOR UPDATE", (stock,))
            outcome = pool.submit(
                assert_rejected, contender, RESERVE, (lines[2], stock, 5),
                "55000", "listing_ineligible_or_terms_changed",
            )
            wait_for_transaction_lock(monitor, outcome)
            monitor.execute("""UPDATE marketplace.seller_listings
                SET price_valid_until = clock_timestamp() - interval '1 second' WHERE id = %s""", (listing,))
        outcome.result(timeout=5)
    assert db.execute("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s", (stock,)).fetchone() == (Decimal(1),)
    assert not db.execute("SELECT 1 FROM marketplace.stock_reservations WHERE order_line_id = %s", (lines[2],)).fetchone()
    assert db.execute("SELECT count(*) FROM marketplace.payments").fetchone() == (0,)
    assert db.execute("""SELECT
        has_function_privilege('authenticated','marketplace.reserve_order_line_stock(uuid,uuid,integer)','execute'),
        has_function_privilege('anonymous','marketplace.release_order_line_stock(uuid)','execute'),
        has_table_privilege('authenticated','marketplace.stock_reservations','select')
        """).fetchone() == (False, False, False)
    print("PASS: concurrent last unit; wrong lot, price and price change while waiting; retry; expiry; held confirmed order; recall; movement balance; restricted permissions")


def exercise_read_load(connect, label, query, parameters, expected, *, actor=None):
    """Check fixture results during concurrent reads and record runner latency."""
    for workers in (1, 4, 8):
        start = Barrier(workers, timeout=10)

        def sample(client):
            start.wait()
            milliseconds = []
            for _ in range(40):
                began = perf_counter()
                rows = client.execute(query, parameters).fetchall()
                milliseconds.append((perf_counter() - began) * 1000)
                assert rows == expected, f"{label}: unexpected result during concurrent reads"
            return milliseconds

        with ExitStack() as stack, ThreadPoolExecutor(max_workers=workers) as pool:
            clients = []
            for _ in range(workers):
                client = stack.enter_context(connect(autocommit=True))
                client.execute("SET default_transaction_read_only = on")
                client.execute("SET statement_timeout = '5s'")
                if actor is not None:
                    client.execute("SET ROLE authenticated")
                    client.execute("SELECT set_config('request.jwt.claim.sub',%s,false)", (str(actor),))
                assert client.execute(query, parameters).fetchall() == expected, f"{label}: unexpected warm-up result"
                clients.append(client)
            durations = sorted(duration for batch in pool.map(sample, clients) for duration in batch)
        p50 = durations[ceil(len(durations) * 0.50) - 1]
        p95 = durations[ceil(len(durations) * 0.95) - 1]
        print(f"PASS: {label} read load, {workers} clients, {len(durations)} samples, "
              f"p50={p50:.2f} ms, p95={p95:.2f} ms")


def exercise_city_pos_allotment(db):
    allocate = "SELECT (marketplace.allocate_city_pos_test_stock(%s,%s,%s,%s,%s)).id"
    replay = "SELECT (marketplace.replay_city_pos_test_receipt(%s,%s,%s,%s)).amount"
    with db.transaction(force_rollback=True):
        owner, sku, site, actor = db.execute("""SELECT lot.organisation_id,lot.product_sku_id,
            lot.inventory_location_id,org.created_by FROM marketplace.inventory_lots lot
            JOIN marketplace.organisations org ON org.id=lot.organisation_id
            WHERE lot.lot_code='last unit'""").fetchone()
        listing, = db.execute("SELECT id FROM marketplace.seller_listings WHERE organisation_id=%s AND product_sku_id=%s",
                              (owner,sku)).fetchone()
        db.execute("UPDATE marketplace.seller_listings SET price_valid_until=NULL WHERE id=%s", (listing,))
        db.execute("""INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status)
            VALUES (%s,%s,'INVENTORY_OPERATOR','ACTIVE') ON CONFLICT (organisation_id,user_id) DO UPDATE SET member_role='INVENTORY_OPERATOR',membership_status='ACTIVE'""", (owner,actor))
        db.execute("""INSERT INTO marketplace.fulfilment_handling_policies(product_sku_id,handling_class,requires_lot_expiry,verification_status)
            VALUES (%s,'AMBIENT',false,'VERIFIED') ON CONFLICT (product_sku_id) DO UPDATE SET handling_class='AMBIENT',requires_lot_expiry=false,verification_status='VERIFIED'""", (sku,))
        lot, = db.execute("""INSERT INTO marketplace.inventory_lots
            (organisation_id,product_sku_id,inventory_location_id,lot_code,lot_status,quantity_received,quantity_available)
            VALUES (%s,%s,%s,'city-pos-rule-27','AVAILABLE',2,2) RETURNING id""", (owner,sku,site)).fetchone()
        customer, = db.execute("SELECT id FROM marketplace.customer_profiles WHERE user_id=%s", (actor,)).fetchone()
        order, = db.execute("""INSERT INTO marketplace.orders
            (order_number,customer_profile_id,seller_organisation_id,delivery_address_snapshot,
            subtotal,grand_total,idempotency_key,order_status)
            VALUES ('TEST-POS-27',%s,%s,'{}',12.00,12.00,'test-pos-27','PAYMENT_PENDING') RETURNING id""",
            (customer,owner)).fetchone()
        line, = db.execute("""INSERT INTO marketplace.order_lines
            (order_id,product_sku_id,seller_listing_id,product_name_snapshot,sku_code_snapshot,
             quantity,unit_price_snapshot,line_total)
            VALUES (%s,%s,%s,'Synthetic handloom','TEST-STOCK-001',1,12.00,12.00) RETURNING id""",
            (order,sku,listing)).fetchone()
        other, = db.execute("SELECT id FROM neon_auth.\"user\" WHERE id<>%s LIMIT 1", (actor,)).fetchone()
        available = lambda: db.execute("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s", (lot,)).fetchone()[0]
        before_payments = db.execute("SELECT count(*) FROM marketplace.payments").fetchone()
        a, receipt = uuid4(), uuid4()
        with db.transaction(force_rollback=True):
            assert_rejected(db, allocate, (uuid4(),lot,listing,other,1),"55000","city_pos_stock_or_actor_ineligible")
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.product_skus SET category_code='FOOD' WHERE id=%s", (sku,))
            assert_rejected(db, allocate, (a,lot,listing,actor,1),"55000","city_pos_stock_or_actor_ineligible")
        assert available() == 2
        assert db.execute(allocate,(a,lot,listing,actor,1)).fetchone() == (a,)
        assert db.execute(allocate,(a,lot,listing,actor,1)).fetchone() == (a,)
        assert available() == 1
        with db.transaction(force_rollback=True):
            assert_rejected(db, allocate,(a,lot,listing,actor,2),"22023","city_pos_allotment_replay_conflict")
        hold = db.execute(RESERVE,(line,lot,5)).fetchone()[0]
        assert available() == 0
        with db.transaction(force_rollback=True):
            assert_rejected(db, allocate,(uuid4(),lot,listing,actor,1),"55000","city_pos_stock_or_actor_ineligible")
        with db.transaction(force_rollback=True):
            assert_rejected(db,replay,(receipt,a,other,1),"42501","city_pos_allotment_not_authorised")
        assert db.execute(replay,(receipt,a,actor,1)).fetchone() == (Decimal("12.00"),)
        assert db.execute(replay,(receipt,a,actor,1)).fetchone() == (Decimal("12.00"),)
        with db.transaction(force_rollback=True):
            assert_rejected(db,replay,(receipt,a,actor,2),"22023","city_pos_receipt_replay_conflict")
        with db.transaction(force_rollback=True):
            assert_rejected(db,replay,(uuid4(),a,actor,1),"55000","city_pos_allotment_exhausted")
        assert available() == 0
        db.execute("UPDATE marketplace.stock_reservations SET held_until=clock_timestamp()-interval '1 second' WHERE id=%s", (hold,))
        assert db.execute(RELEASE,(line,)).fetchone()[2] == "EXPIRED"
        assert available() == 1
        assert db.execute("""SELECT count(*),sum(quantity),sum(amount) FROM marketplace.city_pos_synthetic_receipts WHERE allotment_id=%s""",(a,)).fetchone() == (1,1,Decimal("12.00"))
        assert db.execute("""SELECT count(*),sum(quantity_delta) FROM marketplace.inventory_movements WHERE inventory_lot_id=%s""",(lot,)).fetchone() == (3,Decimal(-1))
        assert db.execute("SELECT count(*) FROM marketplace.payments").fetchone() == before_payments
        for role in ("anonymous","authenticated"):
            with db.transaction(force_rollback=True):
                db.execute(sql.SQL("SET LOCAL ROLE {}").format(sql.Identifier(role)))
                assert_rejected(db, replay,(receipt,a,actor,1),"42501")
        with db.transaction(force_rollback=True):
            assert_rejected(db, "DELETE FROM marketplace.city_pos_synthetic_receipts WHERE id=%s",(receipt,),"55000")
    print("PASS #27: canonical non-food POS allotment excludes online stock, exact receipt replay once, rejects excess/other actors, online expiry restores only its unit; no payment")



def exercise_city_pos_online_race(db, connect):
    """Use two real PostgreSQL connections to prove either channel can win."""
    allocate = "SELECT (marketplace.allocate_city_pos_test_stock(%s,%s,%s,%s,%s)).id"
    replay = "SELECT (marketplace.replay_city_pos_test_receipt(%s,%s,%s,%s)).amount"

    def insert(query, values):
        return db.execute(query + " RETURNING id", values).fetchone()[0]

    # Commit a dedicated fixture so the contender sees it. This runs at the end
    # of the disposable database suite, never against a hosted database.
    actor, buyer = uuid4(), uuid4()
    before_payments = db.execute("SELECT count(*) FROM marketplace.payments").fetchone()
    with db.transaction():
        db.execute('INSERT INTO neon_auth."user" (id) VALUES (%s),(%s)', (actor,buyer))
        owner = insert("""INSERT INTO marketplace.organisations
            (organisation_type,public_name,organisation_status,created_by)
            VALUES ('SELLER','Synthetic POS race seller','VERIFIED',%s)""", (actor,))
        db.execute("""INSERT INTO marketplace.organisation_members
            (organisation_id,user_id,member_role,membership_status)
            VALUES (%s,%s,'INVENTORY_OPERATOR','ACTIVE')""",(owner,actor))
        db.execute("""INSERT INTO marketplace.seller_profiles
            (organisation_id,verification_status) VALUES (%s,'VERIFIED')""",(owner,))
        site = insert("""INSERT INTO marketplace.producer_sites
            (organisation_id,village,district) VALUES (%s,'Synthetic village','Ujjain')""",(owner,))
        sku = insert("""INSERT INTO marketplace.product_skus
            (sku_code,product_name,category_code,product_status)
            VALUES ('TEST-POS-RACE-27','Synthetic handloom','ART','ACTIVE')""",())
        db.execute("""INSERT INTO marketplace.fulfilment_handling_policies
            (product_sku_id,handling_class,requires_lot_expiry,verification_status)
            VALUES (%s,'AMBIENT',false,'VERIFIED')""",(sku,))
        claim = insert("""INSERT INTO marketplace.origin_claims
            (organisation_id,producer_site_id,product_sku_id,activity_claim,village,district)
            VALUES (%s,%s,%s,'MADE','Synthetic village','Ujjain')""",(owner,site,sku))
        listing = insert("""INSERT INTO marketplace.seller_listings
            (organisation_id,product_sku_id,origin_claim_id,listing_status,unit_price)
            VALUES (%s,%s,%s,'PUBLISHED',12.00)""",(owner,sku,claim))
        location = insert("""INSERT INTO marketplace.inventory_locations
            (organisation_id,location_name,district,location_status)
            VALUES (%s,'Synthetic POS race counter','Ujjain','ACTIVE')""",(owner,))
        customer = insert("INSERT INTO marketplace.customer_profiles (user_id) VALUES (%s)",(buyer,))
        fixtures = []
        for name in ("POS-WINS","ONLINE-WINS"):
            lot = insert("""INSERT INTO marketplace.inventory_lots
                (organisation_id,product_sku_id,inventory_location_id,lot_code,lot_status,
                 quantity_received,quantity_available)
                VALUES (%s,%s,%s,%s,'AVAILABLE',1,1)""",(owner,sku,location,name))
            order = insert("""INSERT INTO marketplace.orders
                (order_number,customer_profile_id,seller_organisation_id,delivery_address_snapshot,
                 subtotal,grand_total,idempotency_key,order_status)
                VALUES (%s,%s,%s,'{}',12.00,12.00,%s,'PAYMENT_PENDING')""",
                ("TEST-POS-"+name,customer,owner,"test-city-pos-"+name))
            line = insert("""INSERT INTO marketplace.order_lines
                (order_id,product_sku_id,seller_listing_id,product_name_snapshot,sku_code_snapshot,
                 quantity,unit_price_snapshot,line_total)
                VALUES (%s,%s,%s,'Synthetic handloom','TEST-POS-RACE-27',1,12.00,12.00)""",
                (order,sku,listing))
            fixtures.append((lot,line))

    app = "city-pos-online-contender"
    with (connect(application_name=app, autocommit=True) as contender,
          connect(autocommit=True) as monitor,
          ThreadPoolExecutor(max_workers=1) as pool):
        # POS first: the online reservation blocks on precisely the same lot.
        lot,line = fixtures[0]
        allotment = uuid4()
        with db.transaction():
            assert db.execute(allocate,(allotment,lot,listing,actor,1)).fetchone() == (allotment,)
            blocked = pool.submit(assert_rejected, contender, RESERVE,(line,lot,5),
                                  "55000","stock_unavailable_or_lot_ineligible")
            wait_for_transaction_lock(monitor,blocked,app)
        blocked.result(timeout=5)
        assert db.execute("SELECT count(*) FROM marketplace.stock_reservations WHERE order_line_id=%s",(line,)).fetchone() == (0,)

        # Racing offline receipt replays also cannot consume two units.
        receipt = uuid4()
        with db.transaction():
            assert db.execute(replay,(receipt,allotment,actor,1)).fetchone() == (Decimal("12.00"),)
            blocked = pool.submit(assert_rejected,contender,replay,(uuid4(),allotment,actor,1),
                                  "55000","city_pos_allotment_exhausted")
            wait_for_transaction_lock(monitor,blocked,app)
        blocked.result(timeout=5)
        assert db.execute(replay,(receipt,allotment,actor,1)).fetchone() == (Decimal("12.00"),)
        assert db.execute("""SELECT count(*),sum(quantity) FROM marketplace.city_pos_synthetic_receipts
            WHERE allotment_id=%s""",(allotment,)).fetchone() == (1,1)

        # Online first: POS waits and is rejected after the stock is committed.
        lot,line = fixtures[1]
        rejected_allotment = uuid4()
        with db.transaction():
            db.execute(RESERVE,(line,lot,5)).fetchone()
            blocked = pool.submit(assert_rejected,contender,allocate,
                (rejected_allotment,lot,listing,actor,1),"55000","city_pos_stock_or_actor_ineligible")
            wait_for_transaction_lock(monitor,blocked,app)
        blocked.result(timeout=5)
        assert db.execute("SELECT count(*) FROM marketplace.city_pos_stock_allotments WHERE id=%s",(rejected_allotment,)).fetchone() == (0,)
        assert db.execute("SELECT count(*) FROM marketplace.stock_reservations WHERE order_line_id=%s",(line,)).fetchone() == (1,)

    for lot,_ in fixtures:
        assert db.execute("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(lot,)).fetchone() == (Decimal(0),)
        assert db.execute("""SELECT count(*),sum(quantity_delta) FROM marketplace.inventory_movements
            WHERE inventory_lot_id=%s""",(lot,)).fetchone() == (1,Decimal(-1))
    assert db.execute("SELECT count(*) FROM marketplace.payments").fetchone() == before_payments
    print("PASS #27: POS-first/online-first last-unit contention and receipt contention on native PostgreSQL; single movement per lot and no payment")



def exercise_city_pos_terminal_reconciliation(db, connect):
    """Lost/replaced terminal and count reconciliation against shared native stock."""
    A = "SELECT marketplace.allocate_city_pos_test_terminal_stock(%s,%s,%s,%s,%s,%s)"
    L = "SELECT marketplace.list_city_pos_test_terminal_allotments(%s,%s)"
    R = "SELECT marketplace.replay_city_pos_test_terminal_receipt(%s,%s,%s,%s,%s)"
    C = "SELECT marketplace.close_city_pos_test_terminal_allotment(%s,%s,%s,%s,%s,%s)"
    owner, sku, location, actor = db.execute("""SELECT lot.organisation_id,lot.product_sku_id,
        lot.inventory_location_id,org.created_by FROM marketplace.inventory_lots lot
        JOIN marketplace.organisations org ON org.id=lot.organisation_id
        JOIN marketplace.product_skus sku ON sku.id=lot.product_sku_id
        WHERE sku.sku_code='TEST-POS-RACE-27' AND lot.lot_code='POS-WINS'""").fetchone()
    listing, = db.execute("SELECT id FROM marketplace.seller_listings WHERE organisation_id=%s AND product_sku_id=%s",
                          (owner,sku)).fetchone()
    a,b,operations,foreign,close,allocation,receipt,evidence,marker = [uuid4() for _ in range(9)]
    payments = db.execute("SELECT count(*) FROM marketplace.payments").fetchone()
    with db.transaction():
        db.execute('INSERT INTO neon_auth."user" (id) VALUES (%s),(%s)',(operations,foreign))
        db.execute("""INSERT INTO marketplace.platform_roles(user_id,platform_role)
            VALUES (%s,'OPERATIONS_ADMIN'),(%s,'OPERATIONS_ADMIN')""",(operations,actor))
        db.execute("""INSERT INTO marketplace.city_pos_test_terminals(id,operator_user_id)
            VALUES (%s,%s),(%s,%s)""",(a,actor,b,actor))
        lot, = db.execute("""INSERT INTO marketplace.inventory_lots
            (organisation_id,product_sku_id,inventory_location_id,lot_code,lot_status,quantity_received,quantity_available)
            VALUES (%s,%s,%s,'POS-TERMINAL-RECONCILE','AVAILABLE',2,2) RETURNING id""",
            (owner,sku,location)).fetchone()
    def available():
        return db.execute("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(lot,)).fetchone()[0]

    assert db.execute(A,(allocation,lot,listing,actor,a,2)).fetchone() == (allocation,)
    assert db.execute(A,(allocation,lot,listing,actor,a,2)).fetchone() == (allocation,)
    assert available() == 0
    records, = db.execute(L,(actor,a)).fetchone()
    assert len(records)==1 and records[0]["device_scope"]==str(a) and records[0]["quantity"]==2
    assert db.execute(L,(actor,b)).fetchone() == ([],)
    queue_state = "SELECT marketplace.read_city_pos_test_terminal_queue(%s,%s)"
    enroll = "SELECT marketplace.enroll_city_pos_test_terminal_queue(%s,%s,%s)"
    assert db.execute(queue_state,(actor,a)).fetchone()==({"queue_marker_id":None,"queue_enrollment_allowed":True},)
    assert_rejected(db,R,(receipt,allocation,actor,a,1),"55000","city_pos_terminal_queue_enrollment_required")
    assert db.execute(enroll,(actor,a,marker)).fetchone()==(marker,)
    assert db.execute(queue_state,(actor,a)).fetchone()==({"queue_marker_id":str(marker),"queue_enrollment_allowed":False},)
    assert_rejected(db,enroll,(actor,a,uuid4()),"55000","city_pos_terminal_queue_recovery_required")
    assert_rejected(db,"UPDATE marketplace.city_pos_test_terminals SET queue_marker_id=NULL WHERE id=%s",(a,),"55000","city_pos_terminal_identity_immutable")
    assert_rejected(db,A,(allocation,lot,listing,actor,b,2),"42501","city_pos_terminal_binding_conflict")
    assert_rejected(db,R,(receipt,allocation,actor,b,1),"42501","city_pos_terminal_not_authorised")
    assert_rejected(db,L,(foreign,a),"42501","city_pos_terminal_not_authorised")
    assert_rejected(db,C,(close,allocation,actor,1,evidence,True),"42501","city_pos_reconciliation_independent_operations_required")
    args = (close,allocation,operations,1,evidence,True)
    # Physical walk-in sale happened but proof not yet uploaded; count one
    # cannot release anything while the recorded receipt count is zero.
    assert_rejected(db,C,args,"55000","city_pos_reconciliation_count_or_receipt_missing")
    assert available() == 0
    assert db.execute("SELECT count(*) FROM marketplace.city_pos_test_closures WHERE allotment_id=%s",(allocation,)).fetchone()==(0,)
    recorded, = db.execute(R,(receipt,allocation,actor,a,1)).fetchone()
    assert recorded["amount_minor"]==1200
    # Reconcile count when proof has been restored. Late distinct receipt
    # waits on the closing transaction and cannot silently alter stock.
    app="city-pos-terminal-late-receipt"
    with (connect(application_name=app,autocommit=True) as contender,
          connect(autocommit=True) as monitor,ThreadPoolExecutor(max_workers=1) as pool):
        with db.transaction():
            result, = db.execute(C,args).fetchone()
            assert result["returned_quantity"]==1 and result["receipt_quantity"]==1
            blocked=pool.submit(assert_rejected,contender,R,(uuid4(),allocation,actor,a,1),
                                "55000","city_pos_terminal_closed_review_required")
            wait_for_transaction_lock(monitor,blocked,app)
        blocked.result(timeout=5)
    assert available()==1
    assert db.execute(C,args).fetchone()==(result,)
    assert db.execute(R,(receipt,allocation,actor,a,1)).fetchone()==(recorded,)
    assert db.execute(L,(actor,a)).fetchone()==([],)
    assert_rejected(db,C,(uuid4(),*args[1:]),"22023","city_pos_reconciliation_replay_conflict")
    assert db.execute("""SELECT count(*),sum(quantity_delta) FROM marketplace.inventory_movements
        WHERE inventory_lot_id=%s""",(lot,)).fetchone()==(2,Decimal(-1))
    assert db.execute("SELECT count(*) FROM marketplace.payments").fetchone()==payments
    for role in ("anonymous","authenticated"):
        with db.transaction(force_rollback=True):
            db.execute(sql.SQL("SET LOCAL ROLE {}").format(sql.Identifier(role)))
            with db.transaction(force_rollback=True):
                assert_rejected(db,L,(actor,a),"42501")
            assert_rejected(db,R,(receipt,allocation,actor,a,1),"42501")
    print("PASS #27: replacement terminal cannot inherit allotment; missing receipt blocks close; physical count releases one, late receipt denies and exact retries preserve stock")


def exercise_fulfilment(db, connect):
    line_id, order_id, sku, seller, listing = db.execute("""
        SELECT ol.id, o.id, ol.product_sku_id, o.seller_organisation_id, ol.seller_listing_id
          FROM marketplace.order_lines ol
          JOIN marketplace.orders o ON o.id = ol.order_id
         WHERE o.order_number = 'TEST-3'
    """).fetchone()
    db.execute("""UPDATE marketplace.orders
        SET delivery_address_snapshot = '{"pincode":"456001"}' WHERE id = %s""", (order_id,))
    db.execute("UPDATE marketplace.seller_listings SET price_valid_until = NULL WHERE id = %s", (listing,))
    db.execute("""INSERT INTO marketplace.fulfilment_handling_policies
        VALUES (%s,'FRESH',true,'VERIFIED')""", (sku,))

    as_of = datetime.now(timezone.utc)
    requested = as_of + timedelta(minutes=10)
    local_day = requested.astimezone(ZoneInfo("Asia/Kolkata")).date()

    def insert(query, values):
        return db.execute(query + " RETURNING id", values).fetchone()[0]

    def route(name, *, pin="456001", local=True, cold=False, fragile=False, expiry=local_day,
              eta=20, distance=2500, remaining=1, starts_after=False, packaging=True, carrier=None):
        location = insert("""INSERT INTO marketplace.inventory_locations
            (organisation_id, location_name, district, location_status)
            VALUES (%s,%s,'Ujjain','ACTIVE')""", (seller,name))
        lot = insert("""INSERT INTO marketplace.inventory_lots
            (organisation_id, product_sku_id, inventory_location_id, lot_code, lot_status,
             quantity_received, quantity_available, expires_on)
            VALUES (%s,%s,%s,%s,'AVAILABLE',1,1,%s)""", (seller,sku,location,name,expiry))
        area = insert("""INSERT INTO marketplace.service_areas
            (organisation_id, partner_profile_id, district, pincode, service_status, daily_capacity)
            VALUES (%s,%s,'Ujjain',%s,'ACTIVE',2)""", (seller,carrier,pin))
        route_id = insert("""INSERT INTO marketplace.fulfilment_routes
            (inventory_location_id, service_area_id, route_status, distance_m, eta_minutes,
             is_local_route, supports_cold_chain, supports_fragile, packaging_verified)
            VALUES (%s,%s,'VERIFIED',%s,%s,%s,%s,%s,%s)""",
                          (location,area,distance,eta,local,cold,fragile,packaging))
        opens_at = requested + timedelta(minutes=1) if starts_after else as_of
        db.execute("""INSERT INTO marketplace.fulfilment_slot_capacity
            (route_id, opens_at, closes_at, remaining_quantity, slot_status)
            VALUES (%s,%s,%s,%s,'OPEN')""", (route_id,opens_at,requested+timedelta(minutes=10),remaining))
        return route_id, lot

    faster = route("Faster eligible", eta=12, cold=True, fragile=True)
    slower = route("Slower eligible", eta=19, distance=1800)
    wide = route("Wide route", eta=5, local=False)
    route("wrong pin", pin="456010", eta=1)
    route("not yet open", starts_after=True, eta=1)
    route("slot full", remaining=0, eta=1)
    route("expired in India", expiry=local_day-timedelta(days=1), eta=1)
    undated = route("missing expiry", expiry=None, eta=3)
    route("packaging not checked", packaging=False, eta=1)
    partner = insert("""INSERT INTO marketplace.partner_profiles
        (organisation_id, partner_type, capability_status) VALUES (%s,'DELIVERY','SUSPENDED')""", (seller,))
    route("suspended carrier", carrier=partner, eta=1)

    candidate_query = """SELECT route_id, inventory_lot_id FROM
        marketplace.fulfilment_candidates_for_line(%s,%s,%s)"""
    candidate_parameters = (line_id, requested, as_of)

    def candidate_ids():
        return db.execute(candidate_query, candidate_parameters).fetchall()

    assert candidate_ids() == [faster, slower], "Fresh must be local, in date, in slot and eligible before ranking"
    exercise_read_load(connect, "Marketplace fresh fulfilment", candidate_query, candidate_parameters, [faster, slower])
    db.execute("UPDATE marketplace.fulfilment_handling_policies SET handling_class='CHILLED' WHERE product_sku_id=%s", (sku,))
    assert candidate_ids() == [faster], "Chilled requires a verified cold-chain route"
    db.execute("UPDATE marketplace.fulfilment_handling_policies SET handling_class='FRAGILE' WHERE product_sku_id=%s", (sku,))
    assert candidate_ids() == [faster], "Fragile requires a verified fragile route"
    db.execute("UPDATE marketplace.fulfilment_handling_policies SET handling_class='AMBIENT', requires_lot_expiry=false WHERE product_sku_id=%s", (sku,))
    assert candidate_ids() == [undated, wide, faster, slower], "Verified shelf-stable goods may use wider routes"
    db.execute("UPDATE marketplace.fulfilment_handling_policies SET verification_status='SUSPENDED' WHERE product_sku_id=%s", (sku,))
    assert candidate_ids() == []
    assert db.execute("""SELECT has_function_privilege(
        'authenticated','marketplace.fulfilment_candidates_for_line(uuid,timestamptz,timestamptz)','execute'
    )""").fetchone() == (False,)
    assert db.execute("SELECT count(*) FROM marketplace.stock_reservations").fetchone() == (1,)
    assert db.execute("SELECT count(*) FROM marketplace.payments").fetchone() == (0,)
    print("PASS: exact PIN, slot and capacity; fresh local-only; chilled and fragile gates; expiry; carrier eligibility; read-only private selection")

    exercise_combined_hold(db, connect, seller, sku, order_id, line_id, requested, *faster)


def exercise_combined_hold(db, connect, seller, sku, first_order, first_line, requested, route, first_lot):
    slot, service_area = db.execute("""SELECT slot.id, route.service_area_id
        FROM marketplace.fulfilment_slot_capacity slot
        JOIN marketplace.fulfilment_routes route ON route.id=slot.route_id
        WHERE route.id=%s""", (route,)).fetchone()
    carrier, = db.execute("""INSERT INTO marketplace.partner_profiles
        (organisation_id,partner_type,capability_status)
        VALUES (%s,'DELIVERY','ACTIVE') RETURNING id""", (seller,)).fetchone()
    db.execute("UPDATE marketplace.service_areas SET partner_profile_id=%s WHERE id=%s", (carrier,service_area))
    location = db.execute("SELECT inventory_location_id FROM marketplace.inventory_lots WHERE id=%s", (first_lot,)).fetchone()[0]
    second_lot = db.execute("""INSERT INTO marketplace.inventory_lots
        (organisation_id, product_sku_id, inventory_location_id, lot_code, lot_status,
         quantity_received, quantity_available, expires_on)
        VALUES (%s,%s,%s,'second canonical lot','AVAILABLE',1,1,%s) RETURNING id""",
                            (seller,sku,location,requested.astimezone(ZoneInfo("Asia/Kolkata")).date())).fetchone()[0]
    second_line, second_order = db.execute("""SELECT line.id, o.id FROM marketplace.order_lines line
        JOIN marketplace.orders o ON o.id = line.order_id WHERE o.order_number = 'TEST-4'""").fetchone()
    db.execute("""UPDATE marketplace.orders SET delivery_address_snapshot = '{"pincode":"456001"}'
        WHERE id = %s""", (second_order,))
    db.execute("""UPDATE marketplace.fulfilment_handling_policies
        SET handling_class='CHILLED', verification_status='VERIFIED' WHERE product_sku_id=%s""", (sku,))
    reserve = "SELECT * FROM marketplace.reserve_order_line_fulfilment(%s,%s,%s,%s,%s)"
    release = "SELECT * FROM marketplace.release_order_line_fulfilment(%s)"

    def quantity(table, row_id, column):
        query = sql.SQL("SELECT {} FROM marketplace.{} WHERE id = %s").format(
            sql.Identifier(column), sql.Identifier(table),
        )
        return db.execute(query, (row_id,)).fetchone()[0]

    with (
        connect(application_name="stock-contender", autocommit=True) as contender,
        connect(autocommit=True) as monitor,
        ThreadPoolExecutor(max_workers=1) as pool,
    ):
        for update, identifier, restored in (
            ("UPDATE marketplace.fulfilment_routes SET route_status=%s WHERE id=%s", route, "VERIFIED"),
            ("UPDATE marketplace.partner_profiles SET capability_status=%s WHERE id=%s", carrier, "ACTIVE"),
        ):
            with db.transaction():
                db.execute(update, ("SUSPENDED", identifier))
                denied = pool.submit(
                    assert_rejected, contender, reserve, (first_line, slot, first_lot, requested, 5),
                    "55000", "fulfilment_candidate_no_longer_eligible",
                )
                wait_for_transaction_lock(monitor, denied)
            denied.result(timeout=5)
            assert quantity("fulfilment_slot_capacity", slot, "remaining_quantity") == Decimal(1)
            assert quantity("inventory_lots", first_lot, "quantity_available") == Decimal(1)
            assert not db.execute("SELECT 1 FROM marketplace.stock_reservations WHERE order_line_id=%s", (first_line,)).fetchone()
            db.execute(update, (restored, identifier))

        with db.transaction():
            first = db.execute(reserve, (first_line, slot, first_lot, requested, 5)).fetchone()
            outcome = pool.submit(
                assert_rejected, contender, reserve, (second_line, slot, second_lot, requested, 5),
                "55000", "fulfilment_candidate_no_longer_eligible",
            )
            wait_for_transaction_lock(monitor, outcome)
        outcome.result(timeout=5)

    assert quantity("fulfilment_slot_capacity", slot, "remaining_quantity") == Decimal(0)
    assert quantity("inventory_lots", first_lot, "quantity_available") == Decimal(0)
    assert quantity("inventory_lots", second_lot, "quantity_available") == Decimal(1)
    assert db.execute(reserve, (first_line, slot, first_lot, requested, 10)).fetchone() == first
    assert_rejected(db, reserve, (first_line, slot, second_lot, requested, 5), "22023", "fulfilment_hold_replay_mismatch")
    db.execute("UPDATE marketplace.order_lines SET quantity=2 WHERE id=%s", (first_line,))
    assert_rejected(db, reserve, (first_line, slot, first_lot, requested, 5), "22023", "fulfilment_hold_replay_mismatch")
    db.execute("UPDATE marketplace.order_lines SET quantity=1 WHERE id=%s", (first_line,))
    assert_rejected(db, release, (first_line,), "55000", "stock_hold_cannot_release")
    assert quantity("fulfilment_slot_capacity", slot, "remaining_quantity") == Decimal(0)

    db.execute("UPDATE marketplace.orders SET order_status='CANCELLED' WHERE id=%s", (first_order,))
    released = db.execute(release, (first_line,)).fetchone()
    assert released[3] is not None
    assert db.execute(release, (first_line,)).fetchone() == released
    assert quantity("fulfilment_slot_capacity", slot, "remaining_quantity") == Decimal(1)
    assert quantity("inventory_lots", first_lot, "quantity_available") == Decimal(1)

    # When the selected lot is gone, no slot capacity or hold record may leak.
    db.execute("UPDATE marketplace.inventory_lots SET lot_status='RECALLED' WHERE id=%s", (second_lot,))
    assert_rejected(db, reserve, (second_line, slot, second_lot, requested, 5), "55000", "fulfilment_candidate_no_longer_eligible")
    assert quantity("fulfilment_slot_capacity", slot, "remaining_quantity") == Decimal(1)
    assert not db.execute("SELECT 1 FROM marketplace.stock_reservations WHERE order_line_id=%s", (second_line,)).fetchone()
    assert db.execute("SELECT count(*) FROM marketplace.payments").fetchone() == (0,)
    assert db.execute("""SELECT has_function_privilege('authenticated',
        'marketplace.reserve_order_line_fulfilment(uuid,uuid,uuid,timestamptz,integer)','execute')
        """).fetchone() == (False,)
    print("PASS: concurrent route and carrier suspensions, last slot, atomic counters, exact replay and idempotent paired release")



def exercise_sandbox_payments(db):
    event_query = """SELECT * FROM marketplace.record_verified_sandbox_payment_event(
        %s,%s,%s,%s,%s,%s,%s,%s
    )"""
    active_order, active_line = db.execute("""SELECT o.id, line.id
        FROM marketplace.orders o JOIN marketplace.order_lines line ON line.order_id = o.id
        WHERE o.order_number = 'TEST-4'""").fetchone()
    late_order = db.execute("SELECT id FROM marketplace.orders WHERE order_number='TEST-1'").fetchone()[0]
    slot, requested = db.execute("""SELECT slot_id, requested_at FROM marketplace.fulfilment_slot_holds
        ORDER BY requested_at LIMIT 1""").fetchone()
    second_lot = db.execute("""UPDATE marketplace.inventory_lots SET lot_status='AVAILABLE'
        WHERE lot_code='second canonical lot' RETURNING id""").fetchone()[0]
    db.execute("UPDATE marketplace.orders SET order_status='PAYMENT_PENDING' WHERE id=%s", (active_order,))
    db.execute("SELECT * FROM marketplace.reserve_order_line_fulfilment(%s,%s,%s,%s,5)",
               (active_line,slot,second_lot,requested))
    baseline_stock = db.execute("""SELECT (SELECT count(*) FROM marketplace.inventory_movements),
        (SELECT remaining_quantity FROM marketplace.fulfilment_slot_capacity WHERE id=%s)""", (slot,)).fetchone()

    def payment(order, reference, provider="GRAMSETU_SANDBOX"):
        return db.execute("""INSERT INTO marketplace.payments
            (order_id,payment_provider,provider_payment_reference,amount,payment_status,idempotency_key)
            VALUES (%s,%s,%s,12.00,'PENDING',%s) RETURNING id""",
            (order,provider,reference,reference)).fetchone()[0]

    primary = payment(active_order, "fixture-payment")
    additional = payment(active_order, "fixture-additional")
    late = payment(late_order, "fixture-late")
    unapproved = payment(active_order, "fixture-external", provider="UNAPPROVED")
    occurred = datetime.now(timezone.utc) - timedelta(minutes=1)

    def event(payment_id, reference, event_id, kind, *, when=occurred, amount=1200, currency="INR", checksum="a"*64):
        return db.execute(event_query, (payment_id,reference,event_id,kind,when,amount,currency,checksum)).fetchone()

    assert event(primary,"fixture-payment","amount-review","CAPTURED",amount=1199)[-1] == "AMOUNT_CURRENCY_REVIEW"
    assert event(primary,"fixture-payment","currency-review","CAPTURED",currency="USD")[-1] == "AMOUNT_CURRENCY_REVIEW"
    assert db.execute("SELECT payment_status FROM marketplace.payments WHERE id=%s", (primary,)).fetchone() == ("PENDING",)
    assert event(primary,"fixture-payment","authorized","AUTHORIZED")[-1] == "STATUS_RECORDED"
    assert event(primary,"fixture-payment","earlier-failure","FAILED",when=occurred-timedelta(seconds=1))[-1] == "OUT_OF_ORDER_IGNORED"
    capture = event(primary,"fixture-payment","capture","CAPTURED")
    assert capture[-1] == "CAPTURE_WITH_ACTIVE_HOLDS"
    assert event(primary,"fixture-payment","capture","CAPTURED") == capture
    assert_rejected(db,event_query,(primary,"fixture-payment","capture","CAPTURED",occurred,1200,"INR","b"*64),
                    "22023","conflicting_payment_event_replay")
    assert event(primary,"fixture-payment","same-payment-new-event","CAPTURED")[-1] == "DUPLICATE_CAPTURE_IGNORED"
    assert event(primary,"fixture-payment","failure-after-capture","FAILED")[-1] == "OUT_OF_ORDER_IGNORED"
    assert event(additional,"fixture-additional","another-payment-capture","CAPTURED")[-1] == "ADDITIONAL_CAPTURE_REVIEW"
    assert event(late,"fixture-late","timeout","FAILED")[-1] == "STATUS_RECORDED"
    assert event(late,"fixture-late","late-capture","CAPTURED")[-1] == "CAPTURE_WITHOUT_ACTIVE_HOLDS"
    assert_rejected(db,event_query,(unapproved,"fixture-external","external","CAPTURED",occurred,1200,"INR","a"*64),
                    "22023","sandbox_payment_reference_mismatch")
    assert db.execute("SELECT payment_status FROM marketplace.payments WHERE id=%s", (late,)).fetchone() == ("CAPTURED",)
    assert db.execute("SELECT count(*) FROM marketplace.payment_events").fetchone() == (10,)
    assert db.execute("SELECT count(*) FROM marketplace.orders WHERE order_status='CONFIRMED'").fetchone() == (0,)
    assert db.execute("SELECT count(*) FROM marketplace.refunds").fetchone() == (0,)
    assert db.execute("""SELECT (SELECT count(*) FROM marketplace.inventory_movements),
        (SELECT remaining_quantity FROM marketplace.fulfilment_slot_capacity WHERE id=%s)""", (slot,)).fetchone() == baseline_stock
    expiring_order, expiring_line = db.execute("""SELECT o.id, line.id
        FROM marketplace.orders o JOIN marketplace.order_lines line ON line.order_id = o.id
        WHERE o.order_number = 'TEST-2'""").fetchone()
    db.execute("""UPDATE marketplace.orders SET order_status='PAYMENT_PENDING',
        delivery_address_snapshot='{"pincode":"456001"}' WHERE id=%s""", (expiring_order,))
    alternate_slot = db.execute("""INSERT INTO marketplace.fulfilment_slot_capacity
        (route_id,opens_at,closes_at,remaining_quantity,slot_status)
        SELECT route_id,opens_at + interval '1 sec',closes_at,1,'OPEN'
          FROM marketplace.fulfilment_slot_capacity WHERE id=%s RETURNING id""", (slot,)).fetchone()[0]
    first_lot = db.execute("""SELECT stock.inventory_lot_id FROM marketplace.stock_reservations stock
        JOIN marketplace.fulfilment_slot_holds hold ON hold.stock_reservation_id = stock.id
        WHERE hold.released_at IS NOT NULL LIMIT 1""").fetchone()[0]
    db.execute("SELECT * FROM marketplace.reserve_order_line_fulfilment(%s,%s,%s,%s,5)",
               (expiring_line,alternate_slot,first_lot,requested))
    db.execute("""UPDATE marketplace.stock_reservations SET held_until = clock_timestamp() - interval '1 sec'
        WHERE order_line_id=%s""", (expiring_line,))
    expiring = payment(expiring_order, "fixture-expired-hold")
    before_capture = db.execute("SELECT count(*) FROM marketplace.inventory_movements").fetchone()
    assert event(expiring,"fixture-expired-hold","capture-for-expired-hold","CAPTURED")[-1] == "CAPTURE_WITHOUT_ACTIVE_HOLDS"
    assert db.execute("SELECT order_status FROM marketplace.orders WHERE id=%s", (expiring_order,)).fetchone() == ("PAYMENT_PENDING",)
    assert db.execute("SELECT count(*) FROM marketplace.inventory_movements").fetchone() == before_capture
    assert db.execute("""SELECT has_function_privilege('anonymous',
        'marketplace.record_verified_sandbox_payment_event(uuid,text,text,text,timestamptz,bigint,text,text)','execute')
        """).fetchone() == (False,)
    print("PASS: verified sandbox facts only; amount/currency reconciliation; exact and conflicting replay; out-of-order failure; late and additional capture; no checkout or stock mutation")


def exercise_capture_journal(db, connect):
    post = "SELECT * FROM marketplace.post_sandbox_capture_journal(%s)"
    events = dict(db.execute("""SELECT split_part(provider_event_id, ':', 2), id
        FROM marketplace.payment_events""").fetchall())
    capture_id = events["capture"]

    def post_capture():
        with connect(autocommit=True) as connection:
            return connection.execute(post, (capture_id,)).fetchone()

    with ThreadPoolExecutor(max_workers=2) as executor:
        first = executor.submit(post_capture)
        second = executor.submit(post_capture)
        assert first.result(timeout=10) == second.result(timeout=10)
    assert db.execute(post, (capture_id,)).fetchone() == first.result()

    for key in ("another-payment-capture", "late-capture", "capture-for-expired-hold"):
        assert db.execute(post, (events[key],)).fetchone()[-2] == "PAYMENT_REVIEW_SUSPENSE"
    for key in ("amount-review", "currency-review", "authorized", "earlier-failure",
                "same-payment-new-event", "failure-after-capture"):
        assert_rejected(db, post, (events[key],), "55000", "sandbox_capture_not_postable")
    assert_rejected(db, post, (uuid4(),), "55000", "sandbox_capture_not_postable")

    assert db.execute("""SELECT account, side, currency, count(*), sum(amount_minor)
        FROM marketplace.sandbox_capture_postings GROUP BY 1, 2, 3 ORDER BY 1
        """).fetchall() == [
        ("ORDER_FUNDS_PENDING_ALLOCATION", "CREDIT", "INR", 1, 1200),
        ("PAYMENT_REVIEW_SUSPENSE", "CREDIT", "INR", 3, 3600),
        ("PSP_CLEARING", "DEBIT", "INR", 4, 4800),
    ]
    assert db.execute("""SELECT count(*) FROM (
        SELECT payment_event_id, currency FROM marketplace.sandbox_capture_postings
        GROUP BY 1, 2
        HAVING count(*) <> 2 OR sum(CASE side WHEN 'DEBIT' THEN amount_minor ELSE -amount_minor END) <> 0
        ) unbalanced""").fetchone() == (0,)

    for operation in ("UPDATE marketplace.sandbox_capture_journal SET amount_minor = 1",
                      "DELETE FROM marketplace.sandbox_capture_journal",
                      "TRUNCATE marketplace.sandbox_capture_journal"):
        assert_rejected(db, operation, (), "55000", "sandbox_capture_journal_is_append_only")
    for role in ("anonymous", "authenticated"):
        assert db.execute("""SELECT has_table_privilege(%s, 'marketplace.sandbox_capture_postings', 'select'),
            has_function_privilege(%s, 'marketplace.post_sandbox_capture_journal(uuid)', 'execute')
            """, (role, role)).fetchone() == (False, False)
    assert db.execute("""SELECT (SELECT count(*) FROM marketplace.refunds),
        (SELECT count(*) FROM marketplace.settlement_lines),
        (SELECT count(*) FROM marketplace.orders WHERE order_status = 'CONFIRMED')""").fetchone() == (0, 0, 0)
    print("PASS: four balanced capture journals; concurrent replay; suspense for late and additional captures; immutable private postings")


def exercise_sandbox_refunds(db, connect):
    confirm = "SELECT * FROM marketplace.record_verified_sandbox_refund(%s,%s,%s,%s,%s,%s)"

    def refund(payment_ref, key, amount, status="PROCESSING"):
        provider_ref = f"GRAMSETU_SANDBOX:{key}"
        refund_id = db.execute("""INSERT INTO marketplace.refunds
            (payment_id, order_id, amount, refund_status, provider_refund_reference, idempotency_key)
            SELECT id, order_id, %s, %s, %s, %s FROM marketplace.payments
            WHERE provider_payment_reference = %s RETURNING id
            """, (Decimal(amount) / 100, status, provider_ref, key, payment_ref)).fetchone()[0]
        return (refund_id, provider_ref, f"GRAMSETU_SANDBOX:event-{key}", "a" * 64, amount, "INR")

    first = refund("fixture-payment", "first-refund", 400)
    mismatch = (*first[:4], 401, "INR")
    assert_rejected(db, confirm, mismatch, "22023", "sandbox_refund_terms_mismatch")
    assert_rejected(db, confirm, (*first[:5], "USD"), "22023", "sandbox_refund_terms_mismatch")
    assert_rejected(db, confirm, (first[0], "GRAMSETU_SANDBOX:other", *first[2:]),
                    "22023", "sandbox_refund_terms_mismatch")
    original = db.execute(confirm, first).fetchone()
    assert db.execute(confirm, first).fetchone() == original
    assert_rejected(db, confirm, (*first[:3], "b" * 64, *first[4:]),
                    "22023", "conflicting_sandbox_refund_replay")

    winner = refund("fixture-payment", "concurrent-1", 500)
    loser = refund("fixture-payment", "concurrent-2", 500)

    with (
        connect(application_name="refund-contender", autocommit=True) as contender,
        connect(autocommit=True) as monitor,
        ThreadPoolExecutor(max_workers=1) as executor,
    ):
        with db.transaction():
            db.execute(confirm, winner).fetchone()
            outcome = executor.submit(assert_rejected, contender, confirm, loser,
                                      "55000", "sandbox_refund_exceeds_capture")
            wait_for_transaction_lock(monitor, outcome, "refund-contender")
        outcome.result(timeout=5)
    assert db.execute(confirm, refund("fixture-payment", "last-refund", 300)).fetchone()[-3:-1] == (300, "INR")
    assert_rejected(db, confirm, refund("fixture-payment", "over-refund", 1),
                    "55000", "sandbox_refund_exceeds_capture")

    refund("fixture-late", "legacy-refund", 400, "REFUNDED")
    late = refund("fixture-late", "late-refund", 800)
    assert_rejected(db, confirm, (*late[:2], first[2], *late[3:]),
                    "22023", "conflicting_sandbox_refund_replay")
    db.execute(confirm, late)
    assert_rejected(db, confirm, refund("fixture-late", "late-over-refund", 1),
                    "55000", "sandbox_refund_exceeds_capture")
    assert_rejected(db, confirm, refund("fixture-expired-hold", "unprocessed-refund", 100, "REQUESTED"),
                    "55000", "sandbox_refund_not_confirmable")
    assert_rejected(db, confirm, refund("fixture-external", "external-refund", 100),
                    "22023", "sandbox_refund_payment_mismatch")

    assert db.execute("""SELECT account, side, currency, count(*), sum(amount_minor)
        FROM marketplace.sandbox_refund_postings GROUP BY 1, 2, 3 ORDER BY 1
        """).fetchall() == [
        ("ORDER_FUNDS_PENDING_ALLOCATION", "DEBIT", "INR", 3, 1200),
        ("PAYMENT_REVIEW_SUSPENSE", "DEBIT", "INR", 1, 800),
        ("PSP_CLEARING", "CREDIT", "INR", 4, 2000),
    ]
    assert db.execute("""SELECT count(*) FROM (
        SELECT refund_id, currency FROM marketplace.sandbox_refund_postings
        GROUP BY 1, 2 HAVING count(*) <> 2
           OR sum(CASE side WHEN 'DEBIT' THEN amount_minor ELSE -amount_minor END) <> 0
        ) unbalanced""").fetchone() == (0,)
    assert db.execute("""SELECT count(*) FROM marketplace.refunds JOIN marketplace.sandbox_refund_journal
        ON refunds.id = sandbox_refund_journal.refund_id WHERE refunds.refund_status = 'REFUNDED'
        """).fetchone() == (4,)
    assert_rejected(db, "DELETE FROM marketplace.sandbox_refund_journal", (),
                    "55000", "sandbox_refund_journal_is_append_only")
    for role in ("anonymous", "authenticated"):
        assert db.execute("""SELECT has_table_privilege(%s, 'marketplace.sandbox_refund_postings', 'select'),
            has_function_privilege(%s, 'marketplace.record_verified_sandbox_refund(uuid,text,text,text,bigint,text)', 'execute')
            """, (role, role)).fetchone() == (False, False)
    print("PASS: bounded partial refunds; concurrent cap; exact replay; existing refunds counted; four balanced reversals")


def exercise_sandbox_settlement(db):
    reconcile = "SELECT * FROM marketplace.reconcile_sandbox_settlement_line(%s,%s,%s,%s,%s,%s,%s,%s,%s)"
    review = "SELECT current_result FROM marketplace.sandbox_settlement_review WHERE payment_id=%s"
    payment_rows = dict(db.execute("SELECT provider_payment_reference, id FROM marketplace.payments").fetchall())
    first_payment = payment_rows["fixture-payment"]
    other_payment = payment_rows["fixture-additional"]
    late_payment = payment_rows["fixture-late"]
    expired_payment = payment_rows["fixture-expired-hold"]
    capture_at = db.execute("""SELECT posted_at FROM marketplace.sandbox_capture_journal
        WHERE payment_id=%s""", (first_payment,)).fetchone()[0]
    first_refund_at = db.execute("""SELECT min(refund.posted_at) FROM marketplace.sandbox_refund_journal refund
        JOIN marketplace.sandbox_capture_journal capture ON capture.payment_event_id = refund.capture_event_id
        WHERE capture.payment_id=%s""", (first_payment,)).fetchone()[0]

    def line(payment, reference, *, cutoff=None, captured=1200, refunded=0, net=1200, currency="INR"):
        if cutoff is None:
            cutoff = db.execute("SELECT clock_timestamp()").fetchone()[0]
        return (payment_rows[payment], payment, f"GRAMSETU_SANDBOX:{reference}", cutoff,
                "a" * 64, captured, refunded, net, currency)

    assert db.execute(review, (first_payment,)).fetchone() == ("MISSING_STATEMENT",)
    historical = line("fixture-payment", "historical", cutoff=capture_at)
    saved = db.execute(reconcile, historical).fetchone()
    assert saved[-2] == "MATCHED"
    assert db.execute(review, (first_payment,)).fetchone() == ("STALE_REFUND_ACTIVITY",)

    mismatch = line("fixture-payment", "wrong-net", refunded=1200, net=1)
    rejected = db.execute(reconcile, mismatch).fetchone()
    assert rejected[-2] == "AMOUNT_MISMATCH"
    assert db.execute(reconcile, mismatch).fetchone() == rejected
    assert_rejected(db, reconcile, (*mismatch[:4], "b" * 64, *mismatch[5:]),
                    "22023", "conflicting_sandbox_settlement_replay")
    assert_rejected(db, reconcile, (*mismatch[:2], "GRAMSETU_SANDBOX:duplicate-cutoff", *mismatch[3:]),
                    "22023", "conflicting_sandbox_settlement_replay")
    older = line("fixture-payment", "out-of-order", cutoff=first_refund_at, refunded=400, net=800)
    assert db.execute(reconcile, older).fetchone()[-2] == "MATCHED"
    assert db.execute(review, (first_payment,)).fetchone() == ("AMOUNT_MISMATCH",)
    assert db.execute(review, (other_payment,)).fetchone() == ("MISSING_STATEMENT",)
    assert db.execute(reconcile, line("fixture-additional", "additional-capture")).fetchone()[-2] == "CAPTURE_REVIEW"
    assert db.execute(reconcile, line("fixture-late", "late-unmapped-refund", refunded=800, net=400)
                      ).fetchone()[-2] == "UNJOURNALED_REFUND"
    assert db.execute(reconcile, line("fixture-expired-hold", "wrong-currency", currency="USD")
                      ).fetchone()[-2] == "CURRENCY_MISMATCH"
    assert_rejected(db, reconcile, line("fixture-external", "external-payment"),
                    "22023", "sandbox_settlement_payment_mismatch")

    correction = line("fixture-payment", "corrected-net", refunded=1200, net=0)
    assert db.execute(reconcile, correction).fetchone()[-2] == "MATCHED"
    assert db.execute(review, (first_payment,)).fetchone() == ("MATCHED",)
    assert db.execute(review, (other_payment,)).fetchone() == ("CAPTURE_REVIEW",)
    assert db.execute(review, (late_payment,)).fetchone() == ("UNJOURNALED_REFUND",)
    assert db.execute(review, (expired_payment,)).fetchone() == ("CURRENCY_MISMATCH",)
    assert db.execute(reconcile, historical).fetchone() == saved
    assert_rejected(db, "DELETE FROM marketplace.sandbox_settlement_observations", (),
                    "55000", "sandbox_settlement_observations_is_append_only")
    for role in ("anonymous", "authenticated"):
        assert db.execute("""SELECT has_table_privilege(%s, 'marketplace.sandbox_settlement_review', 'select'),
            has_function_privilege(%s, 'marketplace.reconcile_sandbox_settlement_line(uuid,text,text,timestamptz,text,bigint,bigint,bigint,text)', 'execute')
            """, (role, role)).fetchone() == (False, False)
    assert db.execute("""SELECT (SELECT count(*) FROM marketplace.settlement_batches),
        (SELECT count(*) FROM marketplace.settlement_lines)""").fetchone() == (0, 0)
    print("PASS: statement net and currency; missing and stale statements; scoped review; stable replay and cutoff; no payouts")


def exercise_sandbox_cod(db):
    record = "SELECT * FROM marketplace.record_sandbox_cod_cash_event(%s,%s,%s,%s,%s,%s,%s,%s)"
    review = """SELECT result, collection_difference_minor, handover_difference_minor
        FROM marketplace.sandbox_cod_cash_review WHERE payment_id = %s"""
    organisations = db.execute("SELECT id FROM marketplace.organisations ORDER BY public_name LIMIT 2").fetchall()
    delivery = db.execute("""INSERT INTO marketplace.partner_profiles (organisation_id, partner_type, capability_status)
        VALUES (%s,'DELIVERY','ACTIVE') RETURNING id""", organisations[0]).fetchone()[0]
    depot = db.execute("""INSERT INTO marketplace.partner_profiles (organisation_id, partner_type, capability_status)
        VALUES (%s,'COLLECTION','ACTIVE') RETURNING id""", organisations[1]).fetchone()[0]
    orders = dict(db.execute("""UPDATE marketplace.orders SET order_status = 'DELIVERED'
        WHERE order_number LIKE 'TEST-%' RETURNING order_number, id""").fetchall())

    def payment(order, key):
        return db.execute("""INSERT INTO marketplace.payments
            (order_id,payment_provider,provider_payment_reference,amount,payment_status,idempotency_key)
            VALUES (%s,'GRAMSETU_SANDBOX_COD',%s,12.00,'PENDING',%s) RETURNING id""",
            (orders[order], key, key)).fetchone()[0]

    def assignment(order, partner, kind):
        return db.execute("""INSERT INTO marketplace.partner_assignments
            (partner_profile_id,order_id,assignment_type,assignment_status,completed_at)
            VALUES (%s,%s,%s,'COMPLETED',clock_timestamp()) RETURNING id""",
            (partner, orders[order], kind)).fetchone()[0]

    def fixture(order):
        return (payment(order, order + "-cod"), assignment(order, delivery, "DELIVERY"),
                assignment(order, depot, "COLLECTION"))

    def collection(fixture, key, amount):
        return (fixture[0], f"GRAMSETU_SANDBOX_COD:{key}", "COLLECTED", fixture[1], None, amount, "INR", "a" * 64)

    def handover(fixture, key, amount):
        return (fixture[0], f"GRAMSETU_SANDBOX_COD:{key}", "HANDED_OVER", fixture[1], fixture[2], amount, "INR", "b" * 64)

    matched = fixture("TEST-1")
    short = fixture("TEST-2")
    excess = fixture("TEST-3")
    missing = fixture("TEST-4")
    duplicate = (payment("TEST-1", "duplicate-cod"), *matched[1:])
    assert db.execute(review, (matched[0],)).fetchone() == ("COLLECTION_MISSING", None, None)
    assert_rejected(db, record, handover(matched, "out-of-order", 1200),
                    "55000", "sandbox_cod_collection_required")
    incoming = collection(matched, "match-collected", 1200)
    assert_rejected(db, record, (*incoming[:6], "USD", incoming[-1]),
                    "55000", "sandbox_cod_order_terms_mismatch")
    assert_rejected(db, record, (*incoming[:3], short[1], *incoming[4:]),
                    "55000", "sandbox_cod_delivery_assignment_invalid")
    other_provider = db.execute("""SELECT id FROM marketplace.payments
        WHERE provider_payment_reference='fixture-payment'""").fetchone()[0]
    assert_rejected(db, record, (other_provider, *incoming[1:]), "22023", "sandbox_cod_payment_mismatch")
    assert db.execute(record, incoming).fetchone() == db.execute(record, incoming).fetchone()
    assert_rejected(db, record, collection(matched, "match-collected", 1201),
                    "22023", "conflicting_sandbox_cod_replay")
    assert_rejected(db, record, collection(duplicate, "duplicate-payment", 1200),
                    "22023", "conflicting_sandbox_cod_replay")
    assert db.execute(review, (matched[0],)).fetchone() == ("HANDOVER_MISSING", 0, None)

    outbound = handover(matched, "match-handover", 1200)
    assert_rejected(db, record, (*outbound[:4], short[2], *outbound[5:]),
                    "55000", "sandbox_cod_receipt_assignment_invalid")
    db.execute(record, outbound)
    db.execute(record, collection(short, "short-collected", 1200))
    db.execute(record, handover(short, "short-handover", 1100))
    db.execute(record, collection(excess, "excess-collected", 1300))
    db.execute(record, handover(excess, "excess-handover", 1400))
    db.execute(record, collection(missing, "zero-collected", 0))
    assert db.execute(review, (matched[0],)).fetchone() == ("MATCHED", 0, 0)
    assert db.execute(review, (short[0],)).fetchone() == ("HANDOVER_DISCREPANCY", 0, -100)
    assert db.execute(review, (excess[0],)).fetchone() == ("COLLECTION_DISCREPANCY", 100, 100)
    assert db.execute(review, (missing[0],)).fetchone() == ("COLLECTION_DISCREPANCY", -1200, None)
    assert db.execute("""SELECT count(*), count(DISTINCT event_reference) FROM marketplace.sandbox_cod_cash_postings
        """).fetchone() == (12, 6)
    assert db.execute("""SELECT count(*) FROM (
        SELECT event_reference, currency FROM marketplace.sandbox_cod_cash_postings
        GROUP BY 1, 2 HAVING count(*) <> 2
           OR sum(CASE side WHEN 'DEBIT' THEN amount_minor ELSE -amount_minor END) <> 0
        ) unbalanced""").fetchone() == (0,)
    assert db.execute("""SELECT count(*) FROM marketplace.payments
        WHERE payment_provider='GRAMSETU_SANDBOX_COD' AND payment_status <> 'PENDING'""").fetchone() == (0,)
    assert_rejected(db, "DELETE FROM marketplace.sandbox_cod_cash_events", (),
                    "55000", "sandbox_cod_cash_events_is_append_only")
    for role in ("anonymous", "authenticated"):
        assert db.execute("""SELECT has_table_privilege(%s, 'marketplace.sandbox_cod_cash_postings', 'select'),
            has_function_privilege(%s, 'marketplace.record_sandbox_cod_cash_event(uuid,text,text,uuid,uuid,bigint,text,text)', 'execute')
            """, (role, role)).fetchone() == (False, False)
    print("PASS: synthetic COD collection, scoped handover, balanced custody, missing cash, short and excess review")


def exercise_return_receipt(db, connect):
    receive = "SELECT * FROM marketplace.receive_return_into_quarantine(%s,%s,%s,%s,%s,%s)"
    order, line, customer, seller, sku = db.execute("""SELECT
        customer_order.id, line.id, customer_order.customer_profile_id,
        customer_order.seller_organisation_id, line.product_sku_id
        FROM marketplace.orders customer_order JOIN marketplace.order_lines line ON line.order_id = customer_order.id
        WHERE customer_order.order_number = 'TEST-4'""").fetchone()
    source, seller_location, expiry = db.execute("""UPDATE marketplace.inventory_lots
        SET expires_on = current_date + 30 WHERE lot_code = 'second canonical lot'
        RETURNING id, inventory_location_id, expires_on""").fetchone()
    site = db.execute("""SELECT id, organisation_id FROM marketplace.partner_profiles
        WHERE partner_type='COLLECTION' AND organisation_id <> %s""", (seller,)).fetchone()
    if site is None:
        site = db.execute("""INSERT INTO marketplace.partner_profiles (organisation_id, partner_type, capability_status)
            SELECT id, 'COLLECTION', 'ACTIVE' FROM marketplace.organisations WHERE id <> %s LIMIT 1
            RETURNING id, organisation_id""", (seller,)).fetchone()
    partner, custodian = site
    receiving_location = db.execute("""INSERT INTO marketplace.inventory_locations
        (organisation_id, location_name, district, location_status)
        VALUES (%s, 'Synthetic return counter', 'Ujjain', 'ACTIVE') RETURNING id""", (custodian,)).fetchone()[0]
    other_counter, = db.execute("""INSERT INTO marketplace.inventory_locations
        (organisation_id, location_name, district, location_status)
        VALUES (%s, 'Second synthetic return counter', 'Ujjain', 'ACTIVE') RETURNING id""", (custodian,)).fetchone()
    assignment = db.execute("""INSERT INTO marketplace.partner_assignments
        (partner_profile_id, order_id, assignment_type, assignment_status, completed_at)
        VALUES (%s,%s,'COLLECTION','COMPLETED',clock_timestamp()) RETURNING id""", (partner, order)).fetchone()[0]
    dispatch = db.execute("""INSERT INTO marketplace.inventory_movements
        (inventory_lot_id, movement_type, quantity_delta, reference_type, reference_id)
        VALUES (%s,'DISPATCH',-0.8,'ORDER_LINE',%s) RETURNING id""", (source, line)).fetchone()[0]

    def return_case(approved, status="APPROVED", applicant=customer):
        return db.execute("""INSERT INTO marketplace.returns
            (order_id,order_line_id,customer_profile_id,return_reason,return_status,
             approved_receipt_quantity,approved_receipt_assignment_id,approved_receipt_location_id)
            VALUES (%s,%s,%s,'Synthetic damaged item',%s,%s,%s,%s) RETURNING id""",
            (order, line, applicant, status, approved, assignment if approved is not None else None,
             receiving_location if approved is not None else None)).fetchone()[0]

    def request(return_id, quantity):
        return (return_id, dispatch, assignment, receiving_location, quantity, "a" * 64)

    stock_before = db.execute("SELECT sum(quantity_available) FROM marketplace.inventory_lots").fetchone()
    refunds_before = db.execute("SELECT count(*) FROM marketplace.refunds").fetchone()
    assert_rejected(db, receive, request(return_case(None), Decimal("0.5")),
                    "55000", "return_receipt_not_approved")
    assert_rejected(db, receive, request(return_case(1, "REQUESTED"), Decimal("0.5")),
                    "55000", "return_receipt_not_approved")
    other_customer = db.execute("SELECT id FROM marketplace.customer_profiles WHERE id <> %s", (customer,)).fetchone()[0]
    assert_rejected(db, receive, request(return_case(1, applicant=other_customer), Decimal("0.5")),
                    "55000", "return_receipt_not_approved")

    first_id = return_case(Decimal("0.5"))
    args = request(first_id, Decimal("0.5"))
    assert_rejected(db, receive, request(first_id, Decimal("0.6")), "55000", "return_receipt_not_approved")
    assert_rejected(db, receive, request(first_id, Decimal("0.0005")), "22023", "invalid_return_receipt")
    assert_rejected(db, receive, (first_id, dispatch, assignment, other_counter, *args[4:]),
                    "55000", "return_receipt_not_approved")
    set_counter = "UPDATE marketplace.returns SET approved_receipt_location_id=%s WHERE id=%s"
    assert_rejected(db, set_counter, (None, first_id), "23514")
    with db.transaction(force_rollback=True):
        db.execute(set_counter, (seller_location, first_id))
        assert_rejected(db, receive, (first_id, dispatch, assignment, seller_location, *args[4:]),
                        "55000", "return_receiving_site_ineligible")
    assert_rejected(db, receive, (first_id, uuid4(), *args[2:]), "55000", "return_dispatch_evidence_missing")

    contender_id = return_case(Decimal("0.4"))
    with (
        connect(application_name="return-contender", autocommit=True) as contender,
        connect(autocommit=True) as monitor,
        ThreadPoolExecutor(max_workers=1) as executor,
    ):
        set_site_status = "UPDATE marketplace.inventory_locations SET location_status=%s WHERE id=%s"
        with db.transaction():
            db.execute(set_site_status, ("SUSPENDED", receiving_location))
            denied = executor.submit(assert_rejected, contender, receive, args,
                                     "55000", "return_receiving_site_ineligible")
            wait_for_transaction_lock(monitor, denied, "return-contender")
        denied.result(timeout=5)
        assert not db.execute("SELECT 1 FROM marketplace.return_receipts WHERE return_id=%s", (first_id,)).fetchone()
        db.execute(set_site_status, ("ACTIVE", receiving_location))
        with db.transaction():
            received = db.execute(receive, args).fetchone()
            outcome = executor.submit(assert_rejected, contender, receive, request(contender_id, Decimal("0.4")),
                                      "55000", "return_quantity_exceeds_dispatch")
            wait_for_transaction_lock(monitor, outcome, "return-contender")
        outcome.result(timeout=5)

    assert db.execute(receive, args).fetchone() == received
    assert_rejected(db, receive, (*args[:4], Decimal("0.4"), args[-1]),
                    "22023", "conflicting_return_receipt_replay")
    for hold in ("RECALLED", "EXPIRED"):
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.inventory_lots SET lot_status=%s WHERE id=%s", (hold, source))
            held_receipt = db.execute(receive, request(contender_id, Decimal("0.3"))).fetchone()
            held_lots = (received[5], held_receipt[5])
            query = "SELECT lot_status,quantity_available FROM marketplace.inventory_lots WHERE id IN (%s,%s)"
            assert db.execute(query, held_lots).fetchall() == [(hold, 0), (hold, 0)]
            if hold == "RECALLED":
                db.execute("UPDATE marketplace.inventory_lots SET lot_status='EXPIRED' WHERE id=%s", (source,))
                assert db.execute(query, held_lots).fetchall() == [("RECALLED", 0), ("RECALLED", 0)]
            assert db.execute(receive, args).fetchone() == received
    db.execute(receive, request(contender_id, Decimal("0.3")))
    assert db.execute("""SELECT organisation_id, product_sku_id, inventory_location_id, lot_status,
        quantity_available, expires_on, sum(quantity_received) FROM marketplace.inventory_lots
        WHERE lot_code IN (%s, %s) GROUP BY 1,2,3,4,5,6
        """, (f"RETURN:{first_id}", f"RETURN:{contender_id}")).fetchall() == [
        (seller, sku, receiving_location, "QUARANTINE", 0, expiry, Decimal("0.8"))]
    assert db.execute("""SELECT count(*), sum(quantity_delta) FROM marketplace.inventory_movements
        WHERE movement_type = 'RETURN' AND reference_id IN (%s,%s)
        """, (first_id, contender_id)).fetchone() == (2, Decimal("0.8"))
    assert db.execute("""SELECT count(*) FROM marketplace.returns
        WHERE id IN (%s,%s) AND return_status = 'RECEIVED'""", (first_id, contender_id)).fetchone() == (2,)
    assert db.execute("SELECT sum(quantity_available) FROM marketplace.inventory_lots").fetchone() == stock_before
    assert db.execute("SELECT count(*) FROM marketplace.refunds").fetchone() == refunds_before
    assert db.execute("SELECT order_status FROM marketplace.orders WHERE id = %s", (order,)).fetchone() == ("DELIVERED",)
    for role in ("anonymous", "authenticated"):
        assert db.execute("""SELECT has_table_privilege(%s, 'marketplace.return_receipts', 'select'),
            has_function_privilege(%s, 'marketplace.receive_return_into_quarantine(uuid,uuid,uuid,uuid,numeric,text)', 'execute')
            """, (role, role)).fetchone() == (False, False)
    print("PASS: exact return counter, partial receipts, concurrent dispatch limit, recall and expiry custody")


def exercise_return_disposition(db, connect):
    inspect = "SELECT * FROM marketplace.record_return_inspection(%s,%s,%s,%s)"
    decide = "SELECT * FROM marketplace.record_return_disposition(%s,%s,%s,%s)"
    rows = db.execute("""SELECT receipt.return_id, lot.organisation_id, location.organisation_id,
        lot.product_sku_id, dispatch.inventory_lot_id, receipt.receiving_location_id FROM marketplace.return_receipts receipt
        JOIN marketplace.inventory_lots lot ON lot.id = receipt.quarantine_lot_id
        JOIN marketplace.inventory_locations location ON location.id = receipt.receiving_location_id
        JOIN marketplace.inventory_movements dispatch ON dispatch.id = receipt.dispatch_movement_id
        ORDER BY receipt.quantity DESC""").fetchall()
    (passed, seller, receiving_org, sku, source, site), (failed, *_) = rows
    inspector, reviewer, outsider = uuid4(), uuid4(), uuid4()
    db.execute('INSERT INTO neon_auth."user" (id) VALUES (%s), (%s), (%s)', (inspector, reviewer, outsider))
    db.execute("""INSERT INTO marketplace.organisation_members (organisation_id,user_id,member_role,membership_status)
        VALUES (%s,%s,'INVENTORY_OPERATOR','ACTIVE'),(%s,%s,'OWNER','ACTIVE'),(%s,%s,'ADMIN','ACTIVE'),
               (%s,%s,'INVENTORY_OPERATOR','ACTIVE')
        """, (receiving_org, inspector, seller, reviewer, seller, inspector, receiving_org, outsider))
    other_site, = db.execute("""SELECT id FROM marketplace.inventory_locations
        WHERE organisation_id=%s AND location_name='Second synthetic return counter'""", (receiving_org,)).fetchone()
    assign = """INSERT INTO marketplace.return_inspector_site_assignments (location_id,organisation_member_id)
        SELECT %s,id FROM marketplace.organisation_members WHERE organisation_id=%s AND user_id=%s
        RETURNING organisation_member_id"""
    db.execute(assign, (other_site, receiving_org, outsider))
    stock_before = db.execute("SELECT sum(quantity_available) FROM marketplace.inventory_lots").fetchone()
    movements_before = db.execute("SELECT count(*) FROM marketplace.inventory_movements").fetchone()
    refunds_before = db.execute("SELECT count(*) FROM marketplace.refunds").fetchone()

    inspection = (passed, inspector, "PASS", "a" * 64)
    restock = (passed, reviewer, "RESTOCK_ELIGIBLE", "b" * 64)
    assert_rejected(db, decide, restock, "55000", "return_inspection_required")
    assert_rejected(db, inspect, (passed, outsider, "PASS", "a" * 64), "42501", "return_inspector_not_authorised")
    assert_rejected(db, inspect, inspection, "42501", "return_inspector_not_authorised")
    member_id, = db.execute(assign, (site, receiving_org, inspector)).fetchone()
    revocation = """UPDATE marketplace.return_inspector_site_assignments
        SET revoked_at=%s WHERE location_id=%s AND organisation_member_id=%s"""
    revoked_at, = db.execute("SELECT clock_timestamp()").fetchone()
    with (
        connect(application_name="return-inspection-contender", autocommit=True) as contender,
        connect(autocommit=True) as monitor,
        ThreadPoolExecutor(max_workers=1) as executor,
    ):
        with db.transaction():
            db.execute(revocation, (revoked_at, site, member_id))
            outcome = executor.submit(assert_rejected, contender, inspect, inspection,
                                      "42501", "return_inspector_not_authorised")
            wait_for_transaction_lock(monitor, outcome, "return-inspection-contender")
        outcome.result(timeout=5)
    assert not db.execute("SELECT 1 FROM marketplace.return_inspections WHERE return_id=%s", (passed,)).fetchone()
    db.execute(revocation, (None, site, member_id))
    with db.transaction(force_rollback=True):
        db.execute("UPDATE marketplace.inventory_lots SET lot_status='RECALLED' WHERE id=%s", (source,))
        assert db.execute(inspect, inspection).fetchone()[2] == "PASS"
    stored = db.execute(inspect, inspection).fetchone()
    assert db.execute(inspect, inspection).fetchone() == stored
    assert_rejected(db, inspect, (passed, inspector, "FAIL", "a" * 64), "22023", "conflicting_return_inspection_replay")
    assert_rejected(db, decide, (passed, outsider, *restock[2:]), "42501", "return_reviewer_not_authorised")
    assert_rejected(db, decide, (passed, inspector, *restock[2:]), "42501",
                    "return_disposition_requires_independent_review")
    assert_rejected(db, decide, restock, "55000", "return_restock_policy_denied")
    db.execute("""INSERT INTO marketplace.return_restock_policies
        (product_sku_id,policy_version,non_food_restock_allowed,verification_status)
        VALUES (%s,'synthetic-policy-v1',true,'VERIFIED')""", (sku,))
    db.execute("UPDATE marketplace.fulfilment_handling_policies SET handling_class = 'CHILLED' WHERE product_sku_id=%s", (sku,))
    assert_rejected(db, decide, restock, "55000", "return_restock_policy_denied")
    db.execute("UPDATE marketplace.fulfilment_handling_policies SET handling_class = 'FRAGILE' WHERE product_sku_id=%s", (sku,))
    with db.transaction(force_rollback=True):
        db.execute("UPDATE marketplace.inventory_lots SET lot_status='RECALLED' WHERE id=%s", (source,))
        assert_rejected(db, decide, restock, "55000", "return_restock_policy_denied")
    with db.transaction(force_rollback=True):
        db.execute("UPDATE marketplace.inventory_lots SET expires_on=current_date-1 WHERE id=%s", (source,))
        assert_rejected(db, decide, restock, "55000", "return_restock_policy_denied")

    seller_status, = db.execute("SELECT organisation_status FROM marketplace.organisations WHERE id=%s", (seller,)).fetchone()
    set_status = "UPDATE marketplace.organisations SET organisation_status=%s WHERE id=%s"
    with (
        connect(application_name="return-review-contender", autocommit=True) as contender,
        connect(autocommit=True) as monitor,
        ThreadPoolExecutor(max_workers=1) as executor,
    ):
        with db.transaction():
            db.execute(set_status, ("SUSPENDED", seller))
            outcome = executor.submit(assert_rejected, contender, decide, restock,
                                      "55000", "return_restock_policy_denied")
            wait_for_transaction_lock(monitor, outcome, "return-review-contender")
        outcome.result(timeout=5)
        assert not db.execute("SELECT 1 FROM marketplace.return_dispositions WHERE return_id=%s", (passed,)).fetchone()

        db.execute(set_status, (seller_status, seller))

        def record_disposition():
            return contender.execute(decide, restock).fetchone()

        with db.transaction(force_rollback=True):
            db.execute("SELECT id FROM marketplace.inventory_lots WHERE id=%s FOR UPDATE", (source,))
            outcome = executor.submit(record_disposition)
            wait_for_transaction_lock(monitor, outcome, "return-review-contender")
            db.execute("UPDATE marketplace.inventory_lots SET lot_status='RECALLED' WHERE id=%s", (source,))
        result = outcome.result(timeout=5)
    assert result[2:4] == ("RESTOCK_ELIGIBLE", "synthetic-policy-v1")
    assert db.execute(decide, restock).fetchone() == result
    assert_rejected(db, decide, (passed, reviewer, "HOLD", "b" * 64), "22023", "conflicting_return_disposition_replay")

    db.execute(inspect, (failed, inspector, "FAIL", "c" * 64))
    assert_rejected(db, decide, (failed, reviewer, *restock[2:]), "55000", "return_restock_policy_denied")
    with db.transaction():
        db.execute(set_status, ("SUSPENDED", seller))
        assert db.execute(decide, (failed, reviewer, "REFUND_REVIEW", "d" * 64)).fetchone()[2:4] == ("REFUND_REVIEW", None)
        db.execute(set_status, (seller_status, seller))
    for role in ("anonymous", "authenticated"):
        assert db.execute("""SELECT has_table_privilege(%s,'marketplace.return_dispositions','select'),
            has_table_privilege(%s,'marketplace.return_inspector_site_assignments','select'),
            has_function_privilege(%s,'marketplace.record_return_inspection(uuid,uuid,text,text)','execute'),
            has_function_privilege(%s,'marketplace.record_return_disposition(uuid,uuid,text,text)','execute')
            """, (role, role, role, role)).fetchone() == (False, False, False, False)
    assert_rejected(db, "DELETE FROM marketplace.return_dispositions", (), "55000", "return_dispositions_is_append_only")
    assert db.execute("SELECT sum(quantity_available) FROM marketplace.inventory_lots").fetchone() == stock_before
    assert db.execute("SELECT count(*) FROM marketplace.inventory_movements").fetchone() == movements_before
    assert db.execute("SELECT count(*) FROM marketplace.refunds").fetchone() == refunds_before
    print("PASS: return inspection scope, independent disposition, concurrent suspension and recall, refund review")


def exercise_inventory_transfer(db, connect):
    dispatch = "SELECT * FROM marketplace.dispatch_inventory_transfer(%s,%s,%s,%s,%s,%s)"
    receive = "SELECT * FROM marketplace.receive_inventory_transfer(%s,%s,%s,%s,%s)"
    owner, sku, origin = db.execute("""SELECT organisation_id, product_sku_id, inventory_location_id
        FROM marketplace.inventory_lots WHERE lot_code = 'second canonical lot'""").fetchone()
    destination, custodian = db.execute("""SELECT id, organisation_id FROM marketplace.inventory_locations
        WHERE location_name = 'Synthetic return counter'""").fetchone()
    db.execute("""UPDATE marketplace.fulfilment_handling_policies SET handling_class='AMBIENT'
        WHERE product_sku_id=%s""", (sku,))
    dispatcher, receiver = uuid4(), uuid4()
    db.execute('INSERT INTO neon_auth."user" (id) VALUES (%s),(%s)', (dispatcher, receiver))
    db.execute("""INSERT INTO marketplace.organisation_members (organisation_id,user_id,member_role,membership_status)
        VALUES (%s,%s,'INVENTORY_OPERATOR','ACTIVE'),(%s,%s,'INVENTORY_OPERATOR','ACTIVE')
        """, (owner, dispatcher, custodian, receiver))
    lot = db.execute("""INSERT INTO marketplace.inventory_lots
        (organisation_id,product_sku_id,inventory_location_id,lot_code,quantity_received,
         quantity_available, manufactured_on, expires_on, lot_status)
        VALUES (%s,%s,%s,'Synthetic transfer source',1,1,current_date-2,current_date+30,'AVAILABLE')
        RETURNING id""", (owner, sku, origin)).fetchone()[0]
    route = db.execute("""INSERT INTO marketplace.inventory_transfer_routes
        (stock_owner_id,product_sku_id,source_location_id,destination_location_id)
        VALUES (%s,%s,%s,%s) RETURNING id""", (owner, sku, origin, destination)).fetchone()[0]
    first, second = uuid4(), uuid4()

    def outgoing(key, qty):
        return (key, route, lot, dispatcher, Decimal(qty), "a"*64)

    first_dispatch = outgoing(first, "0.6")
    first_receipt = (first, receiver, Decimal("0.6"), True, "b"*64)
    assert_rejected(db, receive, first_receipt, "P0002")
    assert_rejected(db, dispatch, first_dispatch, "55000", "inventory_transfer_source_ineligible")
    db.execute("UPDATE marketplace.inventory_transfer_routes SET authorisation_status='VERIFIED' WHERE id=%s", (route,))
    assert_rejected(db, dispatch, (*first_dispatch[:3], receiver, *first_dispatch[4:]),
                    "42501", "inventory_transfer_dispatcher_not_authorised")
    db.execute("UPDATE marketplace.fulfilment_handling_policies SET handling_class='CHILLED' WHERE product_sku_id=%s", (sku,))
    assert_rejected(db, dispatch, first_dispatch, "55000", "inventory_transfer_handling_or_site_ineligible")
    db.execute("UPDATE marketplace.fulfilment_handling_policies SET handling_class='AMBIENT' WHERE product_sku_id=%s", (sku,))

    with (
        connect(application_name="transfer-contender", autocommit=True) as contender,
        connect(autocommit=True) as monitor,
        ThreadPoolExecutor(max_workers=1) as executor,
    ):
        with db.transaction():
            transferred = db.execute(dispatch, first_dispatch).fetchone()
            outcome = executor.submit(assert_rejected, contender, dispatch, outgoing(second, "0.6"),
                                      "55000", "inventory_transfer_source_ineligible")
            wait_for_transaction_lock(monitor, outcome, "transfer-contender")
        outcome.result(timeout=5)

    assert db.execute(dispatch, first_dispatch).fetchone() == transferred
    assert_rejected(db, dispatch, outgoing(first, "0.5"), "22023", "conflicting_inventory_transfer_dispatch")
    assert db.execute("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s", (lot,)).fetchone() == (Decimal("0.4"),)
    assert db.execute("SELECT count(*) FROM marketplace.inventory_transfer_receipts").fetchone() == (0,)
    assert_rejected(db, receive, (first, dispatcher, *first_receipt[2:]), "42501",
                    "inventory_transfer_receiver_not_authorised")
    assert_rejected(db, receive, (first, receiver, Decimal("0.5"), *first_receipt[3:]), "55000",
                    "inventory_transfer_quantity_mismatch")
    confirmed = db.execute(receive, first_receipt).fetchone()
    assert db.execute(receive, first_receipt).fetchone() == confirmed
    assert_rejected(db, receive, (*first_receipt[:4], "c"*64), "22023", "conflicting_inventory_transfer_receipt")
    assert db.execute("""SELECT organisation_id,inventory_location_id,quantity_available,lot_status
        FROM marketplace.inventory_lots WHERE id=%s""", (confirmed[1],)).fetchone() == (
        owner, destination, Decimal("0.6"), "AVAILABLE")

    db.execute(dispatch, outgoing(second, "0.4"))
    db.execute("UPDATE marketplace.inventory_lots SET lot_status='RECALLED' WHERE id=%s", (lot,))
    assert db.execute("SELECT lot_status FROM marketplace.inventory_lots WHERE id=%s", (confirmed[1],)).fetchone() == ("RECALLED",)
    quarantined = db.execute(receive, (second, receiver, Decimal("0.4"), True, "d"*64)).fetchone()
    assert db.execute("""SELECT lot_status,quantity_available,organisation_id,inventory_location_id
        FROM marketplace.inventory_lots WHERE id=%s""", (quarantined[1],)).fetchone() == (
        "QUARANTINE", 0, owner, destination)
    assert db.execute("""SELECT count(*),sum(quantity_delta) FROM marketplace.inventory_movements
        WHERE reference_type='INVENTORY_TRANSFER' AND reference_id IN (%s,%s)""", (first, second)).fetchone() == (4, 0)
    assert_rejected(db, "DELETE FROM marketplace.inventory_transfer_receipts", (),
                    "55000", "inventory_transfer_receipts_is_append_only")
    for role in ("anonymous", "authenticated"):
        assert db.execute("""SELECT has_table_privilege(%s,'marketplace.inventory_transfer_receipts','select'),
            has_function_privilege(%s,'marketplace.dispatch_inventory_transfer(uuid,uuid,uuid,uuid,numeric,text)','execute'),
            has_function_privilege(%s,'marketplace.receive_inventory_transfer(uuid,uuid,numeric,boolean,text)','execute')
            """, (role,role,role)).fetchone() == (False,False,False)
    print("PASS: authorised custody, stock unavailable in transit, concurrent source cap, exact receipt, recall and quarantine")


def exercise_inventory_transfer_discrepancies(db, connect):
    route, owner, sku, source, dispatcher, receiver = db.execute("""
        SELECT dispatch.route_id, dispatch.stock_owner_id, dispatch.product_sku_id,
               route.source_location_id, dispatch.dispatcher_id, receipt.receiver_id
          FROM marketplace.inventory_transfer_dispatches dispatch
          JOIN marketplace.inventory_transfer_routes route ON route.id=dispatch.route_id
          JOIN marketplace.inventory_transfer_receipts receipt USING (transfer_id)
         LIMIT 1
    """).fetchone()
    lot, = db.execute("""
        INSERT INTO marketplace.inventory_lots
            (organisation_id,product_sku_id,inventory_location_id,lot_code,
             quantity_received,quantity_available,manufactured_on,expires_on,lot_status)
        VALUES (%s,%s,%s,'Synthetic discrepancy source',3,3,current_date-1,current_date+30,'AVAILABLE')
        RETURNING id
    """, (owner, sku, source)).fetchone()
    dispatch = "SELECT * FROM marketplace.dispatch_inventory_transfer(%s,%s,%s,%s,%s,%s)"
    receive = "SELECT * FROM marketplace.receive_inventory_transfer(%s,%s,%s,%s,%s)"
    discrepancy = "SELECT * FROM marketplace.record_inventory_transfer_discrepancy(%s,%s,%s,%s)"
    partial, missing, intact = uuid4(), uuid4(), uuid4()
    for transfer, amount in ((partial, Decimal("1.2")), (missing, Decimal("0.8")), (intact, Decimal("0.5"))):
        db.execute(dispatch, (transfer, route, lot, dispatcher, amount, "e"*64))

    report = (partial, receiver, Decimal("0.7"), "f"*64)
    full_receipt = (partial, receiver, Decimal("1.2"), True, "d"*64)
    assert_rejected(db, discrepancy, (partial, dispatcher, *report[2:]), "42501",
                    "inventory_transfer_receiver_not_authorised")
    assert_rejected(db, discrepancy, (partial, receiver, Decimal("0.7001"), report[3]), "22023",
                    "invalid_inventory_transfer_discrepancy")
    assert_rejected(db, discrepancy, (partial, receiver, full_receipt[2], report[3]), "22023",
                    "inventory_transfer_discrepancy_requires_short_quantity")

    with (
        connect(application_name="transfer-receipt-contender", autocommit=True) as contender,
        connect(autocommit=True) as monitor,
        ThreadPoolExecutor(max_workers=1) as executor,
    ):
        with db.transaction():
            partial_record = db.execute(discrepancy, report).fetchone()
            outcome = executor.submit(assert_rejected, contender, receive, full_receipt, "55000",
                                      "inventory_transfer_discrepancy_already_recorded")
            wait_for_transaction_lock(monitor, outcome, "transfer-receipt-contender")
        outcome.result(timeout=5)

    assert db.execute(discrepancy, report).fetchone() == partial_record
    assert_rejected(db, discrepancy, (*report[:3], "0"*64), "22023",
                    "conflicting_inventory_transfer_discrepancy")
    destination, observed, outstanding = partial_record[2:5]
    assert (observed, outstanding) == (Decimal("0.7"), Decimal("0.5"))
    assert db.execute("""
        SELECT organisation_id, quantity_received, quantity_available, lot_status
          FROM marketplace.inventory_lots WHERE id=%s
    """, (destination,)).fetchone() == (owner, Decimal("0.7"), 0, "QUARANTINE")
    assert db.execute(discrepancy, (missing, receiver, 0, "f"*64)).fetchone()[2:5] == (
        None, 0, Decimal("0.8"))
    assert db.execute("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",
                      (lot,)).fetchone() == (Decimal("0.5"),)
    movement_totals = db.execute("""
        SELECT reference_id,count(*),sum(quantity_delta) FROM marketplace.inventory_movements
         WHERE reference_type='INVENTORY_TRANSFER' AND reference_id IN (%s,%s) GROUP BY reference_id
    """, (partial, missing)).fetchall()
    assert {key: (count, total) for key, count, total in movement_totals} == {
        partial: (2, Decimal("-0.5")),
        missing: (1, Decimal("-0.8")),
    }
    assert db.execute("SELECT count(*) FROM marketplace.inventory_transfer_receipts WHERE transfer_id IN (%s,%s)",
                      (partial, missing)).fetchone() == (0,)

    db.execute(receive, (intact, receiver, Decimal("0.5"), True, "d"*64))
    assert_rejected(db, discrepancy, (intact, receiver, 0, "f"*64), "55000",
                    "inventory_transfer_receipt_already_recorded")
    db.execute("UPDATE marketplace.inventory_lots SET lot_status='RECALLED' WHERE id=%s", (lot,))
    assert db.execute("SELECT lot_status FROM marketplace.inventory_lots WHERE id=%s",
                      (destination,)).fetchone() == ("RECALLED",)
    assert_rejected(db, "DELETE FROM marketplace.inventory_transfer_discrepancies", (), "55000",
                    "inventory_transfer_discrepancies_is_append_only")
    for role in ("anonymous", "authenticated"):
        assert db.execute("""
            SELECT has_table_privilege(%s,'marketplace.inventory_transfer_discrepancies','select'),
                   has_function_privilege(%s,'marketplace.record_inventory_transfer_discrepancy(uuid,uuid,numeric,text)','execute')
        """, (role, role)).fetchone() == (False, False)
    print("PASS: short and missing transfer custody, quarantined receipt, concurrent full receipt denial and recall")
    return partial, missing, intact


def exercise_inventory_transfer_reconciliation(db, connect, previous):
    partial, missing, intact = previous
    route, owner, sku, source, destination, dispatcher, receiver = db.execute("""
        SELECT dispatch.route_id,dispatch.stock_owner_id,dispatch.product_sku_id,route.source_location_id,
               dispatch.destination_location_id,dispatch.dispatcher_id,discrepancy.receiver_id
          FROM marketplace.inventory_transfer_dispatches dispatch
          JOIN marketplace.inventory_transfer_routes route ON route.id=dispatch.route_id
          JOIN marketplace.inventory_transfer_discrepancies discrepancy USING (transfer_id)
         WHERE dispatch.transfer_id=%s
    """, (partial,)).fetchone()
    lot, = db.execute("""
        INSERT INTO marketplace.inventory_lots
            (organisation_id,product_sku_id,inventory_location_id,lot_code,quantity_received,quantity_available,lot_status)
        VALUES (%s,%s,%s,'Synthetic reconciliation source',1,1,'AVAILABLE') RETURNING id
    """, (owner, sku, source)).fetchone()
    alternate, = db.execute("""
        INSERT INTO marketplace.inventory_locations (organisation_id,location_name,district,location_status)
        VALUES (%s,'Synthetic reconciliation second site','Ujjain','ACTIVE') RETURNING id
    """, (owner,)).fetchone()
    outsider, finance = uuid4(), uuid4()
    db.execute('INSERT INTO neon_auth."user" (id) VALUES (%s),(%s)', (outsider, finance))
    db.execute("""
        INSERT INTO marketplace.organisation_members (organisation_id,user_id,member_role,membership_status)
        VALUES (%s,%s,'INVENTORY_OPERATOR','ACTIVE'),(%s,%s,'FINANCE_VIEWER','ACTIVE')
    """, (owner, outsider, owner, finance))
    assignments = ((source, dispatcher), (destination, receiver), (alternate, dispatcher), (source, finance))
    with db.cursor() as cursor:
        cursor.executemany("""
            INSERT INTO marketplace.inventory_reconciliation_site_assignments (location_id,organisation_member_id)
            SELECT location.id,member.id FROM marketplace.inventory_locations location
              JOIN marketplace.organisation_members member ON member.organisation_id=location.organisation_id
             WHERE location.id=%s AND member.user_id=%s
        """, assignments)

    pending = uuid4()
    db.execute("SELECT marketplace.dispatch_inventory_transfer(%s,%s,%s,%s,%s,%s)",
               (pending, route, lot, dispatcher, 1, "a"*64))
    days = dict(db.execute("""
        SELECT transfer_id,(dispatched_at AT TIME ZONE 'Asia/Kolkata')::date
          FROM marketplace.inventory_transfer_dispatches WHERE transfer_id=ANY(%s)
    """, ([partial, missing, intact, pending],)).fetchall())
    day = days[pending]
    query = "SELECT * FROM marketplace.read_inventory_transfer_reconciliation(%s,%s,%s,%s,%s)"

    roster = "SELECT * FROM marketplace.list_assigned_reconciliation_sites()"

    def assigned_sites(connection):
        return {location for location, _ in connection.execute(roster)}

    def read(connection, location, dispatch_day, limit=50, cursor=(None, None)):
        return connection.execute(query, (location, dispatch_day, limit, *cursor)).fetchall()

    with (
        connect(autocommit=True) as sender, connect(autocommit=True) as recipient,
        connect(autocommit=True) as outsider_connection, connect(autocommit=True) as finance_connection,
        connect(autocommit=True) as anonymous,
    ):
        for connection, actor in ((sender, dispatcher), (recipient, receiver),
                                  (outsider_connection, outsider), (finance_connection, finance)):
            connection.execute("SET ROLE authenticated")
            connection.execute("SELECT set_config('request.jwt.claim.sub',%s,false)", (str(actor),))
        anonymous.execute("SET ROLE anonymous")
        assert_rejected(anonymous, roster, (), "42501")
        assert assigned_sites(sender) == {source, alternate}
        assert assigned_sites(recipient) == {destination}
        assert assigned_sites(outsider_connection) == set()
        assert assigned_sites(finance_connection) == set()
        assert_rejected(sender, "SELECT * FROM marketplace.assigned_inventory_reconciliation_sites", (), "42501")
        assert_rejected(anonymous, query, (source, day, 50, None, None), "42501")
        for connection, location in ((sender, destination), (recipient, source),
                                     (outsider_connection, source), (finance_connection, source)):
            assert_rejected(connection, query, (location, day, 50, None, None), "42501",
                            "inventory_transfer_reconciliation_not_authorised")
        assert_rejected(sender, query, (source, day, 101, None, None), "22023",
                        "invalid_inventory_transfer_reconciliation_request")
        assert_rejected(sender, query, (source, day, 1, None, pending), "22023",
                        "invalid_inventory_transfer_reconciliation_request")
        assert_rejected(sender, "SELECT * FROM marketplace.inventory_reconciliation_site_assignments", (), "42501")

        send_rows = {row[0]: row for date in set(days.values()) for row in read(sender, source, date)}
        receive_rows = {row[0]: row for date in set(days.values()) for row in read(recipient, destination, date)}
        assert send_rows.keys() == receive_rows.keys()
        assert all(row[1] == "OUTBOUND" for row in send_rows.values())
        assert all(row[1] == "INBOUND" for row in receive_rows.values())
        assert all(row[6] == row[7] + row[9] + row[10] for row in receive_rows.values())
        assert receive_rows[partial][5:] == ("SHORT", Decimal("1.2"), Decimal("0.7"), Decimal("0.7"), Decimal("0.5"), 0)
        assert receive_rows[missing][5:] == ("MISSING", Decimal("0.8"), 0, 0, Decimal("0.8"), 0)
        assert receive_rows[intact][5:] == ("RECEIVED", Decimal("0.5"), Decimal("0.5"), 0, 0, 0)
        assert receive_rows[pending][5:] == ("IN_TRANSIT", 1, 0, 0, 0, 1)
        first = read(sender, source, day)
        top, = read(sender, source, day, limit=1)
        assert [top] + read(sender, source, day, cursor=(top[3], top[0])) == first

        db.execute("UPDATE marketplace.inventory_transfer_routes SET source_location_id=%s WHERE id=%s",
                   (alternate, route))
        assert read(sender, alternate, day) == []
        assert pending in {row[0] for row in read(sender, source, day)}
        db.execute("UPDATE marketplace.inventory_transfer_routes SET source_location_id=%s WHERE id=%s",
                   (source, route))
        db.execute("UPDATE marketplace.organisations SET organisation_status='SUSPENDED' WHERE id=%s", (owner,))
        assert_rejected(sender, query, (source, day, 50, None, None), "42501",
                        "inventory_transfer_reconciliation_not_authorised")
        assert assigned_sites(sender) == set()
        db.execute("UPDATE marketplace.organisations SET organisation_status='VERIFIED' WHERE id=%s", (owner,))
        db.execute("UPDATE marketplace.organisation_members SET membership_status='SUSPENDED' WHERE user_id=%s AND organisation_id=%s",
                   (dispatcher, owner))
        assert assigned_sites(sender) == set()
        db.execute("UPDATE marketplace.organisation_members SET membership_status='ACTIVE' WHERE user_id=%s AND organisation_id=%s",
                   (dispatcher, owner))
        db.execute("UPDATE marketplace.inventory_locations SET location_status='SUSPENDED' WHERE id=%s", (alternate,))
        assert assigned_sites(sender) == {source}
        db.execute("UPDATE marketplace.inventory_reconciliation_site_assignments SET revoked_at=clock_timestamp() WHERE location_id=%s",
                   (destination,))
        assert_rejected(recipient, query, (destination, day, 50, None, None), "42501",
                        "inventory_transfer_reconciliation_not_authorised")
        assert assigned_sites(recipient) == set()
    print("PASS: site-scoped transfer reconciliation and roster, conserved quantities, pagination, legacy reads and revocation")


def exercise_assisted_pickup(db, connect):
    handover = "SELECT * FROM marketplace.complete_assisted_pickup(%s,%s,%s,%s,%s,%s)"
    seller, sku, listing, customer = db.execute("""SELECT customer_order.seller_organisation_id,
        line.product_sku_id, line.seller_listing_id, customer_order.customer_profile_id
        FROM marketplace.orders customer_order JOIN marketplace.order_lines line ON line.order_id = customer_order.id
        WHERE customer_order.order_number = 'TEST-4'""").fetchone()
    location = db.execute("""INSERT INTO marketplace.inventory_locations
        (organisation_id,location_name,district,location_status) VALUES (%s,'Synthetic pickup counter','Ujjain','ACTIVE')
        RETURNING id""", (seller,)).fetchone()[0]
    partner = db.execute("""INSERT INTO marketplace.partner_profiles (organisation_id,partner_type,capability_status)
        VALUES (%s,'LOCAL_STORE','ACTIVE') RETURNING id""", (seller,)).fetchone()[0]
    lot = db.execute("""INSERT INTO marketplace.inventory_lots
        (organisation_id,product_sku_id,inventory_location_id,lot_code,lot_status,
         quantity_received,quantity_available,expires_on)
        VALUES (%s,%s,%s,'Synthetic pickup lot','AVAILABLE',4,4,current_date+30)
        RETURNING id""", (seller,sku,location)).fetchone()[0]
    operator, outsider = uuid4(), uuid4()
    db.execute('INSERT INTO neon_auth."user" (id) VALUES (%s),(%s)', (operator, outsider))
    db.execute("""INSERT INTO marketplace.organisation_members (organisation_id,user_id,member_role,membership_status)
        VALUES (%s,%s,'PARTNER_OPERATOR','ACTIVE')""", (seller, operator))

    def prepare(label, proof, expired_proof=False):
        order = db.execute("""INSERT INTO marketplace.orders
            (order_number,customer_profile_id,seller_organisation_id,delivery_address_snapshot,
             subtotal,grand_total,idempotency_key)
            VALUES (%s,%s,%s,'{}',12,12,%s) RETURNING id""", (label, customer, seller, label)).fetchone()[0]
        line = db.execute("""INSERT INTO marketplace.order_lines
            (order_id,product_sku_id,seller_listing_id,product_name_snapshot,sku_code_snapshot,quantity,unit_price_snapshot,line_total)
            VALUES (%s,%s,%s,'Synthetic item','SYNTHETIC-PICKUP',1,12,12)
            RETURNING id""", (order,sku,listing)).fetchone()[0]
        hold = db.execute(RESERVE, (line,lot,10)).fetchone()[0]
        assignment = db.execute("""INSERT INTO marketplace.partner_assignments
            (partner_profile_id,order_id,assignment_type,assignment_status)
            VALUES (%s,%s,'PICKUP','ACCEPTED') RETURNING id""", (partner,order)).fetchone()[0]
        db.execute("""INSERT INTO marketplace.assisted_pickup_plans
            (stock_reservation_id,pickup_assignment_id,pickup_location_id,customer_profile_id,proof_sha256,proof_expires_at)
            VALUES (%s,%s,%s,%s,%s,clock_timestamp()+make_interval(mins=>%s))
            """, (hold,assignment,location,customer,proof,-1 if expired_proof else 5))
        db.execute("UPDATE marketplace.orders SET order_status='PACKED' WHERE id=%s", (order,))
        return order, line, (uuid4(),hold,location,customer,operator,proof)

    order, line, valid = prepare("PICKUP-VALID", "1"*64)
    _, _, expired_proof = prepare("PICKUP-EXPIRED-PROOF", "2"*64, expired_proof=True)
    _, _, expired_stock = prepare("PICKUP-EXPIRED-STOCK", "3"*64)
    _, _, still_claimable = prepare("PICKUP-ACTIVE", "5"*64)
    db.execute("""UPDATE marketplace.stock_reservations SET held_until=clock_timestamp()-interval '1 sec' WHERE id=%s
        """, (expired_stock[1],))
    assert_rejected(db, handover, expired_proof, "55000", "assisted_pickup_hold_or_proof_expired")
    assert_rejected(db, handover, expired_stock, "55000", "assisted_pickup_hold_or_proof_expired")
    assert_rejected(db, handover, (*valid[:2],uuid4(),*valid[3:]), "42501", "assisted_pickup_proof_mismatch")
    assert_rejected(db, handover, (*valid[:3],uuid4(),*valid[4:]), "42501", "assisted_pickup_proof_mismatch")
    assert_rejected(db, handover, (*valid[:4],outsider,valid[-1]), "42501", "assisted_pickup_operator_not_authorised")
    assert_rejected(db, handover, (*valid[:5],"4"*64), "42501", "assisted_pickup_proof_mismatch")
    db.execute("UPDATE marketplace.inventory_lots SET lot_status='RECALLED' WHERE id=%s", (lot,))
    assert_rejected(db, handover, valid, "55000", "assisted_pickup_lot_ineligible")
    db.execute("UPDATE marketplace.inventory_lots SET lot_status='AVAILABLE' WHERE id=%s", (lot,))

    with (
        connect(application_name="pickup-contender", autocommit=True) as contender,
        connect(autocommit=True) as monitor,
        ThreadPoolExecutor(max_workers=1) as executor,
    ):
        def replay():
            return contender.execute(handover, valid).fetchone()

        with db.transaction():
            first = db.execute(handover, valid).fetchone()
            outcome = executor.submit(replay)
            wait_for_transaction_lock(monitor, outcome, "pickup-contender")
        assert outcome.result(timeout=5) == first

    assert_rejected(db, handover, (uuid4(),*valid[1:]), "22023", "conflicting_assisted_pickup_handover")
    assert db.execute("""SELECT consumed_at IS NOT NULL, released_at FROM marketplace.stock_reservations
        WHERE id=%s""", (valid[1],)).fetchone() == (True, None)
    assert db.execute("""SELECT movement_type, quantity_delta FROM marketplace.inventory_movements
        WHERE inventory_lot_id=%s AND reference_id IN (%s,%s) ORDER BY movement_type""",
        (lot,line,valid[1])).fetchall() == [("DISPATCH",-1),("RELEASE",1),("RESERVE",-1)]
    assert db.execute("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s", (lot,)).fetchone() == (0,)
    assert db.execute("SELECT order_status FROM marketplace.orders WHERE id=%s", (order,)).fetchone() == ("PACKED",)
    db.execute("UPDATE marketplace.orders SET order_status='CANCELLED' WHERE id=%s", (order,))
    assert_rejected(db, RELEASE, (line,), "55000", "stock_hold_already_consumed")

    for role in ("anonymous","authenticated"):
        assert db.execute("""SELECT has_table_privilege(%s,'marketplace.assisted_pickup_plans','select'),
            has_function_privilege(%s,'marketplace.complete_assisted_pickup(uuid,uuid,uuid,uuid,uuid,text)','execute')
            """, (role,role)).fetchone() == (False,False)
    print("PASS: site-scoped pickup; wrong recipient, proof and expired holds blocked; concurrent handover once; no restock")
    return lot, valid, expired_proof, expired_stock, still_claimable, outsider


def exercise_assisted_pickup_no_show(db, connect, pickup_fixtures):
    lot, consumed, expired_proof, expired_stock, still_claimable, outsider = pickup_fixtures
    close = "SELECT * FROM marketplace.close_expired_assisted_pickup(%s,%s,%s,%s,%s,%s)"
    pickup = "SELECT * FROM marketplace.complete_assisted_pickup(%s,%s,%s,%s,%s,%s)"
    refunds_before = db.execute("SELECT count(*) FROM marketplace.refunds").fetchone()

    def closeout(handover):
        return (uuid4(), handover[1], handover[2], handover[4], True, "e"*64)

    proof_closeout = closeout(expired_proof)
    assert_rejected(db, close, closeout(still_claimable), "55000", "assisted_pickup_still_claimable")
    assert_rejected(db, close, closeout(consumed), "55000", "assisted_pickup_already_collected")
    assert_rejected(db, close, (*proof_closeout[:2],uuid4(),*proof_closeout[3:]),
                    "42501", "assisted_pickup_operator_not_authorised")
    assert_rejected(db, close, (*proof_closeout[:3],outsider,*proof_closeout[4:]),
                    "42501", "assisted_pickup_operator_not_authorised")
    assert_rejected(db, close, (*proof_closeout[:4],False,proof_closeout[-1]),
                    "55000", "assisted_pickup_unclaimed_stock_unverified")

    with (
        connect(application_name="no-show-contender", autocommit=True) as contender,
        connect(autocommit=True) as monitor,
        ThreadPoolExecutor(max_workers=1) as executor,
    ):
        def replay():
            return contender.execute(close, proof_closeout).fetchone()

        with db.transaction():
            closed = db.execute(close, proof_closeout).fetchone()
            outcome = executor.submit(replay)
            wait_for_transaction_lock(monitor, outcome, "no-show-contender")
        assert outcome.result(timeout=5) == closed
    assert closed[3] == "PROOF_EXPIRED"
    assert_rejected(db, close, (uuid4(),*proof_closeout[1:]), "22023", "conflicting_assisted_pickup_closeout")
    assert_rejected(db, pickup, expired_proof, "55000", "assisted_pickup_stock_not_ready")
    assert db.execute("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s", (lot,)).fetchone() == (1,)

    stock_closeout = closeout(expired_stock)
    assert_rejected(db, close, (proof_closeout[0],*stock_closeout[1:]), "22023", "conflicting_assisted_pickup_closeout")
    assert db.execute("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s", (lot,)).fetchone() == (1,)
    db.execute("UPDATE marketplace.inventory_lots SET lot_status='RECALLED' WHERE id=%s", (lot,))
    assert db.execute(close, stock_closeout).fetchone()[3] == "STOCK_HOLD_EXPIRED"
    assert db.execute("SELECT lot_status,quantity_available FROM marketplace.inventory_lots WHERE id=%s", (lot,)).fetchone() == (
        "RECALLED", 2)
    assert db.execute("""SELECT count(*), sum(movement.quantity_delta)
        FROM marketplace.inventory_movements movement JOIN marketplace.stock_reservations stock ON stock.id=movement.reference_id
        WHERE movement.reference_type='STOCK_RESERVATION' AND movement.movement_type='RELEASE'
          AND stock.id IN (%s,%s) AND stock.release_reason='PICKUP_NO_SHOW' AND stock.consumed_at IS NULL
        """, (expired_proof[1],expired_stock[1])).fetchone() == (2,2)
    assert db.execute("SELECT count(*) FROM marketplace.refunds").fetchone() == refunds_before
    assert db.execute("""SELECT count(*) FROM marketplace.orders
        WHERE order_number IN ('PICKUP-EXPIRED-PROOF','PICKUP-EXPIRED-STOCK') AND order_status='PACKED'
        """).fetchone() == (2,)
    assert_rejected(db, "DELETE FROM marketplace.assisted_pickup_no_shows", (),
                    "55000", "assisted_pickup_no_shows_is_append_only")
    for role in ("anonymous","authenticated"):
        assert db.execute("""SELECT has_table_privilege(%s,'marketplace.assisted_pickup_no_shows','select'),
            has_function_privilege(%s,'marketplace.close_expired_assisted_pickup(uuid,uuid,uuid,uuid,boolean,text)','execute'),
            has_function_privilege(%s,'marketplace.restore_unconsumed_stock_hold(uuid,text,uuid)','execute')
            """, (role,role,role)).fetchone() == (False,False,False)
    print("PASS: unclaimed pickup expiry and concurrent release once; consumed holds protected; recall remains active")


def exercise_partner_pickup_allocation(db, connect):
    allocate = "SELECT * FROM marketplace.allocate_partner_pickup(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)"
    complete = "SELECT * FROM marketplace.complete_assisted_pickup(%s,%s,%s,%s,%s,%s)"
    seller, sku, listing, customer = db.execute("""SELECT o.seller_organisation_id,line.product_sku_id,
        line.seller_listing_id,o.customer_profile_id FROM marketplace.orders o
        JOIN marketplace.order_lines line ON line.order_id = o.id WHERE o.order_number='TEST-4'
        """).fetchone()
    location, custodian = db.execute("""SELECT id,organisation_id FROM marketplace.inventory_locations
        WHERE location_name='Synthetic return counter'""").fetchone()
    partner = db.execute("""SELECT id FROM marketplace.partner_profiles WHERE organisation_id=%s
        AND partner_type='COLLECTION' AND capability_status='ACTIVE' ORDER BY id LIMIT 1""", (custodian,)).fetchone()[0]
    operator, outsider = uuid4(), uuid4()
    db.execute('INSERT INTO neon_auth."user" (id) VALUES (%s),(%s)', (operator,outsider))
    db.execute("""INSERT INTO marketplace.organisation_members (organisation_id,user_id,member_role,membership_status)
        VALUES (%s,%s,'PARTNER_OPERATOR','ACTIVE')""", (custodian,operator))
    lot = db.execute("""INSERT INTO marketplace.inventory_lots
        (organisation_id,product_sku_id,inventory_location_id,lot_code,lot_status,quantity_received,quantity_available,expires_on)
        VALUES (%s,%s,%s,'Synthetic Gaon Saathi pickup lot','AVAILABLE',1,1,current_date+30) RETURNING id
        """, (seller,sku,location)).fetchone()[0]
    approval = db.execute("""INSERT INTO marketplace.partner_pickup_site_approvals
        (seller_organisation_id,product_sku_id,pickup_location_id,pickup_partner_id)
        VALUES (%s,%s,%s,%s) RETURNING id""", (seller,sku,location,partner)).fetchone()[0]
    deadline = datetime.now(timezone.utc) + timedelta(minutes=15)

    def pickup_slot(capacity, opens_offset=-5):
        return db.execute("""INSERT INTO marketplace.assisted_pickup_slots
            (pickup_location_id,opens_at,closes_at,capacity,remaining_capacity)
            VALUES (%s,clock_timestamp()+make_interval(mins=>%s),clock_timestamp()+interval '45 minutes',%s,%s)
            RETURNING id""", (location,opens_offset,capacity,capacity)).fetchone()[0]

    slot = pickup_slot(2)

    def request(label, checksum):
        order = db.execute("""INSERT INTO marketplace.orders
            (order_number,customer_profile_id,seller_organisation_id,delivery_address_snapshot,
             subtotal,grand_total,idempotency_key)
            VALUES (%s,%s,%s,'{}',12,12,%s) RETURNING id""", (label,customer,seller,label)).fetchone()[0]
        line = db.execute("""INSERT INTO marketplace.order_lines
            (order_id,product_sku_id,seller_listing_id,product_name_snapshot,sku_code_snapshot,quantity,unit_price_snapshot,line_total)
            VALUES (%s,%s,%s,'Synthetic pickup item','SYNTHETIC-PARTNER-PICKUP',1,12,12)
            RETURNING id""", (order,sku,listing)).fetchone()[0]
        assignment = db.execute("""INSERT INTO marketplace.partner_assignments
            (partner_profile_id,order_id,assignment_type,assignment_status)
            VALUES (%s,%s,'PICKUP','ACCEPTED') RETURNING id""", (partner,order)).fetchone()[0]
        return order, (line,lot,approval,assignment,location,operator,checksum,deadline,10,slot)

    first_order, first = request("PARTNER-PICKUP-WINNER", "6"*64)
    _, second = request("PARTNER-PICKUP-CONTENDER", "7"*64)
    assert_rejected(db, RESERVE, (first[0],lot,10), "55000", "stock_unavailable_or_lot_ineligible")
    assert_rejected(db, allocate, first, "55000", "partner_pickup_site_not_approved")
    db.execute("UPDATE marketplace.partner_pickup_site_approvals SET approval_status='VERIFIED' WHERE id=%s", (approval,))
    assert_rejected(db, allocate, (*first[:5],outsider,*first[6:]), "42501", "assisted_pickup_operator_not_authorised")
    assert_rejected(db, allocate, (*first[:3],second[3],*first[4:]), "55000", "partner_pickup_site_not_approved")
    assert_rejected(db, allocate, (*first[:7],deadline-timedelta(hours=1),*first[8:]), "55000", "partner_pickup_proof_expired")
    assert db.execute("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s", (lot,)).fetchone() == (1,)

    with (
        connect(application_name="partner-pickup-contender", autocommit=True) as contender,
        connect(autocommit=True) as monitor,
        ThreadPoolExecutor(max_workers=1) as executor,
    ):
        with db.transaction():
            plan = db.execute(allocate, first).fetchone()
            outcome = executor.submit(assert_rejected, contender, allocate, second,
                                      "55000", "stock_unavailable_or_lot_ineligible")
            wait_for_transaction_lock(monitor, outcome, "partner-pickup-contender")
        outcome.result(timeout=5)

    assert db.execute(allocate, first).fetchone() == plan
    assert db.execute("SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s",
                      (slot,)).fetchone() == (1,)
    assert_rejected(db, allocate, (*first[:-1],uuid4()), "22023", "conflicting_partner_pickup_allocation")
    assert_rejected(db, allocate, (*first[:6],"8"*64,*first[7:]), "22023", "conflicting_partner_pickup_allocation")
    assert_rejected(db, RESERVE, (first[0],lot,10), "22023", "stock_hold_replay_mismatch")
    assert db.execute("SELECT count(*) FROM marketplace.stock_reservations WHERE order_line_id=%s", (second[0],)).fetchone() == (0,)
    assert db.execute("SELECT organisation_id,quantity_available FROM marketplace.inventory_lots WHERE id=%s",
                      (lot,)).fetchone() == (seller,0)

    db.execute("UPDATE marketplace.orders SET order_status='PACKED' WHERE id=%s", (first_order,))
    handover = (uuid4(),plan[0],location,customer,operator,first[6])
    db.execute("UPDATE marketplace.partner_pickup_site_approvals SET approval_status='SUSPENDED' WHERE id=%s", (approval,))
    assert_rejected(db, complete, handover, "55000", "partner_pickup_site_not_approved")
    db.execute("UPDATE marketplace.partner_pickup_site_approvals SET approval_status='VERIFIED' WHERE id=%s", (approval,))
    db.execute("UPDATE marketplace.assisted_pickup_slots SET slot_status='SUSPENDED' WHERE id=%s", (slot,))
    assert_rejected(db, complete, handover, "55000", "assisted_pickup_slot_ineligible")
    db.execute("UPDATE marketplace.assisted_pickup_slots SET slot_status='OPEN' WHERE id=%s", (slot,))
    assert db.execute(complete, handover).fetchone()[1] == handover[0]
    db.execute("UPDATE marketplace.orders SET order_status='CANCELLED' WHERE id=%s", (first_order,))
    assert_rejected(db, RELEASE, (first[0],), "55000", "stock_hold_already_consumed")
    assert db.execute("SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s",
                      (slot,)).fetchone() == (1,)
    assert db.execute("SELECT organisation_id,quantity_available FROM marketplace.inventory_lots WHERE id=%s",
                      (lot,)).fetchone() == (seller,0)
    for role in ("anonymous","authenticated"):
        assert db.execute("""SELECT has_table_privilege(%s,'marketplace.partner_pickup_site_approvals','select'),
            has_function_privilege(%s,'marketplace.reserve_order_line_stock_at_location(uuid,uuid,integer,uuid)','execute'),
            has_function_privilege(%s,'marketplace.allocate_partner_pickup(uuid,uuid,uuid,uuid,uuid,uuid,text,timestamptz,integer,uuid)','execute')
            """, (role,role,role)).fetchone() == (False,False,False)

    # The second race uses different lots so the only shared limit is the pickup slot.
    lots = db.execute("""INSERT INTO marketplace.inventory_lots
        (organisation_id,product_sku_id,inventory_location_id,lot_code,lot_status,
         quantity_received,quantity_available,expires_on)
        SELECT %s,%s,%s,'Synthetic pickup capacity ' || position,'AVAILABLE',1,1,current_date+30
        FROM generate_series(1,2) position RETURNING id""", (seller,sku,location)).fetchall()
    slot = pickup_slot(1)
    first_order, first = request("PICKUP-CAPACITY-WINNER", "9"*64)
    second_order, second = request("PICKUP-CAPACITY-CONTENDER", "a"*64)
    first = (first[0],lots[0][0],*first[2:])
    second = (second[0],lots[1][0],*second[2:])
    future_slot = pickup_slot(1, opens_offset=20)
    assert_rejected(db, allocate, (*first[:-1],future_slot), "55000", "partner_pickup_slot_unavailable")
    assert db.execute("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",
                      (first[1],)).fetchone() == (1,)

    with (
        connect(application_name="pickup-capacity-contender", autocommit=True) as contender,
        connect(autocommit=True) as monitor,
        ThreadPoolExecutor(max_workers=1) as executor,
    ):
        with db.transaction():
            plan = db.execute(allocate, first).fetchone()
            outcome = executor.submit(assert_rejected, contender, allocate, second, "55000", "partner_pickup_slot_unavailable")
            wait_for_transaction_lock(monitor, outcome, "pickup-capacity-contender")
        outcome.result(timeout=5)

    assert db.execute("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",
                      (second[1],)).fetchone() == (1,)
    assert db.execute("SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s",
                      (slot,)).fetchone() == (0,)
    closeout = "SELECT * FROM marketplace.close_expired_assisted_pickup(%s,%s,%s,%s,%s,%s)"
    db.execute("UPDATE marketplace.orders SET order_status='PACKED' WHERE id=%s", (first_order,))
    db.execute("UPDATE marketplace.stock_reservations SET held_until=clock_timestamp()-interval '1 sec' WHERE id=%s", (plan[0],))
    expired = (uuid4(),plan[0],location,operator,True,"b"*64)
    assert db.execute(closeout, expired).fetchone() == db.execute(closeout, expired).fetchone()
    assert db.execute("SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s",
                      (slot,)).fetchone() == (1,)
    assert db.execute("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",
                      (first[1],)).fetchone() == (1,)

    second_plan = db.execute(allocate, second).fetchone()
    db.execute("UPDATE marketplace.orders SET order_status='PACKED' WHERE id=%s", (second_order,))
    db.execute("UPDATE marketplace.assisted_pickup_slots SET closes_at=clock_timestamp()-interval '1 sec' WHERE id=%s", (slot,))
    second_handover = (uuid4(),second_plan[0],location,customer,operator,second[6])
    assert_rejected(db, complete, second_handover, "55000", "assisted_pickup_slot_ineligible")
    assert db.execute(closeout, (uuid4(),second_plan[0],location,operator,True,"c"*64)).fetchone()[3] == "PICKUP_SLOT_ENDED"
    assert db.execute("SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s",
                      (slot,)).fetchone() == (1,)
    cancellation_slot = pickup_slot(1)
    cancellation_order, cancellation = request("PICKUP-CAPACITY-CANCELLED", "d"*64)
    cancellation = (cancellation[0],lots[0][0],*cancellation[2:-1],cancellation_slot)
    db.execute(allocate, cancellation)
    db.execute("UPDATE marketplace.orders SET order_status='CANCELLED' WHERE id=%s", (cancellation_order,))
    assert db.execute(RELEASE, (cancellation[0],)).fetchone() == db.execute(RELEASE, (cancellation[0],)).fetchone()
    assert db.execute("SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s",
                      (cancellation_slot,)).fetchone() == (1,)

    # A slot that expires while allocation is waiting on stock must roll back the reservation.
    brief_slot = pickup_slot(1)
    _, expiring = request("PICKUP-CAPACITY-EXPIRES-DURING-LOCK", "e"*64)
    expiring = (expiring[0],lots[0][0],*expiring[2:-1],brief_slot)
    with (
        connect(application_name="short-slot-contender", autocommit=True) as contender,
        connect(autocommit=True) as monitor,
        ThreadPoolExecutor(max_workers=1) as executor,
    ):
        db.execute("""UPDATE marketplace.assisted_pickup_slots SET closes_at = clock_timestamp() + interval '3 sec'
            WHERE id=%s""", (brief_slot,))
        with db.transaction():
            db.execute("SELECT id FROM marketplace.inventory_lots WHERE id=%s FOR UPDATE", (expiring[1],))
            outcome = executor.submit(assert_rejected, contender, allocate, expiring,
                                      "55000", "partner_pickup_slot_unavailable")
            wait_for_transaction_lock(monitor, outcome, "short-slot-contender")
            db.execute("SELECT pg_sleep(3)")
        outcome.result(timeout=5)
    assert db.execute("SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s",
                      (brief_slot,)).fetchone() == (1,)
    assert db.execute("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",
                      (expiring[1],)).fetchone() == (1,)
    assert db.execute("SELECT count(*) FROM marketplace.stock_reservations WHERE order_line_id=%s",
                      (expiring[0],)).fetchone() == (0,)
    print("PASS: pickup capacity and stock held atomically; no-show and cancellation restore once; completed pickup consumes capacity")

    print("PASS: partner-site and owner scope, canonical last-unit lock, stable replay, suspended handover gate")


def exercise_gaon_saathi_eligibility(db):
    districts = json.loads((DB_FILES.parent / "mp-administrative-master-v1.json").read_text(encoding="utf-8"))["districts"]
    codes = {district["ui_name"]: district["code"] for district in districts}
    assert len(codes) == len(set(codes.values())) == len(districts)
    with db.cursor() as cursor:
        cursor.executemany("INSERT INTO marketplace.gaon_saathi_district_reference VALUES (%s,%s)",
                           [(code, name) for name, code in codes.items()])
    district = codes["Ujjain"]
    other_district = codes["Indore"]
    site, organisation = db.execute("""SELECT id,organisation_id FROM marketplace.inventory_locations
        WHERE location_name='Synthetic return counter'""").fetchone()
    partner = db.execute("""SELECT id FROM marketplace.partner_profiles WHERE organisation_id=%s
        AND partner_type='COLLECTION' AND capability_status='ACTIVE' ORDER BY id LIMIT 1""", (organisation,)).fetchone()[0]
    member, unrelated, inventory_only, unassigned = uuid4(), uuid4(), uuid4(), uuid4()
    db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s),(%s),(%s),(%s)',
               (member,unrelated,inventory_only,unassigned))
    db.execute("""INSERT INTO marketplace.organisation_members (organisation_id,user_id,member_role,membership_status)
        VALUES (%s,%s,'PARTNER_OPERATOR','ACTIVE'),(%s,%s,'INVENTORY_OPERATOR','ACTIVE'),
               (%s,%s,'PARTNER_OPERATOR','ACTIVE')
        """, (organisation,member,organisation,inventory_only,organisation,unassigned))
    assignment = """INSERT INTO marketplace.gaon_saathi_operator_site_assignments
        (site_location_id,organisation_member_id)
        SELECT %s,id FROM marketplace.organisation_members WHERE organisation_id=%s AND user_id=%s"""
    db.execute(assignment, (site,organisation,member))
    area = db.execute("""INSERT INTO marketplace.service_areas
        (organisation_id,partner_profile_id,district,service_status,daily_capacity)
        VALUES (%s,%s,'Ujjain','ACTIVE',1) RETURNING id""", (organisation,partner)).fetchone()[0]

    def approve(kind, item, status, location=site):
        return db.execute("""INSERT INTO marketplace.gaon_saathi_request_approvals
            (site_location_id,service_area_id,lgd_district_code,request_kind,item_code,approval_status,policy_version)
            VALUES (%s,%s,%s,%s,%s,%s,'synthetic-site-policy-v1') RETURNING id
            """, (location,area,district,kind,item,status)).fetchone()[0]

    supply = approve("supplies", "school-notebooks", "VERIFIED")
    quote = approve("quote", "cycle-repair", "PENDING")
    check = "SELECT * FROM marketplace.eligible_gaon_saathi_request_sites(%s,%s,%s,%s)"
    input_record = (district,"supplies","school-notebooks",member)
    expected = [(supply,site,area,"synthetic-site-policy-v1")]
    assert db.execute(check,input_record).fetchall() == expected
    for invalid in (
        (other_district, *input_record[1:]),
        ("Ujjain", *input_record[1:]),
        (district,"supplies","cleaning-brush",member),
        (district,"quote","school-notebooks",member),
        (district,"quote","cycle-repair",member),
        (district,"supplies","pesticide",member),
        (*input_record[:3],unrelated),
        (*input_record[:3],inventory_only),
        (*input_record[:3],unassigned),
    ):
        assert db.execute(check,invalid).fetchall() == []
    db.execute("UPDATE marketplace.gaon_saathi_request_approvals SET approval_status='VERIFIED' WHERE id=%s", (quote,))
    assert db.execute(check,(district,"quote","cycle-repair",member)).fetchall() == [(quote,site,area,"synthetic-site-policy-v1")]
    with db.transaction(force_rollback=True):
        second_site, = db.execute("""INSERT INTO marketplace.inventory_locations
            (organisation_id,location_name,district,location_status)
            VALUES (%s,'Synthetic other Gaon Saathi counter','Ujjain','ACTIVE') RETURNING id
            """, (organisation,)).fetchone()
        second_approval = approve("supplies", "school-notebooks", "VERIFIED", second_site)
        db.execute(assignment, (second_site,organisation,unassigned))
        assert db.execute(check,input_record).fetchall() == expected
        assert db.execute(check,(*input_record[:3],unassigned)).fetchall() == [
            (second_approval,second_site,area,"synthetic-site-policy-v1")
        ]

    cases = [
        ("gaon_saathi_request_approvals", "approval_status", "SUSPENDED", "VERIFIED", "id", supply),
        ("inventory_locations", "location_status", "SUSPENDED", "ACTIVE", "id", site),
        ("inventory_locations", "district", "Indore", "Ujjain", "id", site),
        ("partner_profiles", "capability_status", "SUSPENDED", "ACTIVE", "id", partner),
        ("service_areas", "daily_capacity", 0, 1, "id", area),
        ("service_areas", "service_status", "PENDING", "ACTIVE", "id", area),
        ("service_areas", "district", "Indore", "Ujjain", "id", area),
        ("service_areas", "block_or_tehsil", "Ujjain", None, "id", area),
        ("service_areas", "pincode", "456001", None, "id", area),
        ("organisation_members", "membership_status", "SUSPENDED", "ACTIVE", "user_id", member),
    ]
    for table, column, blocked, restored, key, identifier in cases:
        update = sql.SQL("UPDATE marketplace.{} SET {}=%s WHERE {}=%s").format(
            sql.Identifier(table), sql.Identifier(column), sql.Identifier(key))
        db.execute(update,(blocked,identifier))
        assert db.execute(check,input_record).fetchall() == [], (table,column)
        db.execute(update,(restored,identifier))
    assert db.execute(check,input_record).fetchall() == expected
    for role in ("anonymous","authenticated"):
        assert db.execute("""SELECT has_table_privilege(%s,'marketplace.gaon_saathi_request_approvals','select'),
            has_table_privilege(%s,'marketplace.gaon_saathi_operator_site_assignments','select'),
            has_table_privilege(%s,'marketplace.active_gaon_saathi_request_approvals','select'),
            has_function_privilege(%s,'marketplace.eligible_gaon_saathi_request_sites(text,text,text,uuid)','execute')
            """, (role,role,role,role)).fetchone() == (False,False,False,False)
    print("PASS: Gaon Saathi canonical district, explicit operator site assignments, item capability and fail-closed coverage")


def exercise_gaon_saathi_consented_draft(db, connect):
    start = "SELECT marketplace.start_my_gaon_saathi_draft(%s,%s,%s,%s,%s)"
    prepare = "SELECT marketplace.prepare_gaon_saathi_draft(%s,%s)"
    review = "SELECT * FROM marketplace.read_my_gaon_saathi_draft(%s)"
    consent = "SELECT marketplace.consent_to_my_gaon_saathi_draft(%s,%s,%s,%s,%s)"
    eligibility = "SELECT approval_id FROM marketplace.my_gaon_saathi_request_eligibility(%s,%s,%s)"
    approval, district, site_policy = db.execute("""SELECT id, lgd_district_code, policy_version
        FROM marketplace.gaon_saathi_request_approvals WHERE item_code='school-notebooks'""").fetchone()
    operator, member_id, site = db.execute("""SELECT member.user_id, member.id, assignment.site_location_id
        FROM marketplace.gaon_saathi_request_approvals approval
        JOIN marketplace.gaon_saathi_operator_site_assignments assignment ON assignment.site_location_id=approval.site_location_id
        JOIN marketplace.organisation_members member ON member.id=assignment.organisation_member_id
        WHERE approval.id=%s AND assignment.revoked_at IS NULL""", (approval,)).fetchone()
    unassigned, = db.execute("""SELECT candidate.user_id
        FROM marketplace.organisation_members member
        JOIN marketplace.organisation_members candidate USING (organisation_id)
        WHERE member.id=%s AND candidate.id<>member.id AND candidate.member_role='PARTNER_OPERATOR'
        """, (member_id,)).fetchone()
    customer, other_customer = uuid4(), uuid4()
    db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s),(%s)', (customer,other_customer))
    draft = uuid4()
    notice = "GRAMSETU-GAON-SAATHI-DRAFT-PRIVACY-1.0"
    initial = (draft,approval,district,"supplies","school-notebooks")
    confirmed = (draft,3,site_policy,notice,True)

    def sign_in(connection, actor):
        connection.execute("SET ROLE authenticated")
        connection.execute("SELECT set_config('request.jwt.claim.sub',%s,false)", (str(actor),))

    with (connect(autocommit=True) as c, connect(autocommit=True) as op,
          connect(autocommit=True) as other, connect(autocommit=True) as other_operator):
        for connection, actor in ((c,customer),(op,operator),(other,other_customer),(other_operator,unassigned)):
            sign_in(connection,actor)
        assert op.execute(eligibility,initial[2:]).fetchall() == [(approval,)]
        assert c.execute(eligibility,initial[2:]).fetchall() == []
        exercise_read_load(connect, "Gaon Saathi operator eligibility", eligibility, initial[2:], [(approval,)],
                           actor=operator)
        assert c.execute(start,initial).fetchone() == (draft,)
        assert c.execute(start,initial).fetchone() == (draft,)
        db.execute("UPDATE marketplace.inventory_locations SET location_status='SUSPENDED' WHERE id=%s", (site,))
        closed_draft = uuid4()
        assert_rejected(c,start,(closed_draft,*initial[1:]),"42501","gaon_saathi_draft_unavailable")
        assert c.execute(start,initial).fetchone() == (draft,)
        assert c.execute(review,(closed_draft,)).fetchone() is None
        db.execute("UPDATE marketplace.inventory_locations SET location_status='ACTIVE' WHERE id=%s", (site,))
        assert_rejected(c,start,(*initial[:4],"cloth-bag"),"22023","conflicting_gaon_saathi_draft")
        assert_rejected(op,start,initial,"42501","gaon_saathi_draft_unavailable")
        assert c.execute(review,(draft,)).fetchone()[-1] == "AWAITING_OPERATOR"
        assert other.execute(review,(draft,)).fetchone() is None
        assert_rejected(other,prepare,(draft,3),"55000","gaon_saathi_draft_site_ineligible")
        assert_rejected(other_operator,prepare,(draft,3),"55000","gaon_saathi_draft_site_ineligible")
        assert_rejected(c,prepare,(draft,3),"42501","gaon_saathi_draft_unavailable")
        assert_rejected(c,consent,confirmed,"22023","gaon_saathi_draft_consent_mismatch")
        assert_rejected(op,prepare,(draft,0),"22023","invalid_gaon_saathi_draft_quantity")
        assert op.execute(prepare,(draft,3)).fetchone() == (draft,)
        assert op.execute(prepare,(draft,3)).fetchone() == (draft,)
        assert_rejected(op,prepare,(draft,4),"22023","conflicting_gaon_saathi_draft")
        assert c.execute(review,(draft,)).fetchone() == (draft,district,"supplies","school-notebooks",
                                                         3,site_policy,"READY_FOR_REVIEW")
        assert op.execute(review,(draft,)).fetchone() is None
        assert_rejected(op,consent,confirmed,"42501","gaon_saathi_draft_unavailable")
        assert_rejected(other,consent,confirmed,"42501","gaon_saathi_draft_unavailable")
        assert_rejected(c,consent,(*confirmed[:4],False),"22023","gaon_saathi_draft_consent_mismatch")
        assert_rejected(c,consent,(draft,4,site_policy,notice,True),"22023","gaon_saathi_draft_consent_mismatch")
        assert_rejected(c,consent,(*confirmed[:3],"earlier-notice",True),"22023","gaon_saathi_draft_consent_mismatch")

        set_revocation = """UPDATE marketplace.gaon_saathi_operator_site_assignments SET revoked_at=%s
            WHERE site_location_id=%s AND organisation_member_id=%s"""
        revoked_at, = db.execute("SELECT clock_timestamp()").fetchone()
        db.execute(set_revocation, (revoked_at,site,member_id))
        assert op.execute(eligibility,initial[2:]).fetchall() == []
        assert_rejected(op,prepare,(draft,3),"55000","gaon_saathi_draft_site_ineligible")
        assert_rejected(c,consent,confirmed,"55000","gaon_saathi_draft_site_ineligible")
        db.execute(set_revocation, (None,site,member_id))

        db.execute("UPDATE marketplace.gaon_saathi_request_approvals SET approval_status='SUSPENDED' WHERE id=%s",
                   (approval,))
        assert_rejected(c,consent,confirmed,"55000","gaon_saathi_draft_site_ineligible")
        db.execute("""UPDATE marketplace.gaon_saathi_request_approvals SET approval_status='VERIFIED',
            policy_version='changed-site-policy' WHERE id=%s""", (approval,))
        assert_rejected(c,consent,confirmed,"55000","gaon_saathi_draft_policy_changed")
        db.execute("UPDATE marketplace.gaon_saathi_request_approvals SET policy_version=%s WHERE id=%s",
                   (site_policy,approval))
        with (
            connect(application_name="gaonsaathi-consent-contender",autocommit=True) as contender,
            connect(autocommit=True) as monitor,
            ThreadPoolExecutor(max_workers=1) as executor,
        ):
            sign_in(contender,customer)

            def replay():
                return contender.execute(consent,confirmed).fetchone()

            with c.transaction():
                consent_id = c.execute(consent,confirmed).fetchone()
                outcome = executor.submit(replay)
                wait_for_transaction_lock(monitor,outcome,"gaonsaathi-consent-contender")
            assert outcome.result(timeout=5) == consent_id

        assert c.execute(review,(draft,)).fetchone()[-1] == "CONSENT_RECORDED"
        assert_rejected(op,"SELECT * FROM marketplace.gaon_saathi_assisted_drafts",(),"42501")
        assert_rejected(c,"UPDATE marketplace.gaon_saathi_assisted_drafts SET quantity=1",(),"42501")
        quote_id = db.execute("""SELECT id FROM marketplace.gaon_saathi_request_approvals
            WHERE item_code='cycle-repair'""").fetchone()[0]
        quote_draft = uuid4()
        c.execute(start,(quote_draft,quote_id,district,"quote","cycle-repair"))
        assert_rejected(op,prepare,(quote_draft,1),"22023","invalid_gaon_saathi_draft_quantity")
        assert op.execute(prepare,(quote_draft,None)).fetchone() == (quote_draft,)
        assert c.execute(review,(quote_draft,)).fetchone()[4:] == (None,site_policy,"READY_FOR_REVIEW")
    assert db.execute("""SELECT id,user_id,notice_version,consent_state FROM marketplace.consent_records
        WHERE purpose='GAON_SAATHI_DRAFT_REVIEW'""").fetchall() == [(consent_id[0],customer,notice,"GRANTED")]
    assert db.execute("""SELECT has_function_privilege('anonymous',
        'marketplace.start_my_gaon_saathi_draft(uuid,uuid,text,text,text)','execute')
        """).fetchone() == (False,)
    print("PASS: authenticated operator and customer separation; approved draft review; changed policy denied; one consent on replay")


def exercise_collective_gaon_quotes(db, connect):
    approval, district, policy, operator = db.execute("""
        SELECT approval.id,approval.lgd_district_code,approval.policy_version,member.user_id
        FROM marketplace.gaon_saathi_request_approvals approval
        JOIN marketplace.gaon_saathi_operator_site_assignments assignment
          ON assignment.site_location_id=approval.site_location_id AND assignment.revoked_at IS NULL
        JOIN marketplace.organisation_members member ON member.id=assignment.organisation_member_id
        WHERE approval.item_code='school-notebooks' AND approval.approval_status='VERIFIED'
        LIMIT 1
    """).fetchone()
    supplier, = db.execute("""
        SELECT organisation_id FROM marketplace.seller_profiles WHERE verification_status='VERIFIED' LIMIT 1
    """).fetchone()
    actors = [uuid4(), uuid4(), uuid4()]
    draft_a, draft_b = sorted([uuid4(), uuid4()])
    for actor in actors:
        db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s)', (actor,))

    commerce = ("orders", "stock_reservations", "payments", "sandbox_capture_journal", "outbox_events")

    def counts():
        return tuple(db.execute(sql.SQL("SELECT count(*) FROM marketplace.{}").format(sql.Identifier(table)))
                     .fetchone()[0] for table in commerce)

    def auth(connection, actor):
        connection.execute("SET ROLE authenticated")
        connection.execute("SELECT set_config('request.jwt.claim.sub',%s,false)", (str(actor),))

    def shown(connection):
        return connection.execute("SELECT * FROM marketplace.list_my_gaon_collective_quotes()").fetchall()

    def accept_args(row):
        return row[0], row[1], row[4], row[5], row[6]

    write = "SELECT marketplace.write_gaon_collective_quote(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)"
    accept = "SELECT marketplace.accept_my_gaon_collective_quote(%s,%s,%s,%s,%s)"
    before = counts()
    with (connect(autocommit=True) as a, connect(autocommit=True) as b,
          connect(autocommit=True) as centre, connect(autocommit=True) as outsider):
        for connection, actor in zip((a,b,centre,outsider), (*actors[:2],operator,actors[2])):
            auth(connection,actor)
        for farmer, draft, quantity in ((a,draft_a,2),(b,draft_b,3)):
            farmer.execute("SELECT marketplace.start_my_gaon_saathi_draft(%s,%s,%s,'supplies','school-notebooks')",
                           (draft,approval,district))
            centre.execute("SELECT marketplace.prepare_gaon_saathi_draft(%s,%s)", (draft,quantity))
            farmer.execute("SELECT marketplace.consent_to_my_gaon_saathi_draft(%s,%s,%s,%s,true)",
                           (draft,quantity,policy,"GRAMSETU-GAON-SAATHI-DRAFT-PRIVACY-1.0"))
        inputs, = centre.execute("SELECT marketplace.list_gaon_collective_centre_inputs()").fetchone()
        assert {str(draft_a), str(draft_b)} <= {row["id"] for row in inputs["drafts"]}
        assert str(supplier) in {row["id"] for row in inputs["suppliers"]}
        assert outsider.execute("SELECT marketplace.list_gaon_collective_centre_inputs()").fetchone()[0]["drafts"] == []
        now = datetime.now(timezone.utc)
        pickup = now + timedelta(days=1)
        valid = now + timedelta(hours=1)
        args = (draft_a,draft_b,None,supplier,"Synthetic written offer",2000,3000,pickup,
                pickup + timedelta(hours=1),valid)
        assert_rejected(outsider,write,args,"42501","gaon_collective_unavailable")
        first, = centre.execute(write,args).fetchone()
        assert shown(outsider) == []
        row_a, = shown(a)
        row_b, = shown(b)
        assert row_a[1:9] == (draft_a,"school-notebooks",2,2000,pickup,valid,1,"OFFERED")
        assert row_b[1:9] == (draft_b,"school-notebooks",3,3000,pickup + timedelta(hours=1),valid,1,"OFFERED")
        assert row_a[-1] == row_b[-1] and row_a[-1]
        assert_rejected(a,accept,accept_args(row_b),"42501","gaon_collective_unavailable")
        assert a.execute(accept,accept_args(row_a)).fetchone() == (first,)
        assert a.execute(accept,accept_args(row_a)).fetchone() == (first,)
        assert shown(a)[0][-2] == "ACCEPTED" and shown(b)[0][-2] == "OFFERED"
        assert b.execute(accept,accept_args(row_b)).fetchone() == (first,)
        price_change = (draft_a,draft_b,first,supplier,"Synthetic revised price",2300,*args[6:])
        second, = centre.execute(write,price_change).fetchone()
        assert shown(a)[0][-2] == shown(b)[0][-2] == "OFFERED"
        assert_rejected(a,accept,accept_args(row_a),"22023","gaon_collective_terms_changed")
        assert_rejected(centre,write,price_change,"22023","gaon_collective_terms_changed")
        a.execute(accept,accept_args(shown(a)[0]))
        new_pickup = pickup + timedelta(minutes=30)
        short_valid = datetime.now(timezone.utc) + timedelta(seconds=2)
        third_args = (draft_a,draft_b,second,supplier,"Synthetic revised pickup",2300,3000,
                      new_pickup,args[8],short_valid)
        third, = centre.execute(write,third_args).fetchone()
        assert shown(a)[0][-2] == "OFFERED"
        reviewed = accept_args(shown(a)[0])
        assert a.execute(accept,reviewed).fetchone() == (third,)
        db.execute("SELECT pg_sleep(2.1)")
        assert shown(a)[0][-2] == shown(b)[0][-2] == "EXPIRED"
        assert_rejected(a,accept,reviewed,"22023","gaon_collective_terms_changed")
        assert_rejected(b,accept,accept_args(shown(b)[0]),"22023","gaon_collective_terms_changed")
        assert_rejected(a,"SELECT * FROM marketplace.gaon_collective_quotes",(),"42501")
    assert counts() == before
    assert db.execute("SELECT count(*) FROM marketplace.gaon_collective_acceptances").fetchone() == (4,)
    print("PASS #29 RPC: consented centre drafts, scoped terms and replay, revision and expiry, zero commerce/outbox writes")


def exercise_support_triage(db, connect):
    triage = "SELECT * FROM marketplace.record_support_triage_action(%s,%s,%s,%s,%s,%s)"
    queue = "SELECT * FROM marketplace.support_triage_queue(%s)"
    first, second, admin, customer, revoked = (uuid4() for _ in range(5))
    db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s),(%s),(%s),(%s),(%s)',
               (first,second,admin,customer,revoked))
    db.execute("""INSERT INTO marketplace.platform_roles (user_id,platform_role,revoked_at)
        VALUES (%s,'SUPPORT',NULL),(%s,'SUPPORT',NULL),(%s,'OPERATIONS_ADMIN',NULL),(%s,'SUPPORT',clock_timestamp())
        """, (first,second,admin,revoked))
    ticket, urgent = [db.execute("""INSERT INTO marketplace.support_tickets(created_by,subject,description)
        VALUES (%s,%s,'Synthetic body excluded from the queue') RETURNING id
        """, (customer,label)).fetchone()[0] for label in ("Synthetic collection concern","Synthetic service concern")]
    outbox_count = db.execute("SELECT count(*) FROM marketplace.outbox_events").fetchone()

    def sign_in(connection, actor):
        connection.execute("SET ROLE authenticated")
        connection.execute("SELECT set_config('request.jwt.claim.sub',%s,false)", (str(actor),))

    def action(target, revision, name, assigned=None, priority=None):
        return (uuid4(),target,revision,name,assigned,priority)

    with (
        connect(autocommit=True) as staff,
        connect(application_name="support-contender",autocommit=True) as contender,
        connect(autocommit=True) as supervisor,
        connect(autocommit=True) as requester,
        connect(autocommit=True) as former_staff,
        connect(autocommit=True) as monitor,
        ThreadPoolExecutor(max_workers=1) as executor,
    ):
        for conn, actor in ((staff,first),(contender,second),(supervisor,admin),(requester,customer),(former_staff,revoked)):
            sign_in(conn,actor)
        assert_rejected(requester,queue,(20,),"42501","support_triage_not_authorised")
        assert_rejected(former_staff,queue,(20,),"42501","support_triage_not_authorised")
        assert_rejected(staff,queue,(101,),"22023","invalid_support_triage_limit")
        assert_rejected(staff,triage,action(ticket,0,"ASSIGN",assigned=second),
                        "42501","support_assignment_not_authorised")
        assert_rejected(supervisor,triage,action(ticket,0,"ASSIGN",assigned=revoked),
                        "55000","support_assignee_inactive")

        supervisor.execute(triage,action(urgent,0,"SET_PRIORITY",priority="URGENT"))
        assert [row[0] for row in staff.execute(queue,(20,)).fetchall()] == [urgent,ticket]
        assert staff.execute("SELECT subject FROM marketplace.support_tickets WHERE id=%s",(ticket,)).fetchone() is None
        assert requester.execute("SELECT subject FROM marketplace.support_tickets WHERE id=%s",(ticket,)).fetchone() == (
            "Synthetic collection concern",)

        claim = action(ticket,0,"ASSIGN",assigned=first)
        with staff.transaction():
            saved = staff.execute(triage,claim).fetchone()
            losing_claim = executor.submit(assert_rejected,contender,triage,action(ticket,0,"ASSIGN",assigned=second),
                                           "42501","support_ticket_unavailable")
            wait_for_transaction_lock(monitor,losing_claim,"support-contender")
        losing_claim.result(timeout=5)

        assert staff.execute(triage,claim).fetchone() == saved
        assert contender.execute("SELECT subject FROM marketplace.support_tickets WHERE id=%s",(ticket,)).fetchone() is None
        assert staff.execute("SELECT subject FROM marketplace.support_tickets WHERE id=%s",(ticket,)).fetchone() == (
            "Synthetic collection concern",)
        assert [row[0] for row in contender.execute(queue,(20,)).fetchall()] == [urgent]
        assert [row[0] for row in supervisor.execute(queue,(20,)).fetchall()] == [urgent,ticket]
        assert_rejected(staff,triage,(claim[0],ticket,0,"START",None,None),"22023","conflicting_support_triage_replay")
        assert_rejected(staff,triage,action(ticket,0,"START"),"55000","stale_support_triage_revision")
        assert_rejected(staff,triage,action(ticket,1,"CLOSE"),"55000","invalid_support_ticket_transition")
        assert_rejected(staff,"UPDATE marketplace.support_tickets SET ticket_status='CLOSED'",(),"42501")

        for revision, (name, expected_status) in enumerate((
            ("START","IN_PROGRESS"),("WAIT_CUSTOMER","WAITING_CUSTOMER"),("RESUME","IN_PROGRESS"),
            ("RESOLVE","RESOLVED"),("CLOSE","CLOSED")
        ),start=1):
            event = staff.execute(triage,action(ticket,revision,name)).fetchone()
            assert event[8] == expected_status
        assert [row[0] for row in staff.execute(queue,(20,)).fetchall()] == [urgent]
        assert_rejected(staff,triage,action(ticket,6,"SET_PRIORITY",priority="HIGH"),
                        "55000","invalid_support_ticket_transition")
        assert_rejected(staff,"SELECT * FROM marketplace.support_ticket_triage_events",(),"42501")
        assert supervisor.execute("""SELECT next_assignee_id
            FROM marketplace.record_support_triage_action(%s,%s,%s,%s,%s,%s)
            """,action(urgent,1,"ASSIGN",assigned=second)).fetchone() == (second,)
        assert staff.execute(queue,(20,)).fetchall() == []
        assert contender.execute("SELECT subject FROM marketplace.support_tickets WHERE id=%s",(urgent,)).fetchone() == (
            "Synthetic service concern",)


    assert db.execute("""SELECT ticket_status,triage_revision,assigned_to FROM marketplace.support_tickets
        WHERE id=%s""",(ticket,)).fetchone() == ("CLOSED",6,first)
    assert db.execute("""SELECT count(*),count(DISTINCT expected_revision) FROM marketplace.support_ticket_triage_events
        WHERE support_ticket_id=%s""",(ticket,)).fetchone() == (6,6)
    assert_rejected(db,"DELETE FROM marketplace.support_ticket_triage_events",(),
                    "55000","support_ticket_triage_events_is_append_only")
    assert db.execute("SELECT count(*) FROM marketplace.outbox_events").fetchone() == outbox_count
    assert db.execute("""SELECT has_function_privilege('anonymous','marketplace.support_triage_queue(integer)','execute'),
        has_function_privilege('anonymous','marketplace.record_support_triage_action(uuid,uuid,integer,text,uuid,text)','execute')
        """).fetchone() == (False,False)
    print("PASS: support queue and data scope; concurrent claim once; revision and transition checks; no outbound events")


def exercise_support_notification_dry_run(db, connect):
    evaluate = "SELECT * FROM marketplace.evaluate_support_notification_dry_run(%s,%s,%s,%s)"
    triage = "SELECT event_id FROM marketplace.record_support_triage_action(%s,%s,%s,%s,%s,%s)"
    customer, agent, unrelated = uuid4(), uuid4(), uuid4()
    db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s),(%s),(%s)', (customer,agent,unrelated))
    db.execute("""INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES (%s,'SUPPORT')""", (agent,))
    ticket = db.execute("""INSERT INTO marketplace.support_tickets(created_by,subject,description)
        VALUES (%s,'Synthetic notification candidate','Synthetic body') RETURNING id""", (customer,)).fetchone()[0]
    outbox_before = db.execute("SELECT count(*) FROM marketplace.outbox_events").fetchone()
    notice = "GRAMSETU-SUPPORT-UPDATES-PRIVACY-1.0"

    def record_consent(subject, purpose, version=notice, status="GRANTED", at=None):
        return db.execute("""INSERT INTO marketplace.consent_records(user_id,purpose,notice_version,consent_state,recorded_at)
            VALUES (%s,%s,%s,%s,COALESCE(%s,clock_timestamp())) RETURNING id,recorded_at
            """, (subject,purpose,version,status,at)).fetchone()

    with connect(autocommit=True) as staff:
        staff.execute("SET ROLE authenticated")
        staff.execute("SELECT set_config('request.jwt.claim.sub',%s,false)", (str(agent),))
        assigned = staff.execute(triage,(uuid4(),ticket,0,"ASSIGN",agent,None)).fetchone()[0]
        staff.execute(triage,(uuid4(),ticket,1,"START",None,None))
        waiting = staff.execute(triage,(uuid4(),ticket,2,"WAIT_CUSTOMER",None,None)).fetchone()[0]

        def args(channel="EMAIL", purpose="SUPPORT_TICKET_UPDATE", event=waiting):
            return (uuid4(),event,channel,purpose)

        assert db.execute(evaluate,args(event=assigned)).fetchone()[4] == "STALE_OR_UNSUPPORTED_EVENT"
        assert db.execute(evaluate,args(purpose="MARKETING")).fetchone()[4] == "PURPOSE_BLOCKED"
        assert db.execute(evaluate,args()).fetchone()[4] == "RECIPIENT_INVALID"
        db.execute("""INSERT INTO marketplace.notification_dry_run_recipients(user_id,channel,fixture_destination_valid)
            VALUES (%s,'EMAIL',true),(%s,'SMS',false)""", (customer,customer))
        record_consent(unrelated,"SUPPORT_TICKET_UPDATE_EMAIL")
        record_consent(customer,"MARKETING_EMAIL")
        assert db.execute(evaluate,args()).fetchone()[4] == "CONSENT_MISSING"
        assert db.execute(evaluate,args(channel="SMS")).fetchone()[4] == "RECIPIENT_INVALID"
        record_consent(customer,"SUPPORT_TICKET_UPDATE_EMAIL",version="previous-notice")
        assert db.execute(evaluate,args()).fetchone()[4] == "NOTICE_MISMATCH"
        grant_id, granted_at = record_consent(customer,"SUPPORT_TICKET_UPDATE_EMAIL")

        first = args()
        with (
            connect(application_name="notification-dry-run-contender",autocommit=True) as contender,
            connect(autocommit=True) as monitor,
            ThreadPoolExecutor(max_workers=1) as executor,
        ):
            def check_duplicate():
                return contender.execute(evaluate,args()).fetchone()

            with db.transaction():
                accepted = db.execute(evaluate,first).fetchone()
                outcome = executor.submit(check_duplicate)
                wait_for_transaction_lock(monitor,outcome,"notification-dry-run-contender")
            duplicate = outcome.result(timeout=5)
        assert accepted[4:7] == ("ELIGIBLE_IN_DRY_RUN",grant_id,None)
        assert duplicate[4:7] == ("DUPLICATE",grant_id,first[0])
        assert db.execute(evaluate,first).fetchone() == accepted
        assert_rejected(db,evaluate,(*first[:2],"SMS",first[3]),"22023","conflicting_support_notification_dry_run")
        db.execute("""UPDATE marketplace.notification_dry_run_recipients SET fixture_destination_valid=true
            WHERE user_id=%s AND channel='SMS'""", (customer,))
        assert db.execute(evaluate,args(channel="SMS")).fetchone()[4] == "CONSENT_MISSING"
        sms_grant, _ = record_consent(customer,"SUPPORT_TICKET_UPDATE_SMS")
        assert db.execute(evaluate,args(channel="SMS")).fetchone()[4:7] == ("ELIGIBLE_IN_DRY_RUN",sms_grant,None)


        withdrawn_id, _ = record_consent(customer,"SUPPORT_TICKET_UPDATE_EMAIL",status="WITHDRAWN",at=granted_at)
        assert db.execute(evaluate,args()).fetchone()[4:7] == ("CONSENT_WITHDRAWN",withdrawn_id,None)
        assert db.execute(evaluate,first).fetchone() == accepted
        staff.execute(triage,(uuid4(),ticket,3,"RESUME",None,None))
        staff.execute(triage,(uuid4(),ticket,4,"WAIT_CUSTOMER",None,None))
        assert db.execute(evaluate,args()).fetchone()[4] == "STALE_OR_UNSUPPORTED_EVENT"
        assert_rejected(staff,evaluate,args(),"42501")

    assert_rejected(db,"DELETE FROM marketplace.support_notification_dry_runs",(),
                    "55000","support_notification_dry_runs_is_append_only")
    assert db.execute("SELECT count(*) FROM marketplace.outbox_events").fetchone() == outbox_before
    assert db.execute("""SELECT has_table_privilege('anonymous','marketplace.support_notification_dry_runs','select'),
        has_function_privilege('anonymous','marketplace.evaluate_support_notification_dry_run(uuid,uuid,text,text)','execute')
        """).fetchone() == (False,False)
    print("PASS: notification dry-run purpose, channel-specific consent, opt-out, stale event and concurrent duplicate; outbox untouched")


def exercise_notification_failure_simulation(db, connect):
    evaluate = "SELECT * FROM marketplace.evaluate_support_notification_dry_run(%s,%s,%s,%s)"
    triage = "SELECT event_id FROM marketplace.record_support_triage_action(%s,%s,%s,%s,%s,%s)"
    simulate = """SELECT event_id,attempt_number,result,reason,next_simulated_attempt_at
        FROM marketplace.record_support_notification_simulation(%s,%s,%s,%s)"""
    queue = "SELECT * FROM marketplace.support_notification_simulation_review_queue(%s)"
    agent, other_agent, supervisor = uuid4(), uuid4(), uuid4()
    db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s),(%s),(%s)', (agent,other_agent,supervisor))
    db.execute("""INSERT INTO marketplace.platform_roles(user_id,platform_role)
        VALUES (%s,'SUPPORT'),(%s,'SUPPORT'),(%s,'OPERATIONS_ADMIN')""", (agent,other_agent,supervisor))
    outbox_before = db.execute("SELECT count(*) FROM marketplace.outbox_events").fetchone()
    notice = "GRAMSETU-SUPPORT-UPDATES-PRIVACY-1.0"
    simulated_start = datetime(2026,12,18,12,tzinfo=timezone.utc)

    def sign_in(connection, actor):
        connection.execute("SET ROLE authenticated")
        connection.execute("SELECT set_config('request.jwt.claim.sub',%s,false)", (str(actor),))

    with (
        connect(autocommit=True) as staff,
        connect(autocommit=True) as outsider,
        connect(autocommit=True) as admin,
    ):
        for connection, actor in ((staff,agent),(outsider,other_agent),(admin,supervisor)):
            sign_in(connection,actor)

        def candidate():
            customer = uuid4()
            db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s)', (customer,))
            ticket = db.execute("""INSERT INTO marketplace.support_tickets(created_by,subject,description)
                VALUES (%s,'Synthetic simulation case','Synthetic body') RETURNING id""", (customer,)).fetchone()[0]
            staff.execute(triage,(uuid4(),ticket,0,"ASSIGN",agent,None))
            staff.execute(triage,(uuid4(),ticket,1,"START",None,None))
            waiting = staff.execute(triage,(uuid4(),ticket,2,"WAIT_CUSTOMER",None,None)).fetchone()[0]
            db.execute("""INSERT INTO marketplace.notification_dry_run_recipients(user_id,channel,fixture_destination_valid)
                VALUES (%s,'EMAIL',true)""", (customer,))
            db.execute("""INSERT INTO marketplace.consent_records(user_id,purpose,notice_version,consent_state)
                VALUES (%s,'SUPPORT_TICKET_UPDATE_EMAIL',%s,'GRANTED')""", (customer,notice))
            decision = db.execute(evaluate,(uuid4(),waiting,"EMAIL","SUPPORT_TICKET_UPDATE")).fetchone()
            assert decision[4] == "ELIGIBLE_IN_DRY_RUN"
            return decision[0], ticket, customer

        eligible, ticket, _ = candidate()
        attempt = (uuid4(),eligible,simulated_start,"TRANSIENT_FAILURE")
        with (
            connect(application_name="notification-simulation-contender",autocommit=True) as contender,
            connect(autocommit=True) as monitor,
            ThreadPoolExecutor(max_workers=1) as executor,
        ):
            def replay():
                return contender.execute(simulate,attempt).fetchone()

            with db.transaction():
                first = db.execute(simulate,attempt).fetchone()
                outcome = executor.submit(replay)
                wait_for_transaction_lock(monitor,outcome,"notification-simulation-contender")
            assert outcome.result(timeout=5) == first
        assert first[1:] == (1,"RETRY_SCHEDULED","TRANSIENT_FAILURE",simulated_start+timedelta(minutes=1))
        assert_rejected(db,simulate,(*attempt[:3],"PERMANENT_FAILURE"),
                        "22023","conflicting_support_notification_simulation")
        assert_rejected(db,simulate,(uuid4(),eligible,simulated_start,"TRANSIENT_FAILURE"),
                        "55000","support_notification_simulation_retry_not_due")
        second = db.execute(simulate,(uuid4(),eligible,first[4],"TRANSIENT_FAILURE")).fetchone()
        assert second[1:] == (2,"RETRY_SCHEDULED","TRANSIENT_FAILURE",simulated_start+timedelta(minutes=6))
        third = db.execute(simulate,(uuid4(),eligible,second[4],"TRANSIENT_FAILURE")).fetchone()
        assert third[1:] == (3,"STAFF_REVIEW","RETRY_LIMIT_REACHED",None)
        assert_rejected(db,simulate,(uuid4(),eligible,second[4]+timedelta(hours=1),"SIMULATED_SUCCESS"),
                        "55000","support_notification_simulation_finished")

        unknown, _, _ = candidate()
        assert db.execute(simulate,(uuid4(),unknown,simulated_start,"OUTCOME_UNKNOWN")).fetchone()[2:4] == (
            "STAFF_REVIEW","OUTCOME_UNKNOWN")
        permanent, _, _ = candidate()
        assert db.execute(simulate,(uuid4(),permanent,simulated_start,"PERMANENT_FAILURE")).fetchone()[2:4] == (
            "STAFF_REVIEW","PERMANENT_FAILURE")
        success, _, _ = candidate()
        assert db.execute(simulate,(uuid4(),success,simulated_start,"SIMULATED_SUCCESS")).fetchone()[2:4] == (
            "SIMULATED_SUCCESS","SIMULATED_SUCCESS")

        revoked, _, revoked_customer = candidate()
        pending = db.execute(simulate,(uuid4(),revoked,simulated_start,"TRANSIENT_FAILURE")).fetchone()
        db.execute("""INSERT INTO marketplace.consent_records(user_id,purpose,notice_version,consent_state)
            VALUES (%s,'SUPPORT_TICKET_UPDATE_EMAIL',%s,'WITHDRAWN')""", (revoked_customer,notice))
        assert db.execute(simulate,(uuid4(),revoked,pending[4],"SIMULATED_SUCCESS")).fetchone()[2:4] == (
            "SUPPRESSED","ELIGIBILITY_LOST")
        assert db.execute("""SELECT dry.result FROM marketplace.support_notification_simulation_events event
            JOIN marketplace.support_notification_dry_runs dry ON dry.attempt_id = event.eligibility_recheck_id
            WHERE event.eligible_dry_run_id=%s AND event.attempt_number=2
            """, (revoked,)).fetchone() == ("CONSENT_WITHDRAWN",)

        escalations = staff.execute(queue,(20,)).fetchall()
        assert {row[3] for row in escalations} == {"RETRY_LIMIT_REACHED","PERMANENT_FAILURE","OUTCOME_UNKNOWN"}
        assert any(row[:4] == (third[0],ticket,"EMAIL","RETRY_LIMIT_REACHED") for row in escalations)
        assert outsider.execute(queue,(20,)).fetchall() == []
        assert admin.execute(queue,(20,)).fetchall() == escalations
        assert_rejected(staff,simulate,attempt,"42501")
        assert_rejected(staff,"SELECT * FROM marketplace.support_notification_simulation_events",(),"42501")
    assert_rejected(db,"DELETE FROM marketplace.support_notification_simulation_events",(),
                    "55000","support_notification_simulation_events_is_append_only")
    assert db.execute("SELECT count(*) FROM marketplace.outbox_events").fetchone() == outbox_before
    print("PASS: simulated backoff, retry cap, ambiguous and permanent escalation, opt-out before retry, no provider or outbox")


def exercise_listing_draft_review(db, connect):
    author, reviewer, wrong_site = (uuid4() for _ in range(3))
    db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s),(%s),(%s)', (author, reviewer, wrong_site))
    organisation, = db.execute("""INSERT INTO marketplace.organisations
        (organisation_type,public_name,organisation_status,created_by)
        VALUES ('SELLER','Synthetic listing draft seller','ACTIVE',%s) RETURNING id""", (author,)).fetchone()
    db.execute("""INSERT INTO marketplace.seller_profiles(organisation_id,verification_status)
        VALUES (%s,'VERIFIED')""", (organisation,))
    db.execute("""INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status)
        VALUES (%s,%s,'SELLER_OPERATOR','ACTIVE'),(%s,%s,'SELLER_OPERATOR','ACTIVE')""",
        (organisation, author, organisation, wrong_site))
    location, other_location = [db.execute("""INSERT INTO marketplace.inventory_locations
        (organisation_id,location_name,district,location_status)
        VALUES (%s,%s,'Ujjain','ACTIVE') RETURNING id""", (organisation, title)).fetchone()[0]
        for title in ("Synthetic listing site", "Other synthetic listing site")]
    db.execute("""INSERT INTO marketplace.platform_roles(user_id,platform_role)
        VALUES (%s,'VERIFIER'),(%s,'VERIFIER'),(%s,'VERIFIER')""", (author, reviewer, wrong_site))
    db.execute("""INSERT INTO marketplace.listing_draft_site_access(location_id,user_id,capability)
        VALUES (%s,%s,'AUTHOR'),(%s,%s,'REVIEWER'),(%s,%s,'REVIEWER'),(%s,%s,'AUTHOR'),(%s,%s,'REVIEWER')""",
        (location, author, location, author, location, reviewer, other_location, wrong_site, other_location, wrong_site))
    family, service = [db.execute("""INSERT INTO marketplace.catalogue_families
        (family_name,category_code,category_group,record_class)
        VALUES (%s,'synthetic',%s,'OWNER_SUPPLIED_PROFILE') RETURNING id""", (title, group)).fetchone()[0]
        for title, group in (("Synthetic handloom description", "handicraft"), ("Synthetic repair lead", "services"))]
    unchanged = ("product_skus", "origin_claims", "seller_listings", "inventory_lots", "orders", "outbox_events")
    before = [db.execute(sql.SQL("SELECT count(*) FROM marketplace.{}").format(sql.Identifier(table))).fetchone()
              for table in unchanged]
    save = "SELECT * FROM marketplace.save_listing_draft_revision(%s,%s,%s,%s,%s,%s,%s)"
    read = "SELECT * FROM marketplace.read_current_listing_draft(%s)"
    review = "SELECT * FROM marketplace.review_listing_draft_revision(%s,%s,%s,%s)"
    queue = "SELECT * FROM marketplace.list_listing_draft_queue(%s,%s,%s,%s,%s)"
    roster = "SELECT * FROM marketplace.list_my_listing_draft_sites(%s)"
    select_review = "SELECT * FROM marketplace.read_listing_review_revision(%s,%s,%s)"
    select_correction = "SELECT * FROM marketplace.read_listing_correction_revision(%s,%s,%s)"
    draft = uuid4()

    def save_args(revision, text, reference=None, submit=False, source=family):
        return (draft, location, source, revision, text, reference, submit)

    with (
        connect(autocommit=True) as applicant,
        connect(application_name="listing-draft-contender", autocommit=True) as contender,
        connect(application_name="listing-draft-review-contender", autocommit=True) as verifier,
        connect(autocommit=True) as outsider,
        connect(autocommit=True) as monitor,
        ThreadPoolExecutor(max_workers=1) as executor,
    ):
        for connection, actor in ((applicant, author), (contender, author), (verifier, reviewer), (outsider, wrong_site)):
            connection.execute("SET ROLE authenticated")
            connection.execute("SELECT set_config('request.jwt.claim.sub',%s,false)", (str(actor),))

        initial = save_args(0, "Synthetic weave description")
        assert_rejected(outsider, save, initial, "42501", "listing_draft_unavailable")
        assert_rejected(applicant, save, save_args(0, "Synthetic repair", source=service),
                        "55000", "listing_draft_reference_unavailable")
        assert_rejected(applicant, save, save_args(0, "Synthetic description", "https://example.invalid/document", True),
                        "22023", "invalid_listing_draft_revision")
        assert_rejected(applicant, save, save_args(0, "Synthetic description", submit=True),
                        "22023", "invalid_listing_draft_revision")

        with applicant.transaction():
            saved = applicant.execute(save, initial).fetchone()
            conflict = executor.submit(assert_rejected, contender, save, save_args(0, "Different concurrent edit"),
                                       "55000", "stale_listing_draft_revision")
            wait_for_transaction_lock(monitor, conflict, "listing-draft-contender")
        conflict.result(timeout=5)
        assert applicant.execute(save, initial).fetchone() == saved
        assert verifier.execute(read, (draft,)).fetchone() is None
        assert outsider.execute(read, (draft,)).fetchone() is None
        assert_rejected(verifier, review, (draft, 1, "REVIEWED", None),
                        "55000", "listing_draft_not_currently_submitted")

        applicant.execute(save, save_args(1, "Synthetic weave description", "REF-SYNTHETIC", True))
        assert verifier.execute(read, (draft,)).fetchone() == (
            2, "Synthetic weave description", "REF-SYNTHETIC", True, None, None)
        assert_rejected(applicant, save, save_args(2, "Edit during review"),
                        "55000", "listing_draft_review_pending")
        assert_rejected(applicant, review, (draft, 2, "REVIEWED", None),
                        "42501", "independent_listing_reviewer_required")
        assert_rejected(outsider, review, (draft, 2, "REVIEWED", None), "42501", "listing_draft_unavailable")
        request = (draft, 2, "NEEDS_INFORMATION", "Add synthetic weave detail")
        recorded = verifier.execute(review, request).fetchone()
        assert verifier.execute(review, request).fetchone() == recorded
        assert_rejected(verifier, review, (draft, 2, "REVIEWED", None), "55000", "listing_draft_already_reviewed")
        assert applicant.execute(read, (draft,)).fetchone()[4:] == request[2:]

        applicant.execute(save, save_args(2, "Revised synthetic weave description", "REF-SYNTHETIC-2", True))
        with db.transaction():
            db.execute("""UPDATE marketplace.listing_draft_site_access SET revoked_at=clock_timestamp()
                WHERE location_id=%s AND user_id=%s AND capability='REVIEWER'""", (location, reviewer))
            blocked = executor.submit(assert_rejected, verifier, review, (draft, 3, "REVIEWED", None),
                                      "42501", "listing_draft_unavailable")
            wait_for_transaction_lock(monitor, blocked, "listing-draft-review-contender")
        blocked.result(timeout=5)
        assert verifier.execute(read, (draft,)).fetchone() is None
        assert_rejected(verifier, review, request, "42501", "listing_draft_unavailable")
        db.execute("""UPDATE marketplace.listing_draft_site_access SET revoked_at=NULL
            WHERE location_id=%s AND user_id=%s AND capability='REVIEWER'""", (location, reviewer))
        assert verifier.execute(review, (draft, 3, "REVIEWED", None)).fetchone()[3] == "REVIEWED"
        assert applicant.execute(read, (draft,)).fetchone() == (
            3, "Revised synthetic weave description", "REF-SYNTHETIC-2", True, "REVIEWED", None)

        pending = [uuid4(), uuid4()]
        editable, remote = uuid4(), uuid4()
        for draft_id, site_id, connection, submitted in (
            (pending[0], location, applicant, True), (pending[1], location, applicant, True),
            (editable, location, applicant, False), (remote, other_location, outsider, True),
        ):
            connection.execute(save, (draft_id, site_id, family, 0, "Synthetic queue description",
                                      "REF-QUEUE" if submitted else None, submitted))

        author_args = (location, "AUTHOR", 20, None, None)
        verifier_args = (location, "REVIEWER", 20, None, None)
        assert applicant.execute(roster, ("AUTHOR",)).fetchall() == [(location, "Synthetic listing site")]
        assert verifier.execute(roster, ("AUTHOR",)).fetchall() == []
        assert verifier.execute(roster, ("REVIEWER",)).fetchall() == [(location, "Synthetic listing site")]
        assert outsider.execute(roster, ("REVIEWER",)).fetchall() == [
            (other_location, "Other synthetic listing site")]
        assert_rejected(applicant, roster, ("OPERATIONS_ADMIN",), "22023", "invalid_listing_draft_site_capability")
        for table, column, identity, suspended, restored in (
            ("inventory_locations", "location_status", location, "SUSPENDED", "ACTIVE"),
            ("seller_profiles", "verification_status", organisation, "SUSPENDED", "VERIFIED"),
            ("organisations", "organisation_status", organisation, "SUSPENDED", "ACTIVE"),
        ):
            key = "organisation_id" if table == "seller_profiles" else "id"
            update = sql.SQL("UPDATE marketplace.{} SET {}=%s WHERE {}=%s").format(
                sql.Identifier(table), sql.Identifier(column), sql.Identifier(key))
            db.execute(update, (suspended, identity))
            assert applicant.execute(roster, ("AUTHOR",)).fetchall() == []
            assert verifier.execute(roster, ("REVIEWER",)).fetchall() == []
            db.execute(update, (restored, identity))
        author_rows = applicant.execute(queue, author_args).fetchall()
        assert {row[0]: row[3] for row in author_rows} == {
            draft: "REVIEWED", pending[0]: "SUBMITTED", pending[1]: "SUBMITTED", editable: "DRAFT",
        }
        first, = verifier.execute(queue, (location, "REVIEWER", 1, None, None)).fetchall()
        second, = verifier.execute(queue, (location, "REVIEWER", 1, first[4], first[0])).fetchall()
        assert [first[0], second[0]] == pending
        selected = (location, pending[0], 1)
        assert verifier.execute(select_review, selected).fetchone() == (
            pending[0], 1, "Synthetic queue description", "REF-QUEUE")
        assert verifier.execute(select_review, (location, pending[0], 2)).fetchone() is None
        assert verifier.execute(select_review, (location, editable, 1)).fetchone() is None
        assert outsider.execute(select_review, (other_location, pending[0], 1)).fetchone() is None
        assert applicant.execute(select_review, selected).fetchone() is None
        assert_rejected(outsider, select_review, selected, "42501", "listing_draft_unavailable")
        assert verifier.execute(queue, (location, "REVIEWER", 1, second[4], second[0])).fetchall() == []
        assert applicant.execute(queue, verifier_args).fetchall() == []
        assert [row[0] for row in outsider.execute(queue, (other_location,"AUTHOR",20,None,None))] == [remote]
        assert_rejected(outsider, queue, verifier_args, "42501", "listing_draft_unavailable")
        assert_rejected(verifier, queue, author_args, "42501", "listing_draft_unavailable")
        assert_rejected(verifier, queue, (location,"REVIEWER",101,None,None),
                        "22023", "invalid_listing_draft_queue_request")
        assert_rejected(verifier, queue, (location,"REVIEWER",1,first[4],None),
                        "22023", "invalid_listing_draft_queue_request")

        with db.transaction():
            db.execute("""UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp()
                WHERE user_id=%s AND platform_role='VERIFIER'""", (reviewer,))
            blocked = executor.submit(assert_rejected, verifier, queue, verifier_args,
                                      "42501", "listing_draft_unavailable")
            wait_for_transaction_lock(monitor, blocked, "listing-draft-review-contender")
        blocked.result(timeout=5)
        assert verifier.execute(roster, ("REVIEWER",)).fetchall() == []
        db.execute("""UPDATE marketplace.platform_roles SET revoked_at=NULL
            WHERE user_id=%s AND platform_role='VERIFIER'""", (reviewer,))
        verifier.execute(review, (pending[0], 1, "NEEDS_INFORMATION", "Synthetic revision requested"))
        assert [row[0] for row in verifier.execute(queue, verifier_args).fetchall()] == pending[1:]
        assert verifier.execute(select_review, selected).fetchone() is None
        correction = applicant.execute(select_correction, selected).fetchone()
        assert correction == (pending[0], family, 1, "Synthetic queue description", "REF-QUEUE",
                              1, "Synthetic revision requested")
        assert_rejected(verifier, select_correction, selected, "42501", "listing_draft_unavailable")
        assert outsider.execute(select_correction, (other_location, pending[0], 1)).fetchone() is None
        applicant.execute(save, (pending[0], location, family, 1, "Revised synthetic queue description",
                                 "REF-QUEUE-2", False))
        assert applicant.execute(select_correction, selected).fetchone() is None
        assert applicant.execute(select_correction, (location, pending[0], 2)).fetchone()[5:] == correction[5:]
        assert_rejected(applicant, save, (pending[0], location, family, 1, "Stale revision cannot replace the draft",
                                        "REF-QUEUE", True), "55000", "stale_listing_draft_revision")
        applicant.execute(save, (pending[0], location, family, 2, "Revised synthetic queue description",
                                 "REF-QUEUE-2", True))
        assert applicant.execute(select_correction, (location, pending[0], 3)).fetchone() is None
        assert verifier.execute(select_review, selected).fetchone() is None
        assert verifier.execute(select_review, (location, pending[0], 3)).fetchone()[1:] == (
            3, "Revised synthetic queue description", "REF-QUEUE-2")
        assert db.execute("""SELECT note FROM marketplace.listing_draft_reviews WHERE draft_id=%s AND revision=1""",
                          (pending[0],)).fetchone() == ("Synthetic revision requested",)
        assert_rejected(verifier, review, (pending[0], 1, "REVIEWED", None),
                        "55000", "listing_draft_already_reviewed")

    assert_rejected(db, "DELETE FROM marketplace.listing_draft_revisions", (),
                    "55000", "listing_draft_revisions_is_append_only")
    assert_rejected(db, "DELETE FROM marketplace.listing_draft_reviews", (),
                    "55000", "listing_draft_reviews_is_append_only")
    assert db.execute("""SELECT has_function_privilege('anonymous','marketplace.read_current_listing_draft(uuid)','execute'),
        has_table_privilege('authenticated','marketplace.listing_draft_revisions','SELECT')""").fetchone() == (False, False)
    assert [db.execute(sql.SQL("SELECT count(*) FROM marketplace.{}").format(sql.Identifier(table))).fetchone()
            for table in unchanged] == before
    print("PASS: listing draft site scope, immutable revisions, independent review, replay and no commercial writes")
    print("PASS: listing draft queues scope, submission state, pagination, role revocation and review handoff")
    print("PASS: listing draft site roster role, seller and location eligibility")
    print("PASS: exact listing revision selection, wrong site, self-review and stale review denial")
    print("PASS: listing correction save and resubmission preserve the original verifier note")


def exercise_seller_return_restock(db, connect):
    restock = "SELECT * FROM marketplace.restock_seller_return(%s,%s,%s)"
    order_ref, customer, seller, listing, sku, site, price = db.execute("""
        SELECT orders.id,orders.customer_profile_id,orders.seller_organisation_id,line.seller_listing_id,
               line.product_sku_id,stock.inventory_location_id,listing.unit_price
          FROM marketplace.orders orders JOIN marketplace.order_lines line ON line.order_id=orders.id
          JOIN marketplace.seller_listings listing ON listing.id=line.seller_listing_id
          JOIN marketplace.inventory_lots stock ON stock.lot_code='second canonical lot'
         WHERE orders.order_number='TEST-4'
    """).fetchone()
    source, = db.execute("""INSERT INTO marketplace.inventory_lots
        (organisation_id,product_sku_id,inventory_location_id,lot_code,quantity_received,quantity_available,
         expires_on,lot_status)
        VALUES (%s,%s,%s,'Synthetic restock source',2,1.4,current_date+30,'AVAILABLE') RETURNING id""",
        (seller, sku, site)).fetchone()
    partner, = db.execute("""INSERT INTO marketplace.partner_profiles(organisation_id,partner_type,capability_status)
        VALUES (%s,'COLLECTION','ACTIVE') RETURNING id""", (seller,)).fetchone()
    actor, inspector = (uuid4() for _ in range(2))
    db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s),(%s)', (actor, inspector))
    db.execute("""INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status)
        VALUES (%s,%s,'OWNER','ACTIVE'),(%s,%s,'INVENTORY_OPERATOR','ACTIVE')""",
        (seller, actor, seller, inspector))
    db.execute("""INSERT INTO marketplace.return_inspector_site_assignments(location_id,organisation_member_id)
        SELECT %s,id FROM marketplace.organisation_members WHERE organisation_id=%s AND user_id=%s""",
        (site, seller, inspector))

    def create_order(number, status):
        total = price * Decimal("0.6")
        order, = db.execute("""INSERT INTO marketplace.orders
            (order_number,customer_profile_id,seller_organisation_id,delivery_address_snapshot,
             subtotal,grand_total,order_status,idempotency_key)
            SELECT %s,customer_profile_id,seller_organisation_id,delivery_address_snapshot,
                   %s,%s,%s,%s FROM marketplace.orders WHERE id=%s RETURNING id""",
            (number, total, total, status, number, order_ref)).fetchone()
        line, = db.execute("""INSERT INTO marketplace.order_lines
            (order_id,product_sku_id,seller_listing_id,product_name_snapshot,sku_code_snapshot,quantity,
             unit_price_snapshot,line_total)
            VALUES (%s,%s,%s,'Synthetic return goods','RESTOCK-SYNTHETIC',0.6,%s,%s) RETURNING id""",
            (order, sku, listing, price, total)).fetchone()
        return order, line

    order, line = create_order("SYNTHETIC-RESTOCK-RETURN", "DELIVERED")
    _, replacement_line = create_order("SYNTHETIC-RESTOCK-RESERVATION", "ORDER_CREATED")
    assignment, = db.execute("""INSERT INTO marketplace.partner_assignments
        (partner_profile_id,order_id,assignment_type,assignment_status,completed_at)
        VALUES (%s,%s,'COLLECTION','COMPLETED',clock_timestamp()) RETURNING id""", (partner, order)).fetchone()
    dispatch, = db.execute("""INSERT INTO marketplace.inventory_movements
        (inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id)
        VALUES (%s,'DISPATCH',-0.6,'ORDER_LINE',%s) RETURNING id""", (source, line)).fetchone()
    return_id, = db.execute("""INSERT INTO marketplace.returns
        (order_id,order_line_id,customer_profile_id,return_reason,return_status,approved_receipt_quantity,
         approved_receipt_assignment_id,approved_receipt_location_id)
        VALUES (%s,%s,%s,'Synthetic sealed non-food return','APPROVED',0.6,%s,%s) RETURNING id""",
        (order, line, customer, assignment, site)).fetchone()
    lot, = db.execute("""SELECT quarantine_lot_id FROM
        marketplace.receive_return_into_quarantine(%s,%s,%s,%s,0.6,%s)""",
        (return_id, dispatch, assignment, site, "a" * 64)).fetchone()
    args = (return_id, actor, "d" * 64)
    assert_rejected(db, restock, args, "55000", "return_restock_not_approved")
    db.execute("SELECT marketplace.record_return_inspection(%s,%s,'PASS',%s)", (return_id, inspector, "b" * 64))
    db.execute("SELECT marketplace.record_return_disposition(%s,%s,'RESTOCK_ELIGIBLE',%s)",
               (return_id, actor, "c" * 64))
    assert_rejected(db, restock, (return_id, inspector, args[2]), "42501", "return_restock_not_authorised")

    third_party, = db.execute("""SELECT receipt.return_id FROM marketplace.return_receipts receipt
        JOIN marketplace.return_dispositions disposition ON disposition.return_id=receipt.return_id
        WHERE disposition.decision='RESTOCK_ELIGIBLE' AND receipt.return_id<>%s""", (return_id,)).fetchone()
    assert_rejected(db, restock, (third_party, actor, args[2]), "55000", "return_restock_requires_original_seller_site")
    for query, identifier, error in (
        ("UPDATE marketplace.return_restock_policies SET policy_version='superseded-test' WHERE product_sku_id=%s",
         sku, "return_restock_policy_denied"),
        ("UPDATE marketplace.inventory_locations SET location_status='SUSPENDED' WHERE id=%s",
         site, "return_restock_policy_denied"),
        ("UPDATE marketplace.inventory_lots SET lot_status='RECALLED' WHERE id=%s",
         source, "return_restock_lot_ineligible"),
    ):
        with db.transaction(force_rollback=True):
            db.execute(query, (identifier,))
            assert_rejected(db, restock, args, "55000", error)

    quantities = "SELECT lot_status,quantity_available,quantity_received FROM marketplace.inventory_lots WHERE id=%s"
    counts = """SELECT (SELECT count(*) FROM marketplace.inventory_movements),
        (SELECT count(*) FROM marketplace.refunds),(SELECT count(*) FROM marketplace.outbox_events)"""
    before = db.execute(counts).fetchone()
    assert db.execute(quantities, (lot,)).fetchone() == ("QUARANTINE", 0, Decimal("0.6"))
    with (
        connect(application_name="return-restock-contender", autocommit=True) as contender,
        connect(autocommit=True) as monitor,
        ThreadPoolExecutor(max_workers=1) as executor,
    ):
        with db.transaction():
            first = db.execute(restock, args).fetchone()
            retry = executor.submit(lambda: contender.execute(restock, args).fetchone())
            wait_for_transaction_lock(monitor, retry, "return-restock-contender")
        assert retry.result(timeout=5) == first
    assert db.execute(quantities, (lot,)).fetchone() == ("AVAILABLE", Decimal("0.6"), Decimal("0.6"))
    assert db.execute(counts).fetchone() == before
    assert_rejected(db, restock, (*args[:2], "e" * 64), "22023", "conflicting_return_restock_replay")
    assert_rejected(db, "DELETE FROM marketplace.return_restock_events", (),
                    "55000", "return_restock_events_is_append_only")

    with db.transaction(force_rollback=True):
        db.execute(RESERVE, (replacement_line, lot, 5))
        assert db.execute(quantities, (lot,)).fetchone() == ("AVAILABLE", 0, Decimal("0.6"))
    db.execute("UPDATE marketplace.inventory_lots SET lot_status='RECALLED' WHERE id=%s", (source,))
    assert db.execute(quantities, (lot,)).fetchone() == ("RECALLED", Decimal("0.6"), Decimal("0.6"))
    assert db.execute(restock, args).fetchone() == first
    assert_rejected(db, RESERVE, (replacement_line, lot, 5), "55000", "stock_unavailable_or_lot_ineligible")
    assert db.execute(counts).fetchone() == before
    for role in ("anonymous", "authenticated"):
        assert db.execute("""SELECT has_table_privilege(%s,'marketplace.return_restock_events','SELECT'),
            has_function_privilege(%s,'marketplace.restock_seller_return(uuid,uuid,text)','EXECUTE')""",
            (role, role)).fetchone() == (False, False)
    print("PASS: original seller site return release, current policy, concurrent replay and recall-safe reservation")


def exercise_third_party_return_custody(db, connect):
    return_id, lot, quantity, origin, destination, source, owner, sku, dispatcher, seller_admin = db.execute("""
        SELECT receipt.return_id,held.id,receipt.quantity,receipt.receiving_location_id,
               original.inventory_location_id,original.id,held.organisation_id,held.product_sku_id,
               inspection.inspector_user_id,disposition.reviewer_user_id
          FROM marketplace.return_receipts receipt
          JOIN marketplace.return_inspections inspection ON inspection.return_id=receipt.return_id
          JOIN marketplace.return_dispositions disposition ON disposition.return_id=receipt.return_id
          JOIN marketplace.inventory_lots held ON held.id=receipt.quarantine_lot_id
          JOIN marketplace.inventory_movements dispatch ON dispatch.id=receipt.dispatch_movement_id
          JOIN marketplace.inventory_lots original ON original.id=dispatch.inventory_lot_id
         WHERE receipt.receiving_location_id<>original.inventory_location_id
           AND disposition.decision='RESTOCK_ELIGIBLE'
    """).fetchone()
    inspector = uuid4()
    db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s)', (inspector,))
    db.execute("""INSERT INTO marketplace.organisation_members (organisation_id,user_id,member_role,membership_status)
        VALUES (%s,%s,'INVENTORY_OPERATOR','ACTIVE')""", (owner, inspector))
    db.execute("""INSERT INTO marketplace.return_inspector_site_assignments(location_id,organisation_member_id)
        SELECT %s,id FROM marketplace.organisation_members WHERE organisation_id=%s AND user_id IN (%s,%s)""",
        (destination, owner, inspector, dispatcher))
    route, = db.execute("""INSERT INTO marketplace.inventory_transfer_routes
        (stock_owner_id,product_sku_id,source_location_id,destination_location_id)
        VALUES (%s,%s,%s,%s) RETURNING id""", (owner, sku, origin, destination)).fetchone()
    old_handling, = db.execute("""SELECT handling_class FROM marketplace.fulfilment_handling_policies
        WHERE product_sku_id=%s""", (sku,)).fetchone()
    handling = "UPDATE marketplace.fulfilment_handling_policies SET handling_class=%s WHERE product_sku_id=%s"
    route_status = "UPDATE marketplace.inventory_transfer_routes SET authorisation_status=%s WHERE id=%s"
    dispatch = "SELECT * FROM marketplace.dispatch_quarantined_return(%s,%s,%s,%s)"
    arrival = "SELECT * FROM marketplace.inspect_quarantined_return_arrival(%s,%s,%s,%s,%s,%s)"
    dispatch_args = (return_id, route, dispatcher, "e" * 64)
    arrival_args = (return_id, destination, inspector, quantity, "FAIL", "f" * 64)
    intact = "SELECT inventory_location_id,lot_status,quantity_available,quantity_received FROM marketplace.inventory_lots WHERE id=%s"
    counts = """SELECT (SELECT count(*) FROM marketplace.inventory_lots),
        (SELECT count(*) FROM marketplace.inventory_movements),(SELECT count(*) FROM marketplace.return_restock_events),
        (SELECT count(*) FROM marketplace.refunds),(SELECT count(*) FROM marketplace.outbox_events)"""
    before = db.execute(counts).fetchone()

    assert_rejected(db, arrival, arrival_args, "55000", "return_custody_arrival_not_dispatched")
    assert_rejected(db, dispatch, (return_id, route, inspector, "e" * 64),
                    "42501", "return_custody_actor_not_authorised")
    assert_rejected(db, dispatch, dispatch_args, "55000", "return_custody_route_not_authorised")
    db.execute(route_status, ("VERIFIED", route))
    db.execute(handling, ("CHILLED", sku))
    assert_rejected(db, dispatch, dispatch_args, "55000", "return_custody_route_not_authorised")
    db.execute(handling, ("AMBIENT", sku))

    with (
        connect(application_name="return-custody-contender", autocommit=True) as contender,
        connect(autocommit=True) as monitor,
        ThreadPoolExecutor(max_workers=1) as executor,
    ):
        with db.transaction():
            sent = db.execute(dispatch, dispatch_args).fetchone()
            retry = executor.submit(lambda: contender.execute(dispatch, dispatch_args).fetchone())
            wait_for_transaction_lock(monitor, retry, "return-custody-contender")
        assert retry.result(timeout=5) == sent

    assert db.execute(intact, (lot,)).fetchone() == (origin, "QUARANTINE", 0, quantity)
    assert_rejected(db, dispatch, (*dispatch_args[:3], "a" * 64), "22023", "conflicting_return_custody_dispatch")
    assert_rejected(db, arrival, (return_id, origin, *arrival_args[2:]),
                    "55000", "return_custody_arrival_not_dispatched")
    assert_rejected(db, arrival, (return_id, destination, dispatcher, *arrival_args[3:]),
                    "42501", "return_custody_arrival_requires_independent_inspector")
    assert_rejected(db, arrival, (return_id, destination, inspector, quantity / 2, "PASS", "f" * 64),
                    "55000", "return_custody_arrival_mismatch")
    db.execute(route_status, ("SUSPENDED", route))
    with db.transaction(force_rollback=True):
        db.execute("UPDATE marketplace.inventory_lots SET lot_status='RECALLED' WHERE id=%s", (source,))
        db.execute(arrival, arrival_args)
        assert db.execute(intact, (lot,)).fetchone() == (destination, "RECALLED", 0, quantity)

    received = db.execute(arrival, arrival_args).fetchone()
    assert received[3] == "FAIL"
    assert db.execute(arrival, arrival_args).fetchone() == received
    assert db.execute(intact, (lot,)).fetchone() == (destination, "QUARANTINE", 0, quantity)
    assert db.execute("SELECT receiving_location_id FROM marketplace.return_receipts WHERE return_id=%s",
                      (return_id,)).fetchone() == (origin,)
    assert_rejected(db, arrival, (*arrival_args[:4], "PASS", arrival_args[5]),
                    "22023", "conflicting_return_custody_arrival")
    assert_rejected(db, "SELECT * FROM marketplace.restock_seller_return(%s,%s,%s)",
                    (return_id, seller_admin, "e" * 64), "55000", "return_restock_requires_original_seller_site")
    with db.transaction(force_rollback=True):
        db.execute("UPDATE marketplace.inventory_lots SET lot_status='EXPIRED' WHERE id=%s", (source,))
        assert db.execute(intact, (lot,)).fetchone() == (destination, "EXPIRED", 0, quantity)
    for table in ("return_custody_dispatches", "return_custody_arrivals"):
        assert_rejected(db, sql.SQL("DELETE FROM marketplace.{}").format(sql.Identifier(table)), (),
                        "55000", table + "_is_append_only")
    assert db.execute("""SELECT has_function_privilege('authenticated',
        'marketplace.inspect_quarantined_return_arrival(uuid,uuid,uuid,numeric,text,text)','EXECUTE'),
        has_table_privilege('anonymous','marketplace.return_custody_arrivals','SELECT')""").fetchone() == (False, False)
    db.execute(handling, (old_handling, sku))
    assert db.execute(counts).fetchone() == before
    print("PASS: third-party return custody, original seller destination, independent inspection and recall-safe quarantine")


def exercise_return_custody_discrepancies(db, connect):
    case, lot, quantity, origin, source, sku, dispatcher, route, destination, inspector, prior_arrival = db.execute("""
        SELECT receipt.return_id,receipt.quarantine_lot_id,receipt.quantity,receipt.receiving_location_id,
               original.id,original.product_sku_id,inspection.inspector_user_id,route.id,
               route.destination_location_id,arrival.inspector_id,arrival.return_id
          FROM marketplace.return_receipts receipt
          JOIN marketplace.return_inspections inspection ON inspection.return_id=receipt.return_id
          JOIN marketplace.inventory_movements movement ON movement.id=receipt.dispatch_movement_id
          JOIN marketplace.inventory_lots original ON original.id=movement.inventory_lot_id
          JOIN marketplace.inventory_transfer_routes route
            ON route.source_location_id=receipt.receiving_location_id
           AND route.destination_location_id=original.inventory_location_id
           AND route.stock_owner_id=original.organisation_id AND route.product_sku_id=original.product_sku_id
          JOIN marketplace.return_custody_dispatches earlier ON earlier.route_id=route.id
          JOIN marketplace.return_custody_arrivals arrival ON arrival.return_id=earlier.return_id
         WHERE inspection.condition_result='FAIL' AND receipt.return_id<>arrival.return_id
    """).fetchone()
    dispatch = "SELECT * FROM marketplace.dispatch_quarantined_return(%s,%s,%s,%s)"
    receive = "SELECT * FROM marketplace.inspect_quarantined_return_arrival(%s,%s,%s,%s,%s,%s)"
    report = "SELECT * FROM marketplace.record_return_custody_discrepancy(%s,%s,%s,%s,%s,%s)"
    lot_state = """SELECT inventory_location_id,lot_status,quantity_available,quantity_received
        FROM marketplace.inventory_lots WHERE id=%s"""
    handling = "UPDATE marketplace.fulfilment_handling_policies SET handling_class=%s WHERE product_sku_id=%s"
    old_handling, = db.execute("SELECT handling_class FROM marketplace.fulfilment_handling_policies WHERE product_sku_id=%s",
                              (sku,)).fetchone()
    db.execute("UPDATE marketplace.inventory_transfer_routes SET authorisation_status='VERIFIED' WHERE id=%s", (route,))
    db.execute(handling, ("AMBIENT", sku))
    received, damaged = Decimal("0.2"), Decimal("0.1")
    args = (case, destination, inspector, received, damaged, "a" * 64)
    counts = """SELECT (SELECT count(*) FROM marketplace.inventory_lots),
        (SELECT sum(quantity_available) FROM marketplace.inventory_lots),
        (SELECT count(*) FROM marketplace.return_restock_events),
        (SELECT count(*) FROM marketplace.refunds),(SELECT count(*) FROM marketplace.outbox_events)"""
    before = db.execute(counts).fetchone()
    assert_rejected(db, report, args, "55000", "return_custody_arrival_not_dispatched")
    assert_rejected(db, report, (prior_arrival, *args[1:]), "55000", "return_custody_arrival_already_recorded")
    db.execute(dispatch, (case, route, dispatcher, "b" * 64))
    assert_rejected(db, report, (case, destination, dispatcher, *args[3:]),
                    "42501", "return_custody_arrival_requires_independent_inspector")
    assert_rejected(db, report, (case, origin, *args[2:]), "55000", "return_custody_arrival_not_dispatched")
    assert_rejected(db, report, (*args[:3], received, quantity, args[5]), "22023", "invalid_return_custody_discrepancy")
    assert_rejected(db, report, (*args[:3], quantity, 0, args[5]),
                    "22023", "return_custody_discrepancy_requires_missing_or_damaged")

    with db.transaction(force_rollback=True):
        db.execute(report, (*args[:3], quantity, damaged, args[5]))
        assert db.execute(lot_state, (lot,)).fetchone() == (destination, "QUARANTINE", 0, quantity)
        assert not db.execute("SELECT 1 FROM marketplace.inventory_movements WHERE reference_id=%s AND movement_type='ADJUSTMENT'",
                              (case,)).fetchone()
    with db.transaction(force_rollback=True):
        db.execute("UPDATE marketplace.inventory_lots SET lot_status='RECALLED' WHERE id=%s", (source,))
        db.execute(report, args)
        assert db.execute(lot_state, (lot,)).fetchone() == (destination, "RECALLED", 0, received)

    with (
        connect(application_name="return-discrepancy-arrival", autocommit=True) as contender,
        connect(autocommit=True) as monitor,
        ThreadPoolExecutor(max_workers=1) as executor,
    ):
        with db.transaction():
            first = db.execute(report, args).fetchone()
            late = executor.submit(assert_rejected, contender, receive, (case,destination,inspector,quantity,"PASS","b"*64),
                                   "55000", "return_custody_arrival_mismatch")
            wait_for_transaction_lock(monitor, late, "return-discrepancy-arrival")
        late.result(timeout=5)
    assert db.execute(report, args).fetchone() == first
    assert first[2:6] == (quantity, received, quantity-received, damaged)
    assert db.execute(lot_state, (lot,)).fetchone() == (destination, "QUARANTINE", 0, received)
    assert db.execute("""SELECT sum(quantity_delta) FROM marketplace.inventory_movements WHERE inventory_lot_id=%s""",
                      (lot,)).fetchone() == (received,)
    assert db.execute("SELECT quantity FROM marketplace.return_receipts WHERE return_id=%s", (case,)).fetchone() == (quantity,)
    assert_rejected(db, report, (*args[:4], 0, args[5]), "22023", "conflicting_return_custody_discrepancy")
    assert_rejected(db, """INSERT INTO marketplace.return_custody_arrivals
        (return_id,inspector_id,quantity,condition_result,evidence_sha256) VALUES (%s,%s,%s,'PASS',%s)""",
        (case,inspector,quantity,"b"*64), "55000", "return_custody_discrepancy_already_recorded")

    # A separate synthetic case exercises a complete loss without altering the partial receipt.
    with db.transaction():
        order, = db.execute("""INSERT INTO marketplace.orders
            (order_number,customer_profile_id,seller_organisation_id,delivery_address_snapshot,
             subtotal,grand_total,order_status,idempotency_key)
            SELECT 'SYNTHETIC-LOST-RETURN',customer_profile_id,seller_organisation_id,delivery_address_snapshot,
                   12,12,'DELIVERED','SYNTHETIC-LOST-RETURN'
              FROM marketplace.orders WHERE order_number='TEST-4' RETURNING id""").fetchone()
        line, = db.execute("""INSERT INTO marketplace.order_lines
            (order_id,product_sku_id,seller_listing_id,product_name_snapshot,sku_code_snapshot,
             quantity,unit_price_snapshot,line_total)
            SELECT %s,product_sku_id,seller_listing_id,product_name_snapshot,sku_code_snapshot,1,12,12
              FROM marketplace.order_lines WHERE id=(SELECT order_line_id FROM marketplace.return_receipts WHERE return_id=%s)
            RETURNING id""", (order,case)).fetchone()
        assignment, = db.execute("""INSERT INTO marketplace.partner_assignments
            (partner_profile_id,order_id,assignment_type,assignment_status,completed_at)
            SELECT original.partner_profile_id,%s,'COLLECTION','COMPLETED',clock_timestamp()
              FROM marketplace.return_receipts receipt JOIN marketplace.partner_assignments original
                ON original.id=receipt.receiving_assignment_id WHERE receipt.return_id=%s RETURNING id""",
            (order,case)).fetchone()
        movement, = db.execute("""INSERT INTO marketplace.inventory_movements
            (inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id)
            VALUES (%s,'DISPATCH',-1,'ORDER_LINE',%s) RETURNING id""", (source,line)).fetchone()
        lost, = db.execute("""INSERT INTO marketplace.returns
            (order_id,order_line_id,customer_profile_id,return_reason,return_status,approved_receipt_quantity,
             approved_receipt_assignment_id,approved_receipt_location_id)
            SELECT id,%s,customer_profile_id,'Synthetic total loss','APPROVED',1,%s,%s
              FROM marketplace.orders WHERE id=%s RETURNING id""", (line,assignment,origin,order)).fetchone()
        missing_lot, = db.execute("""SELECT quarantine_lot_id FROM
            marketplace.receive_return_into_quarantine(%s,%s,%s,%s,1,%s)""",
            (lost,movement,assignment,origin,"c"*64)).fetchone()
        db.execute("SELECT marketplace.record_return_inspection(%s,%s,'PASS',%s)", (lost,dispatcher,"d"*64))
        db.execute(dispatch, (lost,route,dispatcher,"e"*64))
        db.execute(report, (lost,destination,inspector,0,0,"f"*64))
        assert db.execute(lot_state, (missing_lot,)).fetchone() == (origin, "CLOSED", 0, 0)
        assert db.execute("SELECT sum(quantity_delta) FROM marketplace.inventory_movements WHERE inventory_lot_id=%s",
                          (missing_lot,)).fetchone() == (0,)

    db.execute(handling, (old_handling, sku))
    assert db.execute(counts).fetchone() == (before[0] + 1, *before[1:])
    assert_rejected(db, "DELETE FROM marketplace.return_custody_discrepancies", (),
                    "55000", "return_custody_discrepancies_is_append_only")
    assert db.execute("""SELECT has_table_privilege('authenticated','marketplace.return_custody_discrepancies','SELECT'),
        has_function_privilege('anonymous','marketplace.record_return_custody_discrepancy(uuid,uuid,uuid,numeric,numeric,text)',
        'EXECUTE')""").fetchone() == (False, False)
    print("PASS: return custody short, missing and damaged accounting, no duplicate arrival and recall lineage")


def exercise_return_custody_support_handoff(db, connect):
    operations, support, next_support, revoked = (uuid4() for _ in range(4))
    db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s),(%s),(%s),(%s)',
               (operations, support, next_support, revoked))
    db.execute("""INSERT INTO marketplace.platform_roles(user_id,platform_role,revoked_at)
        VALUES (%s,'OPERATIONS_ADMIN',NULL),(%s,'SUPPORT',NULL),(%s,'SUPPORT',NULL),
               (%s,'SUPPORT',clock_timestamp())""", (operations, support, next_support, revoked))
    before = db.execute("""SELECT (SELECT count(*) FROM marketplace.support_tickets),
        (SELECT count(*) FROM marketplace.refunds),(SELECT count(*) FROM marketplace.outbox_events),
        (SELECT count(*) FROM marketplace.return_restock_events),(SELECT count(*) FROM marketplace.inventory_movements)""").fetchone()
    queue = "SELECT * FROM marketplace.list_return_custody_exceptions(%s,%s,%s)"
    roster = "SELECT * FROM marketplace.list_return_custody_support_assignees(%s,%s)"
    handoff = "SELECT marketplace.handoff_return_custody_exception(%s,%s,%s)"
    context = "SELECT * FROM marketplace.read_assigned_return_custody_context(%s)"
    closed = "SELECT * FROM marketplace.read_closed_return_custody_reconciliation(%s)"
    triage = "SELECT next_status FROM marketplace.record_support_triage_action(%s,%s,%s,%s,%s,NULL)"

    with (
        connect(autocommit=True) as supervisor,
        connect(application_name="return-support-contender", autocommit=True) as contender,
        connect(autocommit=True) as assigned,
        connect(autocommit=True) as successor,
        connect(autocommit=True) as monitor,
        ThreadPoolExecutor(max_workers=1) as executor,
    ):
        for connection, actor in ((supervisor,operations),(contender,operations),(assigned,support),(successor,next_support)):
            connection.execute("SET ROLE authenticated")
            connection.execute("SELECT set_config('request.jwt.claim.sub',%s,false)", (str(actor),))
        assert_rejected(assigned, roster, (20,None), "42501", "return_custody_handoff_not_authorised")
        assert_rejected(supervisor, roster, (101,None), "22023", "invalid_return_custody_roster_request")
        roster_ids = [row[0] for row in supervisor.execute(roster, (100,None))]
        assert {support,next_support}.issubset(roster_ids) and revoked not in roster_ids
        assert operations not in roster_ids and roster_ids == sorted(set(roster_ids))
        first_assignee, = supervisor.execute(roster, (1,None)).fetchall()
        next_assignee, = supervisor.execute(roster, (1,first_assignee[0])).fetchall()
        assert [first_assignee[0],next_assignee[0]] == roster_ids[:2]
        assert supervisor.execute(roster, (1,roster_ids[-1])).fetchall() == []
        assert_rejected(assigned, queue, (20,None,None), "42501", "return_custody_handoff_not_authorised")
        assert_rejected(supervisor, queue, (101,None,None), "22023", "invalid_return_custody_queue_request")
        first, = supervisor.execute(queue, (1,None,None)).fetchall()
        second, = supervisor.execute(queue, (1,first[6],first[0])).fetchall()
        assert supervisor.execute(queue, (1,second[6],second[0])).fetchall() == []
        assert first[4] > 0 and first[5] > 0 and second[3] == 0
        args = (first[0],support,uuid4())
        assert_rejected(assigned, handoff, args, "42501", "return_custody_handoff_not_authorised")
        assert_rejected(supervisor, handoff, (first[0],revoked,uuid4()), "55000", "support_assignee_inactive")
        assert db.execute("SELECT count(*) FROM marketplace.support_tickets").fetchone() == before[:1]
        with supervisor.transaction():
            ticket, = supervisor.execute(handoff,args).fetchone()
            retry = executor.submit(lambda: contender.execute(handoff,args).fetchone())
            wait_for_transaction_lock(monitor,retry,"return-support-contender")
        assert retry.result(timeout=5) == (ticket,)
        assert_rejected(supervisor,handoff,(first[0],next_support,uuid4()),"22023","conflicting_return_custody_handoff")
        assert supervisor.execute(queue,(20,None,None)).fetchall() == [second]
        assert assigned.execute(context,(ticket,)).fetchone() == (ticket,*first[2:])
        assert successor.execute(context,(ticket,)).fetchall() == []
        assert supervisor.execute(context,(ticket,)).fetchall() == []
        assert assigned.execute("""SELECT customer_profile_id,organisation_id,order_id FROM marketplace.support_tickets
            WHERE id=%s""", (ticket,)).fetchone() == (None,None,None)

        assert supervisor.execute(triage,(uuid4(),ticket,1,"ASSIGN",next_support)).fetchone() == ("ASSIGNED",)
        assert assigned.execute(context,(ticket,)).fetchall() == []
        assert successor.execute(context,(ticket,)).fetchone() == (ticket,*first[2:])
        assert successor.execute(triage,(uuid4(),ticket,2,"START",None)).fetchone() == ("IN_PROGRESS",)
        assert successor.execute(context,(ticket,)).fetchone() == (ticket,*first[2:])
        assert supervisor.execute(closed,(ticket,)).fetchall() == []
        assert successor.execute(triage,(uuid4(),ticket,3,"RESOLVE",None)).fetchone() == ("RESOLVED",)
        assert supervisor.execute(closed,(ticket,)).fetchall() == []
        assert successor.execute(triage,(uuid4(),ticket,4,"CLOSE",None)).fetchone() == ("CLOSED",)
        assert_rejected(successor,closed,(ticket,),"42501","return_custody_reconciliation_not_authorised")
        assert supervisor.execute(closed,(uuid4(),)).fetchall() == []
        result, = supervisor.execute(closed,(ticket,)).fetchall()
        assert result[:2] == (ticket,first[0]) and result[2] >= first[6]
        assert result[3:] == (first[2],*first[2:6],-first[4],True)
        with db.transaction(force_rollback=True):
            db.execute("""INSERT INTO marketplace.inventory_movements
                (inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id,actor_user_id)
                SELECT quarantine_lot_id,'ADJUSTMENT',-1,'RETURN_CUSTODY_DISCREPANCY',return_id,%s
                  FROM marketplace.return_receipts WHERE return_id=%s""", (operations,first[0]))
            db.execute("SET LOCAL ROLE authenticated")
            db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (str(operations),))
            assert db.execute(closed,(ticket,)).fetchone()[-2:] == (-first[4]-1,False)
        assert supervisor.execute(closed,(ticket,)).fetchone() == result


    assert_rejected(db,"DELETE FROM marketplace.return_custody_support_handoffs",(),
                    "55000","return_custody_support_handoffs_is_append_only")
    assert db.execute("""SELECT (SELECT count(*) FROM marketplace.support_tickets),
        (SELECT count(*) FROM marketplace.refunds),(SELECT count(*) FROM marketplace.outbox_events),
        (SELECT count(*) FROM marketplace.return_restock_events),(SELECT count(*) FROM marketplace.inventory_movements)""").fetchone() == (
            before[0]+1,*before[1:])
    print("PASS: custody exception queue, one redacted Support handoff, reassignment scope and unchanged commercial state")


def exercise_two_direction_pickup_rehearsal(db):
    """Join each sandbox pickup to its return, stock movements and finance entries."""
    seller, city_sku, city_listing, city_customer = db.execute("""
        SELECT o.seller_organisation_id,line.product_sku_id,line.seller_listing_id,o.customer_profile_id
          FROM marketplace.orders o JOIN marketplace.order_lines line ON line.order_id=o.id
         WHERE o.order_number='TEST-4'
    """).fetchone()
    city_site, city_partner, city_operator = db.execute("""
        SELECT plan.pickup_location_id,assignment.partner_profile_id,handover.operator_user_id
          FROM marketplace.assisted_pickup_handovers handover
          JOIN marketplace.assisted_pickup_plans plan USING (stock_reservation_id)
          JOIN marketplace.partner_assignments assignment ON assignment.id=plan.pickup_assignment_id
          JOIN marketplace.orders o ON o.id=assignment.order_id
         WHERE o.order_number='PICKUP-VALID'
    """).fetchone()
    village_site, village_partner, village_operator, village_user, village_quantity = db.execute("""
        SELECT approval.site_location_id,area.partner_profile_id,draft.operator_user_id,
               draft.customer_user_id,draft.quantity
          FROM marketplace.gaon_saathi_assisted_drafts draft
          JOIN marketplace.gaon_saathi_request_approvals approval ON approval.id=draft.approval_id
          JOIN marketplace.service_areas area ON area.id=approval.service_area_id
          JOIN marketplace.consent_records consent ON consent.id=draft.consent_record_id
         WHERE draft.item_code='school-notebooks' AND consent.consent_state='GRANTED'
    """).fetchone()

    def insert(query, values):
        return db.execute(query + " RETURNING id", values).fetchone()[0]

    village_customer = insert("INSERT INTO marketplace.customer_profiles (user_id) VALUES (%s)", (village_user,))
    village_sku = insert("""INSERT INTO marketplace.product_skus (sku_code,product_name,category_code,product_status)
        VALUES ('REHEARSAL-NOTEBOOK','Synthetic school notebooks','GENERAL','ACTIVE')""", ())
    db.execute("""INSERT INTO marketplace.product_specifications (product_sku_id,reviewed_status)
        VALUES (%s,'APPROVED')""", (village_sku,))
    village_origin = insert("""INSERT INTO marketplace.origin_claims
        (organisation_id,producer_site_id,product_sku_id,activity_claim,village,district)
        SELECT claim.organisation_id,claim.producer_site_id,%s,'PACKED',claim.village,claim.district
          FROM marketplace.origin_claims claim JOIN marketplace.seller_listings listing ON listing.origin_claim_id=claim.id
         WHERE listing.id=%s""", (village_sku,city_listing))
    db.execute("""INSERT INTO marketplace.product_compliance_records
        (organisation_id,product_sku_id,compliance_type,review_status)
        VALUES (%s,%s,'FIXTURE_CERTIFICATE','ACCEPTED')""", (seller,village_sku))
    village_listing = insert("""INSERT INTO marketplace.seller_listings
        (organisation_id,product_sku_id,origin_claim_id,listing_status,unit_price)
        VALUES (%s,%s,%s,'PUBLISHED',12)""", (seller,village_sku,village_origin))
    db.execute("""INSERT INTO marketplace.fulfilment_handling_policies
        VALUES (%s,'AMBIENT',false,'VERIFIED')""", (village_sku,))
    approval = insert("""INSERT INTO marketplace.partner_pickup_site_approvals
        (seller_organisation_id,product_sku_id,pickup_location_id,pickup_partner_id,approval_status)
        VALUES (%s,%s,%s,%s,'VERIFIED')""", (seller,village_sku,village_site,village_partner))
    slot = insert("""INSERT INTO marketplace.assisted_pickup_slots
        (pickup_location_id,opens_at,closes_at,capacity,remaining_capacity)
        VALUES (%s,clock_timestamp()-interval '2 min',clock_timestamp()+interval '30 min',%s,%s)
        """, (village_site,village_quantity,village_quantity))


    franchise_operator = uuid4()
    db.execute('INSERT INTO neon_auth."user" (id) VALUES (%s)', (franchise_operator,))
    franchise_owner = insert("""INSERT INTO marketplace.organisations
        (organisation_type,public_name,organisation_status,created_by)
        VALUES ('FRANCHISE_OPERATOR','Synthetic city franchise','ACTIVE',%s)""", (franchise_operator,))
    db.execute("""INSERT INTO marketplace.organisation_members
        (organisation_id,user_id,member_role,membership_status)
        VALUES (%s,%s,'PARTNER_OPERATOR','ACTIVE')""",(franchise_owner,franchise_operator))
    franchise_site = insert("""INSERT INTO marketplace.inventory_locations
        (organisation_id,location_name,district,location_status)
        VALUES (%s,'Synthetic franchise counter','Ujjain','ACTIVE')""",(franchise_owner,))
    franchise_partner = insert("""INSERT INTO marketplace.partner_profiles
        (organisation_id,partner_type,capability_status) VALUES (%s,'LOCAL_STORE','ACTIVE')""",(franchise_owner,))
    franchise_approval = insert("""INSERT INTO marketplace.partner_pickup_site_approvals
        (seller_organisation_id,product_sku_id,pickup_location_id,pickup_partner_id,approval_status)
        VALUES (%s,%s,%s,%s,'VERIFIED')""",(seller,city_sku,franchise_site,franchise_partner))
    franchise_slot = insert("""INSERT INTO marketplace.assisted_pickup_slots
        (pickup_location_id,opens_at,closes_at,capacity,remaining_capacity)
        VALUES (%s,clock_timestamp()-interval '2 min',clock_timestamp()+interval '30 min',1,1)""",(franchise_site,))
    assert seller != franchise_owner
    db.execute("""INSERT INTO marketplace.fulfilment_handling_policies
        VALUES (%s,'AMBIENT',false,'VERIFIED') ON CONFLICT (product_sku_id) DO NOTHING""",(city_sku,))

    prior = db.execute("""SELECT payment.id,payment.provider_payment_reference,assessment.occurred_at,
         assessment.amount_minor,assessment.currency,event.raw_event_hash,event.id,assessment.disposition
        FROM marketplace.payment_events event
        JOIN marketplace.payments payment ON payment.id=event.payment_id
        JOIN marketplace.sandbox_payment_event_assessments assessment ON assessment.payment_event_id=event.id
        WHERE event.provider_event_id='GRAMSETU_SANDBOX:capture'""").fetchone()
    payment_id,reference,occurred,minor,currency,checksum,event_id,disposition = prior
    assert disposition == "CAPTURE_WITH_ACTIVE_HOLDS"
    assert db.execute("""SELECT payment_event_id,disposition FROM marketplace.record_verified_sandbox_payment_event(
        %s,%s,'capture','CAPTURED',%s,%s,%s,%s)""",
        (payment_id,reference,occurred,minor,currency,checksum)).fetchone() == (event_id,disposition)
    for role in ("anonymous","authenticated"):
        assert db.execute("""SELECT has_function_privilege(%s,
            'marketplace.sandbox_fulfilment_hold_is_current(uuid,timestamptz)','execute')""",
            (role,)).fetchone() == (False,)
    outbox = db.execute("SELECT count(*) FROM marketplace.outbox_events").fetchone()
    for label, customer, sku, listing, site, partner, operator, quantity, site_approval, pickup_slot in (
        ("rehearsal-city",city_customer,city_sku,city_listing,city_site,city_partner,city_operator,2,None,None),
        ("rehearsal-gaon",village_customer,village_sku,village_listing,village_site,village_partner,
         village_operator,village_quantity,approval,slot),
        ("rehearsal-franchise",city_customer,city_sku,city_listing,franchise_site,franchise_partner,
         franchise_operator,2,franchise_approval,franchise_slot),
    ):
        proof = uuid4().hex * 2
        deadline = datetime.now(timezone.utc) + timedelta(minutes=10)
        amount = quantity * 12
        # These inserts represent checkout and an accepted pickup assignment, which do not have an integrated entry point.
        order = insert("""INSERT INTO marketplace.orders (order_number,customer_profile_id,seller_organisation_id,
            order_status,delivery_address_snapshot,subtotal,grand_total,idempotency_key)
            VALUES (%s,%s,%s,'PAYMENT_PENDING','{}',%s,%s,%s)""", (label,customer,seller,amount,amount,label))
        line = insert("""INSERT INTO marketplace.order_lines (order_id,product_sku_id,seller_listing_id,
            product_name_snapshot,sku_code_snapshot,quantity,unit_price_snapshot,line_total)
            SELECT %s,id,%s,product_name,sku_code,%s,12,%s FROM marketplace.product_skus WHERE id=%s
            """, (order,listing,quantity,amount,sku))
        lot = insert("""INSERT INTO marketplace.inventory_lots
            (organisation_id,product_sku_id,inventory_location_id,lot_code,lot_status,quantity_received,quantity_available,expires_on)
            VALUES (%s,%s,%s,%s,'AVAILABLE',%s,%s,current_date+30)""", (seller,sku,site,label,quantity,quantity))
        assignment = insert("""INSERT INTO marketplace.partner_assignments
            (partner_profile_id,order_id,assignment_type,assignment_status)
            VALUES (%s,%s,'PICKUP','ACCEPTED')""", (partner,order))
        if site_approval:
            hold, *_ = db.execute("SELECT * FROM marketplace.allocate_partner_pickup(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                (line,lot,site_approval,assignment,site,operator,proof,deadline,10,pickup_slot)).fetchone()
        else:
            hold, *_ = db.execute(RESERVE, (line,lot,10)).fetchone()
            db.execute("""INSERT INTO marketplace.assisted_pickup_plans (stock_reservation_id,pickup_assignment_id,
                pickup_location_id,customer_profile_id,proof_sha256,proof_expires_at)
                VALUES (%s,%s,%s,%s,%s,%s)""", (hold,assignment,site,customer,proof,deadline))

        payment = insert("""INSERT INTO marketplace.payments
            (order_id,payment_provider,provider_payment_reference,amount,payment_status,idempotency_key)
            VALUES (%s,'GRAMSETU_SANDBOX',%s,%s,'PENDING',%s)""", (order,label,amount,label))
        capture = """SELECT payment_event_id,disposition
            FROM marketplace.record_verified_sandbox_payment_event(%s,%s,%s,'CAPTURED',%s,%s,'INR',%s)"""
        occurred_at, = db.execute("SELECT clock_timestamp()").fetchone()
        args = (payment,label,label,occurred_at,amount*100,proof)
        invalid_changes = [
            ("UPDATE marketplace.stock_reservations SET held_until=clock_timestamp()-interval '1 sec' WHERE id=%s", hold),
            ("UPDATE marketplace.stock_reservations SET consumed_at=clock_timestamp() WHERE id=%s", hold),
            ("""UPDATE marketplace.stock_reservations SET released_at=clock_timestamp(),release_reason='EXPIRED'
                WHERE id=%s""", hold),
            ("UPDATE marketplace.inventory_lots SET lot_status='RECALLED' WHERE id=%s", lot),
            ("UPDATE marketplace.inventory_lots SET expires_on=current_date-1 WHERE id=%s", lot),
            ("UPDATE marketplace.partner_assignments SET assignment_status='CANCELLED' WHERE id=%s", assignment),
            ("UPDATE marketplace.inventory_locations SET location_status='SUSPENDED' WHERE id=%s", site),
        ]
        if site_approval:
            invalid_changes += [
                ("UPDATE marketplace.partner_pickup_site_approvals SET approval_status='SUSPENDED' WHERE id=%s", site_approval),
                ("UPDATE marketplace.assisted_pickup_slots SET slot_status='SUSPENDED' WHERE id=%s", pickup_slot),
                ("UPDATE marketplace.assisted_pickup_slots SET closes_at=clock_timestamp()-interval '1 sec' WHERE id=%s",
                 pickup_slot),
                ("UPDATE marketplace.assisted_pickup_slots SET opens_at=clock_timestamp()+interval '15 min' WHERE id=%s",
                 pickup_slot),
            ]
        assert db.execute("SELECT marketplace.sandbox_pickup_hold_is_current(%s,%s)", (hold,deadline)).fetchone() == (False,)
        for invalid_query, invalid_id in invalid_changes:
            with db.transaction(force_rollback=True):
                db.execute(invalid_query,(invalid_id,))
                blocked_event, disposition = db.execute(capture,args).fetchone()
                assert disposition == "CAPTURE_WITHOUT_ACTIVE_HOLDS", invalid_query
                assert db.execute("SELECT credit_account FROM marketplace.post_sandbox_capture_journal(%s)",
                    (blocked_event,)).fetchone() == ("PAYMENT_REVIEW_SUSPENSE",)
        with db.transaction(force_rollback=True):
            mixed_slot, = db.execute("""SELECT slot.id FROM marketplace.fulfilment_slot_capacity slot
                JOIN marketplace.fulfilment_routes route ON route.id=slot.route_id
                WHERE route.route_status='VERIFIED' AND slot.slot_status='OPEN'
                  AND slot.closes_at>clock_timestamp()+interval '1 min' LIMIT 1""").fetchone()
            db.execute("""INSERT INTO marketplace.fulfilment_slot_holds (stock_reservation_id,slot_id,requested_at)
                VALUES (%s,%s,clock_timestamp()+interval '1 min')""", (hold,mixed_slot))
            assert db.execute("SELECT marketplace.sandbox_delivery_hold_is_current(%s,clock_timestamp())",
                (hold,)).fetchone() == (True,)
            assert db.execute(capture,args).fetchone()[1] == "CAPTURE_WITHOUT_ACTIVE_HOLDS"
        event, assessment = db.execute(capture,args).fetchone()
        assert assessment == "CAPTURE_WITH_ACTIVE_HOLDS"
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.inventory_locations SET location_status='SUSPENDED' WHERE id=%s", (site,))
            assert db.execute(capture,args).fetchone() == (event,assessment)
        assert db.execute("SELECT credit_account FROM marketplace.post_sandbox_capture_journal(%s)", (event,)).fetchone() == (
            "ORDER_FUNDS_PENDING_ALLOCATION",)
        assert db.execute("SELECT order_status FROM marketplace.orders WHERE id=%s", (order,)).fetchone() == ("PAYMENT_PENDING",)
        assert db.execute("SELECT consumed_at,released_at FROM marketplace.stock_reservations WHERE id=%s",
                          (hold,)).fetchone() == (None, None)
        assert db.execute("""SELECT movement_type FROM marketplace.inventory_movements
            WHERE inventory_lot_id=%s""", (lot,)).fetchall() == [("RESERVE",)]

        # Fixture-only transitions. Handover records physical dispatch, while order/assignment state is a separate workflow.
        db.execute("UPDATE marketplace.orders SET order_status='PACKED' WHERE id=%s", (order,))
        handover = (uuid4(),hold,site,customer,operator,proof)
        complete = "SELECT * FROM marketplace.complete_assisted_pickup(%s,%s,%s,%s,%s,%s)"
        assert db.execute(complete,handover).fetchone() == db.execute(complete,handover).fetchone()
        dispatch, = db.execute("""SELECT id FROM marketplace.inventory_movements WHERE inventory_lot_id=%s
            AND movement_type='DISPATCH' AND reference_type='ORDER_LINE' AND reference_id=%s AND quantity_delta=-%s
            """, (lot,line,quantity)).fetchone()
        db.execute("UPDATE marketplace.orders SET order_status='DELIVERED' WHERE id=%s", (order,))
        db.execute("""UPDATE marketplace.partner_assignments SET assignment_status='COMPLETED',completed_at=clock_timestamp()
            WHERE id=%s""", (assignment,))
        return_id = insert("""INSERT INTO marketplace.returns
            (order_id,order_line_id,customer_profile_id,return_reason,return_status,approved_receipt_quantity,
             approved_receipt_assignment_id,approved_receipt_location_id)
            VALUES (%s,%s,%s,'Synthetic one-unit return','APPROVED',1,%s,%s)""", (order,line,customer,assignment,site))
        receive = "SELECT quarantine_lot_id FROM marketplace.receive_return_into_quarantine(%s,%s,%s,%s,1,%s)"
        receipt_args = (return_id,dispatch,assignment,site,proof)
        returned, = db.execute(receive,receipt_args).fetchone()
        assert db.execute(receive,receipt_args).fetchone() == (returned,)
        assert db.execute("""SELECT organisation_id,product_sku_id,quantity_received,quantity_available,lot_status
            FROM marketplace.inventory_lots WHERE id=%s""", (returned,)).fetchone() == (seller,sku,1,0,"QUARANTINE")
        assert db.execute("""SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s""", (lot,)).fetchone() == (0,)

        # A separate sandbox finance fixture supplies an approved refund outcome for the same order and payment.
        provider_ref = f"GRAMSETU_SANDBOX:{label}"
        refund = insert("""INSERT INTO marketplace.refunds (payment_id,order_id,amount,refund_status,
            provider_refund_reference,idempotency_key) VALUES (%s,%s,12,'PROCESSING',%s,%s)""", (payment,order,provider_ref,label))
        refund_args = (refund,provider_ref,f"GRAMSETU_SANDBOX:event-{label}",proof,1200,"INR")
        refund_query = "SELECT capture_event_id,amount_minor FROM marketplace.record_verified_sandbox_refund(%s,%s,%s,%s,%s,%s)"
        assert db.execute(refund_query,refund_args).fetchone() == (event,1200)
        assert db.execute(refund_query,refund_args).fetchone() == (event,1200)
        cutoff, = db.execute("SELECT clock_timestamp()").fetchone()
        settle = "SELECT result,ledger_refund_minor FROM marketplace.reconcile_sandbox_settlement_line(%s,%s,%s,%s,%s,%s,%s,%s,%s)"
        mismatch = (payment,label,f"{provider_ref}-wrong-net",cutoff,proof,amount*100,1200,1,"INR")
        assert db.execute(settle,mismatch).fetchone() == ("AMOUNT_MISMATCH",1200)
        cutoff, = db.execute("SELECT clock_timestamp()").fetchone()
        statement = (payment,label,provider_ref,cutoff,proof,amount*100,1200,(amount-12)*100,"INR")
        assert db.execute(settle,statement).fetchone() == ("MATCHED",1200)
        assert db.execute(settle,statement).fetchone() == ("MATCHED",1200)
        assert db.execute("SELECT current_result FROM marketplace.sandbox_settlement_review WHERE payment_id=%s",
            (payment,)).fetchone() == ("MATCHED",)
        assert db.execute("""SELECT sum(CASE side WHEN 'DEBIT' THEN amount_minor ELSE -amount_minor END),
            sum(CASE WHEN account='PSP_CLEARING' THEN CASE side WHEN 'DEBIT' THEN amount_minor ELSE -amount_minor END ELSE 0 END)
            FROM (
              SELECT account,side,amount_minor FROM marketplace.sandbox_capture_postings WHERE payment_id=%s
              UNION ALL
              SELECT account,side,amount_minor FROM marketplace.sandbox_refund_postings WHERE payment_id=%s
            ) postings""", (payment,payment)).fetchone() == (0,(amount-12)*100)

        if label == "rehearsal-franchise":
            assert db.execute("""SELECT o.seller_organisation_id, listed.organisation_id, original.organisation_id,
                           returned.organisation_id, physical.organisation_id, partner.organisation_id
                    FROM marketplace.orders o JOIN marketplace.order_lines line ON line.order_id=o.id
                    JOIN marketplace.seller_listings listed ON listed.id=line.seller_listing_id
                    JOIN marketplace.stock_reservations reservation ON reservation.order_line_id=line.id
                    JOIN marketplace.inventory_lots original ON original.id=reservation.inventory_lot_id
                    JOIN marketplace.return_receipts receipt ON receipt.order_line_id=line.id
                    JOIN marketplace.inventory_lots returned ON returned.id=receipt.quarantine_lot_id
                    JOIN marketplace.inventory_locations physical ON physical.id=receipt.receiving_location_id
                    JOIN marketplace.partner_assignments assignment ON assignment.id=receipt.receiving_assignment_id
                    JOIN marketplace.partner_profiles partner ON partner.id=assignment.partner_profile_id
                   WHERE o.id=%s""",(order,)).fetchone() == (
                       seller,seller,seller,seller,franchise_owner,franchise_owner)
            assert db.execute("""SELECT remaining_capacity FROM marketplace.assisted_pickup_slots
                WHERE id=%s""",(franchise_slot,)).fetchone() == (0,)
            print("PASS: independent franchise counter custody preserved seller-of-record and canonical stock ownership")
        print(f"PASS: {label} pickup, dispatch, quarantine return and matched sandbox settlement; ineligible pickup captures remain in suspense")
    assert db.execute("SELECT count(*) FROM marketplace.outbox_events").fetchone() == outbox


def exercise_gaon_saathi_checkout_review(db, connect):
    request, owner, operator, approval, consent_id = db.execute("""
        SELECT id,customer_user_id,operator_user_id,approval_id,consent_record_id
          FROM marketplace.gaon_saathi_assisted_drafts
         WHERE item_code='school-notebooks' AND consent_record_id IS NOT NULL
    """).fetchone()
    listing, sku, seller, origin, site, pickup = db.execute("""
        SELECT line.seller_listing_id,line.product_sku_id,customer_order.seller_organisation_id,
               listing.origin_claim_id,plan.pickup_location_id,plan.partner_site_approval_id
          FROM marketplace.orders customer_order
          JOIN marketplace.order_lines line ON line.order_id=customer_order.id
          JOIN marketplace.seller_listings listing ON listing.id=line.seller_listing_id
          JOIN marketplace.stock_reservations stock ON stock.order_line_id=line.id
          JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=stock.id
         WHERE customer_order.order_number='rehearsal-gaon'
    """).fetchone()
    db.execute("""UPDATE marketplace.seller_listings SET published_at=clock_timestamp() WHERE id=%s""", (listing,))
    db.execute("""UPDATE marketplace.producer_sites producer SET site_status='VERIFIED'
        FROM marketplace.origin_claims claim WHERE claim.id=%s AND producer.id=claim.producer_site_id""", (origin,))
    db.execute("""UPDATE marketplace.origin_claims SET claim_status='VERIFIED' WHERE id=%s""", (origin,))
    lot, = db.execute("""INSERT INTO marketplace.inventory_lots (organisation_id,product_sku_id,inventory_location_id,
        lot_code,lot_status,quantity_received,quantity_available,expires_on)
        VALUES (%s,%s,%s,'Synthetic checkout review lot','AVAILABLE',3,3,current_date+30) RETURNING id
    """, (seller,sku,site)).fetchone()
    offer, = db.execute("""INSERT INTO marketplace.gaon_saathi_checkout_offers
        (request_approval_id,listing_id,pickup_approval_id)
        VALUES (%s,%s,%s) RETURNING id""", (approval,listing,pickup)).fetchone()
    quote, quote_approval, quote_policy = db.execute("""SELECT id,approval_id,site_policy_version
        FROM marketplace.gaon_saathi_assisted_drafts WHERE request_kind='quote' AND customer_user_id=%s
        """, (owner,)).fetchone()
    quote_offer, = db.execute("""INSERT INTO marketplace.gaon_saathi_checkout_offers
        (request_approval_id,listing_id,pickup_approval_id,offer_status)
        VALUES (%s,%s,%s,'VERIFIED') RETURNING id""", (quote_approval,listing,pickup)).fetchone()
    counts = """SELECT (SELECT count(*) FROM marketplace.orders),
        (SELECT count(*) FROM marketplace.stock_reservations),(SELECT count(*) FROM marketplace.inventory_movements),
        (SELECT count(*) FROM marketplace.payments),(SELECT count(*) FROM marketplace.outbox_events),
        (SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s)"""
    before = db.execute(counts, (lot,)).fetchone()
    offers = "SELECT * FROM marketplace.list_my_gaon_saathi_checkout_offers(%s,%s,%s)"
    prepare = "SELECT marketplace.prepare_my_gaon_saathi_checkout(%s,%s,%s)"
    read = "SELECT * FROM marketplace.read_my_gaon_saathi_checkout(%s)"
    confirm = "SELECT marketplace.confirm_my_gaon_saathi_checkout(%s,%s,%s)"
    first, fresh, competing = uuid4(), uuid4(), uuid4()

    with (connect(autocommit=True) as customer, connect(autocommit=True) as other,
          connect(application_name="gaon-checkout-contender",autocommit=True) as contender,
          connect(autocommit=True) as monitor, ThreadPoolExecutor(max_workers=1) as executor):
        for connection, user in ((customer,owner),(other,operator),(contender,owner)):
            connection.execute("SET ROLE authenticated")
            connection.execute("SELECT set_config('request.jwt.claim.sub',%s,false)", (str(user),))
        assert_rejected(other,offers,(request,None,20),"42501","gaon_saathi_checkout_unavailable")
        assert_rejected(other,prepare,(first,request,offer),"42501","gaon_saathi_checkout_unavailable")
        assert customer.execute(offers,(request,None,20)).fetchall() == []
        assert_rejected(customer,prepare,(first,request,offer),"55000","gaon_saathi_checkout_offer_unavailable")
        customer.execute("SELECT marketplace.consent_to_my_gaon_saathi_draft(%s,NULL,%s,%s,true)",
            (quote,quote_policy,"GRAMSETU-GAON-SAATHI-DRAFT-PRIVACY-1.0"))
        assert_rejected(customer,prepare,(first,quote,quote_offer),"55000","gaon_saathi_checkout_consent_required")

        db.execute("UPDATE marketplace.gaon_saathi_checkout_offers SET offer_status='VERIFIED' WHERE id=%s", (offer,))
        available, = customer.execute(offers,(request,None,1)).fetchall()
        assert available[0] == offer
        assert customer.execute(offers,(request,offer,1)).fetchall() == []
        assert customer.execute(prepare,(first,request,offer)).fetchone() == (first,)
        assert customer.execute(prepare,(first,request,offer)).fetchone() == (first,)
        terms = customer.execute(read,(first,)).fetchone()[1]
        assert terms == available[1]
        assert (terms["listing_id"],terms["product_sku_id"],terms["quantity"],terms["unit_price"],
                terms["item_subtotal"],terms["currency"]) == (str(listing),str(sku),3,12,36,"INR")
        assert other.execute(read,(first,)).fetchall() == []
        args = (first,Jsonb(terms),True)
        assert_rejected(other,confirm,args,"42501","gaon_saathi_checkout_unavailable")
        assert_rejected(customer,confirm,(*args[:2],False),"22023","gaon_saathi_checkout_confirmation_mismatch")
        assert_rejected(customer,confirm,(first,Jsonb({**terms,"quantity":1}),True),"22023",
                        "gaon_saathi_checkout_confirmation_mismatch")

        db.execute("UPDATE marketplace.seller_listings SET unit_price=13 WHERE id=%s", (listing,))
        assert_rejected(customer,confirm,args,"55000","gaon_saathi_checkout_terms_changed")
        for update, restore, identifier, message in (
            ("UPDATE marketplace.consent_records SET consent_state='WITHDRAWN' WHERE id=%s",
             "UPDATE marketplace.consent_records SET consent_state='GRANTED' WHERE id=%s",consent_id,
             "gaon_saathi_checkout_consent_required"),
            ("UPDATE marketplace.partner_pickup_site_approvals SET approval_status='SUSPENDED' WHERE id=%s",
             "UPDATE marketplace.partner_pickup_site_approvals SET approval_status='VERIFIED' WHERE id=%s",pickup,
             "gaon_saathi_checkout_offer_unavailable"),
            ("UPDATE marketplace.inventory_lots SET quantity_available=2 WHERE id=%s",
             "UPDATE marketplace.inventory_lots SET quantity_available=3 WHERE id=%s",lot,
             "gaon_saathi_checkout_offer_unavailable"),
        ):
            db.execute(update,(identifier,))
            try:
                assert customer.execute(offers,(request,None,20)).fetchall() == []
                assert_rejected(customer,prepare,(fresh,request,offer),"55000",message)
            finally:
                db.execute(restore,(identifier,))
        with customer.transaction():
            assert customer.execute(prepare,(fresh,request,offer)).fetchone() == (fresh,)
            replay = executor.submit(lambda: contender.execute(prepare,(fresh,request,offer)).fetchone())
            wait_for_transaction_lock(monitor,replay,"gaon-checkout-contender")
        assert replay.result(timeout=5) == (fresh,)
        assert customer.execute(prepare,(competing,request,offer)).fetchone() == (competing,)
        current = customer.execute(read,(fresh,)).fetchone()[1]
        assert (current["unit_price"],current["item_subtotal"]) == (13,39)
        with customer.transaction():
            assert customer.execute(confirm,(fresh,Jsonb(current),True)).fetchone() == (fresh,)
            duplicate = executor.submit(assert_rejected,contender,confirm,(competing,Jsonb(current),True),"55000",
                                        "gaon_saathi_checkout_already_confirmed")
            wait_for_transaction_lock(monitor,duplicate,"gaon-checkout-contender")
        duplicate.result(timeout=5)
        assert customer.execute(read,(fresh,)).fetchone()[2] is not None
        assert customer.execute(read,(first,)).fetchone()[2] is None
        assert customer.execute(confirm,(fresh,Jsonb(current),True)).fetchone() == (fresh,)
        assert_rejected(customer,prepare,(uuid4(),request,offer),"55000","gaon_saathi_checkout_already_confirmed")
        assert_rejected(other,"SELECT * FROM marketplace.gaon_saathi_checkout_drafts",(),"42501")
    assert db.execute("SELECT count(*) FROM marketplace.gaon_saathi_checkout_confirmations").fetchone() == (1,)
    assert db.execute(counts,(lot,)).fetchone() == before
    print("PASS: owner-only Gaon Saathi checkout review, price refresh, concurrent confirmation and no commerce writes")


def exercise_gaon_saathi_order_draft(db, connect):
    request, checkout, owner, operator, terms, listing, pickup, consent = db.execute("""
        SELECT request.id,checkout.id,request.customer_user_id,request.operator_user_id,checkout.terms,
               offer.listing_id,offer.pickup_approval_id,request.consent_record_id
          FROM marketplace.gaon_saathi_checkout_confirmations confirmation
          JOIN marketplace.gaon_saathi_checkout_drafts checkout ON checkout.id=confirmation.checkout_id
          JOIN marketplace.gaon_saathi_assisted_drafts request ON request.id=confirmation.request_id
          JOIN marketplace.gaon_saathi_checkout_offers offer ON offer.id=checkout.offer_id
    """).fetchone()
    unconfirmed, = db.execute("""SELECT id FROM marketplace.gaon_saathi_checkout_drafts
        WHERE request_id=%s AND id<>%s LIMIT 1""", (request,checkout)).fetchone()
    counters = """SELECT (SELECT count(*) FROM marketplace.orders),
        (SELECT count(*) FROM marketplace.order_lines),(SELECT count(*) FROM marketplace.stock_reservations),
        (SELECT count(*) FROM marketplace.inventory_movements),(SELECT count(*) FROM marketplace.payments),
        (SELECT count(*) FROM marketplace.assisted_pickup_plans),(SELECT count(*) FROM marketplace.outbox_events),
        (SELECT quantity_available FROM marketplace.inventory_lots WHERE lot_code='Synthetic checkout review lot')"""
    before = db.execute(counters).fetchone()
    create = "SELECT marketplace.create_my_gaon_saathi_order_draft(%s,%s)"
    read = "SELECT * FROM marketplace.read_my_gaon_saathi_order_handoff(%s)"

    with (connect(autocommit=True) as customer, connect(autocommit=True) as other,
          connect(application_name="gaon-order-draft-contender",autocommit=True) as contender,
          connect(autocommit=True) as monitor, ThreadPoolExecutor(max_workers=1) as executor):
        for connection, user in ((customer,owner),(other,operator),(contender,owner)):
            connection.execute("SET ROLE authenticated")
            connection.execute("SELECT set_config('request.jwt.claim.sub',%s,false)", (str(user),))
        pending, = customer.execute(read,(request,)).fetchall()
        assert pending[:2] == (checkout,terms) and pending[2] is not None and pending[3:] == (None, None, None)
        assert other.execute(read,(request,)).fetchall() == []
        assert_rejected(other,create,(checkout,True),"42501","gaon_saathi_checkout_unavailable")
        assert_rejected(customer,create,(checkout,False),"22023","gaon_saathi_order_draft_request_required")
        assert_rejected(customer,create,(unconfirmed,True),"55000","gaon_saathi_checkout_confirmation_required")
        assert_rejected(customer,"SELECT * FROM marketplace.gaon_saathi_order_drafts",(),"42501")

        for update, restore, identifier, message in (
            ("UPDATE marketplace.seller_listings SET unit_price=14 WHERE id=%s",
             "UPDATE marketplace.seller_listings SET unit_price=13 WHERE id=%s",listing,
             "gaon_saathi_checkout_terms_changed"),
            ("UPDATE marketplace.partner_pickup_site_approvals SET approval_status='SUSPENDED' WHERE id=%s",
             "UPDATE marketplace.partner_pickup_site_approvals SET approval_status='VERIFIED' WHERE id=%s",pickup,
             "gaon_saathi_checkout_offer_unavailable"),
            ("UPDATE marketplace.consent_records SET consent_state='WITHDRAWN' WHERE id=%s",
             "UPDATE marketplace.consent_records SET consent_state='GRANTED' WHERE id=%s",consent,
             "gaon_saathi_checkout_consent_required"),
        ):
            db.execute(update,(identifier,))
            try:
                assert_rejected(customer,create,(checkout,True),"55000",message)
                assert customer.execute(read,(request,)).fetchone() == pending
            finally:
                db.execute(restore,(identifier,))

        with customer.transaction():
            draft, = customer.execute(create,(checkout,True)).fetchone()
            retry = executor.submit(lambda: contender.execute(create,(checkout,True)).fetchone())
            wait_for_transaction_lock(monitor,retry,"gaon-order-draft-contender")
        assert retry.result(timeout=5) == (draft,)
        saved, = customer.execute(read,(request,)).fetchall()
        assert saved[:3] == pending[:3] and saved[3] == draft and saved[4] >= pending[2]

        # Historical replay can retrieve the same draft after terms change without creating another.
        db.execute("UPDATE marketplace.seller_listings SET unit_price=14 WHERE id=%s", (listing,))
        try:
            assert customer.execute(create,(checkout,True)).fetchone() == (draft,)
            assert customer.execute(read,(request,)).fetchone() == saved
        finally:
            db.execute("UPDATE marketplace.seller_listings SET unit_price=13 WHERE id=%s", (listing,))

    assert db.execute("SELECT count(*) FROM marketplace.gaon_saathi_order_drafts").fetchone() == (1,)
    assert_rejected(db,"DELETE FROM marketplace.gaon_saathi_order_drafts",(),"55000",
                    "gaon_saathi_order_drafts_is_append_only")
    assert db.execute(counters).fetchone() == before
    print("PASS: one customer-owned Gaon Saathi order draft, current eligibility, stable replay and no order or stock writes")


def exercise_gaon_saathi_sandbox_submission(db, connect):
    draft, owner, operator, offer, location, lot = db.execute("""
        SELECT draft.id,request.customer_user_id,request.operator_user_id,checkout.offer_id,
               (checkout.terms->>'pickup_location_id')::uuid,lot.id
          FROM marketplace.gaon_saathi_order_drafts draft
          JOIN marketplace.gaon_saathi_checkout_drafts checkout ON checkout.id=draft.checkout_id
          JOIN marketplace.gaon_saathi_assisted_drafts request ON request.id=checkout.request_id
          JOIN marketplace.inventory_lots lot ON lot.lot_code='Synthetic checkout review lot'
    """).fetchone()
    slot, = db.execute("""INSERT INTO marketplace.assisted_pickup_slots
        (pickup_location_id,opens_at,closes_at,capacity,remaining_capacity)
        VALUES (%s,clock_timestamp()-interval '1 min',clock_timestamp()+interval '30 min',1,1)
        RETURNING id""", (location,)).fetchone()
    db.execute("""INSERT INTO marketplace.gaon_saathi_sandbox_checkout_fees (offer_id,tax_total,pickup_fee,enabled)
        VALUES (%s,1.25,2.50,true)""", (offer,))
    count = """SELECT (SELECT count(*) FROM marketplace.orders),
        (SELECT count(*) FROM marketplace.order_lines),(SELECT count(*) FROM marketplace.assisted_pickup_plans),
        (SELECT count(*) FROM marketplace.stock_reservations),(SELECT count(*) FROM marketplace.inventory_movements),
        (SELECT count(*) FROM marketplace.payments),(SELECT count(*) FROM marketplace.outbox_events),
        (SELECT count(*) FROM marketplace.gaon_saathi_sandbox_order_submissions)"""
    before = db.execute(count).fetchone()
    read = "SELECT marketplace.read_my_gaon_saathi_sandbox_order_quote(%s,%s)"
    options = "SELECT marketplace.read_my_gaon_saathi_sandbox_order_options(%s)"
    submit = "SELECT marketplace.submit_my_gaon_saathi_sandbox_order(%s,%s,%s,%s)"

    with (connect(autocommit=True) as customer, connect(autocommit=True) as other,
          connect(application_name="gaon-sandbox-submit-contender",autocommit=True) as contender,
          connect(autocommit=True) as monitor, ThreadPoolExecutor(max_workers=1) as executor):
        for connection, user in ((customer,owner),(other,operator),(contender,owner)):
            connection.execute("SET ROLE authenticated")
            connection.execute("SELECT set_config('request.jwt.claim.sub',%s,false)", (str(user),))
        listed, = customer.execute(options,(draft,)).fetchone()
        assert listed["order_id"] is None and str(slot) in {row["pickup_slot_id"] for row in listed["slots"]}
        assert_rejected(other,options,(draft,),"42501","gaon_saathi_order_draft_unavailable")
        quote, = customer.execute(read,(draft,slot)).fetchone()
        assert [Decimal(str(quote[key])) for key in ("tax_total","pickup_fee","grand_total")] == [
            Decimal("1.25"),Decimal("2.50"),Decimal("42.75")]
        args = (draft,slot,Jsonb(quote),True)
        assert_rejected(other,read,(draft,slot),"42501","gaon_saathi_order_draft_unavailable")
        assert_rejected(other,submit,args,"42501","gaon_saathi_order_draft_unavailable")
        assert_rejected(customer,submit,(*args[:3],False),"22023","gaon_saathi_sandbox_confirmation_required")
        assert_rejected(customer,submit,(draft,slot,Jsonb({**quote,"grand_total":1}),True),
                        "55000","gaon_saathi_sandbox_quote_changed")
        assert_rejected(customer,read,(draft,uuid4()),"55000","gaon_saathi_sandbox_quote_unavailable")

        certificate, review_status = db.execute("""
            SELECT review.id,review.review_status
              FROM marketplace.gaon_saathi_checkout_offers offer
              JOIN marketplace.seller_listings listing ON listing.id=offer.listing_id
              JOIN marketplace.product_compliance_records review
                ON review.organisation_id=listing.organisation_id AND review.product_sku_id=listing.product_sku_id
             WHERE offer.id=%s AND review.compliance_type='FIXTURE_CERTIFICATE'
        """, (offer,)).fetchone()
        db.execute("UPDATE marketplace.product_compliance_records SET review_status='PENDING' WHERE id=%s",
                   (certificate,))
        try:
            assert_rejected(customer,submit,args,"55000","gaon_saathi_checkout_offer_unavailable")
            assert db.execute(count).fetchone() == before
            assert db.execute("SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s",
                              (slot,)).fetchone() == (1,)
        finally:
            db.execute("UPDATE marketplace.product_compliance_records SET review_status=%s WHERE id=%s",
                       (review_status,certificate))
        print("PASS: new Gaon Saathi submission denies stale seller compliance without consuming capacity")

        # Commit a review change while the submitter is waiting on the pickup slot.
        try:
            with db.transaction():
                db.execute("SELECT id FROM marketplace.assisted_pickup_slots WHERE id=%s FOR UPDATE", (slot,))
                blocked = executor.submit(
                    assert_rejected,contender,submit,args,"55000","gaon_saathi_checkout_offer_unavailable")
                wait_for_transaction_lock(monitor,blocked,"gaon-sandbox-submit-contender")
                monitor.execute("UPDATE marketplace.product_compliance_records SET review_status='PENDING' WHERE id=%s",
                                (certificate,))
            blocked.result(timeout=5)
            assert db.execute(count).fetchone() == before
            assert db.execute("SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s",
                              (slot,)).fetchone() == (1,)
        finally:
            db.execute("UPDATE marketplace.product_compliance_records SET review_status=%s WHERE id=%s",
                       (review_status,certificate))
        print("PASS: Gaon Saathi observes seller revocation committed while submission waits on capacity")

        spec_sku = quote["checkout_terms"]["product_sku_id"]
        db.execute("UPDATE marketplace.product_specifications SET reviewed_status='PENDING' WHERE product_sku_id=%s",
                   (spec_sku,))
        try:
            assert_rejected(customer,submit,args,"55000","gaon_saathi_checkout_offer_unavailable")
            assert db.execute(count).fetchone() == before
            assert db.execute("SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s",
                              (slot,)).fetchone() == (1,)
        finally:
            db.execute("UPDATE marketplace.product_specifications SET reviewed_status='APPROVED' WHERE product_sku_id=%s",
                       (spec_sku,))
        print("PASS: Gaon Saathi denies a fresh submission after the SKU specification returns to review")

        db.execute("UPDATE marketplace.gaon_saathi_sandbox_checkout_fees SET pickup_fee=3 WHERE offer_id=%s", (offer,))
        try:
            assert_rejected(customer,submit,args,"55000","gaon_saathi_sandbox_quote_changed")
        finally:
            db.execute("UPDATE marketplace.gaon_saathi_sandbox_checkout_fees SET pickup_fee=2.50 WHERE offer_id=%s", (offer,))
        db.execute("UPDATE marketplace.assisted_pickup_slots SET remaining_capacity=0 WHERE id=%s", (slot,))
        try:
            available, = customer.execute(options,(draft,)).fetchone()
            assert str(slot) not in {row["pickup_slot_id"] for row in available["slots"]}
            assert_rejected(customer,submit,args,"55000","gaon_saathi_sandbox_quote_unavailable")
        finally:
            db.execute("UPDATE marketplace.assisted_pickup_slots SET remaining_capacity=1 WHERE id=%s", (slot,))
        assert db.execute(count).fetchone() == before

        # A concurrent inventory change wins after the initial quote read. Allocation failure
        # rolls back the provisional order, line and pickup assignment in the losing transaction.
        try:
            with db.transaction():
                db.execute("UPDATE marketplace.inventory_lots SET quantity_available=0 WHERE id=%s", (lot,))
                loser = executor.submit(assert_rejected,contender,submit,args,"55000","stock_unavailable_or_lot_ineligible")
                wait_for_transaction_lock(monitor,loser,"gaon-sandbox-submit-contender")
            loser.result(timeout=5)
            assert db.execute(count).fetchone() == before
            assert db.execute("SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s",
                              (slot,)).fetchone() == (1,)
        finally:
            db.execute("UPDATE marketplace.inventory_lots SET quantity_available=3 WHERE id=%s", (lot,))

        with customer.transaction():
            order, = customer.execute(submit,args).fetchone()
            retry = executor.submit(lambda: contender.execute(submit,args).fetchone())
            wait_for_transaction_lock(monitor,retry,"gaon-sandbox-submit-contender")
        assert retry.result(timeout=5) == (order,)
        assert customer.execute(options,(draft,)).fetchone() == ({"order_id": str(order), "slots": []},)
        assert_rejected(customer,submit,(draft,slot,Jsonb({**quote,"pickup_fee":3}),True),
                        "22023","conflicting_gaon_saathi_sandbox_submission")
        assert_rejected(customer,"SELECT * FROM marketplace.gaon_saathi_sandbox_checkout_fees",(),"42501")

    assert db.execute("""SELECT order_status,subtotal,tax_total,delivery_fee,grand_total
        FROM marketplace.orders WHERE id=%s""", (order,)).fetchone() == (
        "ORDER_CREATED",39,Decimal("1.25"),Decimal("2.50"),Decimal("42.75"))
    assert db.execute("""SELECT stock.inventory_lot_id,stock.quantity,line.line_total,hold.slot_id,assignment.order_id
        FROM marketplace.assisted_pickup_plans plan
        JOIN marketplace.partner_assignments assignment ON assignment.id=plan.pickup_assignment_id
        JOIN marketplace.stock_reservations stock ON stock.id=plan.stock_reservation_id
        JOIN marketplace.order_lines line ON line.id=stock.order_line_id
        JOIN marketplace.assisted_pickup_slot_holds hold ON hold.stock_reservation_id=stock.id
        WHERE line.order_id=%s""", (order,)).fetchall() == [(lot,3,Decimal("40.25"),slot,order)]
    assert db.execute("SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s", (slot,)).fetchone() == (0,)
    assert db.execute("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s", (lot,)).fetchone() == (0,)
    assert db.execute(count).fetchone() == tuple(value + delta for value, delta in zip(before,(1,1,1,1,1,0,0,1)))
    print("PASS: synthetic buyer submission, exact fee and stock checks, atomic rollback and one pickup reservation")


def exercise_pickup_payment_hold_guards(db, buyer, order, stock, start_payment, can_start_payment, channel):
    lot, hold_until, lot_status, available, slot, slot_status, capacity = db.execute("""
        SELECT lot.id,stock.held_until,lot.lot_status,lot.quantity_available,slot.id,slot.slot_status,slot.remaining_capacity
          FROM marketplace.stock_reservations stock
          JOIN marketplace.inventory_lots lot ON lot.id=stock.inventory_lot_id
          JOIN marketplace.assisted_pickup_slot_holds hold ON hold.stock_reservation_id=stock.id
          JOIN marketplace.assisted_pickup_slots slot ON slot.id=hold.slot_id
         WHERE stock.id=%s
    """, (stock,)).fetchone()
    counts_sql = """SELECT
        (SELECT order_status FROM marketplace.orders WHERE id=%s),
        (SELECT count(*) FROM marketplace.payments WHERE order_id=%s),
        (SELECT count(*) FROM marketplace.order_events WHERE order_id=%s),
        (SELECT count(*) FROM marketplace.outbox_events),
        (SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s),
        (SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s)"""
    count_args = (order, order, order, lot, slot)
    initial = db.execute(counts_sql, count_args).fetchone()
    assert initial[:2] == ("ORDER_CREATED", 0)
    assert initial[-2:] == (available,capacity)
    assert can_start_payment()
    expired_at, = db.execute("SELECT created_at + interval '1 millisecond' FROM marketplace.stock_reservations WHERE id=%s",
                             (stock,)).fetchone()
    for statement, changed, restore in (
        ("UPDATE marketplace.stock_reservations SET held_until=%s WHERE id=%s",
         (expired_at, stock), (hold_until, stock)),
        ("UPDATE marketplace.inventory_lots SET lot_status=%s WHERE id=%s", ("RECALLED", lot), (lot_status, lot)),
        ("UPDATE marketplace.assisted_pickup_slots SET slot_status=%s WHERE id=%s",
         ("SUSPENDED", slot), (slot_status, slot)),
    ):
        db.execute(statement, changed)
        try:
            assert not can_start_payment()
            assert_rejected(buyer, start_payment, (order,), "55000", "gaon_saathi_sandbox_hold_unavailable")
            assert db.execute(counts_sql, count_args).fetchone() == initial
        finally:
            db.execute(statement, restore)
        assert can_start_payment()
    print(f"PASS: {channel} exposes no payment action for expired, recalled or suspended pickup holds")

    # Exercise the existing internal release inside a rollback-only recovery rehearsal.
    line_id, quantity = db.execute("SELECT order_line_id,quantity FROM marketplace.stock_reservations WHERE id=%s",
                                  (stock,)).fetchone()
    release = """SELECT id,released_at,release_reason
        FROM marketplace.release_order_line_stock(%s)"""
    assert_rejected(buyer, release, (line_id,), "42501")
    assert_rejected(db, release, (line_id,), "55000", "stock_hold_cannot_release")
    release_count = """SELECT count(*) FROM marketplace.inventory_movements
        WHERE reference_type='STOCK_RESERVATION' AND reference_id=%s AND movement_type='RELEASE'"""
    assert db.execute(release_count, (stock,)).fetchone() == (0,)
    with db.transaction(force_rollback=True):
        db.execute("UPDATE marketplace.stock_reservations SET held_until=%s WHERE id=%s", (expired_at, stock))
        first = db.execute(release,(line_id,)).fetchone()
        assert first[0] == stock and first[1] is not None and first[2] == "EXPIRED"
        assert db.execute(release,(line_id,)).fetchone() == first
        assert db.execute(counts_sql, count_args).fetchone() == (*initial[:-2], available + quantity, capacity + 1)
        assert db.execute(release_count, (stock,)).fetchone() == (1,)
    assert db.execute(counts_sql, count_args).fetchone() == initial
    assert db.execute(release_count, (stock,)).fetchone() == (0,)
    print(f"PASS: {channel} expired unpaid pickup release restores stock and capacity once in disposable QA")

    # A pending authorization/capture can no longer be handled as an unpaid expiry.
    for status in ("AUTHORIZED", "CAPTURED", "PARTIALLY_REFUNDED"):
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.stock_reservations SET held_until=%s WHERE id=%s", (expired_at, stock))
            db.execute("UPDATE marketplace.orders SET order_status='PAYMENT_PENDING' WHERE id=%s", (order,))
            payment, = db.execute("""
                INSERT INTO marketplace.payments (order_id,payment_provider,provider_payment_reference,
                    amount,currency,payment_status,idempotency_key)
                SELECT id,'GRAMSETU_SANDBOX',%s,grand_total,currency,%s,%s
                  FROM marketplace.orders WHERE id=%s RETURNING id
            """, (f'expiry-review:{order}', status, f'expiry-review:{order}', order)).fetchone()
            try:
                with db.transaction():
                    db.execute(release, (line_id,))
            except psycopg.Error as error:
                assert error.sqlstate == "55000" and error.diag.message_primary == "stock_hold_expiry_requires_payment_review"
            else:
                raise AssertionError("Ordinary expiry released stock with a payment review pending")
            assert db.execute(counts_sql, count_args).fetchone() == ("PAYMENT_PENDING", 1, *initial[2:])
            assert db.execute(release_count, (stock,)).fetchone() == (0,)
            assert db.execute("SELECT released_at FROM marketplace.stock_reservations WHERE id=%s",
                              (stock,)).fetchone() == (None,)
            assert db.execute("SELECT payment_status FROM marketplace.payments WHERE id=%s",
                              (payment,)).fetchone() == (status,)
    print(f"PASS: {channel} ordinary expiry preserves an authorized, captured or partially refunded hold")


def exercise_expiry_payment_lock_order(db, connect, order, stock, line):
    original_hold_until, = db.execute("SELECT held_until FROM marketplace.stock_reservations WHERE id=%s",
                                       (stock,)).fetchone()
    payment = None
    reference = f'expiry-race-fixture:{order}'
    try:
        with (connect(autocommit=True, application_name="pickup-expiry-payment-race") as contender,
              connect(autocommit=True) as monitor, ThreadPoolExecutor(max_workers=1) as executor):
            with db.transaction():
                # The trusted payment transition takes the order lock before changing payment state.
                db.execute("SELECT id FROM marketplace.orders WHERE id=%s FOR UPDATE", (order,))
                db.execute("UPDATE marketplace.stock_reservations SET held_until=created_at+interval '1 millisecond' WHERE id=%s",
                           (stock,))
                db.execute("UPDATE marketplace.orders SET order_status='PAYMENT_PENDING' WHERE id=%s", (order,))
                payment, = db.execute("""
                    INSERT INTO marketplace.payments (order_id,payment_provider,provider_payment_reference,
                        amount,currency,payment_status,idempotency_key)
                    SELECT id,'GRAMSETU_SANDBOX',%s,grand_total,currency,'AUTHORIZED',%s
                      FROM marketplace.orders WHERE id=%s RETURNING id
                """, (reference, reference, order)).fetchone()
                release = executor.submit(
                    assert_rejected, contender, "SELECT marketplace.release_order_line_stock(%s)", (line,),
                    "55000", "stock_hold_expiry_requires_payment_review")
                wait_for_transaction_lock(monitor, release, "pickup-expiry-payment-race")
            release.result(timeout=5)
        assert db.execute("SELECT released_at,consumed_at FROM marketplace.stock_reservations WHERE id=%s",
                          (stock,)).fetchone() == (None, None)
        assert db.execute("SELECT payment_status FROM marketplace.payments WHERE id=%s",
                          (payment,)).fetchone() == ("AUTHORIZED",)
    finally:
        db.execute("DELETE FROM marketplace.payments WHERE id=%s AND idempotency_key=%s", (payment, reference))
        db.execute("UPDATE marketplace.stock_reservations SET held_until=%s WHERE id=%s", (original_hold_until, stock))
        db.execute("UPDATE marketplace.orders SET order_status='ORDER_CREATED' WHERE id=%s", (order,))
    print("PASS: ordinary expiry waits for the order lock and observes a committed payment authorization")


def exercise_verified_pickup_ratings(db, order, line, buyer, seller, counter, direction):
    commerce_counts = """SELECT (SELECT count(*) FROM marketplace.payments),
      (SELECT count(*) FROM marketplace.stock_reservations),
      (SELECT count(*) FROM marketplace.outbox_events)"""
    before = db.execute(commerce_counts).fetchone()
    assert buyer.execute(LIST_PICKUP_RATINGS, (order,)).fetchone() == ([],)
    panel, = buyer.execute(READ_PICKUP_RATING_PANEL, (order,)).fetchone()
    assert (panel["order_id"], panel["ratings"]) == (str(order), [])
    target, = panel["targets"]
    assert target["order_line_id"] == str(line) and target["product_name"] and target["pickup_name"]
    assert_rejected(buyer, RECORD_PICKUP_RATING, (line, "PRODUCT", 0, None, False), "22023")
    assert_rejected(buyer, RECORD_PICKUP_RATING, (line, "PRODUCT", 1, "Unconfirmed draft", False), "22023")
    assert_rejected(buyer, RECORD_PICKUP_RATING, (line, "PICKUP_SERVICE", 5, "x" * 1001, True), "22023")
    product = (line, "PRODUCT", 1, "सामान की लिखित राय", True)
    service = (line, "PICKUP_SERVICE", 5, None, False)
    for other in (seller, counter):
        assert_rejected(other, RECORD_PICKUP_RATING, product, "42501", "pickup_rating_unavailable")
        assert other.execute(LIST_PICKUP_RATINGS, (order,)).fetchone() == ([],)
        assert other.execute(READ_PICKUP_RATING_PANEL, (order,)).fetchone() == (None,)
    saved_product, = buyer.execute(RECORD_PICKUP_RATING, product).fetchone()
    saved_service, = buyer.execute(RECORD_PICKUP_RATING, service).fetchone()
    assert saved_product != saved_service
    assert buyer.execute(RECORD_PICKUP_RATING, product).fetchone() == (saved_product,)
    assert buyer.execute(RECORD_PICKUP_RATING, service).fetchone() == (saved_service,)
    assert_rejected(buyer, RECORD_PICKUP_RATING, (line, "PRODUCT", 2, product[3], True),
                    "22023", "pickup_rating_conflicting_submission")
    rows, = buyer.execute(LIST_PICKUP_RATINGS, (order,)).fetchone()
    assert buyer.execute(READ_PICKUP_RATING_PANEL, (order,)).fetchone()[0]["ratings"] == rows
    assert rows[0] == {"aspect": "PICKUP_SERVICE", "order_line_id": None,
                       "pickup_location_id": str(db.execute("""
                         SELECT plan.pickup_location_id FROM marketplace.assisted_pickup_plans plan
                         JOIN marketplace.stock_reservations hold ON hold.id=plan.stock_reservation_id
                         JOIN marketplace.assisted_pickup_handovers handover ON handover.stock_reservation_id=hold.id
                         WHERE hold.order_line_id=%s
                       """, (line,)).fetchone()[0]), "score": 5, "confirmed_text": None}
    assert rows[1] == {"aspect": "PRODUCT", "order_line_id": str(line),
                       "pickup_location_id": None, "score": 1, "confirmed_text": product[3]}
    assert seller.execute(LIST_PICKUP_RATINGS, (order,)).fetchone() == ([],)
    assert_rejected(buyer, "SELECT id FROM marketplace.verified_pickup_ratings", (), "42501")
    assert db.execute(commerce_counts).fetchone() == before
    print(f"PASS: {direction} verified pickup ratings retain separate private scores, explicit written text and idempotent replay")


def exercise_submitted_gaon_saathi_order_journey(db, connect):
    """Follow the actual sandbox submission, reusing its reserved lot and pickup plan."""
    order, customer, seller, total, line, sku, quantity, unit_price, lot, hold, site, assignment, operator, proof = db.execute("""
        SELECT customer_order.id,customer_order.customer_profile_id,customer_order.seller_organisation_id,
               customer_order.grand_total,line.id,line.product_sku_id,line.quantity,line.unit_price_snapshot,
               stock.inventory_lot_id,stock.id,plan.pickup_location_id,plan.pickup_assignment_id,
               request.operator_user_id,plan.proof_sha256
          FROM marketplace.gaon_saathi_sandbox_order_submissions submission
          JOIN marketplace.gaon_saathi_order_drafts draft ON draft.id=submission.order_draft_id
          JOIN marketplace.gaon_saathi_checkout_drafts checkout ON checkout.id=draft.checkout_id
          JOIN marketplace.gaon_saathi_assisted_drafts request ON request.id=checkout.request_id
          JOIN marketplace.orders customer_order ON customer_order.id=submission.order_id
          JOIN marketplace.order_lines line ON line.order_id=customer_order.id
          JOIN marketplace.stock_reservations stock ON stock.order_line_id=line.id
          JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=stock.id
    """).fetchone()
    side_effect_counts = """SELECT (SELECT count(*) FROM marketplace.outbox_events),
        (SELECT count(*) FROM marketplace.settlement_batches), (SELECT count(*) FROM marketplace.settlement_lines)"""
    before = db.execute(side_effect_counts).fetchone()
    assert db.execute("SELECT order_status FROM marketplace.orders WHERE id=%s", (order,)).fetchone() == ("ORDER_CREATED",)
    assert db.execute("SELECT count(*) FROM marketplace.payments WHERE order_id=%s", (order,)).fetchone() == (0,)
    buyer, = db.execute("SELECT user_id FROM marketplace.customer_profiles WHERE id=%s", (customer,)).fetchone()
    manager, = db.execute("""SELECT user_id FROM marketplace.organisation_members
        WHERE organisation_id=%s AND member_role IN ('OWNER','ADMIN') AND membership_status='ACTIVE'
        ORDER BY id LIMIT 1""", (seller,)).fetchone()
    with ExitStack() as connections:
        buyer_db, seller_db, counter_db, replay_db, monitor = (
            connections.enter_context(connect(autocommit=True,application_name=name))
            for name in ("gaon-buyer","gaon-seller","gaon-counter","gaon-payment-replay","gaon-monitor")
        )
        executor = connections.enter_context(ThreadPoolExecutor(max_workers=1))
        for connection, actor in ((buyer_db,buyer),(seller_db,manager),(counter_db,operator),(replay_db,buyer)):
            connection.execute("SET ROLE authenticated")
            connection.execute("SELECT set_config('request.jwt.claim.sub',%s,false)", (str(actor),))

        workspace_roles = "SELECT marketplace.read_my_gaon_saathi_workspace_roles()"
        assert buyer_db.execute(workspace_roles).fetchone() == (["customer", "buyer"],)
        assert seller_db.execute(workspace_roles).fetchone() == (["customer", "seller"],)
        assert counter_db.execute(workspace_roles).fetchone() == (["customer", "operator", "counter"],)
        with connect(autocommit=True) as anonymous:
            anonymous.execute("SET ROLE anonymous")
            assert_rejected(anonymous, workspace_roles, (), "42501")
            anonymous.execute("SET ROLE authenticated")
            assert_rejected(anonymous, workspace_roles, (), "28000", "gaon_saathi_auth_required")

        lifecycle = "SELECT marketplace.read_gaon_saathi_sandbox_lifecycle(%s,%s)"
        buyer_status, = buyer_db.execute(lifecycle,(order,"buyer")).fetchone()
        assert buyer_status["actions"] == ["start_payment"] and buyer_status["grand_total"] == 42.75
        assert_rejected(buyer_db, RECORD_PICKUP_RATING, (line, "PRODUCT", 1, None, False),
                        "42501", "pickup_rating_unavailable")
        assert buyer_db.execute(READ_PICKUP_RATING_PANEL, (order,)).fetchone() == (None,)
        assert_rejected(buyer_db,lifecycle,(order,"seller"),"42501","gaon_saathi_sandbox_seller_required")
        assert_rejected(seller_db,lifecycle,(order,"buyer"),"42501","gaon_saathi_sandbox_order_unavailable")
        assert_rejected(seller_db,lifecycle,(order,"counter"),"42501","gaon_saathi_sandbox_counter_required")
        slot_capacity = "SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s"
        hold_slot = "SELECT slot_id FROM marketplace.assisted_pickup_slot_holds WHERE stock_reservation_id=%s"
        original, = db.execute(hold_slot, (hold,)).fetchone()
        original_capacity, = db.execute(slot_capacity, (original,)).fetchone()
        replacement, = db.execute("""INSERT INTO marketplace.assisted_pickup_slots
          (pickup_location_id,opens_at,closes_at,capacity,remaining_capacity)
          VALUES (%s,clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '5 minutes',1,1)
          RETURNING id""", (site,)).fetchone()
        options_sql = "SELECT marketplace.list_my_gaon_saathi_pickup_slot_changes(%s)"
        replace_sql = "SELECT marketplace.replace_my_gaon_saathi_pickup_slot(%s,%s,%s)"
        assert_rejected(seller_db,options_sql,(order,),"42501","gaon_saathi_sandbox_order_unavailable")
        options, = buyer_db.execute(options_sql, (order,)).fetchone()
        reviewed_slot, = (option for option in options if option["slot_id"] == str(replacement))
        assert reviewed_slot["current_slot_id"] == str(original) and reviewed_slot["total"] == 42.75
        request_id = uuid4()
        replace_args = (order,request_id,Jsonb(reviewed_slot))
        assert_rejected(seller_db,replace_sql,replace_args,"42501","gaon_saathi_sandbox_order_unavailable")
        assert_rejected(buyer_db,replace_sql,(order,request_id,Jsonb({**reviewed_slot,"pickup_fee":99})),
                        "55000","gaon_saathi_pickup_option_changed")
        with db.transaction(force_rollback=True):
            db.execute("""INSERT INTO marketplace.payments
              (order_id,payment_provider,amount,currency,payment_status,idempotency_key)
              SELECT id,'GRAMSETU_SANDBOX',grand_total,currency,'AUTHORIZED',%s
                FROM marketplace.orders WHERE id=%s""", (f"pickup-change-authorized:{order}",order))
            db.execute("SET LOCAL ROLE authenticated")
            db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(buyer),))
            assert db.execute(options_sql,(order,)).fetchone() == ([],)
            with db.transaction(force_rollback=True):
                assert_rejected(db,replace_sql,replace_args,"55000","gaon_saathi_sandbox_order_state_changed")
        previously_assigned = db.execute("""UPDATE marketplace.gaon_saathi_operator_site_assignments
          SET revoked_at=clock_timestamp() WHERE site_location_id=%s AND revoked_at IS NULL
          RETURNING organisation_member_id""",(site,)).fetchall()
        try:
            assert counter_db.execute(workspace_roles).fetchone() == (["customer"],)
            assert_rejected(buyer_db,replace_sql,replace_args,"55000","gaon_saathi_pickup_operator_unavailable")
            assert db.execute(hold_slot,(hold,)).fetchone() == (original,)
            assert db.execute(slot_capacity,(original,)).fetchone() == (original_capacity,)
        finally:
            for (member,) in previously_assigned:
                db.execute("""UPDATE marketplace.gaon_saathi_operator_site_assignments SET revoked_at=NULL
                  WHERE site_location_id=%s AND organisation_member_id=%s""",(site,member))
        db.execute("UPDATE marketplace.assisted_pickup_slots SET remaining_capacity=0 WHERE id=%s",(replacement,))
        assert_rejected(buyer_db,replace_sql,replace_args,"55000","gaon_saathi_pickup_option_changed")
        assert db.execute(hold_slot,(hold,)).fetchone() == (original,)
        assert db.execute(slot_capacity,(original,)).fetchone() == (original_capacity,)
        db.execute("UPDATE marketplace.assisted_pickup_slots SET remaining_capacity=1 WHERE id=%s",(replacement,))
        with buyer_db.transaction(force_rollback=True):
            assert buyer_db.execute(replace_sql,replace_args).fetchone() == (replacement,)
        assert db.execute(hold_slot,(hold,)).fetchone() == (original,)
        assert db.execute(slot_capacity,(replacement,)).fetchone() == (1,)
        with buyer_db.transaction():
            assert buyer_db.execute(replace_sql,replace_args).fetchone() == (replacement,)
            change_retry = executor.submit(lambda: replay_db.execute(replace_sql,replace_args).fetchone())
            wait_for_transaction_lock(monitor,change_retry,"gaon-payment-replay")
        assert change_retry.result(timeout=5) == (replacement,)
        assert db.execute("SELECT count(*) FROM marketplace.gaon_saathi_pickup_slot_changes WHERE order_id=%s",
                          (order,)).fetchone() == (1,)
        assert db.execute(hold_slot,(hold,)).fetchone() == (replacement,)
        assert db.execute(slot_capacity,(original,)).fetchone() == (original_capacity+1,)
        assert db.execute(slot_capacity,(replacement,)).fetchone() == (0,)
        moved_status, = buyer_db.execute(lifecycle,(order,"buyer")).fetchone()
        assert moved_status["pickup_opens_at"] == reviewed_slot["opens_at"]
        assert moved_status["grand_total"] == buyer_status["grand_total"]
        print("PASS: Gaon Saathi slot replacement preserves the old booking on failure and transfers capacity once")
        handover = "SELECT marketplace.handover_gaon_saathi_sandbox_order(%s,%s,%s)"
        pickup_args = (order,uuid4(),proof)
        assert_rejected(counter_db,handover,pickup_args,"55000","gaon_saathi_sandbox_order_state_changed")
        start_payment = "SELECT marketplace.start_my_gaon_saathi_sandbox_payment(%s)"
        pack = "SELECT marketplace.pack_gaon_saathi_sandbox_order(%s)"
        assert_rejected(seller_db,start_payment,(order,),"42501","gaon_saathi_sandbox_order_unavailable")

        def can_start_payment():
            result, = buyer_db.execute(lifecycle, (order, "buyer")).fetchone()
            assert result["payment_status"] == "NOT_STARTED"
            return "start_payment" in result["actions"]

        exercise_pickup_payment_hold_guards(db, buyer_db, order, hold, start_payment, can_start_payment, "Gaon Saathi")
        exercise_expiry_payment_lock_order(db, connect, order, hold, line)
        with buyer_db.transaction():
            payment, = buyer_db.execute(start_payment,(order,)).fetchone()
            retry = executor.submit(lambda: replay_db.execute(start_payment,(order,)).fetchone())
            wait_for_transaction_lock(monitor,retry,"gaon-payment-replay")
        assert retry.result(timeout=5) == (payment,)
        assert_rejected(seller_db,pack,(order,),"55000","gaon_saathi_sandbox_capture_required")
        reference, = db.execute("SELECT provider_payment_reference FROM marketplace.payments WHERE id=%s",
                                (payment,)).fetchone()
        event_key = "submitted-gaon-rehearsal"
        occurred, = db.execute("SELECT clock_timestamp()").fetchone()
        captured = int(total * 100)
        capture = """SELECT payment_event_id,disposition FROM marketplace.record_verified_sandbox_payment_event(
            %s,%s,%s,'CAPTURED',%s,%s,'INR',%s)"""
        mismatch = (payment,reference,event_key+"-wrong",occurred,captured-1,"c"*64)
        _, disposition = db.execute(capture,mismatch).fetchone()
        assert disposition == "AMOUNT_CURRENCY_REVIEW"
        assert db.execute("SELECT payment_status FROM marketplace.payments WHERE id=%s", (payment,)).fetchone() == ("PENDING",)
        capture_args = (payment,reference,event_key+"-capture",occurred,captured,"d"*64)
        capture_event = db.execute(capture,capture_args).fetchone()
        event, disposition = capture_event
        assert disposition == "CAPTURE_WITH_ACTIVE_HOLDS"
        journal = "SELECT amount_minor,credit_account FROM marketplace.post_sandbox_capture_journal(%s)"
        assert db.execute(journal,(event,)).fetchone() == (captured,"ORDER_FUNDS_PENDING_ALLOCATION")
        assert db.execute(journal,(event,)).fetchone() == (captured,"ORDER_FUNDS_PENDING_ALLOCATION")
        assert db.execute("SELECT order_status FROM marketplace.orders WHERE id=%s", (order,)).fetchone() == ("PAYMENT_PENDING",)
        assert db.execute("SELECT consumed_at,released_at FROM marketplace.stock_reservations WHERE id=%s",
                          (hold,)).fetchone() == (None, None)
        assert_rejected(counter_db,handover,pickup_args,"55000","gaon_saathi_sandbox_order_state_changed")
        seller_status, = seller_db.execute(lifecycle,(order,"seller")).fetchone()
        assert seller_status["actions"] == ["pack"] and seller_status["payment_status"] == "CAPTURED"
        assert_rejected(counter_db,pack,(order,),"42501","gaon_saathi_sandbox_seller_required")
        assert seller_db.execute(pack,(order,)).fetchone() == (order,)
        assert seller_db.execute(pack,(order,)).fetchone() == (order,)
        assert buyer_db.execute(options_sql,(order,)).fetchone() == ([],)
        assert_rejected(buyer_db,replace_sql,(order,uuid4(),Jsonb(reviewed_slot)),
                        "55000","gaon_saathi_sandbox_order_state_changed")
        counter_status, = counter_db.execute(lifecycle,(order,"counter")).fetchone()
        assert counter_status["actions"] == ["handover"]
        assert counter_status["grand_total"] is None and counter_status["payment_status"] is None
        assert "proof_sha256" not in counter_status and "customer_profile_id" not in counter_status
        assert_rejected(buyer_db,handover,pickup_args,"42501","gaon_saathi_sandbox_counter_required")
        assert_rejected(counter_db,handover,(*pickup_args[:2],"a"*64),"42501","assisted_pickup_proof_mismatch")
        operator_scope = """UPDATE marketplace.gaon_saathi_operator_site_assignments scope SET revoked_at=%s
            FROM marketplace.organisation_members member WHERE member.id=scope.organisation_member_id
            AND member.user_id=%s AND scope.site_location_id=%s"""
        revoked, = db.execute("SELECT clock_timestamp()").fetchone()
        db.execute(operator_scope,(revoked,operator,site))
        try:
            assert_rejected(counter_db,handover,pickup_args,"42501","gaon_saathi_sandbox_counter_required")
        finally:
            db.execute(operator_scope,(None,operator,site))
        assert counter_db.execute(handover,pickup_args).fetchone() == (pickup_args[1],)
        assert counter_db.execute(handover,pickup_args).fetchone() == (pickup_args[1],)
        exercise_verified_pickup_ratings(db, order, line, buyer_db, seller_db, counter_db, "Gaon Saathi")
        assert db.execute(capture,capture_args).fetchone() == capture_event
        dispatch, = db.execute("""SELECT id FROM marketplace.inventory_movements WHERE inventory_lot_id=%s
            AND movement_type='DISPATCH' AND reference_type='ORDER_LINE' AND reference_id=%s AND quantity_delta=-%s
            """, (lot,line,quantity)).fetchone()
        assert db.execute("SELECT assignment_status FROM marketplace.partner_assignments WHERE id=%s",
                          (assignment,)).fetchone() == ("COMPLETED",)
        return_id = uuid4()
        request = "SELECT marketplace.request_my_gaon_saathi_sandbox_return(%s,%s,%s,%s)"
        approve = "SELECT marketplace.approve_gaon_saathi_sandbox_return(%s,%s)"
        receive = "SELECT marketplace.receive_gaon_saathi_sandbox_return(%s,%s,%s,%s)"
        request_args = (order,return_id,1,"Synthetic one-unit return")
        receive_args = (order,return_id,1,"e"*64)
        assert_rejected(counter_db,request,request_args,"42501","gaon_saathi_sandbox_order_unavailable")
        assert buyer_db.execute(request,request_args).fetchone() == (return_id,)
        assert buyer_db.execute(request,request_args).fetchone() == (return_id,)
        assert db.execute("SELECT approved_receipt_quantity FROM marketplace.returns WHERE id=%s",
                          (return_id,)).fetchone() == (None,)
        assert seller_db.execute(lifecycle,(order,"seller")).fetchone()[0]["actions"] == ["approve_return"]
        assert counter_db.execute(lifecycle,(order,"counter")).fetchone()[0]["actions"] == []
        assert_rejected(counter_db,receive,receive_args,"55000","return_receipt_not_approved")
        assert_rejected(counter_db,approve,(order,return_id),"42501","gaon_saathi_sandbox_seller_required")
        assert seller_db.execute(approve,(order,return_id)).fetchone() == (return_id,)
        assert seller_db.execute(approve,(order,return_id)).fetchone() == (return_id,)
        counter_status, = counter_db.execute(lifecycle,(order,"counter")).fetchone()
        assert counter_status["actions"] == ["receive_return"] and counter_status["return_reason"] is None
        assert_rejected(buyer_db,receive,receive_args,"42501","gaon_saathi_sandbox_counter_required")
        assert counter_db.execute(receive,receive_args).fetchone() == (return_id,)
        assert counter_db.execute(receive,receive_args).fetchone() == (return_id,)
        assert [row["score"] for row in buyer_db.execute(LIST_PICKUP_RATINGS, (order,)).fetchone()[0]] == [5, 1]
        returned, = db.execute("SELECT quarantine_lot_id FROM marketplace.return_receipts WHERE return_id=%s AND dispatch_movement_id=%s",
                               (return_id,dispatch)).fetchone()
        assert db.execute("""SELECT next_status,actor_user_id FROM marketplace.order_events
            WHERE order_id=%s ORDER BY created_at,id""", (order,)).fetchall() == [
                ("PAYMENT_PENDING",buyer),("PACKED",manager),("DELIVERED",operator),("RETURN_REQUESTED",buyer)
            ]
        assert db.execute("""SELECT organisation_id,product_sku_id,quantity_received,quantity_available,lot_status
            FROM marketplace.inventory_lots WHERE id=%s""", (returned,)).fetchone() == (seller,sku,1,0,"QUARANTINE")

        # One returned unit's item price is the agreed synthetic refund fixture.
        # Tax, pickup charge and commercial refund policy remain separate.
        refund_reference = f"GRAMSETU_SANDBOX:{event_key}-refund"
        refund, = db.execute("""INSERT INTO marketplace.refunds
            (payment_id,order_id,amount,refund_status,provider_refund_reference,idempotency_key)
            VALUES (%s,%s,%s,'PROCESSING',%s,%s) RETURNING id""",
            (payment,order,unit_price,refund_reference,reference)).fetchone()
        refunded = int(unit_price * 100)
        reverse = """SELECT capture_event_id,amount_minor FROM marketplace.record_verified_sandbox_refund(%s,%s,%s,%s,%s,%s)"""
        refund_args = (refund,refund_reference,f"GRAMSETU_SANDBOX:{event_key}-refund-event","f"*64,refunded,"INR")
        assert db.execute(reverse,refund_args).fetchone() == (event,refunded)
        assert db.execute(reverse,refund_args).fetchone() == (event,refunded)
        cutoff, = db.execute("SELECT clock_timestamp()").fetchone()
        statement = (payment,reference,f"GRAMSETU_SANDBOX:{event_key}-settlement",cutoff,"e"*64,
                     captured,refunded,captured-refunded,"INR")
        settle = """SELECT result,ledger_refund_minor FROM marketplace.reconcile_sandbox_settlement_line(%s,%s,%s,%s,%s,%s,%s,%s,%s)"""
        assert db.execute(settle,statement).fetchone() == ("MATCHED",refunded)
        assert db.execute(settle,statement).fetchone() == ("MATCHED",refunded)
        assert db.execute("""SELECT sum(CASE side WHEN 'DEBIT' THEN amount_minor ELSE -amount_minor END),
            sum(CASE WHEN account='PSP_CLEARING' THEN CASE side WHEN 'DEBIT' THEN amount_minor ELSE -amount_minor END ELSE 0 END)
            FROM (
              SELECT account,side,amount_minor FROM marketplace.sandbox_capture_postings WHERE payment_id=%s
              UNION ALL
              SELECT account,side,amount_minor FROM marketplace.sandbox_refund_postings WHERE payment_id=%s
            ) postings""", (payment,payment)).fetchone() == (0,captured-refunded)
        assert db.execute(side_effect_counts).fetchone() == before
        print("PASS: submitted Gaon Saathi order linked to one synthetic capture, dispatch, quarantined return and matched settlement")



def exercise_franchise_quote(db, connect):
    listing, seller, sku, buyer = db.execute("""
      SELECT listing.id,listing.organisation_id,listing.product_sku_id,request.customer_user_id
        FROM marketplace.gaon_saathi_checkout_drafts checkout
        JOIN marketplace.gaon_saathi_checkout_offers offer ON offer.id=checkout.offer_id
        JOIN marketplace.seller_listings listing ON listing.id=offer.listing_id
        JOIN marketplace.gaon_saathi_assisted_drafts request ON request.id=checkout.request_id
    """).fetchone()
    db.execute("""INSERT INTO marketplace.origin_evidence
        (origin_claim_id,evidence_type,private_object_key,evidence_status)
        SELECT origin_claim_id,'FIXTURE','synthetic-franchise-origin','ACCEPTED'
        FROM marketplace.seller_listings WHERE id=%s""", (listing,))
    site, partner, counter = db.execute("""
      SELECT site.id,partner.id,operator.user_id
        FROM marketplace.inventory_locations site
        JOIN marketplace.partner_profiles partner ON partner.organisation_id=site.organisation_id
        JOIN marketplace.organisation_members operator ON operator.organisation_id=site.organisation_id
       WHERE site.location_name='Synthetic franchise counter'
    """).fetchone()
    approval, = db.execute("""INSERT INTO marketplace.partner_pickup_site_approvals
      (seller_organisation_id,product_sku_id,pickup_location_id,pickup_partner_id,approval_status)
      VALUES (%s,%s,%s,%s,'VERIFIED') RETURNING id""", (seller, sku, site, partner)).fetchone()
    slot, = db.execute("""INSERT INTO marketplace.assisted_pickup_slots
      (pickup_location_id,opens_at,closes_at,capacity,remaining_capacity)
      VALUES (%s,clock_timestamp()-interval '1 min',clock_timestamp()+interval '15 min',1,1) RETURNING id""", (site,)).fetchone()
    lot, = db.execute("""INSERT INTO marketplace.inventory_lots
      (organisation_id,product_sku_id,inventory_location_id,lot_code,lot_status,
       quantity_received,quantity_available,expires_on)
      VALUES (%s,%s,%s,'FRANCHISE-QUOTE','AVAILABLE',4,4,current_date+30) RETURNING id""", (seller, sku, site)).fetchone()
    db.execute("INSERT INTO marketplace.franchise_sandbox_pickup_terms VALUES (%s,%s,1.50,2.00,true)", (listing, approval))
    sentinel = """SELECT (SELECT count(*) FROM marketplace.orders),
       (SELECT count(*) FROM marketplace.stock_reservations),
       (SELECT count(*) FROM marketplace.payments),
       (SELECT count(*) FROM marketplace.outbox_events),
       (SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s),
       (SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s)"""
    counts_before = db.execute(sentinel, (lot, slot)).fetchone()
    quote = "SELECT marketplace.read_my_franchise_sandbox_pickup_quote(%s,%s,%s,%s)"
    args = (listing, approval, slot, 2)
    with connect(autocommit=True) as customer, connect(autocommit=True) as operator:
        for connection, identity in ((customer, buyer), (operator, counter)):
            connection.execute("SET ROLE authenticated")
            connection.execute("SELECT set_config('request.jwt.claim.sub',%s,false)", (str(identity),))
        row, = customer.execute(quote, args).fetchone()
        assert row["seller_id"] == str(seller) and row["pickup_operator_name"] == "Synthetic city franchise"
        assert row["pickup_site_name"] == "Synthetic franchise counter" and row["origin_district"]
        assert row["currency"] == "INR" and Decimal(str(row["grand_total"])) == (
            2 * Decimal(str(row["unit_price"])) + Decimal("3.50"))
        assert "lot_id" not in row and "customer_id" not in row
        assert_rejected(operator, quote, args, "42501", "franchise_sandbox_customer_required")
        assert_rejected(customer, quote, (listing, approval, slot, 0), "22023", "franchise_sandbox_quantity_required")
        assert_rejected(customer, quote, (listing, approval, uuid4(), 2), "55000", "franchise_sandbox_quote_unavailable")
        for statement, identifier in (
            ("UPDATE marketplace.inventory_lots SET lot_status='RECALLED' WHERE id=%s", lot),
            ("UPDATE marketplace.assisted_pickup_slots SET remaining_capacity=0 WHERE id=%s", slot),
            ("UPDATE marketplace.seller_listings SET listing_status='PAUSED' WHERE id=%s", listing),
            ("UPDATE marketplace.inventory_locations SET location_status='SUSPENDED' WHERE id=%s", site),
            ("UPDATE marketplace.partner_pickup_site_approvals SET approval_status='SUSPENDED' WHERE id=%s", approval),
        ):
            with db.transaction(force_rollback=True):
                # Read the changed fixture inside the same isolated transaction.
                db.execute(statement, (identifier,))
                db.execute("SET LOCAL ROLE authenticated")
                db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (str(buyer),))
                try:
                    with db.transaction():
                        db.execute(quote, args)
                except psycopg.Error as error:
                    assert error.sqlstate == "55000" and error.diag.message_primary == "franchise_sandbox_quote_unavailable"
                else:
                    raise AssertionError("Ineligible franchise quote was accepted")
        assert_rejected(customer, "SELECT * FROM marketplace.franchise_sandbox_pickup_terms", (), "42501")
    assert db.execute(sentinel, (lot, slot)).fetchone() == counts_before
    print("PASS: independent city franchise quote preserves seller/origin/site, exact fees and read-only stock, and denies unavailable terms")


def exercise_franchise_pickup_submission(db, connect):
    listing, approval, slot, buyer, lot, member, seller = db.execute("""
       SELECT terms.listing_id, terms.pickup_approval_id, slot.id, request.customer_user_id,
              lot.id, member.id, pickup.seller_organisation_id
         FROM marketplace.franchise_sandbox_pickup_terms terms
         JOIN marketplace.partner_pickup_site_approvals pickup ON pickup.id=terms.pickup_approval_id
         JOIN marketplace.inventory_locations site ON site.id=pickup.pickup_location_id
         JOIN marketplace.organisation_members member ON member.organisation_id=site.organisation_id
         JOIN marketplace.assisted_pickup_slots slot ON slot.pickup_location_id=site.id AND slot.remaining_capacity=1
         JOIN marketplace.inventory_lots lot ON lot.inventory_location_id=site.id AND lot.lot_code='FRANCHISE-QUOTE'
         JOIN marketplace.gaon_saathi_checkout_offers offer ON offer.listing_id=terms.listing_id
         JOIN marketplace.gaon_saathi_checkout_drafts checkout ON checkout.offer_id=offer.id
         JOIN marketplace.gaon_saathi_assisted_drafts request ON request.id=checkout.request_id
    """).fetchone()
    another_buyer = uuid4()
    db.execute('INSERT INTO neon_auth."user" (id) VALUES (%s)', (another_buyer,))
    db.execute("INSERT INTO marketplace.customer_profiles(user_id) VALUES (%s)", (another_buyer,))
    db.execute("""INSERT INTO marketplace.franchise_sandbox_pickup_counter_assignments
       (pickup_approval_id,organisation_member_id) VALUES (%s,%s)""", (approval, member))
    request = uuid4()
    counts = """SELECT (SELECT count(*) FROM marketplace.orders), (SELECT count(*) FROM marketplace.payments),
        (SELECT count(*) FROM marketplace.outbox_events), (SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s),
        (SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s)"""
    before = db.execute(counts, (lot, slot)).fetchone()
    quote_sql = "SELECT marketplace.read_my_franchise_sandbox_pickup_quote(%s,%s,%s,2)"
    submit = "SELECT marketplace.submit_my_franchise_sandbox_pickup(%s,%s,%s,%s)"
    with (connect(autocommit=True) as customer,
          connect(autocommit=True, application_name="franchise-checkout-competitor") as other,
          connect(autocommit=True, application_name="franchise-checkout-retry") as contender,
          connect(autocommit=True) as monitor, ThreadPoolExecutor(max_workers=2) as executor):
        for connection, identity in ((customer, buyer), (contender, buyer), (other, another_buyer)):
            connection.execute("SET ROLE authenticated")
            connection.execute("SELECT set_config('request.jwt.claim.sub',%s,false)", (str(identity),))
        quote, = customer.execute(quote_sql, (listing, approval, slot)).fetchone()
        args = (request, approval, Jsonb(quote), True)
        assert_rejected(customer, submit, (*args[:3], False), "22023", "franchise_sandbox_confirmation_required")
        db.execute("UPDATE marketplace.franchise_sandbox_pickup_terms SET pickup_fee=2.25 WHERE listing_id=%s AND pickup_approval_id=%s", (listing, approval))
        try:
            assert_rejected(customer, submit, args, "55000", "franchise_sandbox_quote_changed")
        finally:
            db.execute("UPDATE marketplace.franchise_sandbox_pickup_terms SET pickup_fee=2 WHERE listing_id=%s AND pickup_approval_id=%s", (listing, approval))
        db.execute("UPDATE marketplace.franchise_sandbox_pickup_counter_assignments SET revoked_at=clock_timestamp() WHERE pickup_approval_id=%s", (approval,))
        try:
            assert_rejected(customer, submit, args, "55000", "franchise_sandbox_counter_unassigned")
        finally:
            db.execute("UPDATE marketplace.franchise_sandbox_pickup_counter_assignments SET revoked_at=NULL WHERE pickup_approval_id=%s", (approval,))
        assert db.execute(counts, (lot, slot)).fetchone() == before
        certificate, review_status = db.execute("""
            SELECT review.id,review.review_status
              FROM marketplace.seller_listings listing
              JOIN marketplace.product_compliance_records review
                ON review.organisation_id=listing.organisation_id AND review.product_sku_id=listing.product_sku_id
             WHERE listing.id=%s AND review.compliance_type='FIXTURE_CERTIFICATE'
        """, (listing,)).fetchone()
        try:
            with db.transaction():
                db.execute("SELECT id FROM marketplace.assisted_pickup_slots WHERE id=%s FOR UPDATE", (slot,))
                blocked = executor.submit(
                    assert_rejected,contender,submit,args,"55000","franchise_sandbox_quote_unavailable")
                wait_for_transaction_lock(monitor,blocked,"franchise-checkout-retry")
                monitor.execute("UPDATE marketplace.product_compliance_records SET review_status='PENDING' WHERE id=%s",
                                (certificate,))
            blocked.result(timeout=5)
            assert db.execute(counts, (lot, slot)).fetchone() == before
        finally:
            db.execute("UPDATE marketplace.product_compliance_records SET review_status=%s WHERE id=%s",
                       (review_status,certificate))
        print("PASS: city franchise observes seller revocation committed while submission waits on capacity")
        try:
            with db.transaction():
                db.execute("UPDATE marketplace.inventory_lots SET quantity_available=0 WHERE id=%s", (lot,))
                no_stock = executor.submit(assert_rejected, contender, submit, args, "55000", "franchise_sandbox_stock_unavailable")
                wait_for_transaction_lock(monitor, no_stock, "franchise-checkout-retry")
            no_stock.result(timeout=5)
            assert db.execute(counts, (lot, slot)).fetchone() == (*before[:3], 0, 1)
        finally:
            db.execute("UPDATE marketplace.inventory_lots SET quantity_available=%s WHERE id=%s", (before[3], lot))
        with customer.transaction():
            order, = customer.execute(submit, args).fetchone()
            retry = executor.submit(lambda: contender.execute(submit, args).fetchone())
            wait_for_transaction_lock(monitor, retry, "franchise-checkout-retry")
            loser = executor.submit(assert_rejected, other, submit, args, "55000", "franchise_sandbox_quote_unavailable")
            wait_for_transaction_lock(monitor, loser, "franchise-checkout-competitor")
        assert retry.result(timeout=5) == (order,)
        loser.result(timeout=5)
        assert_rejected(customer, submit, (request, approval, Jsonb({**quote, "pickup_fee":99}), True),
                        "22023", "franchise_sandbox_conflicting_confirmation")
    assert db.execute(counts, (lot, slot)).fetchone() == (before[0] + 1, before[1], before[2], before[3] - 2, 0)
    assert db.execute("""SELECT o.seller_organisation_id,lot.organisation_id,hold.slot_id,pickup.partner_site_approval_id,
                                reservation.quantity,o.grand_total,o.order_status
         FROM marketplace.orders o JOIN marketplace.order_lines line ON line.order_id=o.id
         JOIN marketplace.stock_reservations reservation ON reservation.order_line_id=line.id
         JOIN marketplace.inventory_lots lot ON lot.id=reservation.inventory_lot_id
         JOIN marketplace.assisted_pickup_plans pickup ON pickup.stock_reservation_id=reservation.id
         JOIN marketplace.assisted_pickup_slot_holds hold ON hold.stock_reservation_id=reservation.id
        WHERE o.id=%s""", (order,)).fetchone() == (
        seller, seller, slot, approval, 2, Decimal(str(quote["grand_total"])), "ORDER_CREATED")
    db.execute("""INSERT INTO marketplace.assisted_pickup_slots
       (pickup_location_id,opens_at,closes_at,capacity,remaining_capacity)
       SELECT pickup_location_id,opens_at+interval '1 sec',closes_at,1,1
         FROM marketplace.assisted_pickup_slots WHERE id=%s""", (slot,))
    print("PASS: customer-confirmed franchise pickup held canonical stock and one slot, rejected stale terms and replayed the same order")


def exercise_wholesale_rfq_quote_scope(db, connect):
    users = [uuid4() for _ in range(6)]
    buyer, other_buyer, *sellers = users
    for user in users:
        db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s)', (user,))
    accounts = {}
    for user in (buyer,other_buyer):
        accounts[user], = db.execute("INSERT INTO marketplace.customer_profiles(user_id) VALUES (%s) RETURNING id",
                                    (user,)).fetchone()
    sku, = db.execute("SELECT id FROM marketplace.product_skus ORDER BY id LIMIT 1").fetchone()
    request, = db.execute("""INSERT INTO marketplace.wholesale_rfqs
      (customer_profile_id,product_sku_id,quantity,delivery_area,needed_on,response_deadline)
      VALUES (%s,%s,100,'Synthetic MP service area',current_date+7,clock_timestamp()+interval '1 hour')
      RETURNING id""", (accounts[buyer],sku)).fetchone()
    organizations = []
    for index, user in enumerate(sellers):
        name = f"Synthetic wholesale seller {index+1}"
        org, = db.execute("""INSERT INTO marketplace.organisations
          (organisation_type,public_name,legal_name,organisation_status,created_by)
          VALUES ('SELLER',%s,%s,'VERIFIED',%s) RETURNING id""", (name,name,user)).fetchone()
        db.execute("""INSERT INTO marketplace.seller_profiles(organisation_id,verification_status)
          VALUES (%s,'VERIFIED')""", (org,))
        db.execute("""INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status)
          VALUES (%s,%s,'SELLER_OPERATOR','ACTIVE')""", (org,user))
        if index<3:
            db.execute("INSERT INTO marketplace.wholesale_rfq_invitations VALUES (%s,%s,%s)", (request,org,index+1))
        organizations.append(org)
    with db.transaction(force_rollback=True):
        try:
            with db.transaction():
                db.execute("INSERT INTO marketplace.wholesale_rfq_invitations VALUES (%s,%s,4)",
                           (request,organizations[3]))
        except psycopg.errors.CheckViolation:
            pass
        else:
            raise AssertionError("Fourth invitation was accepted")
    dates = db.execute("""SELECT (clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date+4,
      (clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date+2""").fetchone()
    compare = "SELECT marketplace.read_my_wholesale_rfq(%s)"
    read = "SELECT marketplace.read_my_wholesale_invitation(%s,%s)"
    submit = "SELECT marketplace.submit_my_wholesale_quote(%s,%s,%s,%s,%s)"
    with ExitStack() as stack:
        sessions = {}
        for user in users:
            conn = stack.enter_context(connect(autocommit=True))
            conn.execute("SET ROLE authenticated")
            conn.execute("SELECT set_config('request.jwt.claim.sub',%s,false)", (str(user),))
            sessions[user] = conn
        owner = sessions[buyer]
        assert owner.execute(compare, (request,)).fetchone()[0]["quotes"] == []
        assert_rejected(sessions[other_buyer], compare, (request,), "42501", "wholesale_rfq_unavailable")
        add_member = """INSERT INTO marketplace.organisation_members
          (organisation_id,user_id,member_role,membership_status) VALUES (%s,%s,%s,'ACTIVE')"""
        update_member = """UPDATE marketplace.organisation_members SET membership_status=%s
          WHERE organisation_id=%s AND user_id=%s"""
        conflicting_seller = sessions[sellers[0]]
        db.execute(add_member, (organizations[1],sellers[0],"FINANCE_VIEWER"))
        assert_rejected(conflicting_seller, read, (request,organizations[0]), "42501", "wholesale_rfq_unavailable")
        assert_rejected(conflicting_seller, submit, (request,organizations[0],10000,*dates),
                        "42501", "wholesale_rfq_unavailable")
        assert owner.execute(compare, (request,)).fetchone()[0]["quotes"] == []
        db.execute(update_member, ("SUSPENDED",organizations[1],sellers[0]))
        db.execute(add_member, (organizations[0],buyer,"SELLER_OPERATOR"))
        assert_rejected(owner, compare, (request,), "42501", "wholesale_rfq_unavailable")
        assert_rejected(owner, read, (request,organizations[0]), "42501", "wholesale_rfq_unavailable")
        assert_rejected(owner, submit, (request,organizations[0],10000,*dates), "42501", "wholesale_rfq_unavailable")
        db.execute(update_member, ("REMOVED",organizations[0],buyer))
        for index, user in enumerate(sellers):
            actor = sessions[user]
            org = organizations[index]
            assert_rejected(actor, compare, (request,), "42501", "wholesale_rfq_unavailable")
            assert_rejected(actor, read, (request,organizations[(index+1)%4]), "42501", "wholesale_rfq_unavailable")
            assert_rejected(actor, "SELECT * FROM marketplace.wholesale_rfq_quotes", None, "42501", "permission denied for table wholesale_rfq_quotes")
            args = (request,org,10000+index,*dates)
            if index==3:
                assert_rejected(actor, submit, args, "42501", "wholesale_rfq_unavailable")
                continue
            before, = actor.execute(read, (request,org)).fetchone()
            assert before["quote"] is None and before["can_quote"]
            assert "quotes" not in before and "customer_profile_id" not in before
            saved, = actor.execute(submit, args).fetchone()
            assert actor.execute(submit, args).fetchone() == (saved,)
            assert_rejected(actor, submit, (*args[:2],99999,*dates), "22023", "wholesale_quote_already_submitted")
            after, = actor.execute(read, (request,org)).fetchone()
            assert after["quote"]["id"] == str(saved) and not after["can_quote"]
            assert "quotes" not in after
        quotes = owner.execute(compare, (request,)).fetchone()[0]["quotes"]
        assert [quote["total_minor"] for quote in quotes] == [10000,10001,10002]
        assert all(quote["seller"].startswith("Synthetic wholesale seller ") for quote in quotes)
        db.execute(update_member, ("ACTIVE",organizations[1],sellers[0]))
        for index in (0,1):
            assert_rejected(conflicting_seller, read, (request,organizations[index]),
                            "42501", "wholesale_rfq_unavailable")
            assert_rejected(conflicting_seller, submit, (request,organizations[index],10000+index,*dates),
                            "42501", "wholesale_rfq_unavailable")
        db.execute(update_member, ("SUSPENDED",organizations[1],sellers[0]))
        assert conflicting_seller.execute(read, (request,organizations[0])).fetchone()[0]["quote"]["total_minor"] == 10000
        assert owner.execute(compare, (request,)).fetchone()[0]["quotes"] == quotes
        db.execute("UPDATE marketplace.organisation_members SET membership_status='SUSPENDED' WHERE user_id=%s",
                   (sellers[0],))
        assert_rejected(sessions[sellers[0]], read, (request,organizations[0]), "42501", "wholesale_rfq_unavailable")
        assert owner.execute(compare, (request,)).fetchone()[0]["quotes"] == quotes
    print("PASS: canonical RFQ exposes at most three written quotes to its buyer, with seller-only visibility and replay")
    print("PASS: overlapping RFQ memberships deny comparison, seller reads, submission and replay without changing saved quotes")


def exercise_franchise_pickup_slot_change(db, connect):
    order, buyer, site, stock, original_slot, total = db.execute("""
      SELECT orders.id,customer.user_id,plan.pickup_location_id,stock.id,hold.slot_id,orders.grand_total
      FROM marketplace.franchise_sandbox_pickup_submissions submission
      JOIN marketplace.orders orders ON orders.id=submission.order_id
      JOIN marketplace.customer_profiles customer ON customer.id=orders.customer_profile_id
      JOIN marketplace.order_lines line ON line.order_id=orders.id
      JOIN marketplace.stock_reservations stock ON stock.order_line_id=line.id
      JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=stock.id
      JOIN marketplace.assisted_pickup_slot_holds hold ON hold.stock_reservation_id=stock.id
    """).fetchone()
    new_slot, = db.execute("""UPDATE marketplace.assisted_pickup_slots
       SET closes_at=clock_timestamp()+interval '5 minutes'
     WHERE pickup_location_id=%s AND id<>%s AND remaining_capacity=1 RETURNING id""",
                          (site,original_slot)).fetchone()
    options_sql = "SELECT marketplace.list_my_franchise_pickup_slot_changes(%s)"
    replace_sql = "SELECT marketplace.replace_my_franchise_pickup_slot(%s,%s,%s)"
    hold_sql = "SELECT slot_id FROM marketplace.assisted_pickup_slot_holds WHERE stock_reservation_id=%s"
    capacity_sql = "SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s"
    request = uuid4()
    with connect(autocommit=True) as customer, connect(autocommit=True) as other:
        for connection, identity in ((customer, buyer), (other, uuid4())):
            connection.execute("SET ROLE authenticated")
            connection.execute("SELECT set_config('request.jwt.claim.sub',%s,false)", (str(identity),))
        assert_rejected(other, options_sql, (order,), "42501", "franchise_sandbox_order_unavailable")
        options, = customer.execute(options_sql, (order,)).fetchone()
        option, = (option for option in options if option["slot_id"] == str(new_slot))
        assert option["current_slot_id"] == str(original_slot)
        assert Decimal(str(option["total"])) == total
        assert_rejected(other, replace_sql, (order,request,Jsonb(option)), "42501", "franchise_sandbox_order_unavailable")
        changed = {**option, "pickup_fee": 99}
        assert_rejected(customer, replace_sql, (order,request,Jsonb(changed)), "55000", "franchise_pickup_option_changed")
        db.execute("UPDATE marketplace.assisted_pickup_slots SET remaining_capacity=0 WHERE id=%s", (new_slot,))
        assert_rejected(customer, replace_sql, (order,request,Jsonb(option)), "55000", "franchise_pickup_option_changed")
        assert db.execute(hold_sql, (stock,)).fetchone() == (original_slot,)
        assert db.execute(capacity_sql, (original_slot,)).fetchone() == (0,)
        db.execute("UPDATE marketplace.assisted_pickup_slots SET remaining_capacity=1 WHERE id=%s", (new_slot,))
        with customer.transaction(force_rollback=True):
            assert customer.execute(replace_sql, (order,request,Jsonb(option))).fetchone() == (new_slot,)
        assert db.execute(hold_sql, (stock,)).fetchone() == (original_slot,)
        assert db.execute(capacity_sql, (new_slot,)).fetchone() == (1,)
        assert customer.execute(replace_sql, (order,request,Jsonb(option))).fetchone() == (new_slot,)
        assert customer.execute(replace_sql, (order,request,Jsonb(option))).fetchone() == (new_slot,)
        assert_rejected(customer, replace_sql, (order,uuid4(),Jsonb(option)), "55000", "franchise_pickup_option_changed")
        assert_rejected(customer, replace_sql, (order,request,Jsonb(changed)), "22023", "franchise_pickup_conflicting_replay")
    assert db.execute(hold_sql, (stock,)).fetchone() == (new_slot,)
    assert db.execute(capacity_sql, (new_slot,)).fetchone() == (0,)
    assert db.execute(capacity_sql, (original_slot,)).fetchone() == (1,)
    assert db.execute("SELECT grand_total FROM marketplace.orders WHERE id=%s", (order,)).fetchone() == (total,)
    assert db.execute("SELECT count(*) FROM marketplace.franchise_pickup_slot_changes WHERE order_id=%s", (order,)).fetchone() == (1,)
    print("PASS: city pickup replacement preserves the original hold on rejection and moves capacity once on confirmation")


def exercise_franchise_pickup_lifecycle(db, connect):
    order, buyer, seller, counter, approval, stock, plan_proof, amount, currency, line = db.execute("""
        SELECT o.id, customer.user_id, seller.user_id, counter.user_id, submission.pickup_approval_id,
               reservation.id, plan.proof_sha256, o.grand_total, o.currency, line.id
          FROM marketplace.franchise_sandbox_pickup_submissions submission
          JOIN marketplace.orders o ON o.id = submission.order_id
          JOIN marketplace.customer_profiles customer ON customer.id = o.customer_profile_id
          JOIN marketplace.order_lines line ON line.order_id = o.id
          JOIN marketplace.stock_reservations reservation ON reservation.order_line_id = line.id
          JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id = reservation.id
          JOIN marketplace.franchise_sandbox_pickup_counter_assignments scope ON scope.pickup_approval_id = submission.pickup_approval_id
          JOIN marketplace.organisation_members counter ON counter.id = scope.organisation_member_id
          JOIN LATERAL (
            SELECT member.user_id FROM marketplace.organisation_members member
             WHERE member.organisation_id=o.seller_organisation_id AND member.membership_status='ACTIVE'
               AND member.member_role IN ('OWNER','ADMIN') ORDER BY member.id LIMIT 1
          ) seller ON true
    """).fetchone()
    before_outbox, = db.execute("SELECT count(*) FROM marketplace.outbox_events").fetchone()
    start = "SELECT marketplace.start_my_franchise_sandbox_payment(%s)"
    pack = "SELECT marketplace.pack_franchise_sandbox_pickup(%s)"
    handover = "SELECT marketplace.handover_franchise_sandbox_pickup(%s,%s,%s)"
    handover_id = uuid4()
    with (connect(autocommit=True) as customer, connect(autocommit=True) as merchant, connect(autocommit=True) as operator):
        for connection, identity in ((customer, buyer), (merchant, seller), (operator, counter)):
            connection.execute("SET ROLE authenticated")
            connection.execute("SELECT set_config('request.jwt.claim.sub',%s,false)", (str(identity),))
        assert_rejected(operator, start, (order,), "42501", "franchise_sandbox_order_unavailable")
        assert_rejected(customer, RECORD_PICKUP_RATING, (line, "PICKUP_SERVICE", 5, None, False),
                        "42501", "pickup_rating_unavailable")
        assert customer.execute(READ_PICKUP_RATING_PANEL, (order,)).fetchone() == (None,)
        db.execute("""UPDATE marketplace.franchise_sandbox_pickup_counter_assignments
          SET revoked_at=clock_timestamp() WHERE pickup_approval_id=%s""", (approval,))
        try:
            assert_rejected(customer, start, (order,), "42501", "franchise_sandbox_counter_required")
            assert db.execute("SELECT count(*) FROM marketplace.payments WHERE order_id=%s", (order,)).fetchone() == (0,)
        finally:
            db.execute("""UPDATE marketplace.franchise_sandbox_pickup_counter_assignments
              SET revoked_at=NULL WHERE pickup_approval_id=%s""", (approval,))

        def can_start_payment():
            rows, = customer.execute("SELECT marketplace.list_my_franchise_sandbox_pickup_orders(20)").fetchone()
            selected, = (row for row in rows if row["order_id"] == str(order))
            assert selected["payment_status"] == "NOT_STARTED"
            return selected["can_start_payment"]

        exercise_pickup_payment_hold_guards(db, customer, order, stock, start, can_start_payment, "city franchise")
        payment, = customer.execute(start, (order,)).fetchone()
        assert customer.execute(start, (order,)).fetchone() == (payment,)
        assert_rejected(merchant, pack, (order,), "55000", "franchise_sandbox_capture_required")
        assert_rejected(operator, handover, (order, handover_id, plan_proof), "55000", "franchise_sandbox_order_state_changed")
        reference = f"franchise-sandbox-payment:{order}"
        event, outcome = db.execute("""SELECT payment_event_id,disposition
          FROM marketplace.record_verified_sandbox_payment_event(
            %s,%s,'franchise-lifecycle-test','CAPTURED',clock_timestamp(),%s,%s,%s
          )""", (payment, reference, int(amount * 100), currency, 'e' * 64)).fetchone()
        assert outcome == "CAPTURE_WITH_ACTIVE_HOLDS"
        assert db.execute("SELECT amount_minor FROM marketplace.post_sandbox_capture_journal(%s)", (event,)).fetchone() == (amount * 100,)
        assert_rejected(operator, pack, (order,), "42501", "gaon_saathi_sandbox_seller_required")
        assert merchant.execute(pack, (order,)).fetchone() == (order,)
        assert merchant.execute(pack, (order,)).fetchone() == (order,)
        assert customer.execute("SELECT marketplace.list_my_franchise_pickup_slot_changes(%s)", (order,)).fetchone() == ([],)
        assert_rejected(customer, "SELECT marketplace.replace_my_franchise_pickup_slot(%s,%s,%s)",
                        (order,uuid4(),Jsonb({})), "55000", "franchise_sandbox_order_state_changed")
        assert_rejected(merchant, handover, (order, handover_id, plan_proof), "42501", "franchise_sandbox_counter_required")
        db.execute("""UPDATE marketplace.franchise_sandbox_pickup_counter_assignments
          SET revoked_at=clock_timestamp() WHERE pickup_approval_id=%s""", (approval,))
        try:
            assert_rejected(operator, handover, (order, handover_id, plan_proof), "42501", "franchise_sandbox_counter_required")
        finally:
            db.execute("""UPDATE marketplace.franchise_sandbox_pickup_counter_assignments
              SET revoked_at=NULL WHERE pickup_approval_id=%s""", (approval,))
        assert_rejected(operator, handover, (order, handover_id, '0' * 64), "42501", "assisted_pickup_proof_mismatch")
        assert operator.execute(handover, (order, handover_id, plan_proof)).fetchone() == (handover_id,)
        assert operator.execute(handover, (order, handover_id, plan_proof)).fetchone() == (handover_id,)
        exercise_verified_pickup_ratings(db, order, line, customer, merchant, operator, "City franchise")
    assert db.execute("""SELECT e.next_status,e.actor_user_id FROM marketplace.order_events e
      WHERE e.order_id=%s ORDER BY e.created_at""", (order,)).fetchall() == [
        ("PAYMENT_PENDING", buyer), ("PACKED", seller), ("DELIVERED", counter)]
    assert db.execute("""SELECT a.assignment_status,r.consumed_at IS NOT NULL
      FROM marketplace.stock_reservations r
      JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=r.id
      JOIN marketplace.partner_assignments a ON a.id=plan.pickup_assignment_id
      WHERE r.id=%s""", (stock,)).fetchone() == ("COMPLETED", True)
    assert db.execute("SELECT count(*) FROM marketplace.outbox_events").fetchone() == (before_outbox,)
    print("PASS: scoped buyer payment, seller packing after synthetic capture, and exact franchise counter handover")


def exercise_franchise_pickup_return(db, connect):
    order, buyer, seller, counter, site, approval, lot, unit_price, payment, reference, amount, capture = db.execute("""
      SELECT o.id,customer.user_id,owner.user_id,handover.operator_user_id,plan.pickup_location_id,
             submission.pickup_approval_id,stock.inventory_lot_id,line.unit_price_snapshot,
             payment.id,payment.provider_payment_reference,payment.amount,journal.payment_event_id
        FROM marketplace.franchise_sandbox_pickup_submissions submission
        JOIN marketplace.orders o ON o.id=submission.order_id
        JOIN marketplace.customer_profiles customer ON customer.id=o.customer_profile_id
        JOIN marketplace.order_lines line ON line.order_id=o.id
        JOIN marketplace.stock_reservations stock ON stock.order_line_id=line.id
        JOIN marketplace.assisted_pickup_plans plan ON plan.stock_reservation_id=stock.id
        JOIN marketplace.assisted_pickup_handovers handover ON handover.stock_reservation_id=stock.id
        JOIN marketplace.payments payment ON payment.order_id=o.id
        JOIN marketplace.sandbox_capture_journal journal ON journal.payment_id=payment.id
        JOIN LATERAL (SELECT member.user_id FROM marketplace.organisation_members member
          WHERE member.organisation_id=o.seller_organisation_id AND member.member_role IN ('OWNER','ADMIN')
          AND member.membership_status='ACTIVE' ORDER BY member.id LIMIT 1) owner ON true
    """).fetchone()
    counts = """SELECT (SELECT count(*) FROM marketplace.refunds),
        (SELECT count(*) FROM marketplace.outbox_events),
        (SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s)"""
    before = db.execute(counts, (lot,)).fetchone()
    case = uuid4()
    request = "SELECT marketplace.request_my_franchise_sandbox_return(%s,%s,%s,%s)"
    approve = "SELECT marketplace.approve_franchise_sandbox_return(%s,%s)"
    receive = "SELECT marketplace.receive_franchise_sandbox_return(%s,%s,%s,%s)"
    with (connect(autocommit=True) as customer, connect(autocommit=True) as merchant, connect(autocommit=True) as operator):
        for connection, user in ((customer, buyer), (merchant, seller), (operator, counter)):
            connection.execute("SET ROLE authenticated")
            connection.execute("SELECT set_config('request.jwt.claim.sub',%s,false)", (str(user),))
        args = (order, case, 1, "Synthetic partial city return")
        receipt = (order, case, 1, "8" * 64)
        assert_rejected(operator, request, args, "42501", "franchise_sandbox_order_unavailable")
        assert_rejected(customer, request, (order, case, 3, args[3]), "22023", "franchise_sandbox_invalid_return")
        assert customer.execute(request, args).fetchone() == (case,)
        assert customer.execute(request, args).fetchone() == (case,)
        assert_rejected(customer, request, (* args[:3], "Changed reason"), "22023", "franchise_sandbox_conflicting_return")
        assert_rejected(operator, receive, receipt, "55000")
        assert_rejected(operator, approve, (order, case), "42501", "gaon_saathi_sandbox_seller_required")
        assert merchant.execute(approve, (order, case)).fetchone() == (case,)
        assert merchant.execute(approve, (order, case)).fetchone() == (case,)
        db.execute("UPDATE marketplace.franchise_sandbox_pickup_counter_assignments SET revoked_at=clock_timestamp() WHERE pickup_approval_id=%s", (approval,))
        try:
            assert_rejected(operator, receive, receipt, "42501", "franchise_sandbox_counter_required")
        finally:
            db.execute("UPDATE marketplace.franchise_sandbox_pickup_counter_assignments SET revoked_at=NULL WHERE pickup_approval_id=%s", (approval,))
        assert_rejected(merchant, receive, receipt, "42501", "franchise_sandbox_counter_required")
        assert_rejected(operator, receive, (order, case, 2, receipt[3]), "55000", "return_receipt_not_approved")
        assert operator.execute(receive, receipt).fetchone() == (case,)
        assert operator.execute(receive, receipt).fetchone() == (case,)
    assert db.execute(counts, (lot,)).fetchone() == before
    assert db.execute("""
      SELECT original.organisation_id=returned.organisation_id,returned.inventory_location_id,
             returned.quantity_available,returned.lot_status,receipt.quantity
        FROM marketplace.return_receipts receipt
        JOIN marketplace.inventory_movements dispatch ON dispatch.id=receipt.dispatch_movement_id
        JOIN marketplace.inventory_lots original ON original.id=dispatch.inventory_lot_id
        JOIN marketplace.inventory_lots returned ON returned.id=receipt.quarantine_lot_id
       WHERE receipt.return_id=%s AND original.id=%s
    """, (case, lot)).fetchone() == (True, site, 0, "QUARANTINE", 1)

    # Trusted finance fixtures model an item-only refund. Return receipt cannot admit a provider event.
    refund_reference = "GRAMSETU_SANDBOX:franchise-pickup-return"
    refund, = db.execute("""INSERT INTO marketplace.refunds(
        payment_id,order_id,amount,refund_status,provider_refund_reference,idempotency_key
      ) VALUES (%s,%s,%s,'PROCESSING',%s,%s) RETURNING id""",
      (payment, order, unit_price, refund_reference, refund_reference)).fetchone()
    captured, refunded = int(amount * 100), int(unit_price * 100)
    reverse = """SELECT capture_event_id,amount_minor FROM marketplace.record_verified_sandbox_refund(%s,%s,%s,%s,%s,%s)"""
    refund_args = (refund, refund_reference, "GRAMSETU_SANDBOX:franchise-refund-event", "9" * 64, refunded, "INR")
    assert db.execute(reverse, refund_args).fetchone() == (capture, refunded)
    assert db.execute(reverse, refund_args).fetchone() == (capture, refunded)
    cutoff, = db.execute("SELECT clock_timestamp()").fetchone()
    statement = (payment, reference, "GRAMSETU_SANDBOX:franchise-settlement", cutoff, "a" * 64,
                 captured, refunded, captured-refunded, "INR")
    settle = """SELECT result,ledger_refund_minor FROM marketplace.reconcile_sandbox_settlement_line(%s,%s,%s,%s,%s,%s,%s,%s,%s)"""
    assert db.execute(settle, statement).fetchone() == ("MATCHED", refunded)
    assert db.execute(settle, statement).fetchone() == ("MATCHED", refunded)
    assert db.execute(counts, (lot,)).fetchone() == (before[0] + 1, before[1], before[2])
    print("PASS: scoped city partial return retained seller-owned quarantine and matched trusted synthetic finance postings")


def exercise_sandbox_pickup_finance_review(db, connect):
    finance = UUID("a7d6f50b-0f4f-4d5e-b65f-7bd118ecd056")
    buyer, payment, reference, order = db.execute("""
        SELECT customer.user_id,payment.id,payment.provider_payment_reference,o.id
          FROM marketplace.franchise_sandbox_pickup_submissions submission
          JOIN marketplace.orders o ON o.id=submission.order_id
          JOIN marketplace.customer_profiles customer ON customer.id=o.customer_profile_id
          JOIN marketplace.payments payment ON payment.order_id=o.id
    """).fetchone()
    db.execute('INSERT INTO neon_auth."user" (id) VALUES (%s)', (finance,))
    db.execute("INSERT INTO marketplace.platform_roles (user_id,platform_role) VALUES (%s,'FINANCE')", (finance,))
    read = "SELECT marketplace.list_sandbox_pickup_finance_review(%s,%s)"
    counts = """SELECT (SELECT count(*) FROM marketplace.sandbox_settlement_observations),
        (SELECT count(*) FROM marketplace.payments),(SELECT count(*) FROM marketplace.refunds),
        (SELECT count(*) FROM marketplace.outbox_events)"""
    before = db.execute(counts).fetchone()
    with connect(autocommit=True) as accountant, connect(autocommit=True) as customer:
        for connection, subject in ((accountant, finance), (customer, buyer)):
            connection.execute("SET ROLE authenticated")
            connection.execute("SELECT set_config('request.jwt.claim.sub',%s,false)", (str(subject),))
        assert_rejected(customer, read, (None, 10), "42501", "sandbox_pickup_finance_role_required")
        assert_rejected(accountant, read, ("UNLISTED", 10), "22023", "sandbox_pickup_finance_invalid_filter")
        assert_rejected(accountant, read, (None, 21), "22023", "sandbox_pickup_finance_invalid_filter")
        assert_rejected(accountant, "SELECT * FROM marketplace.sandbox_settlement_review", (), "42501")
        rows, = accountant.execute(read, (None, 10)).fetchone()
        assert len(rows) == 2 and {row["direction"] for row in rows} == {"CITY_FRANCHISE", "GAON_SAATHI"}
        for row in rows:
            assert row["reconciliation_status"] == "MATCHED"
            assert row["captured_minor"] - row["refunded_minor"] == row["ledger_net_minor"] == row["statement_net_minor"]
            assert not {"customer_id", "proof_sha256", "statement_line_reference", "payment_id"} & row.keys()
        city, = (row for row in rows if row["direction"] == "CITY_FRANCHISE")
        assert city["order_id"] == str(order)
        assert accountant.execute(read, ("CITY_FRANCHISE", 1)).fetchone() == ([city],)
        db.execute("UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s AND platform_role='FINANCE'", (finance,))
        try:
            assert_rejected(accountant, read, (None, 10), "42501", "sandbox_pickup_finance_role_required")
        finally:
            db.execute("UPDATE marketplace.platform_roles SET revoked_at=NULL WHERE user_id=%s AND platform_role='FINANCE'", (finance,))
        assert db.execute(counts).fetchone() == before
        with db.transaction(force_rollback=True):
            outcome, = db.execute("""SELECT result FROM marketplace.reconcile_sandbox_settlement_line(
                    %s,%s,'GRAMSETU_SANDBOX:finance-read-fixture',clock_timestamp(),%s,%s,%s,%s,'INR')""",
                (payment, reference, "d"*64, city["captured_minor"], city["refunded_minor"], city["ledger_net_minor"] + 1)).fetchone()
            assert outcome == "AMOUNT_MISMATCH"
            db.execute("SET LOCAL ROLE authenticated")
            db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (str(finance),))
            changed, = db.execute(read, ("CITY_FRANCHISE", 1)).fetchone()
            assert changed[0]["reconciliation_status"] == "AMOUNT_MISMATCH"
    assert db.execute(counts).fetchone() == before
    print("PASS: synthetic city and village Finance review is scoped, read-only and distinguishes statement mismatch")


def exercise_sandbox_pickup_finance_review_events(db, connect):
    finance=UUID("a7d6f50b-0f4f-4d5e-b65f-7bd118ecd056")
    order, payment, buyer, reference, captured, refunded=db.execute("""
      SELECT submission.order_id,payment.id,customer.user_id,payment.provider_payment_reference,capture.amount_minor,
             (SELECT sum(journal.amount_minor)::bigint FROM marketplace.sandbox_refund_journal journal
                WHERE journal.capture_event_id=capture.payment_event_id)
        FROM marketplace.franchise_sandbox_pickup_submissions submission
        JOIN marketplace.customer_profiles customer ON customer.id=submission.customer_profile_id
        JOIN marketplace.payments payment ON payment.order_id=submission.order_id
        JOIN marketplace.sandbox_capture_journal capture ON capture.payment_id=payment.id
    """).fetchone()
    counts="""SELECT (SELECT count(*) FROM marketplace.payments),(SELECT count(*) FROM marketplace.refunds),
                     (SELECT count(*) FROM marketplace.settlement_batches),(SELECT count(*) FROM marketplace.outbox_events)"""
    before=db.execute(counts).fetchone()
    review="SELECT marketplace.record_sandbox_pickup_finance_review(%s,%s,%s,%s,%s)"
    read="SELECT marketplace.list_sandbox_pickup_finance_review_events(%s,10)"
    statement="""SELECT result,statement_cutoff FROM marketplace.reconcile_sandbox_settlement_line(
      %s,%s,%s,clock_timestamp(),%s,%s,%s,%s,'INR')"""
    ack, verify=uuid4(), uuid4()
    with (connect(autocommit=True) as accountant, connect(autocommit=True) as customer,
          connect(autocommit=True, application_name="sandbox-finance-review-retry") as retry,
          connect(autocommit=True) as monitor, ThreadPoolExecutor(max_workers=1) as executor):
        for connection, id in ((accountant, finance), (customer, buyer), (retry, finance)):
            connection.execute("SET ROLE authenticated")
            connection.execute("SELECT set_config('request.jwt.claim.sub',%s,false)", (str(id),))
        assert accountant.execute(read, (order,)).fetchone() == ([],)
        result, old=db.execute("SELECT current_result,statement_cutoff FROM marketplace.sandbox_settlement_review WHERE payment_id=%s", (payment,)).fetchone()
        assert result == "MATCHED"
        assert_rejected(accountant, review, (order, ack, "ACKNOWLEDGE_MISMATCH", old, None), "55000", "sandbox_pickup_finance_no_mismatch")
        with db.transaction():
            mismatch, bad=db.execute(statement, (payment, reference, "GRAMSETU_SANDBOX:finance-review-bad", "1"*64, captured, refunded, captured-refunded + 1)).fetchone()
            stale=executor.submit(assert_rejected, retry, review, (order, ack, "ACKNOWLEDGE_MISMATCH", old, None),
                                  "55000", "sandbox_pickup_finance_statement_changed")
            wait_for_transaction_lock(monitor, stale, "sandbox-finance-review-retry")
        stale.result(timeout=5)
        assert mismatch == "AMOUNT_MISMATCH"
        args=(order, ack, "ACKNOWLEDGE_MISMATCH", bad, None)
        assert_rejected(customer, review, args, "42501", "sandbox_pickup_finance_role_required")
        assert_rejected(accountant, review, (order, ack, "ACKNOWLEDGE_MISMATCH", old, None), "55000", "sandbox_pickup_finance_statement_changed")
        with accountant.transaction():
            assert accountant.execute(review, args).fetchone() == (ack,)
            second=executor.submit(lambda: retry.execute(review, args).fetchone())
            wait_for_transaction_lock(monitor, second, "sandbox-finance-review-retry")
        assert second.result(timeout=5) == (ack,)
        assert_rejected(accountant, review, (order, uuid4(), "ACKNOWLEDGE_MISMATCH", bad, None), "22023", "sandbox_pickup_finance_conflicting_review")
        assert_rejected(accountant, review, (order, verify, "VERIFY_MATCH", bad, ack), "55000", "sandbox_pickup_finance_match_not_verified")
        matched, good=db.execute(statement, (payment, reference, "GRAMSETU_SANDBOX:finance-review-good", "2"*64, captured, refunded, captured-refunded)).fetchone()
        assert matched == "MATCHED"
        verify_args=(order, verify, "VERIFY_MATCH", good, ack)
        assert_rejected(accountant, review, (order, verify, "VERIFY_MATCH", good, uuid4()), "55000", "sandbox_pickup_finance_match_not_verified")
        assert accountant.execute(review, verify_args).fetchone() == (verify,)
        assert accountant.execute(review, verify_args).fetchone() == (verify,)
        assert accountant.execute(review, args).fetchone() == (ack,)
        events, =accountant.execute(read, (order,)).fetchone()
        assert [(event["event_id"], event["action"], event["statement_result"]) for event in events] == [
            (str(verify), "VERIFY_MATCH", "MATCHED"), (str(ack), "ACKNOWLEDGE_MISMATCH", "AMOUNT_MISMATCH")]
        assert events[0]["acknowledgement_id"] == str(ack)
        assert not {"payment_id", "actor_user_id", "statement_line_reference"} & events[0].keys()
        assert_rejected(accountant, "SELECT * FROM marketplace.sandbox_pickup_finance_review_events", (), "42501")
        db.execute("UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s AND platform_role='FINANCE'", (finance,))
        try:
            assert_rejected(accountant, review, verify_args, "42501", "sandbox_pickup_finance_role_required")
            assert_rejected(accountant, read, (order,), "42501", "sandbox_pickup_finance_role_required")
        finally:
            db.execute("UPDATE marketplace.platform_roles SET revoked_at=NULL WHERE user_id=%s AND platform_role='FINANCE'", (finance,))
    assert_rejected(db, "DELETE FROM marketplace.sandbox_pickup_finance_review_events", (), "55000")
    assert db.execute(counts).fetchone() == before
    print("PASS: Finance acknowledged mismatch, waited for a newer matched statement, and preserved exact audit replay without financial writes")


def exercise_sandbox_pickup_operations_health(db, connect):
    operations = UUID("a7d6f50b-0f4f-4d5e-b65f-7bd118ecd058")
    finance = UUID("a7d6f50b-0f4f-4d5e-b65f-7bd118ecd056")
    db.execute('INSERT INTO neon_auth."user" (id) VALUES (%s)', (operations,))
    db.execute("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES (%s,'OPERATIONS_ADMIN')", (operations,))
    query = "SELECT marketplace.read_sandbox_pickup_operations_health()"
    expected = {"CITY_FRANCHISE":1, "GAON_SAATHI":0}
    with connect(autocommit=True) as staff, connect(autocommit=True) as accountant:
        for connection, actor in ((staff, operations), (accountant, finance)):
            connection.execute("SET ROLE authenticated")
            connection.execute("SELECT set_config('request.jwt.claim.sub',%s,false)", (str(actor),))
        assert_rejected(accountant, query, (), "42501", "sandbox_pickup_operations_role_required")
        result, =staff.execute(query).fetchone()
        assert len(result["directions"]) == 2 and result["observed_at"]
        for row in result["directions"]:
            assert row["submitted_orders"] == row["dispatched_orders"] == row["orders_with_held_returns"] == row["matched_statements"] == 1
            assert row["orders_with_recalled_returns"] == 0
            assert row["verified_current_matches"] == expected[row["direction"]]
            assert row["open_finance_reviews"] == row["statement_exceptions"] == row["orders_with_expired_holds"] == 0
            assert not {"customer_id", "order_id", "payment_id", "ledger_net_minor", "statement_line_reference"} & row.keys()
        with db.transaction(force_rollback=True):
            order, payment, reference, captured, refunded=db.execute("""
              SELECT submission.order_id,capture.payment_id,payment.provider_payment_reference,capture.amount_minor,
                     (SELECT sum(journal.amount_minor)::bigint FROM marketplace.sandbox_refund_journal journal
                       WHERE journal.capture_event_id=capture.payment_event_id)
                FROM marketplace.franchise_sandbox_pickup_submissions submission
                JOIN marketplace.payments payment ON payment.order_id=submission.order_id
                JOIN marketplace.sandbox_capture_journal capture ON capture.payment_id=payment.id
            """).fetchone()
            result, bad_cutoff=db.execute("""SELECT result,statement_cutoff FROM marketplace.reconcile_sandbox_settlement_line(
                %s,%s,'GRAMSETU_SANDBOX:ops-mismatch',clock_timestamp(),%s,%s,%s,%s,'INR')""",
                (payment, reference, "3"*64, captured, refunded, captured-refunded + 1)).fetchone()
            assert result == "AMOUNT_MISMATCH"
            db.execute("SET LOCAL ROLE authenticated")
            db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (str(operations),))
            changed, =db.execute(query).fetchone()
            assert changed["directions"][0]["statement_exceptions"] == 1
            assert changed["directions"][0]["verified_current_matches"] == 0
            assert changed["directions"][1]["matched_statements"] == 1
            db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (str(finance),))
            ack, verify=uuid4(), uuid4()
            record="SELECT marketplace.record_sandbox_pickup_finance_review(%s,%s,%s,%s,%s)"
            assert db.execute(record, (order, ack, "ACKNOWLEDGE_MISMATCH", bad_cutoff, None)).fetchone() == (ack,)
            db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (str(operations),))
            pending, =db.execute(query).fetchone()
            assert pending["directions"][0]["open_finance_reviews"] == 1
            db.execute("RESET ROLE")
            fixed, good_cutoff=db.execute("""SELECT result,statement_cutoff FROM marketplace.reconcile_sandbox_settlement_line(
                %s,%s,'GRAMSETU_SANDBOX:ops-match',clock_timestamp(),%s,%s,%s,%s,'INR')""",
                (payment, reference, "4"*64, captured, refunded, captured-refunded)).fetchone()
            assert fixed == "MATCHED"
            db.execute("SET LOCAL ROLE authenticated")
            db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (str(operations),))
            matched, =db.execute(query).fetchone()
            assert matched["directions"][0]["matched_statements"] == 1
            assert matched["directions"][0]["verified_current_matches"] == 0
            assert matched["directions"][0]["open_finance_reviews"] == 1
            db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (str(finance),))
            assert db.execute(record, (order, verify, "VERIFY_MATCH", good_cutoff, ack)).fetchone() == (verify,)
            db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (str(operations),))
            closed, =db.execute(query).fetchone()
            assert closed["directions"][0]["verified_current_matches"] == 1
            assert closed["directions"][0]["open_finance_reviews"] == 0
        db.execute("UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s AND platform_role='OPERATIONS_ADMIN'", (operations,))
        try:
            assert_rejected(staff, query, (), "42501", "sandbox_pickup_operations_role_required")
        finally:
            db.execute("UPDATE marketplace.platform_roles SET revoked_at=NULL WHERE user_id=%s AND platform_role='OPERATIONS_ADMIN'", (operations,))
    print("PASS: role-scoped Operations summary shows current evidence for both pickup routes without financial amounts")


def seed_gated_catalogue_seller(db, name, *, verified_route=True):
    identity = uuid4()
    db.execute('INSERT INTO neon_auth."user" (id) VALUES (%s)', (identity,))
    seller, = db.execute("""INSERT INTO marketplace.organisations
        (organisation_type, public_name, organisation_status, created_by)
        VALUES ('SELLER', %s, 'VERIFIED', %s) RETURNING id""", (name, identity)).fetchone()
    db.execute("INSERT INTO marketplace.seller_profiles (organisation_id, verification_status) VALUES (%s, 'VERIFIED')",
               (seller,))
    site, = db.execute("""INSERT INTO marketplace.producer_sites
        (organisation_id, village, district, site_status)
        VALUES (%s, 'Synthetic village', 'Ujjain', 'VERIFIED') RETURNING id""", (seller,)).fetchone()
    location, = db.execute("""INSERT INTO marketplace.inventory_locations
        (organisation_id, location_name, district, location_status)
        VALUES (%s, 'Synthetic stock', 'Ujjain', 'ACTIVE') RETURNING id""", (seller,)).fetchone()
    area, = db.execute("""INSERT INTO marketplace.service_areas (organisation_id,district,pincode,service_status)
        VALUES (%s,'Ujjain','000001','ACTIVE') RETURNING id""", (seller,)).fetchone()
    if verified_route:
        seed_gated_catalogue_route(db, location, area)
    return seller, site, location


def seed_gated_catalogue_route(db, location, area):
    route, = db.execute("""INSERT INTO marketplace.fulfilment_routes
        (inventory_location_id,service_area_id,route_status,distance_m,eta_minutes,packaging_verified)
        VALUES (%s,%s,'VERIFIED',1000,20,true) RETURNING id""", (location, area)).fetchone()
    return route


def seed_gated_catalogue_sku(db, code, family=None, *, verified_handling=True):
    product, = db.execute("""INSERT INTO marketplace.product_skus
        (catalogue_family_id,sku_code,product_name,category_code,product_status)
        VALUES (%s,%s,%s,'ART','ACTIVE') RETURNING id""", (family, code, "Synthetic " + code)).fetchone()
    db.execute("INSERT INTO marketplace.product_specifications (product_sku_id,reviewed_status) VALUES (%s,'APPROVED')",
               (product,))
    if verified_handling:
        db.execute("""INSERT INTO marketplace.fulfilment_handling_policies
            (product_sku_id,handling_class,requires_lot_expiry,verification_status)
            VALUES (%s,'AMBIENT',false,'VERIFIED')""", (product,))
    return product


def seed_gated_catalogue_claim(db, seller, site, product, activity, *, accepted_evidence=True):
    claim, = db.execute("""INSERT INTO marketplace.origin_claims
        (organisation_id,producer_site_id,product_sku_id,activity_claim,village,district,claim_status)
        VALUES (%s,%s,%s,%s,'Synthetic village','Ujjain','VERIFIED') RETURNING id""",
                       (seller, site, product, activity)).fetchone()
    if accepted_evidence:
        db.execute("""INSERT INTO marketplace.origin_evidence
            (origin_claim_id,evidence_type,private_object_key,evidence_status)
            VALUES (%s,'FIXTURE','synthetic-origin-evidence','ACCEPTED')""", (claim,))
    return claim


def seed_gated_catalogue_offer(db, seller, location, product, origin, lot_code):
    db.execute("""INSERT INTO marketplace.product_media
        (product_sku_id,organisation_id,object_key,rights_status,product_match_status,visual_status,media_status)
        VALUES (%s,%s,'fixture-only','CLEARED','VERIFIED','APPROVED','APPROVED_FOR_LISTING')""", (product, seller))
    db.execute("""INSERT INTO marketplace.inventory_lots
        (organisation_id,product_sku_id,inventory_location_id,lot_code,quantity_received,quantity_available,lot_status)
        VALUES (%s,%s,%s,%s,1,1,'AVAILABLE')""", (seller, product, location, lot_code))
    db.execute("""INSERT INTO marketplace.seller_listings
        (organisation_id,product_sku_id,origin_claim_id,unit_price,listing_status,published_at)
        VALUES (%s,%s,%s,12.25,'PUBLISHED',now())""", (seller, product, origin))


def exercise_public_catalogue_exact_origin(db):
    with db.transaction(force_rollback=True):
        seller, site, location = seed_gated_catalogue_seller(db, "Synthetic origin-gate seller")
        source_id = "TEST-DISCOVERY-ORIGIN"
        seed_import, = db.execute("""INSERT INTO marketplace.catalogue_seed_imports
            (source_name,source_version,source_record_count) VALUES ('Synthetic origin evidence','1',1)
            RETURNING id""").fetchone()
        family, = db.execute("""INSERT INTO marketplace.catalogue_families
            (seed_import_id,seed_record_id,family_name,category_code,record_class)
            VALUES (%s,%s,'Synthetic handloom discovery','ART','HANDICRAFT_CRAFT') RETURNING id""",
                             (seed_import, source_id)).fetchone()
        db.execute("""INSERT INTO marketplace.catalogue_seed_records (seed_import_id,source_record_id,raw_record)
            VALUES (%s,%s,%s)""", (seed_import, source_id, Jsonb({"seller_verified": False})))

        labels = ("PACKED", "WRONG", "BROAD")
        packed_sku, wrong_sku, broad_sku = (
            seed_gated_catalogue_sku(db, "TEST-ORIGIN-" + label, family) for label in labels
        )
        packed_claim = seed_gated_catalogue_claim(db, seller, site, packed_sku, "PACKED")
        broad_claim = seed_gated_catalogue_claim(db, seller, site, None, "MADE")
        for label, product, origin in zip(labels, (packed_sku, wrong_sku, broad_sku),
                                          (packed_claim, packed_claim, broad_claim), strict=True):
            seed_gated_catalogue_offer(db, seller, location, product, origin, label)
            db.execute("""INSERT INTO marketplace.product_compliance_records
                (product_sku_id,organisation_id,compliance_type,review_status)
                VALUES (%s,%s,'FIXTURE_ONLY','NOT_APPLICABLE_REVIEWED')""", (product, seller))

        def visible():
            with db.transaction():
                db.execute("SET LOCAL ROLE anonymous")
                rows = db.execute("""SELECT sku_code, verified_origin_activity
                    FROM marketplace.public_catalogue WHERE sku_code LIKE 'TEST-ORIGIN-%' ORDER BY sku_code""").fetchall()
                discovery = db.execute("""SELECT product_state, price_state, inventory_state, orderability_state
                    FROM marketplace.public_discovery_catalogue WHERE source_record_id = %s""", (source_id,)).fetchone()
                assert discovery == ("DISCOVERY_ONLY", "NO_AUTHORISED_OFFER", "NOT_RECORDED", "NOT_ORDERABLE")
                db.execute("RESET ROLE")
                return rows

        assert visible() == [("TEST-ORIGIN-PACKED", "PACKED")]
        db.execute("UPDATE marketplace.origin_claims SET claim_status='EXPIRED' WHERE id=%s", (packed_claim,))
        assert visible() == []
        assert db.execute("""SELECT sum(quantity_available) FROM marketplace.inventory_lots
            WHERE organisation_id = %s""", (seller,)).fetchone() == (3,)
    print("PASS: exact PACKED origin gates the public offer while stock and discovery remain separate")


def exercise_public_catalogue_seller_compliance(db):
    code = "TEST-SHARED-COMPLIANCE"
    names = ["Synthetic compliance Alpha", "Synthetic compliance Beta"]
    with db.transaction(force_rollback=True):
        sku = seed_gated_catalogue_sku(db, code)
        first, second = (seed_gated_catalogue_seller(db, name) for name in names)
        for seller, site, location in (first, second):
            claim = seed_gated_catalogue_claim(db, seller, site, sku, "MADE")
            seed_gated_catalogue_offer(db, seller, location, sku, claim, "shared catalogue SKU")

        def visible():
            with db.transaction():
                db.execute("SET LOCAL ROLE anonymous")
                rows = db.execute("""SELECT seller_name FROM marketplace.public_catalogue
                    WHERE sku_code=%s ORDER BY seller_name""", (code,)).fetchall()
                db.execute("RESET ROLE")
                return [row[0] for row in rows]

        compliance = """INSERT INTO marketplace.product_compliance_records
            (product_sku_id,organisation_id,compliance_type,review_status) VALUES (%s,%s,'FIXTURE_ONLY',%s)"""
        update = """UPDATE marketplace.product_compliance_records SET review_status=%s
            WHERE product_sku_id=%s AND organisation_id=%s"""
        db.execute(compliance, (sku, first[0], "NOT_APPLICABLE_REVIEWED"))
        assert visible() == names[:1]
        db.execute(compliance, (sku, second[0], "REJECTED"))
        assert visible() == names[:1]
        db.execute(update, ("ACCEPTED", sku, second[0]))
        assert visible() == names
        db.execute(update, ("PENDING", sku, first[0]))
        assert visible() == names[1:]
        assert db.execute("SELECT count(*) FROM marketplace.product_skus WHERE sku_code=%s", (code,)).fetchone() == (1,)
        lots = db.execute("""SELECT organisation_id,quantity_available FROM marketplace.inventory_lots
            WHERE product_sku_id=%s""", (sku,)).fetchall()
        assert sorted(lots) == sorted([(first[0], 1), (second[0], 1)])
    print("PASS: two sellers share one canonical SKU while each offer requires its own approved compliance evidence")


def exercise_public_catalogue_stock_route(db):
    code = "TEST-GATED-STOCK-ROUTE"
    with db.transaction(force_rollback=True):
        seller, site, stock_location = seed_gated_catalogue_seller(db, "Synthetic route seller", verified_route=False)
        other, _, other_location = seed_gated_catalogue_seller(db, "Synthetic partner site", verified_route=False)
        sku = seed_gated_catalogue_sku(db, code)
        claim = seed_gated_catalogue_claim(db, seller, site, sku, "MADE")
        seed_gated_catalogue_offer(db, seller, stock_location, sku, claim, "original seller lot")
        db.execute("""INSERT INTO marketplace.product_compliance_records
            (product_sku_id,organisation_id,compliance_type,review_status)
            VALUES (%s,%s,'FIXTURE_ONLY','NOT_APPLICABLE_REVIEWED')""", (sku, seller))

        def seen():
            with db.transaction():
                db.execute("SET LOCAL ROLE anonymous")
                rows = db.execute("SELECT sku_code FROM marketplace.public_catalogue WHERE sku_code = %s",
                                  (code,)).fetchall()
                db.execute("RESET ROLE")
                return rows == [(code,)]

        assert not seen()

        area, = db.execute("SELECT id FROM marketplace.service_areas WHERE organisation_id=%s", (seller,)).fetchone()
        seed_gated_catalogue_route(db, other_location, area)
        assert not seen()
        valid = seed_gated_catalogue_route(db, stock_location, area)
        assert seen()
        db.execute("UPDATE marketplace.fulfilment_routes SET route_status='SUSPENDED' WHERE id=%s", (valid,))
        assert not seen()

        partner, = db.execute("""INSERT INTO marketplace.partner_profiles
            (organisation_id,partner_type,capability_status) VALUES (%s,'LOCAL_STORE','ACTIVE') RETURNING id""",
                              (other,)).fetchone()
        partner_area, = db.execute("""INSERT INTO marketplace.service_areas
            (partner_profile_id,district,pincode,service_status)
            VALUES (%s,'Ujjain','000002','ACTIVE') RETURNING id""", (partner,)).fetchone()
        seed_gated_catalogue_route(db, stock_location, partner_area)
        assert not seen()
        db.execute("UPDATE marketplace.partner_profiles SET partner_type='DELIVERY' WHERE id=%s", (partner,))
        assert seen()
        db.execute("UPDATE marketplace.partner_profiles SET partner_type='LOCAL_STORE' WHERE id=%s", (partner,))
        assert not seen()
        seed_gated_catalogue_route(db, other_location, partner_area)
        db.execute("""INSERT INTO marketplace.inventory_lots (organisation_id,product_sku_id,inventory_location_id,
            lot_code,quantity_received,quantity_available,lot_status)
            VALUES (%s,%s,%s,'seller-owned lot in partner custody',1,1,'AVAILABLE')""", (seller, sku, other_location))
        assert not seen()
        approval, = db.execute("""INSERT INTO marketplace.partner_pickup_site_approvals
            (seller_organisation_id,product_sku_id,pickup_location_id,pickup_partner_id,approval_status)
            VALUES (%s,%s,%s,%s,'VERIFIED') RETURNING id""", (seller, sku, other_location, partner)).fetchone()
        assert seen()
        db.execute("UPDATE marketplace.partner_pickup_site_approvals SET approval_status='SUSPENDED' WHERE id=%s", (approval,))
        assert not seen()
        db.execute("UPDATE marketplace.partner_pickup_site_approvals SET approval_status='VERIFIED' WHERE id=%s", (approval,))
        db.execute("UPDATE marketplace.partner_profiles SET capability_status='SUSPENDED' WHERE id=%s", (partner,))
        assert not seen()
        lots = db.execute("""SELECT inventory_location_id,quantity_available
            FROM marketplace.inventory_lots WHERE product_sku_id=%s AND organisation_id=%s""",
                          (sku, seller)).fetchall()
        assert sorted(lots) == sorted([(stock_location, 1), (other_location, 1)])
    print("PASS: public offer requires a verified route from stocked location and approved partner custody")


def exercise_public_catalogue_lot_and_route_readiness(db):
    code = "TEST-GATED-LOT-HANDLING"
    with db.transaction(force_rollback=True):
        seller, site, location = seed_gated_catalogue_seller(db, "Synthetic handling seller", verified_route=False)
        sku = seed_gated_catalogue_sku(db, code, verified_handling=False)
        claim = seed_gated_catalogue_claim(db, seller, site, sku, "MADE")
        seed_gated_catalogue_offer(db, seller, location, sku, claim, code)
        db.execute("""INSERT INTO marketplace.product_compliance_records
            (product_sku_id,organisation_id,compliance_type,review_status)
            VALUES (%s,%s,'FIXTURE_ONLY','NOT_APPLICABLE_REVIEWED')""", (sku, seller))

        def visible():
            with db.transaction():
                db.execute("SET LOCAL ROLE anonymous")
                rows = db.execute("SELECT sku_code FROM marketplace.public_catalogue WHERE sku_code = %s",
                                  (code,)).fetchall()
                db.execute("RESET ROLE")
            return rows == [(code,)]

        area, = db.execute("SELECT id FROM marketplace.service_areas WHERE organisation_id=%s", (seller,)).fetchone()
        initial_route = seed_gated_catalogue_route(db, location, area)
        assert not visible()

        db.execute("""INSERT INTO marketplace.fulfilment_handling_policies
            (product_sku_id,handling_class,requires_lot_expiry)
            VALUES (%s,'AMBIENT',false)""", (sku,))
        assert not visible()
        db.execute("UPDATE marketplace.fulfilment_routes SET packaging_verified=false WHERE id=%s", (initial_route,))
        db.execute("""UPDATE marketplace.fulfilment_handling_policies SET verification_status='VERIFIED'
            WHERE product_sku_id=%s""", (sku,))
        assert not visible()
        db.execute("UPDATE marketplace.fulfilment_routes SET packaging_verified=true WHERE id=%s", (initial_route,))
        assert visible()
        db.execute("""UPDATE marketplace.fulfilment_handling_policies SET verification_status='SUSPENDED'
            WHERE product_sku_id=%s""", (sku,))
        assert not visible()
        db.execute("""UPDATE marketplace.fulfilment_handling_policies SET verification_status='VERIFIED'
            WHERE product_sku_id=%s""", (sku,))
        assert visible()

        db.execute("UPDATE marketplace.fulfilment_handling_policies SET requires_lot_expiry=true WHERE product_sku_id=%s",
                   (sku,))
        assert not visible()
        for days in (-1, 0, 1):
            db.execute("""UPDATE marketplace.inventory_lots
                SET expires_on=(statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date + CAST(%s AS integer)
                WHERE organisation_id=%s AND product_sku_id=%s""", (days, seller, sku))
            assert visible() == (days == 1)

        db.execute("""UPDATE marketplace.fulfilment_handling_policies SET requires_lot_expiry=false
            WHERE product_sku_id=%s""", (sku,))
        for classification, route_update in (
            ("FRESH", "UPDATE marketplace.fulfilment_routes SET is_local_route=true WHERE inventory_location_id=%s"),
            ("CHILLED", "UPDATE marketplace.fulfilment_routes SET supports_cold_chain=true WHERE inventory_location_id=%s"),
            ("FRAGILE", "UPDATE marketplace.fulfilment_routes SET supports_fragile=true WHERE inventory_location_id=%s"),
        ):
            db.execute("UPDATE marketplace.fulfilment_handling_policies SET handling_class=%s WHERE product_sku_id=%s",
                       (classification, sku))
            assert not visible()
            db.execute(route_update, (location,))
            assert visible()

        db.execute("""UPDATE marketplace.inventory_lots SET expires_on=NULL
            WHERE organisation_id=%s AND product_sku_id=%s""", (seller, sku))
        for classification in ("FRESH", "CHILLED"):
            db.execute("UPDATE marketplace.fulfilment_handling_policies SET handling_class=%s WHERE product_sku_id=%s",
                       (classification, sku))
            assert not visible()
        db.execute("UPDATE marketplace.fulfilment_handling_policies SET handling_class='AMBIENT' WHERE product_sku_id=%s",
                   (sku,))
        assert visible()
        db.execute("""UPDATE marketplace.inventory_lots SET lot_status='RECALLED'
            WHERE organisation_id=%s AND product_sku_id=%s""", (seller, sku))
        assert not visible()
        assert db.execute("""SELECT quantity_available FROM marketplace.inventory_lots
            WHERE organisation_id=%s AND product_sku_id=%s""", (seller, sku)).fetchall() == [(1,)]

        alternate, = db.execute("""INSERT INTO marketplace.inventory_locations
            (organisation_id, location_name, district, location_status)
            VALUES (%s,'Synthetic alternate stock location','Ujjain','ACTIVE') RETURNING id""", (seller,)).fetchone()
        route = seed_gated_catalogue_route(db, alternate, area)
        db.execute("""INSERT INTO marketplace.inventory_lots (organisation_id,product_sku_id,inventory_location_id,
            lot_code,quantity_received,quantity_available,lot_status)
            VALUES (%s,%s,%s,'synthetic alternate lot',1,1,'AVAILABLE')""", (seller, sku, alternate))
        assert visible()
        db.execute("UPDATE marketplace.fulfilment_routes SET route_status='SUSPENDED' WHERE id=%s", (route,))
        assert not visible()
        db.execute("UPDATE marketplace.fulfilment_routes SET route_status='VERIFIED' WHERE id=%s", (route,))
        assert visible()
        assert db.execute("SELECT count(*) FROM marketplace.product_skus WHERE sku_code=%s",
                          (code,)).fetchone() == (1,)

        buyer = uuid4()
        db.execute('INSERT INTO neon_auth."user" (id) VALUES (%s)', (buyer,))
        customer, = db.execute("INSERT INTO marketplace.customer_profiles (user_id) VALUES (%s) RETURNING id",
                               (buyer,)).fetchone()
        listing, = db.execute("""SELECT id FROM marketplace.seller_listings
            WHERE organisation_id=%s AND product_sku_id=%s""", (seller, sku)).fetchone()
        order, = db.execute("""INSERT INTO marketplace.orders (order_number,customer_profile_id,seller_organisation_id,
            delivery_address_snapshot,subtotal,grand_total,idempotency_key)
            VALUES ('TEST-HANDLING-LAST-UNIT',%s,%s,'{}',12.25,12.25,'test-handling-last-unit') RETURNING id""",
                            (customer, seller)).fetchone()
        line, = db.execute("""INSERT INTO marketplace.order_lines (order_id,product_sku_id,seller_listing_id,
            product_name_snapshot,sku_code_snapshot,quantity,unit_price_snapshot,line_total)
            VALUES (%s,%s,%s,'Synthetic handling product',%s,1,12.25,12.25) RETURNING id""",
                           (order, sku, listing, code)).fetchone()
        lot, = db.execute("""SELECT id FROM marketplace.inventory_lots
            WHERE organisation_id=%s AND product_sku_id=%s AND inventory_location_id=%s""",
                          (seller, sku, alternate)).fetchone()
        reserve = "SELECT id FROM marketplace.reserve_order_line_stock(%s,%s,5)"
        held = db.execute(reserve, (line, lot)).fetchone()
        assert db.execute(reserve, (line, lot)).fetchone() == held
        assert not visible()
        db.execute("UPDATE marketplace.orders SET order_status='CANCELLED' WHERE id=%s", (order,))
        assert db.execute("SELECT id FROM marketplace.release_order_line_stock(%s)", (line,)).fetchone() == held
        assert visible()
        assert db.execute("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",
                          (lot,)).fetchone() == (1,)
    print("PASS: one canonical SKU filters unusable lots and routes and follows last-unit reservation and release")


def exercise_public_catalogue_current_origin_evidence(db):
    with db.transaction(force_rollback=True):
        code = "TEST-CURRENT-ORIGIN-EVIDENCE"
        seller, site, location = seed_gated_catalogue_seller(db, "Synthetic current evidence seller")
        product = seed_gated_catalogue_sku(db, code)
        packed = seed_gated_catalogue_claim(db, seller, site, product, "PACKED", accepted_evidence=False)
        sibling = seed_gated_catalogue_claim(db, seller, site, product, "MADE", accepted_evidence=False)
        seed_gated_catalogue_offer(db, seller, location, product, packed, code)
        db.execute("""INSERT INTO marketplace.product_compliance_records
            (product_sku_id,organisation_id,compliance_type,review_status)
            VALUES (%s,%s,'FIXTURE_ONLY','NOT_APPLICABLE_REVIEWED')""", (product, seller))

        def visible():
            with db.transaction():
                db.execute("SET LOCAL ROLE anonymous")
                rows = db.execute("""SELECT sku_code, verified_origin_activity
                    FROM marketplace.public_catalogue WHERE sku_code=%s""", (code,)).fetchall()
                db.execute("RESET ROLE")
            return rows

        expected = [(code, "PACKED")]
        assert visible() == []

        # Accepted proof for a different activity does not qualify the listing's claim.
        insert_proof = """INSERT INTO marketplace.origin_evidence
            (origin_claim_id,evidence_type,private_object_key,evidence_status)
            VALUES (%s,'FIXTURE',%s,%s) RETURNING id"""
        db.execute(insert_proof, (sibling, "synthetic-sibling-proof", "ACCEPTED"))
        db.execute(insert_proof, (packed, None, "ACCEPTED"))
        proof, = db.execute(insert_proof, (packed, "synthetic-packing-proof", "SUBMITTED")).fetchone()
        assert visible() == []
        db.execute("UPDATE marketplace.origin_evidence SET evidence_status='ACCEPTED' WHERE id=%s", (proof,))
        assert visible() == expected
        assert db.execute("""SELECT has_table_privilege('anonymous','marketplace.origin_evidence','SELECT')""").fetchone() == (False,)
        db.execute("""UPDATE marketplace.origin_evidence
            SET issued_on=(statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date + 1 WHERE id=%s""", (proof,))
        assert visible() == []
        db.execute("""UPDATE marketplace.origin_evidence
            SET issued_on=NULL, expires_on=(statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date - 1
            WHERE id=%s""", (proof,))
        assert visible() == []
        db.execute("UPDATE marketplace.origin_evidence SET expires_on=NULL WHERE id=%s", (proof,))
        assert visible() == expected

        db.execute("UPDATE marketplace.producer_sites SET state='Rajasthan' WHERE id=%s", (site,))
        assert visible() == []
        db.execute("UPDATE marketplace.producer_sites SET state='Madhya Pradesh', district='Indore' WHERE id=%s", (site,))
        assert visible() == []
        db.execute("UPDATE marketplace.producer_sites SET district='Ujjain', village='Different village' WHERE id=%s", (site,))
        assert visible() == []
        db.execute("UPDATE marketplace.producer_sites SET village=' Synthetic village ' WHERE id=%s", (site,))
        assert visible() == expected

        db.execute("UPDATE marketplace.origin_evidence SET evidence_status='REJECTED' WHERE id=%s", (proof,))
        assert visible() == []
        assert db.execute("""SELECT quantity_available FROM marketplace.inventory_lots
            WHERE organisation_id=%s AND product_sku_id=%s""", (seller, product)).fetchall() == [(1,)]
    print("PASS: public offer requires current evidence for the exact claim and verified MP site")


def exercise_public_catalogue_current_seller_compliance(db):
    with db.transaction(force_rollback=True):
        code = "TEST-COMPLIANCE-VALIDITY"
        product = seed_gated_catalogue_sku(db, code)
        names = ["Synthetic validity Alpha", "Synthetic validity Beta"]
        first, second = (seed_gated_catalogue_seller(db, name) for name in names)
        insert = """INSERT INTO marketplace.product_compliance_records
            (product_sku_id,organisation_id,compliance_type,review_status)
            VALUES (%s,%s,%s,'ACCEPTED') RETURNING id"""
        for seller, site, location in (first, second):
            claim = seed_gated_catalogue_claim(db, seller, site, product, "MADE")
            seed_gated_catalogue_offer(db, seller, location, product, claim, code)
            db.execute(insert, (product, seller, "FIXTURE_LABEL"))
        permit, = db.execute(insert, (product, first[0], "FIXTURE_CERTIFICATE")).fetchone()

        def seller_names():
            with db.transaction():
                db.execute("SET LOCAL ROLE anonymous")
                rows = db.execute("""SELECT seller_name FROM marketplace.public_catalogue
                    WHERE sku_code=%s ORDER BY seller_name""", (code,)).fetchall()
                db.execute("RESET ROLE")
            return [row[0] for row in rows]

        assert seller_names() == names
        db.execute("""UPDATE marketplace.product_compliance_records
            SET valid_until=(statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date - 1 WHERE id=%s""", (permit,))
        assert seller_names() == names[1:]
        renewal, = db.execute(insert, (product, first[0], "FIXTURE_CERTIFICATE")).fetchone()
        db.execute("""UPDATE marketplace.product_compliance_records
            SET valid_from=(statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date + 1 WHERE id=%s""", (renewal,))
        assert seller_names() == names[1:]
        db.execute("""UPDATE marketplace.product_compliance_records
            SET valid_from=(statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date,
                valid_until=(statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date
            WHERE id=%s""", (renewal,))
        assert seller_names() == names
        db.execute("UPDATE marketplace.product_compliance_records SET review_status='PENDING' WHERE id=%s", (renewal,))
        assert seller_names() == names[1:]
        assert db.execute("SELECT count(*) FROM marketplace.product_skus WHERE sku_code=%s", (code,)).fetchone() == (1,)
        assert db.execute("""SELECT quantity_available FROM marketplace.inventory_lots
            WHERE product_sku_id=%s ORDER BY quantity_available""", (product,)).fetchall() == [(1,), (1,)]
    print("PASS: current compliance dates and renewals apply per seller and required recorded type")


def exercise_public_catalogue_current_price(db):
    with db.transaction(force_rollback=True):
        code = "TEST-QUOTE-CURRENCY-AND-PRICE"
        sku = seed_gated_catalogue_sku(db, code)
        names = ("Synthetic price seller", "Synthetic independent price seller")
        first, second = (seed_gated_catalogue_seller(db, name) for name in names)
        for seller, site, location in (first, second):
            claim = seed_gated_catalogue_claim(db, seller, site, sku, "PACKED")
            seed_gated_catalogue_offer(db, seller, location, sku, claim, code)
            db.execute("""INSERT INTO marketplace.product_compliance_records
                (product_sku_id,organisation_id,compliance_type,review_status)
                VALUES (%s,%s,'FIXTURE_LABEL','ACCEPTED')""", (sku, seller))

        def visible():
            with db.transaction():
                db.execute("SET LOCAL ROLE anonymous")
                rows = db.execute("""SELECT seller_name,unit_price,currency
                    FROM marketplace.public_catalogue WHERE sku_code=%s""", (code,)).fetchall()
                db.execute("RESET ROLE")
            return {seller_name: (price, currency) for seller_name, price, currency in rows}

        standard = (Decimal("12.25"), "INR")
        assert visible() == dict.fromkeys(names, standard)
        db.execute("""UPDATE marketplace.seller_listings SET unit_price=0
            WHERE organisation_id=%s AND product_sku_id=%s""", (first[0], sku))
        assert visible() == {names[1]: standard}
        for terms in (
            "unit_price='NaN'::numeric",
            "unit_price=12.25, currency='USD'",
            "currency='INR', published_at=statement_timestamp()+interval '1 day'",
            "published_at=statement_timestamp()-interval '1 day', price_valid_from=statement_timestamp()+interval '1 day'",
            "price_valid_from=NULL, price_valid_until=statement_timestamp()-interval '1 day'",
            "price_valid_until=NULL, listing_status='APPROVED'",
        ):
            db.execute("UPDATE marketplace.seller_listings SET " + terms
                       + " WHERE organisation_id=%s AND product_sku_id=%s", (first[0], sku))
            assert visible() == {names[1]: standard}
        db.execute("""UPDATE marketplace.seller_listings SET listing_status='PUBLISHED', unit_price=15.75
            WHERE organisation_id=%s AND product_sku_id=%s""", (first[0], sku))
        assert visible() == {names[0]: (Decimal("15.75"), "INR"), names[1]: standard}
        assert db.execute("SELECT count(*) FROM marketplace.product_skus WHERE sku_code=%s", (code,)).fetchone() == (1,)
        assert db.execute("""SELECT quantity_available FROM marketplace.inventory_lots
            WHERE product_sku_id=%s ORDER BY quantity_available""", (sku,)).fetchall() == [(1,), (1,)]
    print("PASS: anonymous catalogue quotes only eligible current INR prices and preserves independent seller stock")


def exercise_new_local_discovery(db):
    pincode = "456001"
    with db.transaction(force_rollback=True):
        sellers = {}
        for name, seller_class in (
            ("Maker A", "INDEPENDENT"), ("Maker B", "INDEPENDENT"), ("Maker C", "INDEPENDENT"),
            ("Platform brand", "PLATFORM_OWNED"), ("Maker elsewhere", "INDEPENDENT"),
            ("Maker outside window", "INDEPENDENT"),
        ):
            seller, site, location = seed_gated_catalogue_seller(db, name)
            sellers[name] = seller
            for i in range(2 if name == "Maker A" else 1):
                code = f"TEST-NEW-LOCAL-{len(sellers)}-{i}"
                sku = seed_gated_catalogue_sku(db, code)
                claim = seed_gated_catalogue_claim(db, seller, site, sku, "MADE")
                seed_gated_catalogue_offer(db, seller, location, sku, claim, code)
                db.execute("""INSERT INTO marketplace.product_compliance_records
                    (product_sku_id,organisation_id,compliance_type,review_status)
                    VALUES (%s,%s,'FIXTURE_LABEL','ACCEPTED')""", (sku, seller))
            db.execute("""UPDATE marketplace.seller_profiles
                SET verified_at=statement_timestamp()-interval '5 days' WHERE organisation_id=%s""", (seller,))
            end_days = -1 if name == "Maker outside window" else 2
            db.execute("""INSERT INTO marketplace.local_discovery_seller_windows
                (organisation_id,seller_class,eligible_from,eligible_until)
                VALUES (%s,%s,statement_timestamp()-interval '2 days',
                        statement_timestamp()+%s*interval '1 day')""", (seller, seller_class, end_days))
            pin = "456006" if name == "Maker elsewhere" else pincode
            db.execute("""UPDATE marketplace.service_areas
                SET pincode=%s,daily_capacity=10 WHERE organisation_id=%s""", (pin, seller))
            db.execute("""INSERT INTO marketplace.fulfilment_slot_capacity(route_id,opens_at,closes_at,
                      remaining_quantity,slot_status)
                SELECT id,statement_timestamp()-interval '15 minutes',
                    statement_timestamp()+interval '15 minutes',3,'OPEN'
                FROM marketplace.fulfilment_routes WHERE inventory_location_id=%s""", (location,))

        search = "SELECT marketplace.list_new_local_discovery(%s,%s)"
        with db.transaction():
            db.execute("SET LOCAL ROLE anonymous")
            listing_before = db.execute("""SELECT sku_code,seller_name,unit_price FROM marketplace.public_catalogue
              WHERE sku_code LIKE 'TEST-NEW-LOCAL-%' ORDER BY sku_code""").fetchall()
            results, = db.execute(search, (pincode, 6)).fetchone()
            assert {row["seller_name"] for row in results} == {"Maker A", "Maker B", "Maker C"}
            assert len(results) == 3 and all(set(row) == {"sku_code","product_name","seller_name",
                "origin_district","unit_price","currency"} for row in results)
            assert db.execute(search, (pincode, 1)).fetchone() == (results[:1],)
            assert db.execute(search, ("456002", 6)).fetchone() == ([],)
            assert db.execute(search, ("456006", 6)).fetchone()[0][0]["seller_name"] == "Maker elsewhere"
            assert db.execute("""SELECT sku_code,seller_name,unit_price FROM marketplace.public_catalogue
              WHERE sku_code LIKE 'TEST-NEW-LOCAL-%' ORDER BY sku_code""").fetchall() == listing_before
            assert len(listing_before) == 7
            db.execute("RESET ROLE")
        assert db.execute("""SELECT has_function_privilege('anonymous','marketplace.rank_local_discovery(text,date,integer)','EXECUTE'),
                has_table_privilege('authenticated','marketplace.local_discovery_seller_windows','INSERT'),
                has_table_privilege('anonymous','marketplace.eligible_catalogue_listings','SELECT')""").fetchone() == (False,False,False)
        rotation = "SELECT marketplace.rank_local_discovery(%s, DATE '2026-12-20'+%s,1)"
        heads = {db.execute(rotation, (pincode, day)).fetchone()[0][0]["seller_name"] for day in range(3)}
        assert heads == {"Maker A", "Maker B", "Maker C"}

        # A newly ineligible offer must drop immediately without changing the regular catalogue rules.
        db.execute("""UPDATE marketplace.fulfilment_slot_capacity slot SET remaining_quantity=0
            FROM marketplace.fulfilment_routes route,marketplace.inventory_locations location
            WHERE slot.route_id=route.id AND route.inventory_location_id=location.id AND location.organisation_id=%s""",
            (sellers["Maker A"],))
        db.execute("UPDATE marketplace.seller_listings SET unit_price=0 WHERE organisation_id=%s", (sellers["Maker B"],))
        assert [row["seller_name"] for row in db.execute(search, (pincode, 6)).fetchone()[0]] == ["Maker C"]
    print("PASS: local discovery rotates one eligible independent offer per seller and leaves normal catalogue unchanged")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--socket-dir", required=True, type=Path)
    parser.add_argument("--port", required=True, type=int)
    parser.add_argument("--database-name", default=f"gramsetu_stock_test_{uuid4().hex[:12]}",
                        help="Name of the new synthetic database to use during a restore rehearsal")
    parser.add_argument("--p0-schema-replay", action="store_true",
                        help="Apply only the P0 candidate sequence in a fresh disposable database")
    args = parser.parse_args()
    socket = args.socket_dir.resolve()
    if not socket.is_relative_to(Path("/tmp")):
        parser.error("Use a disposable PostgreSQL cluster with its Unix socket under /tmp")
    options = {"host": str(socket), "hostaddr": "", "port": args.port, "user": "gramsetu_test", "connect_timeout": 5,
               "options": "-c client_encoding=UTF8"}
    db_name = args.database_name
    if not re.fullmatch(r"gramsetu_stock_test_[0-9a-f]{12}", db_name):
        parser.error("The database name must use the synthetic test prefix and a 12-digit hex suffix")
    with psycopg.connect(dbname="postgres", autocommit=True, **options) as admin:
        if args.p0_schema_replay and (
            admin.execute("SHOW listen_addresses").fetchone() != ("",)
            or admin.execute("SELECT inet_server_addr()").fetchone() != (None,)
        ):
            parser.error("Use a socket-only disposable PostgreSQL cluster for the P0 schema replay")
        admin.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(db_name)))
        admin.execute("""DO $$ BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anonymous') THEN CREATE ROLE anonymous; END IF;
        END $$;""")

    def connect(**kwargs):
        return psycopg.connect(dbname=db_name, **options, **kwargs)

    with connect(autocommit=True) as db:
        db.execute('''CREATE SCHEMA neon_auth;
          CREATE TABLE neon_auth."user" (id uuid PRIMARY KEY);
          CREATE SCHEMA auth;
          CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
          AS $$ SELECT coalesce(
            nullif(current_setting('request.jwt.claim.sub', true), ''),
            nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'sub'
          )::uuid $$;''')
        if args.p0_schema_replay:
            replay_p0_checkout_schema(db)
            return
        for filename in ("0001_marketplace_core.sql", "0002_public_listing_release_gates.sql",
                         "0004_registration_intake.sql", "0005_registration_submission_rpc.sql",
                         "0006_registration_form_allowlist_alignment.sql", "0007_registration_consent_snapshot_binding.sql",
                         "0008_public_discovery_catalogue.sql", "0009_reviewer_queue_and_decision_rpc.sql",
                         "0010_rls_auth_identity_helper.sql"):
            db.execute((DB_FILES / "migrations" / filename).read_text(encoding="utf-8"))
        exercise_registration_review(db)
        db.execute((DB_FILES / "proposed" / "0011_stock_reservations.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0012_fulfilment_candidate_selection.sql").read_text(encoding="utf-8"))
        exercise(db, connect)
        db.execute((DB_FILES / "proposed" / "0013_atomic_fulfilment_holds.sql").read_text(encoding="utf-8"))
        exercise_fulfilment(db, connect)
        db.execute((DB_FILES / "proposed" / "0014_sandbox_payment_event_reconciliation.sql").read_text(encoding="utf-8"))
        exercise_sandbox_payments(db)
        db.execute((DB_FILES / "proposed" / "0015_sandbox_capture_journal.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0123_city_offline_pos_stock_allotment.sql").read_text(encoding="utf-8"))
        exercise_city_pos_allotment(db)
        exercise_capture_journal(db, connect)
        db.execute((DB_FILES / "proposed" / "0016_sandbox_refund_reconciliation.sql").read_text(encoding="utf-8"))
        exercise_sandbox_refunds(db, connect)
        db.execute((DB_FILES / "proposed" / "0017_sandbox_settlement_reconciliation.sql").read_text(encoding="utf-8"))
        exercise_sandbox_settlement(db)
        db.execute((DB_FILES / "proposed" / "0018_sandbox_cod_cash_reconciliation.sql").read_text(encoding="utf-8"))
        exercise_sandbox_cod(db)
        db.execute((DB_FILES / "proposed" / "0019_return_receipt_quarantine.sql").read_text(encoding="utf-8"))
        exercise_return_receipt(db, connect)
        db.execute((DB_FILES / "proposed" / "0020_return_inspection_disposition.sql").read_text(encoding="utf-8"))
        exercise_return_disposition(db, connect)
        db.execute((DB_FILES / "proposed" / "0021_inventory_transfer_custody.sql").read_text(encoding="utf-8"))
        exercise_inventory_transfer(db, connect)
        db.execute((DB_FILES / "proposed" / "0022_assisted_pickup_handover.sql").read_text(encoding="utf-8"))
        pickup_fixtures = exercise_assisted_pickup(db, connect)
        db.execute((DB_FILES / "proposed" / "0023_assisted_pickup_no_show.sql").read_text(encoding="utf-8"))
        exercise_assisted_pickup_no_show(db, connect, pickup_fixtures)
        db.execute((DB_FILES / "proposed" / "0024_partner_pickup_allocation.sql").read_text(encoding="utf-8"))
        exercise_partner_pickup_allocation(db, connect)
        db.execute((DB_FILES / "proposed" / "0025_gaon_saathi_request_eligibility.sql").read_text(encoding="utf-8"))
        exercise_gaon_saathi_eligibility(db)
        db.execute((DB_FILES / "proposed" / "0026_gaon_saathi_consented_draft.sql").read_text(encoding="utf-8"))
        exercise_gaon_saathi_consented_draft(db, connect)
        db.execute((DB_FILES / "proposed" / "0118_gaon_saathi_collective_quotes.sql").read_text(encoding="utf-8"))
        exercise_collective_gaon_quotes(db, connect)
        db.execute((DB_FILES / "proposed" / "0027_support_ticket_triage.sql").read_text(encoding="utf-8"))
        exercise_support_triage(db, connect)
        db.execute((DB_FILES / "proposed" / "0028_support_notification_dry_run.sql").read_text(encoding="utf-8"))
        exercise_support_notification_dry_run(db, connect)
        db.execute((DB_FILES / "proposed" / "0029_support_notification_failure_simulation.sql").read_text(encoding="utf-8"))
        exercise_notification_failure_simulation(db, connect)
        db.execute((DB_FILES / "proposed" / "0030_inventory_transfer_discrepancies.sql").read_text(encoding="utf-8"))
        discrepancy_fixtures = exercise_inventory_transfer_discrepancies(db, connect)
        db.execute((DB_FILES / "proposed" / "0031_inventory_transfer_reconciliation.sql").read_text(encoding="utf-8"))
        exercise_inventory_transfer_reconciliation(db, connect, discrepancy_fixtures)
        db.execute((DB_FILES / "proposed" / "0032_listing_draft_review.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0033_listing_draft_queue.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0034_listing_draft_site_roster.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0035_listing_review_selection.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0036_listing_correction_selection.sql").read_text(encoding="utf-8"))
        exercise_listing_draft_review(db, connect)
        db.execute((DB_FILES / "proposed" / "0037_seller_return_restock.sql").read_text(encoding="utf-8"))
        exercise_seller_return_restock(db, connect)
        db.execute((DB_FILES / "proposed" / "0038_return_quarantine_custody.sql").read_text(encoding="utf-8"))
        exercise_third_party_return_custody(db, connect)
        db.execute((DB_FILES / "proposed" / "0039_return_custody_discrepancies.sql").read_text(encoding="utf-8"))
        exercise_return_custody_discrepancies(db, connect)
        db.execute((DB_FILES / "proposed" / "0040_return_custody_support_handoff.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0041_return_custody_support_roster.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0042_closed_return_custody_reconciliation.sql").read_text(encoding="utf-8"))
        exercise_return_custody_support_handoff(db, connect)
        db.execute((DB_FILES / "proposed" / "0043_sandbox_pickup_capture_readiness.sql").read_text(encoding="utf-8"))
        exercise_two_direction_pickup_rehearsal(db)
        db.execute((DB_FILES / "proposed" / "0044_gaon_saathi_checkout_review.sql").read_text(encoding="utf-8"))
        exercise_gaon_saathi_checkout_review(db, connect)
        db.execute((DB_FILES / "proposed" / "0045_gaon_saathi_order_draft_handoff.sql").read_text(encoding="utf-8"))
        exercise_gaon_saathi_order_draft(db, connect)
        db.execute((DB_FILES / "proposed" / "0046_gaon_saathi_sandbox_order_submission.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0047_gaon_saathi_sandbox_order_options.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0050_franchise_sandbox_pickup_quote.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0066_checkout_current_price.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0067_checkout_current_seller_compliance.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0068_franchise_checkout_current_origin.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0069_pickup_current_product_specification.sql").read_text(encoding="utf-8"))
        exercise_gaon_saathi_sandbox_submission(db, connect)
        db.execute((DB_FILES / "proposed" / "0048_gaon_saathi_sandbox_lifecycle.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0049_gaon_saathi_sandbox_lifecycle_read.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0070_sandbox_payment_aware_stock_expiry.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0051_franchise_sandbox_pickup_submission.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0053_franchise_sandbox_pickup_lifecycle.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0072_franchise_sandbox_pickup_reschedule.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0079_gaon_saathi_pickup_reschedule.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0080_franchise_alternate_pickup_quotes.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0081_franchise_alternate_pickup_replacement.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0082_gaon_saathi_alternate_pickup_quotes.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0083_gaon_saathi_alternate_pickup_replacement.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0084_gaon_saathi_repair_quotes.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0085_gaon_saathi_repair_booking.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0086_gaon_saathi_repair_completion.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0087_franchise_reviewed_listing_handoff.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0088_franchise_pickup_work_lookup.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0089_gaon_saathi_repair_support_handoff.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0090_gaon_saathi_rental_custody.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0091_gaon_saathi_rental_recovery.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0116_gaon_saathi_rental_finance_review.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0092_sandbox_cod_shift_close.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0093_franchise_p0_mvp.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0094_franchise_p0_intake_documents.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0095_franchise_p0_workspaces.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0124_city_p0_seller_admission.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0126_city_p0_seller_admission_workqueue.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0127_city_p0_seller_draft_site.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0128_city_p0_reviewed_variant_draft.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0129_city_p0_draft_site_workflow.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0130_city_p0_variant_evidence_publication.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0131_city_p0_inbound_inventory.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0132_city_p0_variant_workqueue.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0133_city_p0_variant_evidence_workqueue.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0134_city_p0_inbound_workqueue.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0097_p0_offer_review.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0098_private_pickup_notice.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0099_customer_data_requests.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0100_pilot_pickup_availability.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0101_pilot_pickup_recovery.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0102_p0_catalogue_packs.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0103_p0_offer_hub.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0104_ops_unmet_demand.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0105_p0_suggested_boxes.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0106_p0_offer_funding.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0107_p0_campaign_calendar.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0108_scoped_workspace_suggestions.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0109_test_campaign_outcomes.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0110_gaon_saathi_pickup_waitlist.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0111_gaon_saathi_walkin_capacity.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0112_p0_split_pickup_review.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0114_gaon_saathi_workspace_roles.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0119_verified_pickup_ratings.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0120_institutional_research_drafts.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0121_city_stock_interest.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0122_city_stock_interest_pin_review.sql").read_text(encoding="utf-8"))
        db.execute("SET ROLE anonymous")
        assert_rejected(db, LIST_PICKUP_RATINGS, (uuid4(),), "42501")
        assert_rejected(db, READ_PICKUP_RATING_PANEL, (uuid4(),), "42501")
        assert_rejected(db, RECORD_PICKUP_RATING, (uuid4(), "PRODUCT", 5, None, False), "42501")
        db.execute("RESET ROLE")
        exercise_submitted_gaon_saathi_order_journey(db, connect)
        exercise_franchise_quote(db, connect)
        exercise_franchise_pickup_submission(db, connect)
        db.execute((DB_FILES / "proposed" / "0052_franchise_sandbox_pickup_options.sql").read_text(encoding="utf-8"))
        exercise_franchise_pickup_slot_change(db, connect)
        exercise_franchise_pickup_lifecycle(db, connect)
        db.execute((DB_FILES / "proposed" / "0054_franchise_sandbox_pickup_returns.sql").read_text(encoding="utf-8"))
        exercise_franchise_pickup_return(db, connect)
        db.execute((DB_FILES / "proposed" / "0055_franchise_sandbox_return_work_queue.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0056_sandbox_pickup_finance_review.sql").read_text(encoding="utf-8"))
        exercise_sandbox_pickup_finance_review(db, connect)
        db.execute((DB_FILES / "proposed" / "0057_sandbox_pickup_finance_review_events.sql").read_text(encoding="utf-8"))
        exercise_sandbox_pickup_finance_review_events(db, connect)
        db.execute((DB_FILES / "proposed" / "0058_sandbox_pickup_operations_health.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0071_pickup_operations_expiry_review.sql").read_text(encoding="utf-8"))
        exercise_sandbox_pickup_operations_health(db, connect)
        db.execute((DB_FILES / "proposed" / "0059_public_catalogue_exact_origin_claim.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0060_public_catalogue_seller_compliance.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0061_public_catalogue_verified_stock_route.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0062_public_catalogue_lot_and_route_readiness.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0063_public_catalogue_current_origin_evidence.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0064_public_catalogue_current_seller_compliance.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0065_public_catalogue_current_price.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0135_city_p0_multi_variant_handoff.sql").read_text(encoding="utf-8"))
        exercise_public_catalogue_exact_origin(db)
        exercise_public_catalogue_seller_compliance(db)
        exercise_public_catalogue_stock_route(db)
        exercise_public_catalogue_lot_and_route_readiness(db)
        exercise_public_catalogue_current_origin_evidence(db)
        exercise_public_catalogue_current_seller_compliance(db)
        exercise_public_catalogue_current_price(db)
        db.execute((DB_FILES / "proposed" / "0096_new_local_discovery.sql").read_text(encoding="utf-8"))
        exercise_new_local_discovery(db)
        db.execute((DB_FILES / "proposed" / "0073_wholesale_rfq_quote_scope.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0074_wholesale_rfq_buyer_intake.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0075_wholesale_rfq_candidate_review.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0076_wholesale_rfq_review_evidence.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0077_wholesale_rfq_invitation_approval.sql").read_text(encoding="utf-8"))
        db.execute((DB_FILES / "proposed" / "0078_wholesale_seller_invitation_inbox.sql").read_text(encoding="utf-8"))
        exercise_wholesale_rfq_quote_scope(db, connect)
        exercise_city_pos_online_race(db, connect)
        db.execute((DB_FILES / "proposed" / "0125_city_pos_terminal_reconciliation.sql").read_text(encoding="utf-8"))
        exercise_city_pos_terminal_reconciliation(db, connect)
        db.execute((DB_FILES / "proposed" / "0142_city_pos_test_reconciliation_work.sql").read_text(encoding="utf-8"))
        exercise_city_pos_reconciliation_work(db)
        db.execute((DB_FILES / "proposed" / "0145_city_inventory_custody_gateway.sql").read_text(encoding="utf-8"))
        with db.transaction():
            exercise_city_inventory_custody_gateway(db)


if __name__ == "__main__":
    main()
