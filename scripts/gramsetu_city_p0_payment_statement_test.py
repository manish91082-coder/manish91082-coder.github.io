"""Actual disposable canonical City payment statement regression.
Called while the existing actual canonical-order fixture is delivered. Every
synthetic return/refund and corruption probe rolls back independently; no live
database, no legal invoice and no actual payment.
"""
from hashlib import sha256
from uuid import uuid4
import psycopg


def exercise_city_p0_payment_statement(db, *, order, payment, buyer, other, seller, counter, reviewer, ops):
    read = "SELECT marketplace.read_my_city_p0_test_payment_statement(%s)"
    def actor(user):
        db.execute("SET LOCAL ROLE authenticated")
        db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (str(user),))
    def scalar(query,args=()):
        return db.execute(query,args).fetchone()[0]
    def deny(args,code):
        with db.transaction(force_rollback=True):
            try:
                scalar(read,args)
            except psycopg.Error as e:
                assert e.sqlstate==code, repr(e)
            else:
                raise AssertionError("Expected scoped statement denial")
    def counts():
        return db.execute("""SELECT (SELECT count(*) FROM marketplace.orders),
          (SELECT count(*) FROM marketplace.payments),(SELECT count(*) FROM marketplace.refunds),
          (SELECT count(*) FROM marketplace.sandbox_capture_journal),
          (SELECT count(*) FROM marketplace.sandbox_refund_journal),
          (SELECT count(*) FROM marketplace.inventory_lots),
          (SELECT count(*) FROM marketplace.inventory_movements)""").fetchone()
    def shape(*,refund=0,pending=False):
        return dict(synthetic_only=True,document_type="TEST_PAYMENT_STATEMENT",order_id=str(order),currency="INR",
          subtotal_minor=2500,pickup_fee_minor=500,grand_total_minor=3000,captured_minor=3000,
          refunded_minor=refund,net_minor=3000-refund,refund_pending=pending)
    db.execute("RESET ROLE")
    original=counts()
    with db.transaction(force_rollback=True):
        db.execute("SET LOCAL ROLE anonymous")
        deny((order,),"42501")
    for denied_actor in (other,seller,counter,reviewer,ops):
        actor(denied_actor)
        deny((order,),"42501")
        deny((uuid4(),),"42501")
    actor(buyer)
    assert scalar(read,(order,))==shape()
    assert scalar(read,(order,))==shape()
    deny((uuid4(),),"42501")
    db.execute("RESET ROLE")
    assert counts()==original

    # Actual return path, trusted synthetic refund record and verified immutable
    # journal in a nested rollback. No fake publication or stock creation.
    with db.transaction(force_rollback=True):
        rid=uuid4()
        actor(buyer)
        assert scalar("SELECT marketplace.request_my_franchise_sandbox_return(%s,%s,1,'QA damaged synthetic pack')",(order,rid))==rid
        actor(seller)
        assert scalar("SELECT marketplace.approve_franchise_sandbox_return(%s,%s)",(order,rid))==rid
        actor(counter)
        assert scalar("SELECT marketplace.receive_franchise_sandbox_return(%s,%s,1,%s)",(order,rid,sha256(b"QA synthetic return receipt").hexdigest()))==rid
        db.execute("RESET ROLE")
        assert db.execute("""SELECT lot.lot_status,lot.quantity_available
          FROM marketplace.return_receipts receipt JOIN marketplace.inventory_lots lot ON lot.id=receipt.quarantine_lot_id
          WHERE receipt.return_id=%s""",(rid,)).fetchone()==("QUARANTINE",0)
        refund_id=uuid4()
        refund_ref="GRAMSETU_SANDBOX:QA-STATEMENT-"+uuid4().hex
        event_ref="GRAMSETU_SANDBOX:QA-STATEMENT-EVENT-"+uuid4().hex
        db.execute("""INSERT INTO marketplace.refunds(id,payment_id,order_id,amount,refund_status,provider_refund_reference,idempotency_key)
          VALUES (%s,%s,%s,25,'PROCESSING',%s,%s)""",(refund_id,payment,order,refund_ref,"qa-statement:"+str(refund_id)))
        actor(buyer)
        assert scalar(read,(order,))==shape(pending=True)
        db.execute("RESET ROLE")
        post="""SELECT to_jsonb(marketplace.record_verified_sandbox_refund(%s,%s,%s,%s,2500,'INR'))"""
        args=(refund_id,refund_ref,event_ref,sha256(b"QA synthetic refund event").hexdigest())
        posted=scalar(post,args)
        assert posted["amount_minor"]==2500 and scalar(post,args)==posted
        after=counts()
        actor(buyer)
        assert scalar(read,(order,))==shape(refund=2500)
        assert scalar(read,(order,))==shape(refund=2500)
        assert scalar("SELECT marketplace.read_my_franchise_p0_receipt(%s)",(order,))["grand_total"]==30
        actor(other);deny((order,),"42501")
        db.execute("RESET ROLE")
        assert counts()==after
        exercise_city_payment_statement_browser(db,order,buyer,other)
        assert counts()==after

        # Corrupt only mutable fixture data in rollback, never an immutable
        # journal. Statement must deny rather than display inconsistent money.
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.refunds SET amount=24 WHERE id=%s",(refund_id,))
            actor(buyer);deny((order,),"55000")
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.refunds SET refund_status='PROCESSING' WHERE id=%s",(refund_id,))
            actor(buyer);deny((order,),"55000")
        with db.transaction(force_rollback=True):
            db.execute("""INSERT INTO marketplace.refunds(payment_id,order_id,amount,refund_status,idempotency_key)
              VALUES (%s,%s,1,'REFUNDED',%s)""",(payment,order,"qa-unjournaled:"+str(uuid4())))
            actor(buyer);deny((order,),"55000")
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.orders SET grand_total=31 WHERE id=%s",(order,))
            actor(buyer);deny((order,),"55000")
        actor(buyer)
        assert scalar(read,(order,))==shape(refund=2500)
        db.execute("RESET ROLE")
        assert counts()==after
    db.execute("RESET ROLE")
    assert counts()==original
    actor(buyer)
    assert scalar(read,(order,))==shape()
    db.execute("RESET ROLE")
    print("PASS owner-only synthetic City statement: capture 3000, pending, journal refund 2500/net 500; mismatch and non-owner denied, no statement writes, return/refund rolled back")


def exercise_city_payment_statement_browser(db,order,buyer,other):
    """Actual browser -> private loopback read-only bridge -> same transaction.
    Bridge never accepts arbitrary SQL or actor-selected IDs; only the two
    fixture identities and four exact read RPCs. No hosted access.
    """
    import json
    import os
    import subprocess
    import threading
    from contextlib import ExitStack
    from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler, SimpleHTTPRequestHandler
    from pathlib import Path

    root=Path(__file__).resolve().parents[1]
    static_root=Path(os.environ.get("GRAMSETU_STATEMENT_TEST_STATIC_ROOT",str(root)))
    lock=threading.Lock()
    actor_ids={str(buyer),str(other)}
    order_id=str(order)
    readers={
      "read_my_franchise_p0_buyer":("SELECT marketplace.read_my_franchise_p0_buyer()",{}),
      "list_my_franchise_p0_orders":("SELECT marketplace.list_my_franchise_p0_orders(10)",{"p_limit":10}),
      "read_my_franchise_p0_receipt":("SELECT marketplace.read_my_franchise_p0_receipt(%s)",{"p_order_id":order_id}),
      "read_my_city_p0_test_payment_statement":("SELECT marketplace.read_my_city_p0_test_payment_statement(%s)",{"p_order_id":order_id}),
    }
    class StaticHandler(SimpleHTTPRequestHandler):
        def __init__(self,*a,**kw):
            super().__init__(*a,directory=str(static_root),**kw)
        def log_message(self,*_): pass
        def do_GET(self):
            if not self.path.startswith("/gramsetu/marketplace/"):
                self.send_error(404);return
            target=Path(self.translate_path(self.path))
            # This is a dedicated local test static root. Disallow path traversal.
            if not target.absolute().is_relative_to(static_root.absolute()/"gramsetu"/"marketplace"):
                self.send_error(404);return
            return super().do_GET()

    class Bridge(BaseHTTPRequestHandler):
        def log_message(self,*_): pass
        def respond(self,status,body):
            data=json.dumps(body,default=str).encode()
            self.send_response(status);self.send_header("Content-Type","application/json")
            self.send_header("Content-Length",str(len(data)));self.end_headers();self.wfile.write(data)
        def do_POST(self):
            actor=self.headers.get("X-QA-Actor")
            method=self.path.removeprefix("/")
            try:
                n=int(self.headers.get("Content-Length","0"))
                if n<0 or n>2048 or actor not in actor_ids:return self.respond(400,{"code":"INVALID_SCOPE"})
                body=json.loads(self.rfile.read(n))
                if method=="session":
                    if body not in ({},{"fresh":True}):return self.respond(400,{"code":"INVALID_SCOPE"})
                    return self.respond(200,{"user_id":actor})
                query,expected=readers[method]
                if body!=expected:return self.respond(400,{"code":"INVALID_SCOPE"})
                args=(order_id,) if "p_order_id" in expected else ()
                with lock,db.transaction(force_rollback=True):
                    db.execute("SET LOCAL ROLE authenticated")
                    db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(actor,))
                    result=db.execute(query,args).fetchone()[0]
                self.respond(200,result)
            except psycopg.Error as error:
                self.respond(403 if error.sqlstate=="42501" else 409,{"code":error.sqlstate})
            except (KeyError,ValueError):
                self.respond(400,{"code":"INVALID_SCOPE"})
    def launch(handler):
        srv=ThreadingHTTPServer(("127.0.0.1",0),handler)
        t=threading.Thread(target=srv.serve_forever,daemon=True);t.start()
        return srv,t

    with ExitStack() as stack:
        static,st=launch(StaticHandler)
        bridge,bt=launch(Bridge)
        for server,thread in ((static,st),(bridge,bt)):
            def stop(s=server,t=thread):
                s.shutdown();s.server_close();t.join()
            stack.callback(stop)
        env=dict(os.environ,GRAMSETU_BROWSER_FRONTEND=f"http://127.0.0.1:{static.server_port}/gramsetu/marketplace/",
                 GRAMSETU_STATEMENT_GATEWAY=f"http://127.0.0.1:{bridge.server_port}/",
                 GRAMSETU_STATEMENT_FIXTURE=json.dumps(dict(order=str(order),buyer=str(buyer),other=str(other))))
        subprocess.run(["node",str(root/"gramsetu/marketplace/e2e/city-payment-statement-restore.cjs")],
                       env=env,check=True,timeout=90)
