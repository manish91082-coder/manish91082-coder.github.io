"""Actual 0167 server-only recent-auth grant on canonical paid checkout."""
from hashlib import sha256
from uuid import uuid4
from datetime import timedelta
import secrets
import psycopg

def exercise_city_commercial_pickup_reauth(db,f):
    order,buyer,other,old=(f[k] for k in ('order','buyer','other','proof'))
    def val(sql,args=()):return db.execute(sql,args).fetchone()[0]
    def actor(uid):
        db.execute("RESET ROLE");db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(uid),));db.execute("SET LOCAL ROLE authenticated")
    def runtime():
        db.execute("RESET ROLE");db.execute("SELECT set_config('request.jwt.claim.sub','',true)");db.execute("SET LOCAL ROLE gramsetu_commercial_pickup_reauth_runtime")
    def admin():db.execute("RESET ROLE")
    def deny(sql,args,code):
        with db.transaction(force_rollback=True):
            try:db.execute(sql,args)
            except psycopg.Error as e:assert e.sqlstate==code,(repr(e),code)
            else:raise AssertionError("expected denial")
    digest=lambda x:sha256(x.encode()).hexdigest()
    auth="SELECT gramsetu_pickup_reauth_runtime.authorize_pickup_proof_reissue(%s,%s,%s,%s,%s)"
    rotate="SELECT marketplace.reissue_my_city_commercial_pickup_proof(%s,%s,%s,true)"
    now=val("SELECT clock_timestamp()")
    # Native psycopg returns datetime, PGlite adapter returns ISO string.
    if isinstance(now,str):
        from datetime import datetime
        now=datetime.fromisoformat(now.replace("Z","+00:00"))
    req=uuid4();evidence=digest("QA verified new provider session "+str(uuid4()));new=secrets.token_hex(32);new_hash=digest(new)
    assert val("SELECT rolcanlogin OR rolinherit OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls FROM pg_roles WHERE rolname='gramsetu_commercial_pickup_reauth_runtime'") is False
    actor(buyer);deny(auth,(buyer,order,req,evidence,now),"42501");deny(rotate,(order,req,new_hash),"42501")
    admin()
    # Current identity and paid order gate cannot be bypassed by runtime role.
    with db.transaction(force_rollback=True):
        db.execute("UPDATE marketplace.city_commercial_identity_proofs SET revoked_at=clock_timestamp() WHERE verified_user_id=%s",(buyer,))
        runtime();deny(auth,(buyer,order,req,evidence,now),"42501");admin()
    with db.transaction(force_rollback=True):
        db.execute("UPDATE marketplace.orders SET order_status='CANCELLED' WHERE id=%s",(order,))
        runtime();deny(auth,(buyer,order,req,evidence,now),"55000");admin()
    runtime();deny("SELECT * FROM marketplace.city_commercial_pickup_reissue_authorizations",(),"42501")
    deny(auth,(other,order,req,evidence,now),"42501")
    deny(auth,(buyer,order,req,evidence,now-timedelta(minutes=2)),"42501")
    deny(auth,(buyer,order,req,evidence,now+timedelta(minutes=2)),"22023")
    deny(auth,(buyer,order,req,"bad",now),"22023")
    result=val(auth,(buyer,order,req,evidence,now))
    assert result['status']=='AUTHORIZED' and result['orderId']==str(order) and result['requestId']==str(req) and set(result)=={'status','orderId','requestId','expiresAt'}
    assert val(auth,(buyer,order,req,evidence,now))==result
    deny(auth,(buyer,order,req,digest("changed"),now),"22023")
    deny(auth,(buyer,order,uuid4(),evidence,now),"22023")
    admin()
    assert val("SELECT count(*) FROM marketplace.city_commercial_pickup_reissue_authorizations WHERE order_id=%s AND request_id=%s",(order,req))==1
    assert val("SELECT expires_at<=authorized_at+interval '5 minutes' FROM marketplace.city_commercial_pickup_reissue_authorizations WHERE order_id=%s AND request_id=%s",(order,req))
    assert val("SELECT count(*) FROM marketplace.city_commercial_pickup_proof_reissues WHERE order_id=%s",(order,))==0
    actor(other);deny(rotate,(order,req,new_hash),"42501")
    actor(buyer);assert val(rotate,(order,req,new_hash))==order
    assert val(rotate,(order,req,new_hash))==order
    runtime();assert val(auth,(buyer,order,req,evidence,now))['status']=='CONSUMED';admin()
    assert val("SELECT count(*) FROM marketplace.city_commercial_pickup_proof_reissues WHERE order_id=%s",(order,))==1
    stock=val("SELECT stock_reservation_id FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s",(order,))
    assert val("SELECT proof_sha256 FROM marketplace.assisted_pickup_plans WHERE stock_reservation_id=%s",(stock,))==digest(old)
    assert val("SELECT marketplace.effective_city_pickup_proof(%s,%s)",(stock,digest(old)))==new_hash
    assert val("SELECT count(*) FROM marketplace.payments WHERE order_id=%s",(order,))==1
    print("PASS actual paid checkout, least privilege server-only recent reauth grant, same evidence replay no renewal, foreign/stale/future/reused denial, owner rotation once; original proof unchanged")
    return new
