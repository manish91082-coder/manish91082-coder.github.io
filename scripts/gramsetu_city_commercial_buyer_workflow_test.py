"""Owner reads and append-only pickup proof recovery on actual paid checkout; synthetic rollback only."""
from hashlib import sha256
from uuid import uuid4
import secrets
import psycopg

def exercise_city_commercial_buyer_workflow(db,f):
    order,buyer,other,scope,slot,old=(f[k] for k in ('order','buyer','other','scope','slot','proof'))
    def val(sql,args=()):return db.execute(sql,args).fetchone()[0]
    def actor(uid):
        db.execute('RESET ROLE');db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(uid),));db.execute('SET LOCAL ROLE authenticated')
    def trusted():db.execute('RESET ROLE')
    def deny(sql,args,code):
        with db.transaction(force_rollback=True):
            try:val(sql,args)
            except psycopg.Error as e:assert e.sqlstate==code,(repr(e),e.sqlstate,code)
            else:raise AssertionError('unexpected allowed '+sql)
    digest=lambda v:sha256(v.encode()).hexdigest()
    orig=digest(old);new=secrets.token_hex(32);new_hash=digest(new);request=uuid4()
    stock=val('SELECT stock_reservation_id FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s',(order,))
    actor(buyer)
    rows=val('SELECT marketplace.list_my_city_commercial_orders(20)')
    mine=[r for r in rows if r['order_id']==str(order)]
    assert len(mine)==1 and mine[0]['amount_minor']==3000 and mine[0]['payment_status']=='CAPTURED'
    assert not any('proof_sha256' in r or 'merchant_scope_id' in r for r in rows)
    assert val('SELECT marketplace.list_my_city_commercial_pickup_slots(%s)',(scope,))==[]
    deny('SELECT * FROM marketplace.city_commercial_pickup_reissue_authorizations',(),'42501')
    deny('SELECT marketplace.effective_city_pickup_proof(%s,%s)',(stock,orig),'42501')
    rotate='SELECT marketplace.reissue_my_city_commercial_pickup_proof(%s,%s,%s,true)'
    deny(rotate,(order,request,new_hash),'42501')
    actor(other)
    assert not any(r['order_id']==str(order) for r in val('SELECT marketplace.list_my_city_commercial_orders(20)'))
    deny(rotate,(order,request,new_hash),'42501')
    trusted()
    db.execute("""INSERT INTO marketplace.city_commercial_pickup_reissue_authorizations(order_id,buyer_user_id,request_id,session_evidence_sha256,authorized_at,expires_at)
    VALUES(%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '4 minutes')""",(order,buyer,request,digest('explicit synthetic verified recent session')))
    actor(buyer)
    assert val(rotate,(order,request,new_hash))==order
    assert val(rotate,(order,request,new_hash))==order
    deny(rotate,(order,request,digest('different')),'22023')
    trusted()
    assert val('SELECT proof_sha256 FROM marketplace.assisted_pickup_plans WHERE stock_reservation_id=%s',(stock,))==orig
    assert val('SELECT marketplace.effective_city_pickup_proof(%s,%s)',(stock,orig))==new_hash
    assert val('SELECT count(*) FROM marketplace.city_commercial_pickup_proof_reissues WHERE order_id=%s',(order,))==1
    assert val('SELECT count(*) FROM marketplace.payments WHERE order_id=%s',(order,))==1
    print('PASS actual buyer private order/slot reads and independently recent-authorized append-only proof rotation; original plan untouched')
    return new
