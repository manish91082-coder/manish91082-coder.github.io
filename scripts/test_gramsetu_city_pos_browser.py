#!/usr/bin/env python3
"""Loopback-only browser to actual disposable POS terminal database regression.
The Node test runner relays only four fixed RPCs over private child-process pipes.
No web route, real credentials, production DB, PostgREST grant or payment is created.
"""
import argparse
import json
import os
import re
import secrets
import subprocess
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread, Timer
from uuid import UUID, uuid4

import psycopg

ROOT = Path(__file__).resolve().parents[1]
ROLES = ("OWNER", "ADMIN", "SELLER_OPERATOR", "INVENTORY_OPERATOR")
DISPOSABLE = r"gramsetu_stock_test_[0-9a-f]{12}"
SESSION_TTL = timedelta(minutes=10)
ALLOCATION = "SELECT marketplace.allocate_city_pos_test_terminal_stock(%s,%s,%s,%s,%s,%s)"
LIST = "SELECT marketplace.list_city_pos_test_terminal_allotments(%s,%s)"
REPLAY = "SELECT marketplace.replay_city_pos_test_terminal_receipt(%s,%s,%s,%s,%s)"
READ_QUEUE = "SELECT marketplace.read_city_pos_test_terminal_queue(%s,%s)"
ENROLL_QUEUE = "SELECT marketplace.enroll_city_pos_test_terminal_queue(%s,%s,%s)"


def fixture(db):
    owner, sku, loc, actor = db.execute("""SELECT lot.organisation_id,lot.product_sku_id,
        lot.inventory_location_id,org.created_by FROM marketplace.inventory_lots lot
        JOIN marketplace.organisations org ON org.id=lot.organisation_id
        JOIN marketplace.product_skus sku ON sku.id=lot.product_sku_id
        WHERE sku.sku_code='TEST-POS-RACE-27' AND lot.lot_code='POS-WINS'""").fetchone()
    listing, = db.execute("SELECT id FROM marketplace.seller_listings WHERE organisation_id=%s AND product_sku_id=%s",
                          (owner, sku)).fetchone()
    other = uuid4()
    db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s)', (other,))
    lot, = db.execute("""INSERT INTO marketplace.inventory_lots(organisation_id,product_sku_id,inventory_location_id,
        lot_code,lot_status,quantity_received,quantity_available) VALUES (%s,%s,%s,%s,'AVAILABLE',1,1) RETURNING id""",
        (owner, sku, loc, "POS-BROWSER-"+uuid4().hex)).fetchone()
    lost_lot, = db.execute("""INSERT INTO marketplace.inventory_lots(organisation_id,product_sku_id,inventory_location_id,
        lot_code,lot_status,quantity_received,quantity_available) VALUES (%s,%s,%s,%s,'AVAILABLE',1,1) RETURNING id""",
        (owner, sku, loc, "POS-BROWSER-LOST-"+uuid4().hex)).fetchone()
    terminal_a, terminal_b, buyer_terminal, terminal_lost, allocation, lost_allocation = (uuid4() for _ in range(6))
    for operator, terminal in ((actor, terminal_a), (actor, terminal_b), (other, buyer_terminal), (actor, terminal_lost)):
        db.execute("INSERT INTO marketplace.city_pos_test_terminals(id,operator_user_id) VALUES (%s,%s)", (terminal, operator))
    assert db.execute(ALLOCATION, (allocation, lot, listing, actor, terminal_a, 1)).fetchone() == (allocation,)
    assert db.execute(ALLOCATION, (lost_allocation, lost_lot, listing, actor, terminal_lost, 1)).fetchone() == (lost_allocation,)
    tokens = {}
    names = {}
    for name, operator, terminal in (("sellerA", actor, terminal_a), ("sellerB", actor, terminal_b),
                                      ("buyer", other, buyer_terminal), ("sellerLost", actor, terminal_lost)):
        token = secrets.token_urlsafe(32)
        tokens[token] = {"actor": operator, "terminal": terminal, "session": uuid4(),
                         "expiry": datetime.now(timezone.utc)+SESSION_TTL}
        names[name] = token
    return names, tokens, allocation, lot, lost_allocation, lost_lot, terminal_lost


def result(status, value):
    return {"status": status, "value": value}


def rpc(db, tokens, request):
    # A trusted test runner injects its random session token. Only the fixture map
    # selects user/terminal; neither IDs, roles nor SQL can be accepted from browser fields.
    if not isinstance(request, dict) or set(request) != {"id", "token", "method", "args"}:
        return result(400, {"code": "bad_request"})
    token = request["token"]
    auth = tokens.get(token) if isinstance(token, str) else None
    if not auth or auth["expiry"] <= datetime.now(timezone.utc):
        return result(401, {"code": "AUTH_REQUIRED"})
    method, args = request["method"], request["args"]
    if not isinstance(args, dict):
        return result(400, {"code": "bad_request"})
    # Every request queries the current terminal/seller role. Savepoint contains expected SQL failures.
    try:
        with db.transaction():
            actor, terminal = auth["actor"], auth["terminal"]
            db.execute("SELECT marketplace.require_city_pos_test_terminal(%s,%s)", (actor, terminal))
            role = db.execute("""SELECT m.member_role FROM marketplace.organisation_members m
                JOIN marketplace.organisations o ON o.id=m.organisation_id
                JOIN marketplace.seller_profiles sp ON sp.organisation_id=o.id
                WHERE m.user_id=%s AND m.membership_status='ACTIVE' AND m.member_role=ANY(%s)
                  AND o.organisation_status IN ('VERIFIED','ACTIVE') AND sp.verification_status='VERIFIED'
                ORDER BY m.member_role LIMIT 1""", (actor, list(ROLES))).fetchone()
            if method == "session" and not args:
                return result(200, {"synthetic": True, "user_id": str(actor), "device_scope": str(terminal),
                    "session_id": str(auth["session"]), "role": role[0] if role else "CUSTOMER",
                    "expires_at": auth["expiry"].isoformat(),
                    **db.execute(READ_QUEUE, (actor, terminal)).fetchone()[0]})
            if not role:
                return result(403, {"code": "42501"})
            if method == "enroll_city_pos_test_terminal" and not args:
                # Enrollment is server selected, an immutable one-shot DB marker.
                marker, = db.execute(ENROLL_QUEUE, (actor, terminal, uuid4())).fetchone()
                return result(200, {"synthetic": True, "user_id": str(actor), "device_scope": str(terminal),
                                    "queue_marker_id": str(marker)})
            if method == "list_my_city_pos_test_allotments" and not args:
                return result(200, db.execute(LIST, (actor, terminal)).fetchone()[0])
            if method == "replay_city_pos_test_receipt" and set(args) == {"p_receipt", "p_allotment", "p_quantity"}:
                qty = args["p_quantity"]
                if type(qty) is not int or not 1 <= qty <= 1000:
                    return result(400, {"code": "22023"})
                try:
                    receipt, allocation = UUID(args["p_receipt"]), UUID(args["p_allotment"])
                except (ValueError, TypeError, AttributeError):
                    return result(400, {"code": "22023"})
                return result(200, db.execute(REPLAY, (receipt, allocation, actor, terminal, qty)).fetchone()[0])
            return result(400, {"code": "unsupported_or_invalid_request"})
    except psycopg.Error as exc:
        # Expected denials should not reveal database diagnostics to browser.
        if exc.sqlstate in ("42501", "28000"):
            return result(403, {"code": exc.sqlstate})
        if exc.sqlstate in ("55000", "22023"):
            return result(409, {"code": exc.sqlstate})
        raise


@contextmanager
def static_site():
    class QuietHandler(SimpleHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def do_GET(self):
            # Test UI only; never serve scripts or arbitrary repository paths.
            if not self.path.startswith("/gramsetu/marketplace/"):
                self.send_error(404)
                return
            # SimpleHTTPRequestHandler translates dotted paths. Explicit resolution confines to marketplace.
            target = Path(self.translate_path(self.path)).resolve()
            if not target.is_relative_to(ROOT / "gramsetu" / "marketplace"):
                self.send_error(404)
                return
            super().do_GET()

    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=str(ROOT)))
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_port}/gramsetu/marketplace/"
    finally:
        server.shutdown()
        server.server_close()
        thread.join()


def exercise(db):
    # Entire browser/database integration is rolled back even on successful tests.
    with db.transaction(force_rollback=True):
        names, tokens, allocation, lot, lost_allocation, lost_lot, terminal_lost = fixture(db)
        before_payments = db.execute("SELECT count(*) FROM marketplace.payments").fetchone()
        calls = []
        with static_site() as frontend:
            env = {**os.environ, "GRAMSETU_POS_BROWSER_FRONTEND": frontend,
                   "GRAMSETU_POS_BROWSER_FIXTURE": json.dumps({"tokens": names, "allocation": str(allocation), "lost_allocation": str(lost_allocation)})}
            command = ["node", str(ROOT/"gramsetu/marketplace/e2e/city-pos-restore.cjs")]
            with subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True,
                                  encoding="utf-8", env=env) as process:
                timeout = Timer(90, process.kill)
                timeout.start()
                try:
                    for line in process.stdout:
                        req = json.loads(line)
                        response = rpc(db, tokens, req)
                        if req["method"] == "replay_city_pos_test_receipt":
                            calls.append((req["args"], response["status"]))
                        process.stdin.write(json.dumps({"id": req["id"], **response})+"\n")
                        process.stdin.flush()
                    assert process.wait() == 0, "Actual database/browser validation failed"
                finally:
                    timeout.cancel()
                    if process.poll() is None:
                        process.kill()
                        process.wait()
        # Both browser writes were accepted by DB, including retry after the first response was dropped.
        successful = [args for args, status in calls if status == 200]
        assert len(successful) == 2 and successful[0] == successful[1], successful
        assert db.execute("""SELECT count(*),sum(quantity),sum(amount)
            FROM marketplace.city_pos_synthetic_receipts WHERE allotment_id=%s""", (allocation,)).fetchone() == (1, 1, Decimal("12.00"))
        assert db.execute("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s", (lot,)).fetchone() == (0,)
        assert db.execute("SELECT count(*),sum(quantity_delta) FROM marketplace.inventory_movements WHERE inventory_lot_id=%s",
                          (lot,)).fetchone() == (1, Decimal(-1))
        # The lost terminal's offline sale is unresolved: no new DB receipt and no stock
        # returned. A one-time terminal marker remains in DB despite browser IDB eviction.
        assert db.execute("SELECT count(*) FROM marketplace.city_pos_synthetic_receipts WHERE allotment_id=%s",
                          (lost_allocation,)).fetchone() == (0,)
        assert db.execute("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s", (lost_lot,)).fetchone() == (0,)
        assert db.execute("SELECT count(*),sum(quantity_delta) FROM marketplace.inventory_movements WHERE inventory_lot_id=%s",
                          (lost_lot,)).fetchone() == (1, Decimal(-1))
        assert db.execute("SELECT count(*) FROM marketplace.city_pos_test_closures WHERE allotment_id=%s",
                          (lost_allocation,)).fetchone() == (0,)
        assert db.execute("SELECT queue_marker_id IS NOT NULL FROM marketplace.city_pos_test_terminals WHERE id=%s",
                          (terminal_lost,)).fetchone() == (True,)
        assert db.execute("SELECT count(*) FROM marketplace.payments").fetchone() == before_payments
        print("PASS: disposable database browser queue, duplicate replay => one receipt, one allocation debit, no payments")
        print("PASS: erased IndexedDB locks terminal and preserves unsold-vs-offline-sold uncertainty; zero stock return")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--socket-dir", required=True, type=Path)
    parser.add_argument("--port", required=True, type=int)
    parser.add_argument("--database-name", required=True)
    args = parser.parse_args()
    socket = args.socket_dir.resolve()
    if not socket.is_relative_to(Path("/tmp")) or not re.fullmatch(DISPOSABLE, args.database_name):
        parser.error("Only disposable Unix-socket PostgreSQL test databases under /tmp are supported.")
    with psycopg.connect(dbname=args.database_name, host=str(socket), hostaddr="", port=args.port, user="gramsetu_test",
                         connect_timeout=5, autocommit=True) as db:
        assert db.execute("SELECT current_database()").fetchone() == (args.database_name,)
        assert db.execute("SHOW listen_addresses").fetchone() == ("",)
        exercise(db)


if __name__ == "__main__":
    main()
