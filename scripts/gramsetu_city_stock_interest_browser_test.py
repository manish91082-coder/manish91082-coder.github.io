"""Disposable native DB behind the rich TEST browser's two stock-interest calls."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import os
import re
import subprocess
import threading

import psycopg


def exercise_city_stock_interest_browser(db, fixture):
    if not re.fullmatch(r"gramsetu_stock_test_[0-9a-f]{12}", db.info.dbname):
        raise RuntimeError("Stock-interest browser fixture requires a disposable database")
    if db.execute("SELECT inet_server_addr()").fetchone() != (None,):
        raise RuntimeError("Stock-interest browser fixture requires a local database socket")

    root = Path(__file__).resolve().parents[1]
    lock = threading.Lock()
    methods = {
        "list_my_city_test_commercial_stock_interest": (
            ("p_pin", "p_after", "p_limit"),
            "SELECT marketplace.list_my_city_test_commercial_stock_interest(%s,%s,%s)",
        ),
        "review_my_city_test_commercial_stock_interest": (
            ("p_scope", "p_follow", "p_notice_version", "p_expected_actor", "p_expected_revision"),
            "SELECT marketplace.review_my_city_test_commercial_stock_interest(%s,%s,%s,%s,%s)",
        ),
    }
    actors = {fixture["buyer"], fixture["other"]}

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
            method = self.path.removeprefix("/")
            try:
                size = int(self.headers.get("Content-Length", "0"))
                if actor not in actors or not 0 < size <= 2048:
                    return self.reply(400, {"error": "INVALID_SCOPE"})
                params = json.loads(self.rfile.read(size))
                if not isinstance(params, dict):
                    return self.reply(400, {"error": "INVALID_SCOPE"})
                if method == "fixture-close-offer" and actor == fixture["buyer"] and params == {}:
                    with lock:
                        db.execute("UPDATE marketplace.city_commercial_offer_scopes SET sales_enabled=false WHERE id=%s",
                                   (fixture["scope"],))
                    return self.reply(200, {"value": True})
                if method == "fixture-stock-available" and actor == fixture["buyer"] and params == {}:
                    with lock:
                        db.execute("UPDATE marketplace.inventory_lots SET quantity_available=1 WHERE id=%s",
                                   (fixture["lot"],))
                    return self.reply(200, {"value": True})
                if method == "fixture-stock-empty" and actor == fixture["buyer"] and params == {}:
                    with lock:
                        db.execute("UPDATE marketplace.inventory_lots SET quantity_available=0 WHERE id=%s",
                                   (fixture["lot"],))
                    return self.reply(200, {"value": True})
                route = methods.get(method)
                if not route:
                    return self.reply(400, {"error": "INVALID_SCOPE"})
                names, query = route
                if set(params) != set(names) or ("p_scope" in params and params["p_scope"] != fixture["scope"]):
                    return self.reply(400, {"error": "INVALID_SCOPE"})
                with lock, db.transaction():
                    db.execute("SET LOCAL ROLE authenticated")
                    db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (actor,))
                    value = db.execute(query, tuple(params[key] for key in names)).fetchone()[0]
                    db.execute("RESET ROLE")
                return self.reply(200, {"value": value})
            except psycopg.Error as error:
                return self.reply(403 if error.sqlstate == "42501" else 409, {"error": "DATABASE_DENIED"})
            except (ValueError, TypeError):
                return self.reply(400, {"error": "INVALID_SCOPE"})

    with ThreadingHTTPServer(("127.0.0.1", 0), Bridge) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            env = dict(os.environ,
                       GRAMSETU_STOCK_INTEREST_NATIVE_GATE=f"http://127.0.0.1:{server.server_port}/",
                       GRAMSETU_STOCK_INTEREST_NATIVE_FIXTURE=json.dumps(fixture))
            subprocess.run(["node", str(root / "gramsetu/marketplace/e2e/rich-city-stock-interest-restore.cjs")],
                           env=env, check=True, timeout=90)
        finally:
            server.shutdown()
            thread.join()
