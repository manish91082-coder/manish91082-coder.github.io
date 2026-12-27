"""Opt-in disposable-only browser bridge for two existing actual Playwright cases.

Reuses caller's already-rolled-back synthetic fixture and connection; no DSN,
credentials, external network, public route, payment provider or live actor.
"""
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from uuid import UUID
import json, os, re, subprocess, threading, time
import psycopg
from psycopg.types.json import Jsonb
from psycopg.pq import TransactionStatus

ENABLED = os.environ.get("GRAMSETU_RUN_ACTUAL_COMPONENT_BROWSER") == "1"
ROOT = Path(__file__).resolve().parents[1]
BAG = {
 "list_city_commercial_pickup_offers": ("p_pin","p_limit"),
 "list_my_city_commercial_pickup_slots": ("p_scope",),
 "read_my_city_commercial_pickup_quote": ("p_scope","p_slot","p_quantity"),
 "submit_my_city_commercial_pickup_batch": ("p_batch_request_id","p_entries","p_confirmed"),
 "read_my_city_commercial_pickup_batch": ("p_batch_request_id",),
 "list_my_city_commercial_orders": ("p_limit",),
}
CANCEL = {
 "request_my_city_commercial_cancel": ("p_order","p_request","p_reason","p_confirmed"),
 "read_my_city_commercial_cancel": ("p_order",),
}
CAT = {
 "read_my_city_commercial_catalogue_context": ("p_category","p_search","p_limit"),
 "list_my_city_commercial_catalogue_work": ("p_limit",),
 "submit_city_commercial_catalogue_draft": ("p_draft","p_policy","p_location","p_family","p_producer_site","p_name","p_variant","p_quantity","p_unit","p_materials","p_activity","p_price_minor","p_confirmed"),
}

def is_uuid(x):
    try:return type(x) is str and str(UUID(x))==x
    except ValueError:return False

def plan(case, payload, fixture):
    """Exact fixture scope and fixed RPC names; actual SQL still owns auth."""
    # Readback actor is fixed by trusted per-context fixture, not request body.
    # No other RPC, order selector or payment action is admitted on this lane.
    if case=="accepted_buyer":
        if (type(fixture) is not dict or set(fixture)!={"actor","order","owner"} or not is_uuid(fixture["actor"]) or not is_uuid(fixture["order"]) or type(fixture["owner"]) is not bool
            or type(payload) is not dict or payload!={"name":"list_my_city_commercial_orders","args":{"p_limit":20}}):
            raise ValueError("accepted buyer read scope")
        return "list_my_city_commercial_orders",fixture["actor"],False,(20,)
    if case=="cancel_buyer":
        if (type(fixture) is not dict or set(fixture)!={"actor","order","phase"} or not is_uuid(fixture["actor"]) or not is_uuid(fixture["order"])
            or fixture["phase"] not in ("CANCEL","READ","DENY") or type(payload) is not dict or set(payload)!={"name","args"} or type(payload["args"]) is not dict):
            raise ValueError("cancel buyer scope")
        name,args=payload["name"],payload["args"]
        if name=="list_my_city_commercial_orders" and args=={"p_limit":20}:
            return name,fixture["actor"],False,(20,)
        if name=="read_my_city_commercial_cancel" and args=={"p_order":fixture["order"]}:
            return name,fixture["actor"],False,(fixture["order"],)
        # DENY deliberately sends the same exact request as a different fixed
        # actor to exercise PostgreSQL's ownership guard, not a bridge denial.
        if (name=="request_my_city_commercial_cancel" and fixture["phase"] in ("CANCEL","DENY") and set(args)==set(CANCEL[name])
            and args["p_order"]==fixture["order"] and is_uuid(args["p_request"]) and args["p_reason"]=="CHANGED_MIND" and args["p_confirmed"] is True):
            return name,fixture["actor"],False,tuple(args[k] for k in CANCEL[name])
        raise ValueError("cancel buyer method scope")
    if case not in ("bag","catalogue") or type(payload) is not dict or set(payload) != ({"name","args"} if case=="bag" else {"actor","name","args"}):
        raise ValueError("request shape")
    name,args=payload["name"],payload["args"]
    methods=BAG if case=="bag" else CAT
    if type(name) is not str or name not in methods or type(args) is not dict or set(args)!=set(methods[name]):raise ValueError("method shape")
    guest=False
    if case=="bag":
        actor=fixture["user"];scopes=fixture["slots"]
        if name=="list_city_commercial_pickup_offers":
            if args!={"p_pin":"456001","p_limit":12}:raise ValueError("PIN scope")
            guest=True
        elif name=="list_my_city_commercial_pickup_slots":
            if type(args["p_scope"]) is not str or args["p_scope"] not in scopes:raise ValueError("offer scope")
        elif name=="read_my_city_commercial_pickup_quote":
            if type(args["p_scope"]) is not str or args["p_scope"] not in scopes or args["p_slot"]!=scopes[args["p_scope"]] or type(args["p_quantity"]) is not int or args["p_quantity"]!=1:raise ValueError("quote scope")
        elif name=="submit_my_city_commercial_pickup_batch":
            ent=args["p_entries"]
            if not is_uuid(args["p_batch_request_id"]) or args["p_confirmed"] is not True or type(ent) is not list or len(ent)!=2:raise ValueError("batch scope")
            seen=set()
            for e in ent:
                if type(e) is not dict or set(e)!={"request_id","offer_scope_id","pickup_slot_id","quantity","reviewed_quote","proof_sha256"}:raise ValueError("entry shape")
                sc=e["offer_scope_id"]
                if type(sc) is not str or sc not in scopes or sc in seen or e["pickup_slot_id"]!=scopes[sc] or type(e["quantity"]) is not int or e["quantity"]!=1 or not is_uuid(e["request_id"]) or type(e["reviewed_quote"]) is not dict or not isinstance(e["proof_sha256"],str) or not re.fullmatch(r"[a-f0-9]{64}",e["proof_sha256"]):raise ValueError("entry scope")
                seen.add(sc)
            if seen!=set(scopes):raise ValueError("batch scope")
        elif name=="read_my_city_commercial_pickup_batch":
            if not is_uuid(args["p_batch_request_id"]):raise ValueError("request id")
        elif args!={"p_limit":50}:raise ValueError("owner list scope")
    else:
        actor=payload["actor"]
        if type(actor) is not str or actor not in (fixture["seller"],fixture["other"]):raise ValueError("actor")
        if name=="read_my_city_commercial_catalogue_context":
            if args["p_category"]!="ART" or args["p_search"]!="" or args["p_limit"]!=30:raise ValueError("category scope")
        elif name=="list_my_city_commercial_catalogue_work":
            if args!={"p_limit":50}:raise ValueError("list scope")
        elif (actor!=fixture["seller"] or not is_uuid(args["p_draft"]) or args["p_policy"]!=fixture["policy"] or args["p_location"]!=fixture["location"] or args["p_family"]!=fixture["family"] or args["p_producer_site"]!=fixture["source"] or args["p_confirmed"] is not True or args["p_activity"]!="MADE" or
              (args["p_name"],args["p_variant"],args["p_quantity"],args["p_unit"],args["p_materials"],args["p_price_minor"]) not in (("QA actual one","blue",2,"piece","wood",3025),("QA actual two","red",1,"set","clay",5000))):raise ValueError("draft scope")
    values=tuple(Jsonb(args[k]) if k=="p_entries" else args[k] for k in methods[name])
    # name/arity from literal allowlist only; all input is bound.
    return name,actor,guest,values

# Static page only permits the exact same-origin module and RPC. Playwright's
# test evaluate bootstraps via the driver, not inline page scripts.
CSP = "default-src 'none'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
READ_SECONDS=4.0
GUC_NAMES=("request.jwt.claim.sub","request.jwt.claims","statement_timeout","lock_timeout")

class JoinedFixtureServer(ThreadingHTTPServer):
    # server_close waits for ALL accepted request threads before caller's
    # outer fixture savepoint may roll back. No background DB work survives.
    daemon_threads=False
    block_on_close=True
    def get_request(self):
        sock,address=super().get_request();sock.settimeout(READ_SECONDS);return sock,address

def read_body(reader,sock,length,clock=time.monotonic):
    deadline=clock()+READ_SECONDS;chunks=[];remaining=length
    while remaining:
        budget=deadline-clock()
        if budget<=0:raise TimeoutError("request deadline")
        sock.settimeout(budget)
        chunk=reader.read1(min(remaining,8192))
        if not chunk:raise ValueError("incomplete body")
        chunks.append(chunk);remaining-=len(chunk)
    if clock()>deadline:raise TimeoutError("request deadline")
    return b"".join(chunks)

def require_disposable_fixture(db):
    if db.info.transaction_status != TransactionStatus.INTRANS:
        raise RuntimeError("actual_browser_existing_fixture_transaction_required")
    if not re.fullmatch(r"gramsetu_stock_test_[a-f0-9]{12}",db.execute("SELECT current_database()").fetchone()[0]) or db.execute("SELECT inet_server_addr() IS NULL").fetchone()[0] is not True or db.execute("SHOW listen_addresses").fetchone()!=("",):
        raise RuntimeError("actual_browser_local_disposable_socket_required")
    if db.info.transaction_status != TransactionStatus.INTRANS:
        raise RuntimeError("actual_browser_existing_fixture_transaction_required")

def scoped_rpc(db,name,actor,guest,values):
    # A successful nested savepoint preserves intended writes, but not this
    # request's impersonation or timing config. Failure rolls BACK the savepoint.
    methods=BAG|CAT|CANCEL
    if name not in methods or len(values)!=len(methods[name]) or guest!=(name=="list_city_commercial_pickup_offers") or not is_uuid(actor):
        raise ValueError("scoped RPC contract")
    with db.transaction():
        if db.info.transaction_status != TransactionStatus.INTRANS or db.execute("SELECT current_user=session_user").fetchone()[0] is not True:
            raise RuntimeError("actual_browser_fixture_role_state_required")
        prior=tuple(db.execute("SELECT current_setting(%s,true)",(key,)).fetchone()[0] for key in GUC_NAMES)
        db.execute("SELECT set_config(%s,%s,true)",("statement_timeout","5000"))
        db.execute("SELECT set_config(%s,%s,true)",("lock_timeout","1000"))
        db.execute("SELECT set_config(%s,%s,true)",("request.jwt.claim.sub","" if guest else actor))
        db.execute("SELECT set_config(%s,%s,true)",("request.jwt.claims",""))
        # Check the actual auth.uid helper while still fixture owner; no
        # direct schema grant is needed for the anonymous/authenticated role.
        if db.execute("SELECT auth.uid()::text").fetchone()[0] != (None if guest else actor):
            raise RuntimeError("actual_browser_simulated_actor_mismatch")
        db.execute("SET LOCAL ROLE "+("anonymous" if guest else "authenticated"))
        result=db.execute("SELECT marketplace."+name+"("+",".join(["%s"]*len(values))+")",values).fetchone()[0]
        db.execute("RESET ROLE")
        for key,value in zip(GUC_NAMES,prior):
            # PostgreSQL may materialize a previously unset custom GUC as
            # empty after first use; auth.uid treats both as unset.
            db.execute("SELECT set_config(%s,%s,true)",(key,value if value is not None else ""))
        after=tuple(db.execute("SELECT current_setting(%s,true)",(key,)).fetchone()[0] for key in GUC_NAMES)
        if tuple(v or "" for v in after)!=tuple(v or "" for v in prior) or db.execute("SELECT current_user=session_user").fetchone()[0] is not True:
            raise RuntimeError("actual_browser_request_state_restore_failed")
        return result

@contextmanager
def bridge(db,case,fixture):
    """Same-origin local static module + precise QA RPC, serialized DB savepoints."""
    mutex=threading.Lock();calls=[]
    modules={"bag":("city-commercial-bag.js","city-commercial-public-disclosure.js"),"catalogue":("city-commercial-catalogue-import.js",),"accepted_buyer":("city-commercial-buyer.js","city-commercial-public-disclosure.js"),"cancel_buyer":("city-commercial-buyer.js","city-commercial-public-disclosure.js")}[case]
    static={name:(ROOT/"gramsetu/marketplace"/name).read_bytes() for name in modules}
    endpoint={"bag":"/qa/bag-rpc","catalogue":"/qa/rpc","accepted_buyer":"/qa/accepted-buyer-orders","cancel_buyer":"/qa/cancel-buyer-orders"}[case]
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args):pass
        def respond(self,status,value,ctype="application/json"):
            b=json.dumps(value,default=str).encode() if ctype=="application/json" else value
            self.send_response(status);self.send_header("Content-Type",ctype);self.send_header("Content-Length",str(len(b)));self.send_header("Cache-Control","no-store");self.send_header("X-Content-Type-Options","nosniff");self.send_header("Content-Security-Policy",CSP);self.end_headers();self.wfile.write(b)
        def local(self):
            return self.headers.get("Host")==f"127.0.0.1:{self.server.server_port}" and not self.headers.get("Authorization") and not self.headers.get("Cookie")
        def do_GET(self):
            if not self.local():return self.respond(403,{})
            if self.path=="/gramsetu/marketplace/":return self.respond(200,b'<!doctype html><html lang="hi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Disposable component QA</title><body></body></html>',"text/html; charset=utf-8")
            name=self.path.removeprefix("/gramsetu/marketplace/")
            if self.path=="/gramsetu/marketplace/"+name and name in static:return self.respond(200,static[name],"text/javascript; charset=utf-8")
            return self.respond(404,{})
        def do_POST(self):
            try:
                if not self.local() or self.path!=endpoint or self.headers.get("Origin")!=f"http://127.0.0.1:{self.server.server_port}" or self.headers.get("Content-Type","").split(";")[0].lower()!="application/json":return self.respond(403,{})
                raw=self.headers.get("Content-Length","")
                if not re.fullmatch(r"[0-9]{1,5}",raw) or not 0<int(raw)<=65536:return self.respond(400,{})
                name,actor,guest,values=plan(case,json.loads(read_body(self.rfile,self.connection,int(raw))),fixture)
                with mutex:
                    result=scoped_rpc(db,name,actor,guest,values)
                    calls.append((name,actor,guest))
                return self.respond(200,result)
            except psycopg.Error as e:return self.respond(403 if e.sqlstate=="42501" else 409,{"code":e.sqlstate})
            except (ValueError,KeyError,TypeError,OverflowError):return self.respond(400,{})
            except TimeoutError:
                self.close_connection=True
                return
            except RuntimeError:return self.respond(409,{"code":"FIXTURE_STATE_DENIED"})
    server=JoinedFixtureServer(("127.0.0.1",0),Handler)
    worker=threading.Thread(target=server.serve_forever,daemon=False);worker.start()
    try:yield f"http://127.0.0.1:{server.server_port}",calls
    finally:
        server.shutdown();worker.join();server.server_close()
        # block_on_close joins accepted request workers (inc. DB work).
        with mutex:pass

def run_case(db,case,fixture,project):
    if not ENABLED:return
    # Require actual local native fixture, never merely a similarly named hosted DB.
    require_disposable_fixture(db)
    e2e=ROOT/"gramsetu/marketplace/e2e"
    if case=="accepted_buyer":
        if project!="desktop-chromium":raise ValueError("accepted buyer desktop readback only")
        with bridge(db,case,fixture) as (origin,calls):
            env={k:os.environ[k] for k in ("PATH","HOME","CI","TMPDIR","LANG","LC_ALL","PLAYWRIGHT_BROWSERS_PATH","NODE_PATH") if k in os.environ}
            env["GRAMSETU_BASE_URL"]=origin;env["GS_ACCEPTED_BUYER_FIXTURE"]=json.dumps(fixture)
            subprocess.run(["node",str(e2e/"city-commercial-accepted-buyer-restore.cjs")],cwd=e2e,env=env,check=True,timeout=90)
        return calls
    if case=="cancel_buyer":
        if project!="desktop-chromium":raise ValueError("cancel buyer desktop only")
        with bridge(db,case,fixture) as (origin,calls):
            env={k:os.environ[k] for k in ("PATH","HOME","CI","TMPDIR","LANG","LC_ALL","PLAYWRIGHT_BROWSERS_PATH","NODE_PATH") if k in os.environ}
            env["GRAMSETU_BASE_URL"]=origin;env["GS_CANCEL_BUYER_FIXTURE"]=json.dumps(fixture)
            subprocess.run(["node",str(e2e/"city-commercial-cancel-buyer-restore.cjs")],cwd=e2e,env=env,check=True,timeout=90)
        return calls
    if case not in ("bag","catalogue"):raise ValueError("unknown actual fixture")
    cli=e2e/"node_modules/@playwright/test/cli.js"
    spec="city-commercial-bag.spec.cjs" if case=="bag" else "city-commercial-catalogue-import.spec.cjs"
    title="actual disposable SQL bridge multi-item legal seller cart and exact fee receipt" if case=="bag" else "actual disposable bridge: two confirmed rows and unauthorized other account"
    name="GS_BAG_ACTUAL_FIXTURE" if case=="bag" else "GS_CATALOGUE_ACTUAL_FIXTURE"
    with bridge(db,case,fixture) as (origin,calls):
        env={k:os.environ[k] for k in ("PATH","HOME","CI","TMPDIR","LANG","LC_ALL","PLAYWRIGHT_BROWSERS_PATH","NODE_PATH") if k in os.environ}
        env["GRAMSETU_BASE_URL"]=origin;env[name]=json.dumps(fixture)
        subprocess.run(["node",str(cli),"test",spec,"--grep",title,"--project",project,"--workers","1","--retries","0","--reporter","list"],cwd=e2e,env=env,check=True,timeout=120)
    return calls
