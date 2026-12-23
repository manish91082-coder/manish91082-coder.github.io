"""Actual disposable POS seller view and independent Operations count closure.
No new sale, hosted credential, actual payment, or public route.
"""
from uuid import uuid4
from decimal import Decimal
import psycopg


def exercise_city_pos_reconciliation_work(db):
    L="SELECT marketplace.list_city_pos_test_reconciliation_work(%s)"
    C="SELECT marketplace.confirm_city_pos_test_reconciliation(%s,%s,%s,%s,%s,%s,%s)"
    A="SELECT marketplace.allocate_city_pos_test_terminal_stock(%s,%s,%s,%s,%s,%s)"
    def scalar(q,args=()):return db.execute(q,args).fetchone()[0]
    def actor(user):
        db.execute("SET LOCAL ROLE authenticated")
        scalar("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(user),))
    def deny(q,args,code):
        with db.transaction(force_rollback=True):
            try: scalar(q,args)
            except psycopg.Error as e: assert e.sqlstate==code,repr(e)
            else: raise AssertionError("Expected denied POS scope")
    def totals():
        return db.execute("""SELECT (SELECT count(*) FROM marketplace.payments),
          (SELECT count(*) FROM marketplace.city_pos_synthetic_receipts),
          (SELECT count(*) FROM marketplace.city_pos_stock_allotments),
          (SELECT count(*) FROM marketplace.city_pos_test_closures)""").fetchone()
    baseline=totals()
    with db.transaction(force_rollback=True):
        seller,other,ops,buyer=uuid4(),uuid4(),uuid4(),uuid4()
        db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s),(%s),(%s),(%s)',(seller,other,ops,buyer))
        org=scalar("""INSERT INTO marketplace.organisations(organisation_type,public_name,organisation_status,created_by)
          VALUES ('SELLER','Synthetic POS review seller','VERIFIED',%s) RETURNING id""",(seller,))
        db.execute("""INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status)
          VALUES (%s,%s,'INVENTORY_OPERATOR','ACTIVE'),(%s,%s,'INVENTORY_OPERATOR','ACTIVE')""",(org,seller,org,other))
        db.execute("INSERT INTO marketplace.seller_profiles(organisation_id,verification_status) VALUES (%s,'VERIFIED')",(org,))
        db.execute("""INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES (%s,'OPERATIONS_ADMIN'),(%s,'OPERATIONS_ADMIN')""",(ops,seller))
        site=scalar("""INSERT INTO marketplace.producer_sites(organisation_id,village,district)
          VALUES (%s,'Synthetic village','Ujjain') RETURNING id""",(org,))
        sku=scalar("""INSERT INTO marketplace.product_skus(sku_code,product_name,category_code,product_status)
          VALUES (%s,'Synthetic POS review ART','ART','ACTIVE') RETURNING id""",("QA-POS-REVIEW-"+uuid4().hex,))
        db.execute("""INSERT INTO marketplace.fulfilment_handling_policies(product_sku_id,handling_class,requires_lot_expiry,verification_status)
          VALUES (%s,'AMBIENT',false,'VERIFIED')""",(sku,))
        claim=scalar("""INSERT INTO marketplace.origin_claims(organisation_id,producer_site_id,product_sku_id,activity_claim,village,district)
          VALUES (%s,%s,%s,'MADE','Synthetic village','Ujjain') RETURNING id""",(org,site,sku))
        listing=scalar("""INSERT INTO marketplace.seller_listings(organisation_id,product_sku_id,origin_claim_id,listing_status,unit_price)
          VALUES (%s,%s,%s,'PUBLISHED',12) RETURNING id""",(org,sku,claim))
        loc=scalar("""INSERT INTO marketplace.inventory_locations(organisation_id,location_name,district,location_status)
          VALUES (%s,'Synthetic POS review counter','Ujjain','ACTIVE') RETURNING id""",(org,))
        fixtures={}
        for role,operator,quantity,enrol in (("ready",seller,2,True),("missing",seller,1,True),("noenrol",seller,1,False),("other",other,1,True)):
            terminal,allotment=uuid4(),uuid4()
            lot=scalar("""INSERT INTO marketplace.inventory_lots(organisation_id,product_sku_id,inventory_location_id,lot_code,
              lot_status,quantity_received,quantity_available) VALUES (%s,%s,%s,%s,'AVAILABLE',%s,%s) RETURNING id""",
              (org,sku,loc,"QA-POS-"+uuid4().hex,quantity,quantity))
            db.execute("INSERT INTO marketplace.city_pos_test_terminals(id,operator_user_id) VALUES (%s,%s)",(terminal,operator))
            assert scalar(A,(allotment,lot,listing,operator,terminal,quantity))==allotment
            if enrol:scalar("SELECT marketplace.enroll_city_pos_test_terminal_queue(%s,%s,%s)",(operator,terminal,uuid4()))
            fixtures[role]=dict(terminal=terminal,allotment=allotment,lot=lot)
        ready=fixtures["ready"];missing=fixtures["missing"];noenrol=fixtures["noenrol"];foreign=fixtures["other"]
        receipt=uuid4()
        scalar("SELECT marketplace.replay_city_pos_test_terminal_receipt(%s,%s,%s,%s,1)",(receipt,ready["allotment"],seller,ready["terminal"]))
        before=totals()
        def available(name):return scalar("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(fixtures[name]["lot"],))
        def rows(scope):return {r["allotment_id"]:r for r in scalar(L,(scope,))["rows"]}
        db.execute("SET LOCAL ROLE anonymous");deny(L,("SELLER",),"42501")
        actor(buyer);deny(L,("SELLER",),"42501");deny(L,("OPS",),"42501")
        actor(other)
        assert set(rows("SELLER"))=={str(foreign["allotment"])}
        deny(L,("OPS",),"42501")
        deny(C,(ready["allotment"],uuid4(),2,1,1,uuid4(),True),"42501")
        actor(seller)
        seller_rows=rows("SELLER")
        assert set(seller_rows)=={str(x["allotment"]) for x in (ready,missing,noenrol)}
        assert not any(r["can_reconcile"] for r in seller_rows.values())
        assert all("terminal_id" not in r and "queue_marker_id" not in r and "operator_user_id" not in r for r in seller_rows.values())
        deny(C,(ready["allotment"],uuid4(),2,1,1,uuid4(),True),"42501") # same actor also Ops
        actor(ops)
        ops_rows=rows("OPS")
        assert ops_rows[str(ready["allotment"])]["held_unreconciled_quantity"]==1
        assert ops_rows[str(ready["allotment"])]["recorded_quantity"]==1 and ops_rows[str(ready["allotment"])]["can_reconcile"]
        assert ops_rows[str(noenrol["allotment"])]["status"]=="ENROLMENT_REVIEW_REQUIRED"
        assert not ops_rows[str(noenrol["allotment"])]["can_reconcile"]
        deny(C,(ready["allotment"],uuid4(),2,0,1,uuid4(),True),"55000") # stale count
        deny(C,(ready["allotment"],uuid4(),2,1,0,uuid4(),True),"55000") # mismatch
        deny(C,(missing["allotment"],uuid4(),1,0,0,uuid4(),True),"55000") # unknown receipt, physical shortage
        deny(C,(noenrol["allotment"],uuid4(),1,0,1,uuid4(),True),"55000") # missing enrolment evidence
        deny(C,(ready["allotment"],uuid4(),2,1,1,uuid4(),False),"22023")
        db.execute("RESET ROLE")
        assert totals()==before and all(available(k)==0 for k in fixtures)
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.city_pos_test_terminals SET terminal_status='SUSPENDED' WHERE id=%s",(ready["terminal"],))
            actor(ops);deny(C,(ready["allotment"],uuid4(),2,1,1,uuid4(),True),"55000")
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.organisation_members SET membership_status='SUSPENDED' WHERE organisation_id=%s AND user_id=%s",(org,seller))
            actor(seller);deny(L,("SELLER",),"42501");actor(ops)
            deny(C,(ready["allotment"],uuid4(),2,1,1,uuid4(),True),"55000")
        db.execute("RESET ROLE")
        exercise_city_pos_review_browser(db,ready["allotment"],missing["allotment"],noenrol["allotment"],seller,ops,other)
        assert available("ready")==1 and all(available(k)==0 for k in ("missing","noenrol","other"))
        after=totals()
        assert after[:3]==before[:3] and after[3]==before[3]+1
        assert db.execute("""SELECT physical_quantity,receipt_quantity FROM marketplace.city_pos_test_closures WHERE allotment_id=%s""",(ready["allotment"],)).fetchone()==(1,1)
        assert db.execute("""SELECT count(*),sum(quantity_delta) FROM marketplace.inventory_movements WHERE inventory_lot_id=%s""",(ready["lot"],)).fetchone()==(2,Decimal(-1))
        actor(seller);closed=rows("SELLER")[str(ready["allotment"])]
        assert closed["status"]=="CLOSED" and closed["returned_quantity"]==1 and not closed["can_reconcile"]
        db.execute("RESET ROLE")
    assert totals()==baseline
    print("PASS scoped synthetic POS reconciliation work: actual held/replayed/closed stock, stale/missing/foreign/role denials, one return movement, no new receipt or payment, rollback")


def exercise_city_pos_review_browser(db,ready,missing,noenrol,seller,ops,other):
    import json,os,subprocess,threading
    from pathlib import Path
    from contextlib import ExitStack
    from http.server import ThreadingHTTPServer,BaseHTTPRequestHandler,SimpleHTTPRequestHandler
    root=Path(__file__).resolve().parents[1]
    static_root=Path(os.environ.get("GRAMSETU_POS_REVIEW_TEST_STATIC_ROOT",str(root)))
    actors={str(seller),str(ops),str(other)};allocation_ids={str(ready),str(missing),str(noenrol)}
    mutex=threading.Lock()
    class Static(SimpleHTTPRequestHandler):
        def __init__(self,*a,**kw):super().__init__(*a,directory=str(static_root),**kw)
        def log_message(self,*_):pass
        def do_GET(self):
            if not self.path.startswith("/gramsetu/marketplace/") or not Path(self.translate_path(self.path)).absolute().is_relative_to(static_root.absolute()/"gramsetu"/"marketplace"):
                self.send_error(404);return
            super().do_GET()
    class Bridge(BaseHTTPRequestHandler):
        def log_message(self,*_):pass
        def reply(self,status,data):
            payload=json.dumps(data,default=str).encode();self.send_response(status);self.send_header("Content-Type","application/json");self.send_header("Content-Length",str(len(payload)));self.end_headers();self.wfile.write(payload)
        def do_POST(self):
            actor=self.headers.get("X-QA-Actor");method=self.path.removeprefix("/")
            try:
                n=int(self.headers.get("Content-Length","0"))
                if actor not in actors or not 0<=n<=2048:return self.reply(400,{"code":"INVALID_SCOPE"})
                args=json.loads(self.rfile.read(n))
                if method=="session":
                    if args!={}:return self.reply(400,{"code":"INVALID_SCOPE"})
                    return self.reply(200,{"user_id":actor})
                if method=="list_city_pos_test_reconciliation_work" and set(args)=={"p_role"} and args["p_role"] in ("SELLER","OPS"):
                    query="SELECT marketplace.list_city_pos_test_reconciliation_work(%s)";values=(args["p_role"],)
                elif method=="confirm_city_pos_test_reconciliation":
                    keys=("p_allotment","p_close_id","p_expected_allocated","p_expected_recorded","p_physical_count","p_evidence_ref","p_confirmed")
                    if set(args)!=set(keys) or args["p_allotment"] not in allocation_ids:return self.reply(400,{"code":"INVALID_SCOPE"})
                    query="SELECT marketplace.confirm_city_pos_test_reconciliation(%s,%s,%s,%s,%s,%s,%s)";values=tuple(args[k] for k in keys)
                else:return self.reply(400,{"code":"INVALID_SCOPE"})
                with mutex,db.transaction():
                    db.execute("SET LOCAL ROLE authenticated")
                    db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(actor,))
                    value=db.execute(query,values).fetchone()[0]
                    db.execute("RESET ROLE")
                return self.reply(200,value)
            except psycopg.Error as e:return self.reply(403 if e.sqlstate=="42501" else 409,{"code":e.sqlstate})
            except (ValueError,KeyError):return self.reply(400,{"code":"INVALID_SCOPE"})
    with ExitStack() as stack:
        def start(handler):
            srv=ThreadingHTTPServer(("127.0.0.1",0),handler);t=threading.Thread(target=srv.serve_forever,daemon=True);t.start()
            def stop():srv.shutdown();srv.server_close();t.join()
            stack.callback(stop);return srv
        front=start(Static);gate=start(Bridge)
        env=dict(os.environ,GRAMSETU_POS_REVIEW_FRONTEND=f"http://127.0.0.1:{front.server_port}/gramsetu/marketplace/",GRAMSETU_POS_REVIEW_GATEWAY=f"http://127.0.0.1:{gate.server_port}/",
          GRAMSETU_POS_REVIEW_FIXTURE=json.dumps(dict(ready=str(ready),missing=str(missing),noenrol=str(noenrol),seller=str(seller),ops=str(ops),other=str(other))))
        subprocess.run(["node",str(root/"gramsetu/marketplace/e2e/city-pos-review-restore.cjs")],env=env,check=True,timeout=90)
