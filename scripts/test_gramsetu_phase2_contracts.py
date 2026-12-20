#!/usr/bin/env python3
"""Test rules 90 and 85 with isolated PostgreSQL contract fixtures."""

import argparse
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Barrier

import psycopg
from psycopg.conninfo import make_conninfo
from psycopg.errors import ForeignKeyViolation, InsufficientPrivilege, UniqueViolation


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
        check_slot_replacement(admin, connect)
        check_quote_isolation(admin, connect)


if __name__ == "__main__":
    main()
