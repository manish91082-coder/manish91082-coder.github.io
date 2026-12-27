"""Exercise the reviewed cash panel against a rollback-only PostgreSQL fixture."""
from hashlib import sha256
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import secrets
from pathlib import Path
import subprocess
import threading
from uuid import UUID, uuid4

import psycopg

from gramsetu_city_commercial_actual_browser_test import require_disposable_fixture


ROOT = Path(__file__).resolve().parents[1]
LIST = "list_my_city_commercial_center_cash_work"
APPLY = "apply_my_city_commercial_center_cash_packet"
CHOOSE = "choose_my_city_commercial_center_cash"
RECEIPT = "read_my_city_commercial_center_cash_liability_receipt"


def cash_rpc(db, actor, name, args):
    sql = {
        LIST: "SELECT marketplace.list_my_city_commercial_center_cash_work(%s,%s)",
        APPLY: "SELECT marketplace.apply_my_city_commercial_center_cash_packet(%s,%s,%s)",
        CHOOSE: "SELECT marketplace.choose_my_city_commercial_center_cash(%s,%s,%s,%s)",
        RECEIPT: "SELECT marketplace.read_my_city_commercial_center_cash_liability_receipt(%s)",
    }
    with db.transaction():
        previous = db.execute("SELECT current_setting('request.jwt.claim.sub',true)").fetchone()[0]
        db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (str(actor),))
        db.execute("SET LOCAL ROLE authenticated")
        result = db.execute(sql[name], args).fetchone()[0]
        db.execute("RESET ROLE")
        db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (previous or "",))
        return result


def run_browser(db, order, receiver, other, packet, width, *, matched=None):
    """Only the response transport is stale. PostgreSQL always runs current state."""
    market = ROOT / "gramsetu/marketplace"
    module = (market / "city-commercial-center-cash-reviewed.js").read_bytes()
    page = b'<!doctype html><html lang="hi"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><main></main></html>'
    mutex = threading.Lock()
    list_reads = []
    write_requests = []
    receipt_reads = []
    actors = {str(receiver),str(other)}
    if matched:
        actors.update((str(matched["buyer"]),str(matched["finance"])))

    class Server(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def reply(self, code, data, mime="application/json"):
            body = json.dumps(data, default=str).encode() if mime == "application/json" else data
            self.send_response(code)
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def local(self):
            return self.headers.get("Host") == f"127.0.0.1:{self.server.server_port}" and not self.headers.get("Cookie")

        def do_GET(self):
            if self.local() and self.path == "/":
                return self.reply(200, page, "text/html; charset=utf-8")
            if self.local() and self.path == "/city-commercial-center-cash-reviewed.js":
                return self.reply(200, module, "text/javascript; charset=utf-8")
            return self.reply(404, {})

        def do_POST(self):
            try:
                actor = self.headers.get("X-Test-Actor")
                origin = f"http://127.0.0.1:{self.server.server_port}"
                if not self.local() or self.headers.get("Origin") != origin or actor not in actors:
                    return self.reply(403, {})
                if self.headers.get("Content-Type") != "application/json":
                    return self.reply(400, {})
                length = int(self.headers.get("Content-Length", "0"))
                if not 0 < length <= 1024:
                    return self.reply(400, {})
                self.connection.settimeout(3)
                args = json.loads(self.rfile.read(length))
                if not isinstance(args, dict):
                    return self.reply(400, {})
                with mutex:
                    if matched:
                        assigned_role = "FINANCE" if actor==str(matched["finance"]) else "BUYER"
                        if self.path=="/rpc/"+LIST and args=={"p_role":assigned_role,"p_limit":20}:
                            return self.reply(200,cash_rpc(db,actor,LIST,(assigned_role,20)))
                        if (self.path=="/rpc/"+RECEIPT and assigned_role=="BUYER"
                            and args=={"p_order":str(order)}):
                            receipt_reads.append(actor)
                            return self.reply(200,cash_rpc(db,actor,RECEIPT,(order,)))
                        return self.reply(403,{})
                    if self.path == "/rpc/" + LIST and args == {"p_role": "COUNTED", "p_limit": 20}:
                        live = cash_rpc(db, actor, LIST, ("COUNTED", 20))
                        if actor == str(other):
                            assert live["rows"] == []
                            return self.reply(200, live)
                        assert [row["order_id"] for row in live["rows"]] == [str(order)]
                        list_reads.append(live)
                        if not write_requests:
                            assert live["rows"][0]["packet_id"] == str(packet)
                        else:
                            assert live["rows"][0]["state"] == "PENDING_REVIEW"
                            assert "packet_id" not in live["rows"][0]
                        # Replay the byte-identical pre-write envelope around a current read.
                        replay = len(list_reads) in (2, 4) and bool(write_requests)
                        return self.reply(200, list_reads[0] if replay else live)
                    if (
                        self.path == "/rpc/" + APPLY and actor == str(receiver)
                        and set(args) == {"p_packet", "p_request", "p_confirmed"}
                        and args["p_packet"] == str(packet) and args["p_confirmed"] is True
                        and isinstance(args["p_request"], str) and len(args["p_request"]) == 36
                    ):
                        request = UUID(args["p_request"])
                        write_requests.append(request)
                        return self.reply(200, cash_rpc(db, actor, APPLY, (packet, request, True)))
                self.reply(400, {})
            except psycopg.Error as error:
                self.reply(409, {"code": error.sqlstate})
            except (TypeError, ValueError, TimeoutError):
                self.reply(400, {})
            except (BrokenPipeError, ConnectionResetError):
                return

    server = ThreadingHTTPServer(("127.0.0.1", 0), Server)
    thread = threading.Thread(target=server.serve_forever)
    thread.start()
    try:
        env = {k: os.environ[k] for k in ("PATH","TMPDIR","NODE_PATH","GRAMSETU_TEST_CHROMIUM_EXECUTABLE") if k in os.environ}
        env["GS_E08_STALE_FIXTURE"] = json.dumps({
            "origin": f"http://127.0.0.1:{server.server_port}",
            "receiver": str(receiver), "other": str(other), "width": width,
            "matched": matched,
        },default=str)
        subprocess.run(
            ["node", str(market / "e2e/city-center-cash-native-stale-queue.cjs")],
            env=env, cwd=ROOT, check=True, timeout=35,
        )
    finally:
        server.shutdown()
        thread.join()
        server.server_close()
    if matched:
        assert receipt_reads==[str(matched["buyer"])]*(2 if matched["receipt"] else 1)
        assert not write_requests
        return None
    assert len(write_requests) == 1 and len(list_reads) == 4
    return write_requests[0]


def exercise_cash_stale_queue(db, *, buyer, other, seller, counter, collector_member, partner, scope, approval, ops, slot, matched_seller_member=None):
    require_disposable_fixture(db)
    from psycopg.types.json import Jsonb

    def val(query, *args):
        return db.execute(query, args).fetchone()[0]

    def as_actor(actor, query, *args):
        with db.transaction():
            db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (str(actor),))
            db.execute("SET LOCAL ROLE authenticated")
            result = val(query,*args)
            db.execute("RESET ROLE")
            db.execute("SELECT set_config('request.jwt.claim.sub','',true)")
            return result

    def digest(label):
        return sha256(("SYNTHETIC CASH STALE QUEUE "+label).encode()).hexdigest()

    def make_packet(order, stage, actor, amount):
        return val("""INSERT INTO marketplace.city_commercial_center_cash_review_packets
        (order_id,stage,expected_actor,observed_minor,evidence_sha256,private_evidence_reference,
         independent_reviewer_id,reviewed_at,expires_at)
        VALUES(%s,%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '10 minutes') RETURNING id""",
        order,stage,actor,amount,digest(stage),uuid4(),ops)

    for width in (390,1440):
        with db.transaction(force_rollback=True):
            receiver,finance=uuid4(),uuid4()
            db.execute('INSERT INTO neon_auth."user"(id) VALUES(%s),(%s)',(receiver,finance))
            db.execute("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'FINANCE')",(finance,))
            receiver_member=val("""INSERT INTO marketplace.organisation_members
            (organisation_id,user_id,member_role,membership_status)
            VALUES(%s,%s,'PARTNER_OPERATOR','ACTIVE') RETURNING id""",partner,receiver)
            quote=as_actor(buyer,"SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)",scope,slot)
            assert quote["total_minor"] == 3000
            pickup_token=secrets.token_hex(32)
            order=as_actor(buyer,"SELECT marketplace.submit_my_city_commercial_pickup(%s,%s,%s,1,%s,%s,true)",
                           uuid4(),scope,slot,Jsonb(quote),sha256(pickup_token.encode()).hexdigest())
            assert as_actor(seller,"SELECT marketplace.accept_city_commercial_pickup_order(%s,%s,true)",order,uuid4())==order
            authorization=val("""INSERT INTO marketplace.city_commercial_center_cash_authorizations
            (offer_scope_id,pickup_approval_id,collector_member_id,receiver_member_id,finance_reviewer_id,ops_approver_id,
             cash_policy_sha256,max_amount_minor,approved_at,valid_until,enabled)
            VALUES(%s,%s,%s,%s,%s,%s,%s,10000,clock_timestamp(),clock_timestamp()+interval '1 hour',true) RETURNING id""",
            scope,approval,collector_member,receiver_member,finance,ops,digest('cash terms'))
            from gramsetu_city_commercial_center_cash_release_test import prepare_city_commercial_cash_release_contract
            prepared=prepare_city_commercial_cash_release_contract(db,dict(order=order,scope=scope,approval=approval,
                                                                  counter_member=collector_member,finance=finance,ops=ops),receiver_member)
            cash_rpc(db,buyer,CHOOSE,(order,authorization,uuid4(),True))
            collected=make_packet(order,'COLLECTED',counter,3000)
            assert cash_rpc(db,counter,APPLY,(collected,uuid4(),True))["stage"]=="COLLECTED"
            if matched_seller_member:
                counted=make_packet(order,'COUNTED',receiver,3000)
                assert cash_rpc(db,receiver,APPLY,(counted,uuid4(),True))["stage"]=="COUNTED"
                matched=make_packet(order,'FINANCE',finance,3000)
                assert cash_rpc(db,finance,APPLY,(matched,uuid4(),True))["stage"]=="FINANCE_MATCHED"
                assert val("SELECT marketplace.commercial_payment_ready_for_fulfilment(%s)",order) is True
                view={"buyer":buyer,"finance":finance,"receipt":None}
                run_browser(db,order,receiver,other,counted,width,matched=view)
                for member,operation in ((matched_seller_member,'PACK'),(collector_member,'HANDOVER')):
                    db.execute("""INSERT INTO marketplace.city_commercial_pickup_staff_authorizations
                    (pickup_approval_id,organisation_member_id,operation,approval_evidence_sha256,valid_until)
                    VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 hour')""",(approval,member,operation,digest(operation)))
                as_actor(seller,"SELECT marketplace.pack_city_commercial_pickup(%s,%s,%s,true)",order,uuid4(),digest('pack'))
                as_actor(counter,"SELECT marketplace.handover_city_commercial_pickup(%s,%s,%s,true)",order,uuid4(),pickup_token)
                assert val("SELECT order_status FROM marketplace.orders WHERE id=%s",order)=="DELIVERED"
                db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(finance),))
                receipt=val("SELECT marketplace.issue_city_commercial_center_cash_liability_receipt(%s,%s,%s,%s,true)",
                            order,prepared["policy"],uuid4(),digest('receipt review'))
                val("SELECT marketplace.record_city_commercial_center_cash_deposit_review(%s,%s,%s,%s,%s,%s,%s,%s)",
                    receipt,uuid4(),3000,prepared["bank"],digest('statement line'),digest('bank proof'),uuid4(),finance)
                db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(ops),))
                deposit=val("SELECT marketplace.confirm_city_commercial_center_cash_deposit(%s,%s,%s,true)",
                            receipt,uuid4(),digest('independent deposit review'))
                db.execute("SELECT set_config('request.jwt.claim.sub','',true)")
                assert deposit["result"]=="TEST_DEPOSIT_MATCHED_NOT_PAID_OUT" and deposit["payout_created"] is False
                assert cash_rpc(db,other,RECEIPT,(order,)) is None
                assert cash_rpc(db,finance,RECEIPT,(order,)) is None
                view["receipt"]=cash_rpc(db,buyer,RECEIPT,(order,))["receipt_number"]
                run_browser(db,order,receiver,other,counted,width,matched=view)
                assert val("SELECT count(*) FROM marketplace.city_commercial_center_cash_liability_receipts WHERE order_id=%s",order)==1
                assert val("""SELECT sum(CASE side WHEN 'DEBIT' THEN amount_minor ELSE -amount_minor END)
                    FROM marketplace.city_commercial_center_cash_liability_postings WHERE receipt_id=%s""",receipt)==0
                assert val("""SELECT count(*) FROM marketplace.commercial_capture_journal j
                    JOIN marketplace.payments p ON p.id=j.payment_id WHERE p.order_id=%s""",order)==0
                assert val("SELECT count(*) FROM marketplace.city_commercial_settlement_allocations WHERE order_id=%s",order)==0
                print(f"PASS matched TEST cash, independent handover, liability receipt and no payout at {width}px")
                continue
            counted=make_packet(order,'COUNTED',receiver,2900)
            request=run_browser(db,order,receiver,other,counted,width)
            assert val("""SELECT count(*) FROM marketplace.city_commercial_center_cash_packet_applications
                WHERE packet_id=%s AND request_id=%s AND actor_user_id=%s""",counted,request,receiver)==1
            assert val("""SELECT count(*) FROM marketplace.city_commercial_center_cash_journal
                WHERE order_id=%s AND event_type='COUNTED' AND observed_minor=2900""",order)==1
            finance_packet=make_packet(order,'FINANCE',finance,2900)
            assert cash_rpc(db,finance,APPLY,(finance_packet,uuid4(),True))["stage"]=="FINANCE_DISCREPANCY"
            assert cash_rpc(db,receiver,LIST,("COUNTED",20))["rows"][0]["state"]=="DISCREPANCY_REVIEW"
            assert val("SELECT marketplace.commercial_payment_ready_for_fulfilment(%s)",order) is False
            assert val("SELECT payment_status FROM marketplace.payments WHERE order_id=%s",order)=="PENDING"
            assert val("SELECT order_status FROM marketplace.orders WHERE id=%s",order)=="PAYMENT_PENDING"
            assert val("""SELECT r.released_at IS NULL AND r.consumed_at IS NULL
                FROM marketplace.city_commercial_checkout_orders o
                JOIN marketplace.stock_reservations r ON r.id=o.stock_reservation_id
                WHERE o.order_id=%s""",order) is True
            assert val("""SELECT count(*) FROM marketplace.commercial_capture_journal j
                JOIN marketplace.payments p ON p.id=j.payment_id WHERE p.order_id=%s""",order)==0
            assert val("SELECT count(*) FROM marketplace.city_commercial_settlement_allocations WHERE order_id=%s",order)==0
            print(f"PASS PostgreSQL COUNTED once, Finance discrepancy blocks release, no capture or payout at {width}px")
