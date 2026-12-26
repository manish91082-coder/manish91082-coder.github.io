"""Run reviewed City buy-again browser reads against disposable PostgreSQL."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import os
import re
import subprocess
import threading

import psycopg


def exercise_city_buy_again_browser(db, fixture):
    if not re.fullmatch(r"gramsetu_stock_test_[0-9a-f]{12}", db.info.dbname):
        raise RuntimeError("Buy-again browser fixture requires a disposable database")
    if db.execute("SELECT inet_server_addr()").fetchone() != (None,):
        raise RuntimeError("Buy-again browser fixture requires a local database socket")
    root = Path(__file__).resolve().parents[1]
    lock = threading.Lock()
    current = {"p_order": fixture["order"], "p_scope": fixture["scope"], "p_slot": fixture["slot"]}
    actors = {fixture["buyer"], fixture["other"]}
    reads = {
        "list_my_city_commercial_orders": (
            ("p_limit",), "SELECT marketplace.list_my_city_commercial_orders(%s)",
        ),
        "read_my_city_test_buy_again_offer": (
            ("p_order",), "SELECT marketplace.read_my_city_test_buy_again_offer(%s)",
        ),
        "list_my_city_commercial_pickup_slots": (
            ("p_scope",), "SELECT marketplace.list_my_city_commercial_pickup_slots(%s)",
        ),
        "read_my_city_commercial_pickup_quote": (
            ("p_scope", "p_slot", "p_quantity"), "SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,%s)",
        ),
    }

    class Bridge(BaseHTTPRequestHandler):
        def log_message(self, format, *args):
            pass

        def reply(self, status, value):
            body = json.dumps(value).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def do_POST(self):
            actor = self.headers.get("X-Fixture-Actor")
            route = reads.get(self.path.removeprefix("/"))
            try:
                size = int(self.headers.get("Content-Length", "0"))
                if actor not in actors or not route or not 0 < size <= 2048:
                    return self.reply(400, {"error": "INVALID_SCOPE"})
                args = json.loads(self.rfile.read(size))
                keys, query = route
                if not isinstance(args, dict) or set(args) != set(keys):
                    return self.reply(400, {"error": "INVALID_SCOPE"})
                if any(args[key] != value for key,value in current.items() if key in args):
                    return self.reply(400, {"error": "INVALID_SCOPE"})
                with lock, db.transaction():
                    db.execute("SET LOCAL ROLE authenticated")
                    db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (actor,))
                    result = db.execute(query, tuple(args[key] for key in keys)).fetchone()[0]
                    db.execute("RESET ROLE")
                return self.reply(200, {"value": result})
            except psycopg.Error as error:
                return self.reply(403 if error.sqlstate == "42501" else 409, {"error": "DATABASE_DENIED"})
            except (ValueError, TypeError):
                return self.reply(400, {"error": "INVALID_SCOPE"})

    with ThreadingHTTPServer(("127.0.0.1", 0), Bridge) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            env = dict(os.environ,
                       GRAMSETU_BUY_AGAIN_NATIVE_GATE=f"http://127.0.0.1:{server.server_port}/",
                       GRAMSETU_BUY_AGAIN_NATIVE_FIXTURE=json.dumps(fixture))
            subprocess.run(["node", str(root / "gramsetu/marketplace/e2e/rich-city-buy-again-restore.cjs")],
                           env=env, check=True, timeout=90)
        finally:
            server.shutdown()
            thread.join()
