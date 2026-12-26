#!/usr/bin/env python3
"""Compare a synthetic Marketplace database with a restore on a separate local cluster."""

import argparse
import json
import re
from contextlib import closing
from pathlib import Path
from time import monotonic_ns
from uuid import uuid4

import psycopg
from psycopg import sql


TABLES = """
    SELECT schema.nspname, relation.relname
      FROM pg_class relation JOIN pg_namespace schema ON schema.oid = relation.relnamespace
     WHERE schema.nspname IN ('marketplace','neon_auth') AND relation.relkind = 'r'
     ORDER BY 1, 2
"""

# pg_restore can use implicit default ACLs in place of equivalent explicit grants.
SECURITY_METADATA = (
    """SELECT schema.nspname, pg_get_userbyid(schema.nspowner),
              ARRAY(SELECT acl::text FROM unnest(COALESCE(schema.nspacl, acldefault('n', schema.nspowner))) acl
                    ORDER BY acl::text)
         FROM pg_namespace schema WHERE schema.nspname IN ('marketplace','auth','neon_auth') ORDER BY 1""",
    """SELECT schema.nspname, relation.relname, relation.relrowsecurity, relation.relforcerowsecurity,
              pg_get_userbyid(relation.relowner),
              CASE WHEN relation.relkind = 'v' THEN pg_get_viewdef(relation.oid) END,
              ARRAY(SELECT option FROM unnest(relation.reloptions) option ORDER BY option),
              ARRAY(SELECT acl::text FROM unnest(COALESCE(relation.relacl, acldefault('r', relation.relowner))) acl ORDER BY acl::text)
         FROM pg_class relation JOIN pg_namespace schema ON schema.oid = relation.relnamespace
        WHERE schema.nspname IN ('marketplace','neon_auth') AND relation.relkind IN ('r','v')
        ORDER BY 1, 2""",
    """SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
         FROM pg_policies WHERE schemaname = 'marketplace' ORDER BY 1, 2, 3""",
    """SELECT schema.nspname, proc.proname, pg_get_function_identity_arguments(proc.oid),
              proc.prosecdef, proc.proconfig, pg_get_userbyid(proc.proowner),
              ARRAY(SELECT acl::text FROM unnest(COALESCE(proc.proacl, acldefault('f', proc.proowner))) acl ORDER BY acl::text)
         FROM pg_proc proc JOIN pg_namespace schema ON schema.oid = proc.pronamespace
        WHERE schema.nspname IN ('marketplace','auth') ORDER BY 1, 2, 3""",
    """SELECT rolname, rolsuper, rolcreaterole, rolcreatedb, rolcanlogin, rolbypassrls
         FROM pg_roles WHERE rolname IN ('anonymous','authenticated','gramsetu_test') ORDER BY 1""",
)


def compare_data(source, target):
    tables = source.execute(TABLES).fetchall()
    assert tables and target.execute(TABLES).fetchall() == tables, "Table inventory differs after restore"
    row_count = 0
    for schema, table in tables:
        query = sql.SQL("SELECT to_jsonb(row)::text FROM {} AS row ORDER BY 1").format(sql.Identifier(schema, table))
        expected = source.execute(query).fetchall()
        assert target.execute(query).fetchall() == expected, f"Table data differs after restore: {schema}.{table}"
        row_count += len(expected)
    for category, query in zip(("schema grants", "relations", "RLS policies", "functions", "roles"), SECURITY_METADATA, strict=True):
        before = source.execute(query).fetchall()
        after = target.execute(query).fetchall()
        if before != after:
            before_records = {repr(row) for row in before}
            after_records = {repr(row) for row in after}
            missing = next(iter(before_records - after_records), None)
            added = next(iter(after_records - before_records), None)
            raise AssertionError(f"Security metadata differs after restore ({category}): source={missing}; restored={added}")
    return len(tables), row_count


def check_restored_permissions(target):
    ticket, agent, customer, subject = target.execute("""
        SELECT ticket.id, ticket.assigned_to, ticket.created_by, ticket.subject
          FROM marketplace.support_tickets ticket
          JOIN marketplace.platform_roles role ON role.user_id = ticket.assigned_to
         WHERE role.platform_role = 'SUPPORT' AND role.revoked_at IS NULL AND ticket.ticket_status = 'ASSIGNED'
         ORDER BY ticket.id LIMIT 1
    """).fetchone()
    query = "SELECT subject FROM marketplace.support_tickets WHERE id=%s"
    with target.transaction():
        target.execute("SET LOCAL ROLE authenticated")
        target.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (str(agent),))
        assert target.execute(query, (ticket,)).fetchone() == (subject,)
        assert target.execute("SELECT ticket_id FROM marketplace.support_triage_queue(100) WHERE ticket_id=%s",
                              (ticket,)).fetchone() == (ticket,)
        assert target.execute("""SELECT has_table_privilege(current_user,'marketplace.support_tickets','UPDATE'),
            has_table_privilege(current_user,'marketplace.support_ticket_triage_events','SELECT')""").fetchone() == (False, False)
        target.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (str(customer),))
        assert target.execute(query, (ticket,)).fetchone() == (subject,)
        target.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", ("00000000-0000-4000-8000-000000000000",))
        assert target.execute(query, (ticket,)).fetchone() is None
    with target.transaction():
        target.execute("SET LOCAL ROLE anonymous")
        assert target.execute("""SELECT has_table_privilege(current_user,'marketplace.support_tickets','SELECT'),
            has_function_privilege(current_user,'marketplace.support_triage_queue(integer)','EXECUTE')
            """).fetchone() == (False, False)

    # Check an enforced invariant, with the failed statement rolled back.
    try:
        with target.transaction():
            target.execute("DELETE FROM marketplace.support_ticket_triage_events")
    except psycopg.Error as error:
        assert error.sqlstate == "55000" and error.diag.message_primary == "support_ticket_triage_events_is_append_only"
    else:
        raise AssertionError("Restored triage events could be deleted")


def rehearse_support_handoff(target):
    supervisor, = target.execute("""
        SELECT user_id FROM marketplace.platform_roles
         WHERE platform_role = 'OPERATIONS_ADMIN' AND revoked_at IS NULL ORDER BY user_id LIMIT 1
    """).fetchone()
    queue = """
        SELECT simulation_event_id, support_ticket_id
          FROM marketplace.support_notification_simulation_review_queue(100)
         WHERE reason = 'OUTCOME_UNKNOWN'
    """
    outbox = "SELECT to_jsonb(event)::text FROM marketplace.outbox_events event ORDER BY 1"
    outbox_before = target.execute(outbox).fetchall()
    with target.transaction():
        target.execute("SET LOCAL ROLE authenticated")
        target.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (str(supervisor),))
        alerts = target.execute(queue).fetchall()
        assert len(alerts) == 1, "Operations should detect the restored ambiguous delivery incident"
        alert, ticket = alerts[0]
        handoff = target.execute("""
            SELECT assigned_to, ticket_status, revision
              FROM marketplace.support_triage_queue(100) WHERE ticket_id=%s
        """, (ticket,)).fetchone()
        assert handoff is not None, "Operations should see assignment metadata in the triage queue"
        agent, status, revision = handoff
        assert agent and status == "WAITING_CUSTOMER"
        assert target.execute("SELECT id FROM marketplace.support_tickets WHERE id=%s",
                              (ticket,)).fetchone() is None, "Operations should have queue metadata only"

        target.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (str(agent),))
        assert (alert, ticket) in target.execute(queue).fetchall()
        resume = uuid4()
        action = """
            SELECT event_id, next_status FROM marketplace.record_support_triage_action(%s,%s,%s,'RESUME',NULL,NULL)
        """
        request = (resume, ticket, revision)
        outcome = target.execute(action, request).fetchone()
        assert outcome == (resume, "IN_PROGRESS")
        assert target.execute(action, request).fetchone() == outcome
        assert target.execute("""
            SELECT assigned_to, ticket_status, triage_revision
              FROM marketplace.support_tickets WHERE id=%s
        """, (ticket,)).fetchone() == (agent, "IN_PROGRESS", revision + 1)
        assert (alert, ticket) in target.execute(queue).fetchall(), "Preserve evidence for manual investigation"

    assert target.execute(outbox).fetchall() == outbox_before
    print("PASS: restored Operations alert, assigned Support handoff, idempotent resume and unchanged outbox")


PICKUP_OPERATION_COUNTS = (
    "submitted_orders", "ready_for_pickup", "dispatched_orders", "orders_with_held_returns",
    "orders_with_recalled_returns", "orders_with_expired_holds", "expired_orders_awaiting_payment_review",
    "expired_unpaid_orders_for_release_review", "pending_captures", "missing_statements",
    "statement_exceptions", "matched_statements", "open_finance_reviews", "verified_current_matches",
)


def summarize_pickup_directions(rows):
    summary = []
    for row in rows:
        counts = {key: row[key] for key in PICKUP_OPERATION_COUNTS}
        assert all(type(value) is int and value >= 0 for value in counts.values()), "Invalid recovery aggregate"
        categorized = counts["expired_orders_awaiting_payment_review"] + counts["expired_unpaid_orders_for_release_review"]
        assert categorized <= counts["orders_with_expired_holds"], "Invalid expiration categories"
        summary.append({"direction": row["direction"], **counts})
    return summary


def read_sandbox_pickup_contract(connection, platform_role, query):
    subject, = connection.execute("""
        SELECT user_id FROM marketplace.platform_roles
         WHERE platform_role=%s AND revoked_at IS NULL ORDER BY user_id LIMIT 1
    """, (platform_role,)).fetchone()
    with connection.transaction():
        connection.execute("SET LOCAL ROLE authenticated")
        connection.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (str(subject),))
        result, = connection.execute(query).fetchone()
        return result


def pickup_finance_evidence(connection, rows):
    # Bind each Finance row to the actual synthetic checkout and its returned item.
    # These two fixtures refund just the returned units, excluding tax and pickup fees.
    orders = connection.execute("""
        WITH submitted AS (
            SELECT 'CITY_FRANCHISE' AS direction, order_id,
                   'GS-FRANCHISE-QA-' || customer_profile_id || '-' || request_id AS fixture_number
              FROM marketplace.franchise_sandbox_pickup_submissions
            UNION ALL
            SELECT 'GAON_SAATHI', order_id, 'GS-SANDBOX-' || order_draft_id
              FROM marketplace.gaon_saathi_sandbox_order_submissions
        )
        SELECT submitted.direction, o.id::text, o.grand_total * 100, line.unit_price_snapshot * receipt.quantity * 100
          FROM submitted
          JOIN marketplace.orders o ON o.id=submitted.order_id AND o.order_number=submitted.fixture_number
          JOIN marketplace.order_lines line ON line.order_id=o.id
          JOIN marketplace.stock_reservations stock ON stock.order_line_id=line.id
          JOIN marketplace.assisted_pickup_handovers handover ON handover.stock_reservation_id=stock.id
          JOIN marketplace.return_receipts receipt ON receipt.order_line_id=line.id
          JOIN marketplace.inventory_lots lot ON lot.id=receipt.quarantine_lot_id
          JOIN marketplace.payments payment ON payment.order_id=o.id
         WHERE payment.payment_provider='GRAMSETU_SANDBOX' AND payment.currency='INR' AND o.currency='INR'
           AND stock.consumed_at IS NOT NULL AND stock.released_at IS NULL
           AND lot.lot_status='QUARANTINE' AND lot.quantity_available=0
         ORDER BY submitted.direction
    """).fetchall()
    assert [item[0] for item in orders] == ["CITY_FRANCHISE", "GAON_SAATHI"], "Missing or duplicate synthetic return"
    assert orders[0][1] != orders[1][1], "Pickup journeys must use distinct orders"
    evidence = []
    for (direction, order_id, total, refund), row in zip(orders, sorted(rows, key=lambda r: r["direction"]), strict=True):
        assert (row["direction"], row["order_id"]) == (direction, order_id), "Finance order does not match pickup"
        assert row["reconciliation_status"] == "MATCHED" and row["currency"] == row["statement_currency"] == "INR"
        amounts = {key: row[key] for key in ("captured_minor", "refunded_minor", "ledger_net_minor", "statement_net_minor")}
        assert all(type(value) is int for value in amounts.values()), "Expected integer paise"
        assert (amounts["captured_minor"], amounts["refunded_minor"]) == (total, refund) and 0 < refund <= total
        assert total - refund == amounts["ledger_net_minor"] == amounts["statement_net_minor"], "Pickup amount mismatch"
        evidence.append({"direction": direction, "order_id": order_id, "currency": "INR",
                         "reconciliation_status": "MATCHED", **amounts})
    return evidence


def compare_pickup_recovery_contract(source, target):
    operations_query = "SELECT marketplace.read_sandbox_pickup_operations_health()"
    finance_query = "SELECT marketplace.list_sandbox_pickup_finance_review(NULL,20)"
    source_operations = read_sandbox_pickup_contract(source, "OPERATIONS_ADMIN", operations_query)
    restored_operations = read_sandbox_pickup_contract(target, "OPERATIONS_ADMIN", operations_query)
    directions = source_operations["directions"]
    assert directions == restored_operations["directions"], "Pickup Operations aggregates changed after restore"
    assert {row["direction"] for row in directions} == {"CITY_FRANCHISE", "GAON_SAATHI"}
    assert all(row["dispatched_orders"] == row["orders_with_held_returns"] == row["matched_statements"] == 1
               for row in directions), "Fixture is missing pickup, return or matched finance evidence"

    original_finance = read_sandbox_pickup_contract(source, "FINANCE", finance_query)
    restored_finance = read_sandbox_pickup_contract(target, "FINANCE", finance_query)
    assert original_finance == restored_finance, "Pickup Finance result changed after restore"
    original_orders = pickup_finance_evidence(source, original_finance)
    restored_orders = pickup_finance_evidence(target, restored_finance)
    assert original_orders == restored_orders, "Pickup return or payment evidence changed after restore"

    for role, query in (("OPERATIONS_ADMIN", finance_query), ("FINANCE", operations_query)):
        try:
            read_sandbox_pickup_contract(target, role, query)
        except psycopg.Error as error:
            assert error.sqlstate == "42501", role
        else:
            raise AssertionError(f"Cross-role pickup contract became accessible after restore: {role}")

    print("PASS: source and restored pickup routes match for delivery, return, Finance and separate role boundaries")
    return {
        "source_observed_at": source_operations["observed_at"],
        "restored_observed_at": restored_operations["observed_at"],
        "directions": summarize_pickup_directions(directions),
        "finance_statuses": restored_orders,
        "operations_finance_role_separation": "PASS",
    }


def write_pickup_recovery_evidence(path, commit_sha, row_count, table_count, pickup, backup_ms, restore_ms, verification_ms):
    evidence = {
        "schema_version": 1,
        "mode": "DISPOSABLE_SYNTHETIC_QA",
        "tested_commit": commit_sha,
        "storage_parity": {"rows": row_count, "tables": table_count, "security_metadata": "PASS"},
        "backup_ms": backup_ms,
        "restore_ms": restore_ms,
        "verification_ms": verification_ms,
        "restored_support_handoff": "PASS",
        "pickup_contract": pickup,
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-socket", type=Path, required=True)
    parser.add_argument("--target-socket", type=Path, required=True)
    parser.add_argument("--database-name", required=True)
    parser.add_argument("--evidence-path", type=Path)
    parser.add_argument("--commit-sha")
    parser.add_argument("--backup-ms", type=int)
    parser.add_argument("--restore-ms", type=int)
    args = parser.parse_args()
    if args.evidence_path and (
        not re.fullmatch(r"[0-9a-f]{40}", args.commit_sha or "") or
        any(value is None or value < 0 for value in (args.backup_ms, args.restore_ms))
    ):
        parser.error("Synthetic evidence requires an exact commit and non-negative timings")

    sockets = (args.source_socket.resolve(), args.target_socket.resolve())
    if sockets[0] == sockets[1] or any(not item.is_relative_to("/tmp") for item in sockets):
        parser.error("Use separate disposable PostgreSQL Unix sockets under /tmp")
    if not re.fullmatch(r"gramsetu_stock_test_[0-9a-f]{12}", args.database_name):
        parser.error("Use a synthetic Marketplace test database name")

    def connect(socket):
        return psycopg.connect(
            host=str(socket), hostaddr="", port=5432, user="gramsetu_test", dbname=args.database_name,
            connect_timeout=5, autocommit=True
        )

    start = monotonic_ns()
    with closing(connect(sockets[0])) as source, closing(connect(sockets[1])) as target:
        table_count, row_count = compare_data(source, target)
        check_restored_permissions(target)
        pickup = compare_pickup_recovery_contract(source, target)
        rehearse_support_handoff(target)
    if args.evidence_path:
        write_pickup_recovery_evidence(
            args.evidence_path, args.commit_sha, row_count, table_count, pickup,
            args.backup_ms, args.restore_ms, (monotonic_ns() - start) // 1_000_000,
        )
    print(f"PASS: restored {row_count} synthetic rows across {table_count} tables; role, RLS, grants and append-only checks passed")


if __name__ == "__main__":
    main()
