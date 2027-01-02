#!/usr/bin/env python3
"""Exercise the pilot recovery cutoff with an actual lock in disposable PostgreSQL."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from time import monotonic, sleep
from uuid import uuid4

import psycopg
from psycopg import sql
from psycopg.types.json import Jsonb

PROPOSED = Path(__file__).resolve().parents[1] / "gramsetu/marketplace/db/proposed"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--socket-dir", type=Path, required=True)
    args = parser.parse_args()
    socket = args.socket_dir.resolve()
    if not socket.is_relative_to(Path("/tmp")):
        parser.error("Use a disposable PostgreSQL Unix socket under /tmp.")

    # A fresh schema models the dependencies of these two exact migrations.
    # This is a recovery-window check, not a test of provider roles or commercial data.
    database = "gramsetu_stock_test_" + uuid4().hex[:12]
    options = {"host": str(socket), "hostaddr": "", "user": "postgres", "autocommit": True,
               "connect_timeout": 5}
    with psycopg.connect(dbname="postgres", **options) as admin:
        if admin.execute("SHOW listen_addresses").fetchone() != ("",):
            parser.error("Use a socket-only disposable PostgreSQL cluster.")
        admin.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(database)))
        admin.execute("CREATE ROLE anonymous; CREATE ROLE authenticated;")

    def connect():
        return psycopg.connect(dbname=database, **options)

    with connect() as owner, connect() as worker, connect() as locker:
        owner.execute("""
          CREATE SCHEMA marketplace; CREATE SCHEMA neon_auth; CREATE SCHEMA auth;
          CREATE TABLE neon_auth."user" (id uuid PRIMARY KEY);
          CREATE TABLE marketplace.franchise_reviewed_listing_handoffs (id uuid PRIMARY KEY);
          CREATE TABLE marketplace.gaon_saathi_checkout_offers (id uuid PRIMARY KEY);
          CREATE TABLE marketplace.assisted_pickup_slots (
            pickup_location_id uuid, opens_at timestamptz, capacity integer, remaining_capacity integer
          );
          CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
            SELECT current_setting('request.jwt.claim.sub', true)::uuid
          $$;
          CREATE FUNCTION marketplace.has_platform_role(wanted text) RETURNS boolean LANGUAGE sql STABLE AS $$
            SELECT wanted = 'OPERATIONS_ADMIN' AND auth.uid() IS NOT NULL
          $$;
          CREATE FUNCTION marketplace.reject_sandbox_journal_rewrite() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN RAISE EXCEPTION 'append_only_fixture'; END
          $$;
          GRANT USAGE ON SCHEMA marketplace TO authenticated;
        """)
        for filename in ("0100_pilot_pickup_availability.sql", "0101_pilot_pickup_recovery.sql"):
            owner.execute((PROPOSED / filename).read_text(encoding="utf-8"))
        actor, handoff, incident = uuid4(), uuid4(), uuid4()
        owner.execute('INSERT INTO neon_auth."user" VALUES (%s)', (actor,))
        owner.execute("INSERT INTO marketplace.franchise_reviewed_listing_handoffs VALUES (%s)", (handoff,))
        worker.execute("SET ROLE authenticated")
        worker.execute("SET statement_timeout = '10s'")
        worker.execute("SELECT set_config('request.jwt.claim.sub', %s, false)", (str(actor),))
        worker_pid = worker.info.backend_pid

        deadline, = owner.execute("""
          INSERT INTO marketplace.pilot_pickup_scopes
          (pincode, journey, city_handoff_id, enabled, starts_at, ends_at, reviewed_daily_limit)
          VALUES ('456001', 'CITY', %s, true, clock_timestamp() - interval '1 minute',
                  clock_timestamp() + interval '4 seconds', 3)
          RETURNING ends_at
        """, (handoff,)).fetchone()
        assert worker.execute("SELECT marketplace.pause_pilot_pickup_scope(%s,'456001','CITY','TEST expiry',false)",
                              (incident,)).fetchone() == (incident,)
        evidence = Jsonb({name: "synthetic/" + name for name in (
            "root_fix", "ledger", "open_orders", "refunds", "retest", "written_approval")})

        with ThreadPoolExecutor(max_workers=1) as executor:
            with locker.transaction():
                locker.execute("SELECT 1 FROM marketplace.pilot_pickup_scopes WHERE pincode='456001' FOR UPDATE")
                sha = "a" * 40
                result = executor.submit(worker.execute, "SELECT marketplace.restore_pilot_pickup_scope(%s,%s,%s,%s,true)",
                                         (incident, sha, sha, evidence))
                timeout = monotonic() + 3
                while not owner.execute("SELECT pg_blocking_pids(%s)", (worker_pid,)).fetchone()[0]:
                    assert monotonic() < timeout, "recovery did not wait on the scope lock"
                    sleep(0.01)
                assert owner.execute("SELECT clock_timestamp() < %s", (deadline,)).fetchone() == (True,)
                while owner.execute("SELECT clock_timestamp() < %s", (deadline,)).fetchone()[0]:
                    sleep(0.01)
            try:
                result.result(timeout=5)
            except psycopg.errors.ObjectNotInPrerequisiteState as error:
                assert error.diag.message_primary == "pilot_recovery_scope_changed"
            else:
                raise AssertionError("recovery enabled a scope that expired while waiting on the lock")

        assert owner.execute("SELECT enabled, reviewed_daily_limit FROM marketplace.pilot_pickup_scopes").fetchone() == (False, 3)
        assert owner.execute("SELECT count(*) FROM marketplace.pilot_pickup_recoveries").fetchone() == (0,)
        print("PASS expired locked scope stays disabled at its approved cap and creates no recovery record")

        other_incident = uuid4()
        owner.execute("""
          INSERT INTO marketplace.pilot_pickup_scopes
          (pincode, journey, city_handoff_id, enabled, starts_at, ends_at, reviewed_daily_limit)
          VALUES ('456002', 'CITY', %s, true, clock_timestamp() - interval '1 minute',
                  clock_timestamp() + interval '1 minute', 5)
        """, (handoff,))
        assert worker.execute("SELECT marketplace.pause_pilot_pickup_scope(%s,'456002','CITY','TEST active',false)",
                              (other_incident,)).fetchone() == (other_incident,)
        assert worker.execute("SELECT marketplace.restore_pilot_pickup_scope(%s,%s,%s,%s,true)",
                              (other_incident, sha, sha, evidence)).fetchone() == (other_incident,)
        assert owner.execute("SELECT enabled, reviewed_daily_limit FROM marketplace.pilot_pickup_scopes "
                             "ORDER BY pincode").fetchall() == [(False, 3), (True, 5)]
        assert owner.execute("SELECT incident_id FROM marketplace.pilot_pickup_recoveries").fetchall() == [(other_incident,)]
        print("PASS active reviewed scope restores only its prior cap and writes one recovery record")


if __name__ == "__main__":
    main()
