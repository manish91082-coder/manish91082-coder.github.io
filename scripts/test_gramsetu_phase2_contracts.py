#!/usr/bin/env python3
"""Test rules 29, 90 and 85 with isolated PostgreSQL contract fixtures."""

import argparse
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from threading import Barrier

import psycopg
from psycopg.conninfo import make_conninfo
from psycopg.errors import ForeignKeyViolation, InsufficientPrivilege, InvalidParameterValue, UniqueViolation


FIXTURE = """
CREATE ROLE phase2_buyer_a LOGIN;
CREATE ROLE phase2_buyer_b LOGIN;
CREATE ROLE phase2_seller_a LOGIN;
CREATE ROLE phase2_seller_b LOGIN;
CREATE ROLE phase2_seller_c LOGIN;
CREATE ROLE phase2_seller_d LOGIN;
CREATE SCHEMA phase2_contract;

CREATE TABLE phase2_contract.slots (
    id integer PRIMARY KEY,
    capacity integer NOT NULL CHECK (capacity > 0),
    available integer NOT NULL CHECK (available BETWEEN 0 AND capacity),
    fee_minor integer NOT NULL CHECK (fee_minor >= 0)
);
CREATE TABLE phase2_contract.bookings (
    id integer PRIMARY KEY,
    buyer name NOT NULL,
    slot_id integer NOT NULL REFERENCES phase2_contract.slots,
    fee_minor integer NOT NULL CHECK (fee_minor >= 0),
    packed boolean NOT NULL DEFAULT false
);

CREATE FUNCTION phase2_contract.replace_slot(
    booking_id integer, reviewed_old_slot integer,
    new_slot integer, reviewed_fee_minor integer
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, phase2_contract AS $$
DECLARE
    booking phase2_contract.bookings%ROWTYPE;
BEGIN
    SELECT * INTO booking FROM phase2_contract.bookings
    WHERE id = booking_id AND buyer = session_user
    FOR UPDATE;
    IF NOT FOUND OR booking.packed OR booking.slot_id <> reviewed_old_slot
       OR booking.slot_id = new_slot THEN
        RETURN false;
    END IF;

    -- Lock both slots in a consistent order so reverse moves cannot deadlock.
    PERFORM id FROM phase2_contract.slots
    WHERE id IN (booking.slot_id, new_slot)
    ORDER BY id FOR UPDATE;

    UPDATE phase2_contract.slots SET available = available - 1
    WHERE id = new_slot AND available > 0 AND fee_minor = reviewed_fee_minor;
    IF NOT FOUND THEN
        RETURN false;
    END IF;

    UPDATE phase2_contract.bookings SET slot_id = new_slot, fee_minor = reviewed_fee_minor
    WHERE id = booking_id;

    UPDATE phase2_contract.slots SET available = available + 1
    WHERE id = booking.slot_id;
    RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION phase2_contract.replace_slot(integer,integer,integer,integer) FROM PUBLIC;
GRANT USAGE ON SCHEMA phase2_contract TO phase2_buyer_a, phase2_buyer_b,
    phase2_seller_a, phase2_seller_b, phase2_seller_c, phase2_seller_d;
GRANT EXECUTE ON FUNCTION phase2_contract.replace_slot(integer,integer,integer,integer)
    TO phase2_buyer_a, phase2_buyer_b;

CREATE TABLE phase2_contract.rfqs (
    id integer PRIMARY KEY,
    buyer name NOT NULL
);
CREATE TABLE phase2_contract.invitations (
    rfq_id integer NOT NULL REFERENCES phase2_contract.rfqs,
    seller name NOT NULL,
    invite_slot integer NOT NULL CHECK (invite_slot BETWEEN 1 AND 3),
    PRIMARY KEY (rfq_id, seller),
    UNIQUE (rfq_id, invite_slot)
);
CREATE TABLE phase2_contract.quotes (
    rfq_id integer NOT NULL,
    seller name NOT NULL DEFAULT session_user,
    amount_minor integer NOT NULL CHECK (amount_minor > 0),
    PRIMARY KEY (rfq_id, seller),
    FOREIGN KEY (rfq_id, seller) REFERENCES phase2_contract.invitations
);
ALTER TABLE phase2_contract.rfqs ENABLE ROW LEVEL SECURITY;
ALTER TABLE phase2_contract.quotes ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_rfq ON phase2_contract.rfqs FOR SELECT USING (buyer = session_user);
CREATE POLICY seller_reads_own_quote ON phase2_contract.quotes FOR SELECT
    TO phase2_seller_a, phase2_seller_b, phase2_seller_c, phase2_seller_d
    USING (seller = session_user);
CREATE POLICY seller_submits_own_quote ON phase2_contract.quotes FOR INSERT
    TO phase2_seller_a, phase2_seller_b, phase2_seller_c, phase2_seller_d
    WITH CHECK (seller = session_user);
CREATE POLICY buyer_reads_own_rfq_quotes ON phase2_contract.quotes FOR SELECT
    TO phase2_buyer_a, phase2_buyer_b
    USING (EXISTS (SELECT 1 FROM phase2_contract.rfqs WHERE id = rfq_id));
GRANT SELECT ON phase2_contract.rfqs TO phase2_buyer_a, phase2_buyer_b;
GRANT SELECT ON phase2_contract.quotes TO phase2_buyer_a, phase2_buyer_b;
GRANT SELECT, INSERT ON phase2_contract.quotes
    TO phase2_seller_a, phase2_seller_b, phase2_seller_c, phase2_seller_d;

INSERT INTO phase2_contract.slots VALUES
    (1, 1, 0, 100), (2, 1, 0, 200), (3, 1, 1, 300), (4, 1, 0, 400);
INSERT INTO phase2_contract.bookings VALUES
    (1, 'phase2_buyer_a', 1, 100, false),
    (2, 'phase2_buyer_b', 2, 200, false),
    (3, 'phase2_buyer_a', 4, 400, true);
INSERT INTO phase2_contract.rfqs VALUES (1, 'phase2_buyer_a'), (2, 'phase2_buyer_b');
INSERT INTO phase2_contract.invitations VALUES
    (1, 'phase2_seller_a', 1), (1, 'phase2_seller_b', 2), (1, 'phase2_seller_c', 3),
    (2, 'phase2_seller_a', 1);
"""

REPLACE = "SELECT phase2_contract.replace_slot(%s, %s, %s, %s)"
SUBMIT = "INSERT INTO phase2_contract.quotes (rfq_id, amount_minor) VALUES (%s, %s)"


def assert_denied(connection, exception, query, parameters=None):
    try:
        connection.execute(query, parameters)
    except exception:
        return
    raise AssertionError(f"Expected {exception.__name__}")


def check_slot_replacement(admin, connect):
    def state():
        bookings = admin.execute(
            "SELECT id, slot_id, fee_minor FROM phase2_contract.bookings ORDER BY id"
        ).fetchall()
        slots = admin.execute(
            "SELECT id, available FROM phase2_contract.slots ORDER BY id"
        ).fetchall()
        return bookings, slots

    initial = state()
    with connect("phase2_buyer_a") as buyer:
        for attempt in [(1, 1, 4, 400), (1, 1, 3, 301), (2, 2, 3, 300), (3, 4, 3, 300)]:
            assert buyer.execute(REPLACE, attempt).fetchone() == (False,)
            assert state() == initial
        with buyer.transaction(force_rollback=True):
            assert buyer.execute(REPLACE, (1, 1, 3, 300)).fetchone() == (True,)
            assert state() == initial
        assert state() == initial

    start = Barrier(2)

    def replace_last_slot(booking_id, actor):
        with connect(actor) as buyer:
            start.wait(timeout=10)
            return buyer.execute(REPLACE, (booking_id, booking_id, 3, 300)).fetchone()[0]

    with ThreadPoolExecutor(max_workers=2) as pool:
        pending = [
            pool.submit(replace_last_slot, 1, "phase2_buyer_a"),
            pool.submit(replace_last_slot, 2, "phase2_buyer_b"),
        ]
        won = [future.result(timeout=20) for future in pending]

    assert sorted(won) == [False, True]
    winner = 1 if won[0] else 2
    loser = 3 - winner
    bookings, slots = state()
    assert bookings[winner - 1] == (winner, 3, 300)
    assert bookings[loser - 1] == initial[0][loser - 1]
    assert bookings[2] == initial[0][2]
    assert dict(slots) == {winner: 1, loser: 0, 3: 0, 4: 0}

    with connect(f"phase2_buyer_{'a' if winner == 1 else 'b'}") as buyer:
        assert buyer.execute(REPLACE, (winner, winner, 3, 300)).fetchone() == (False,)
    assert state() == (bookings, slots)
    print("PASS #90: full, changed fee, wrong buyer, packed, rollback, concurrent loss and stale retry preserve the old booking")


def check_quote_isolation(admin, connect):
    with connect("phase2_seller_a") as seller_a, connect("phase2_seller_b") as seller_b:
        seller_a.execute(SUBMIT, (1, 100))
        seller_a.execute(SUBMIT, (2, 200))
        assert seller_b.execute(
            "SELECT amount_minor FROM phase2_contract.quotes WHERE seller = 'phase2_seller_a'"
        ).fetchall() == []
        assert seller_b.execute(
            "SELECT count(*) FROM phase2_contract.quotes WHERE rfq_id = 1"
        ).fetchone() == (0,)
        assert_denied(seller_b, InsufficientPrivilege, """
            INSERT INTO phase2_contract.quotes VALUES (2, 'phase2_seller_a', 999)
            """)
        seller_b.execute(SUBMIT, (1, 150))
        assert seller_b.execute(
            "SELECT amount_minor FROM phase2_contract.quotes WHERE rfq_id = 1"
        ).fetchall() == [(150,)]

    with connect("phase2_seller_c") as seller_c, connect("phase2_seller_d") as seller_d:
        seller_c.execute(SUBMIT, (1, 300))
        assert_denied(seller_d, ForeignKeyViolation, SUBMIT, (1, 400))
    assert_denied(admin, UniqueViolation,
                  "INSERT INTO phase2_contract.invitations VALUES (1, 'phase2_seller_d', 3)")

    with connect("phase2_buyer_a") as buyer_a, connect("phase2_buyer_b") as buyer_b:
        read = "SELECT amount_minor FROM phase2_contract.quotes ORDER BY amount_minor"
        assert buyer_a.execute(read).fetchall() == [(100,), (150,), (300,)]
        assert buyer_b.execute(read).fetchall() == [(200,)]
    print("PASS #85: seller isolation before and after quote, impersonation and fourth quote denied, buyer-scoped comparison")


COLLECTIVE_FIXTURE = """
CREATE TABLE phase2_contract.demand_groups (
    id integer PRIMARY KEY,
    centre text NOT NULL,
    item text NOT NULL,
    verified_supplier name NOT NULL
);
CREATE TABLE phase2_contract.farmer_demands (
    group_id integer REFERENCES phase2_contract.demand_groups,
    farmer name DEFAULT session_user,
    units smallint NOT NULL CHECK (units > 0),
    pickup_at timestamptz NOT NULL,
    PRIMARY KEY (group_id, farmer)
);
ALTER TABLE phase2_contract.farmer_demands ENABLE ROW LEVEL SECURITY;
CREATE POLICY farmer_owns_demand ON phase2_contract.farmer_demands
    USING (farmer = session_user) WITH CHECK (farmer = session_user);
GRANT SELECT, INSERT (group_id, units, pickup_at) ON phase2_contract.farmer_demands
    TO phase2_buyer_a, phase2_buyer_b;

CREATE TABLE phase2_contract.collective_quotes (
    group_id integer REFERENCES phase2_contract.demand_groups,
    revision integer,
    supplier name NOT NULL,
    unit_price_minor integer NOT NULL CHECK (unit_price_minor > 0),
    PRIMARY KEY (group_id, revision)
);
CREATE TABLE phase2_contract.farmer_quote_terms (
    group_id integer,
    revision integer,
    farmer name,
    units smallint NOT NULL,
    total_minor bigint NOT NULL,
    pickup_at timestamptz NOT NULL,
    PRIMARY KEY (group_id, revision, farmer),
    FOREIGN KEY (group_id, revision) REFERENCES phase2_contract.collective_quotes,
    FOREIGN KEY (group_id, farmer) REFERENCES phase2_contract.farmer_demands
);
CREATE TABLE phase2_contract.farmer_quote_consents (
    group_id integer,
    revision integer,
    farmer name,
    PRIMARY KEY (group_id, revision, farmer),
    FOREIGN KEY (group_id, revision, farmer) REFERENCES phase2_contract.farmer_quote_terms
);
ALTER TABLE phase2_contract.farmer_quote_terms ENABLE ROW LEVEL SECURITY;
ALTER TABLE phase2_contract.farmer_quote_consents ENABLE ROW LEVEL SECURITY;
CREATE POLICY farmer_reads_own_terms ON phase2_contract.farmer_quote_terms
    FOR SELECT USING (farmer = session_user);
CREATE POLICY farmer_reads_own_consent ON phase2_contract.farmer_quote_consents
    FOR SELECT USING (farmer = session_user);
GRANT SELECT ON phase2_contract.farmer_quote_terms, phase2_contract.farmer_quote_consents
    TO phase2_buyer_a, phase2_buyer_b;

CREATE FUNCTION phase2_contract.write_collective_quote(
    group_ref integer, unit_price integer, delay_minutes integer
) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, phase2_contract AS $$
DECLARE next_revision integer;
BEGIN
    PERFORM 1 FROM phase2_contract.demand_groups
    WHERE id = group_ref AND verified_supplier = session_user FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'quote_supplier_not_eligible' USING ERRCODE = '42501';
    END IF;
    SELECT coalesce(max(revision), 0) + 1 INTO next_revision
    FROM phase2_contract.collective_quotes WHERE group_id = group_ref;
    INSERT INTO phase2_contract.collective_quotes
        VALUES (group_ref, next_revision, session_user, unit_price);
    INSERT INTO phase2_contract.farmer_quote_terms
        SELECT group_id, next_revision, farmer, units, units::bigint * unit_price,
               pickup_at + make_interval(mins => delay_minutes)
        FROM phase2_contract.farmer_demands WHERE group_id = group_ref;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'empty_collective_demand' USING ERRCODE = '22023';
    END IF;
    RETURN next_revision;
END;
$$;

CREATE FUNCTION phase2_contract.accept_farmer_quote(
    group_ref integer, reviewed_revision integer, reviewed_total bigint, reviewed_pickup timestamptz
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, phase2_contract AS $$
BEGIN
    PERFORM 1 FROM phase2_contract.demand_groups WHERE id = group_ref FOR UPDATE;
    IF NOT EXISTS (
        SELECT 1 FROM phase2_contract.farmer_quote_terms
        WHERE group_id = group_ref AND farmer = session_user AND revision = reviewed_revision
            AND total_minor = reviewed_total AND pickup_at = reviewed_pickup
            AND revision = (SELECT max(revision) FROM phase2_contract.collective_quotes WHERE group_id = group_ref)
    ) THEN
        RAISE EXCEPTION 'farmer_quote_terms_not_current' USING ERRCODE = '22023';
    END IF;
    INSERT INTO phase2_contract.farmer_quote_consents VALUES (group_ref, reviewed_revision, session_user)
        ON CONFLICT DO NOTHING;
    RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION phase2_contract.write_collective_quote(integer, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION phase2_contract.accept_farmer_quote(integer, integer, bigint, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION phase2_contract.write_collective_quote(integer, integer, integer)
    TO phase2_seller_a, phase2_seller_b;
GRANT EXECUTE ON FUNCTION phase2_contract.accept_farmer_quote(integer, integer, bigint, timestamptz)
    TO phase2_buyer_a, phase2_buyer_b;

CREATE VIEW phase2_contract.current_farmer_quote_consents AS
    SELECT consent.* FROM phase2_contract.farmer_quote_consents consent
    WHERE consent.revision = (
        SELECT max(quote.revision) FROM phase2_contract.collective_quotes quote
        WHERE quote.group_id = consent.group_id
    );
INSERT INTO phase2_contract.demand_groups VALUES (1, 'Synthetic Gaon Saathi centre', 'Synthetic farm supply', 'phase2_seller_a');
"""


def check_collective_demand(admin, connect):
    publish = "SELECT phase2_contract.write_collective_quote(1, %s, %s)"
    accept = "SELECT phase2_contract.accept_farmer_quote(1, %s, %s, %s)"
    demand = "INSERT INTO phase2_contract.farmer_demands (group_id, units, pickup_at) VALUES (1, %s, %s)"
    terms = "SELECT farmer, units, total_minor, pickup_at FROM phase2_contract.farmer_quote_terms WHERE revision = %s"
    pickup_a = datetime(2030, 1, 5, 5, tzinfo=timezone.utc)
    pickup_b = pickup_a + timedelta(hours=1)
    later = timedelta(minutes=30)

    def active(revision):
        return admin.execute("""
            SELECT farmer FROM phase2_contract.current_farmer_quote_consents
            WHERE revision = %s ORDER BY farmer
        """, (revision,)).fetchall()

    with (
        connect("phase2_buyer_a") as farmer_a, connect("phase2_buyer_b") as farmer_b,
        connect("phase2_seller_a") as supplier, connect("phase2_seller_b") as unverified,
    ):
        farmer_a.execute(demand, (2, pickup_a))
        farmer_b.execute(demand, (3, pickup_b))
        assert_denied(unverified, InsufficientPrivilege, publish, (1000, 0))
        assert supplier.execute(publish, (1000, 0)).fetchone() == (1,)
        assert admin.execute("""
            SELECT count(DISTINCT quote.revision), sum(terms.units), sum(terms.total_minor)
            FROM phase2_contract.collective_quotes quote
            JOIN phase2_contract.farmer_quote_terms terms USING (group_id, revision)
        """).fetchone() == (1, 5, 5000)
        assert farmer_a.execute(terms, (1,)).fetchall() == [("phase2_buyer_a", 2, 2000, pickup_a)]
        assert farmer_b.execute(terms, (1,)).fetchall() == [("phase2_buyer_b", 3, 3000, pickup_b)]
        assert_denied(farmer_a, InvalidParameterValue, accept, (1, 3000, pickup_b))
        assert farmer_a.execute(accept, (1, 2000, pickup_a)).fetchone() == (True,)
        assert active(1) == [("phase2_buyer_a",)]
        assert farmer_b.execute(accept, (1, 3000, pickup_b)).fetchone() == (True,)
        assert active(1) == [("phase2_buyer_a",), ("phase2_buyer_b",)]

        assert supplier.execute(publish, (1200, 0)).fetchone() == (2,)
        assert active(1) == active(2) == []
        assert_denied(farmer_a, InvalidParameterValue, accept, (1, 2000, pickup_a))
        assert_denied(farmer_a, InvalidParameterValue, accept, (2, 2000, pickup_a))
        assert farmer_a.execute(accept, (2, 2400, pickup_a)).fetchone() == (True,)
        assert farmer_b.execute(accept, (2, 3600, pickup_b)).fetchone() == (True,)

        assert supplier.execute(publish, (1200, 30)).fetchone() == (3,)
        assert active(2) == active(3) == []
        assert_denied(farmer_b, InvalidParameterValue, accept, (2, 3600, pickup_b))
        assert_denied(farmer_b, InvalidParameterValue, accept, (3, 3600, pickup_b))
        for _ in range(2):
            assert farmer_b.execute(accept, (3, 3600, pickup_b + later)).fetchone() == (True,)
        assert active(3) == [("phase2_buyer_b",)]
        assert farmer_a.execute(accept, (3, 2400, pickup_a + later)).fetchone() == (True,)
        assert active(3) == [("phase2_buyer_a",), ("phase2_buyer_b",)]
        assert admin.execute("SELECT count(*) FROM phase2_contract.farmer_quote_consents").fetchone() == (6,)
    print("PASS #29 (disposable): combined written quote, own totals and pickups, individual consent, price/time revision and replay")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--socket-dir", required=True, type=Path)
    parser.add_argument("--database-name", required=True)
    args = parser.parse_args()
    if not args.socket_dir.is_absolute() or not re.fullmatch(r"gramsetu_phase2_test_[a-f0-9]{12}", args.database_name):
        parser.error("Use an absolute Unix socket and a dedicated gramsetu_phase2_test_<12 hex> database")

    def connect(user):
        return psycopg.connect(
            make_conninfo(host=str(args.socket_dir), dbname=args.database_name, user=user,
                          connect_timeout=5, options="-c statement_timeout=10000"),
            autocommit=True,
        )

    with connect("gramsetu_test") as admin:
        assert admin.execute("SHOW listen_addresses").fetchone() == ("",)
        assert admin.execute("SELECT inet_server_addr() IS NULL").fetchone() == (True,)
        with admin.transaction():
            admin.execute(FIXTURE)
            admin.execute(COLLECTIVE_FIXTURE)
        check_slot_replacement(admin, connect)
        check_quote_isolation(admin, connect)
        check_collective_demand(admin, connect)


if __name__ == "__main__":
    main()
