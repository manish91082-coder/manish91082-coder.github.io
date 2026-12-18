#!/usr/bin/env python3
"""Compare a synthetic Marketplace database with a restore on a separate local cluster."""

import argparse
import re
from contextlib import closing
from pathlib import Path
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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-socket", type=Path, required=True)
    parser.add_argument("--target-socket", type=Path, required=True)
    parser.add_argument("--database-name", required=True)
    args = parser.parse_args()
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

    with closing(connect(sockets[0])) as source, closing(connect(sockets[1])) as target:
        table_count, row_count = compare_data(source, target)
        check_restored_permissions(target)
        rehearse_support_handoff(target)
    print(f"PASS: restored {row_count} synthetic rows across {table_count} tables; role, RLS, grants and append-only checks passed")


if __name__ == "__main__":
    main()
