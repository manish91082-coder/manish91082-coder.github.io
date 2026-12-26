"""Real canonical disposable home reservation, payment and dispatch forbidden."""
from uuid import uuid4
from hashlib import sha256
from review_local_errors import Jsonb
from review_local_errors import DBError

def exercise_city_commercial_home_reservation(db,f):
    def run(s,*a):return db.execute(s,a)
    def one(s,*a):return run(s,*a).fetchone()[0]
    def trusted():run('RESET ROLE')
    def actor(uid):trusted();run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(uid));run('SET LOCAL ROLE authenticated')
    def deny(code,s,*a):
        with db.transaction(force_rollback=True):
            try:run(s,*a)
            except DBError as e:assert e.sqlstate==code,(e.sqlstate,code,str(e))
            else:raise AssertionError('unexpected home reservation success')
    buyer,other,verifier,ops,scope,slot,addr,lot=(f[k] for k in ('buyer','other','verifier','ops','scope','slot','addr','lot'))
    quote='SELECT marketplace.read_my_city_commercial_home_quote(%s,%s,%s,1)'; submit='SELECT marketplace.submit_my_city_commercial_home_test_reservation(%s,%s,%s,1,%s,true)'; cancel='SELECT marketplace.cancel_my_city_commercial_home_test_reservation(%s,%s,true)'
    trusted();gate=one("INSERT INTO marketplace.city_commercial_home_test_bookability(scope_id,slot_id,independent_verifier_id,independent_ops_id,evidence_sha256,approved_at,valid_until) VALUES(%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '10 minutes') RETURNING id",scope,slot,verifier,ops,sha256(b'SYNTHETIC BOOKABILITY').hexdigest())
    before=one('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot); cap=one('SELECT remaining_quantity FROM marketplace.fulfilment_slot_capacity WHERE id=%s',slot)
    actor(buyer);q=one(quote,scope,slot,addr); req=uuid4();deny('55000',submit,req,gate,addr,Jsonb(q));trusted();run('UPDATE marketplace.city_commercial_home_test_bookability SET enabled=true WHERE id=%s',gate)
    actor(other);deny('42501',submit,uuid4(),gate,addr,Jsonb(q));actor(buyer);bad=dict(q,total_minor=1);deny('55000',submit,req,gate,addr,Jsonb(bad));o=one(submit,req,gate,addr,Jsonb(q));assert one(submit,req,gate,addr,Jsonb(q))==o;deny('22023',submit,req,gate,addr,Jsonb(bad));actor(other);deny('42501',cancel,o,uuid4());trusted()
    assert one('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot)==before-1
    assert one('SELECT remaining_quantity FROM marketplace.fulfilment_slot_capacity WHERE id=%s',slot)==cap-1
    assert one('SELECT marketplace.city_commercial_order_payment_eligible(%s)',o) is False
    assert one('SELECT marketplace.city_commercial_order_fulfilment_eligible(%s)',o) is False
    deny('55000',"UPDATE marketplace.orders SET order_status='SELLER_ACCEPTED' WHERE id=%s",o)
    deny('55000',"UPDATE marketplace.stock_reservations SET consumed_at=clock_timestamp() WHERE id=(SELECT stock_reservation_id FROM marketplace.city_commercial_home_test_orders WHERE order_id=%s)",o)
    assert one('SELECT count(*) FROM marketplace.assisted_pickup_plans WHERE stock_reservation_id=(SELECT stock_reservation_id FROM marketplace.city_commercial_home_test_orders WHERE order_id=%s)',o)==0
    deny('55000',"INSERT INTO marketplace.partner_assignments(partner_profile_id,order_id,assignment_type) SELECT area.partner_profile_id,%s,'DELIVERY' FROM marketplace.city_commercial_home_quote_scopes h JOIN marketplace.service_areas area ON area.id=h.delivery_service_area_id WHERE h.id=%s",o,scope)
    deny('55000',"INSERT INTO marketplace.payments(order_id,payment_provider,amount,idempotency_key) VALUES(%s,'SANDBOX',32,%s)",o,'HOME-QA-'+str(uuid4()))
    assert one('SELECT count(*) FROM marketplace.partner_assignments WHERE order_id=%s',o)==0
    assert one('SELECT count(*) FROM marketplace.payments WHERE order_id=%s',o)==0
    actor(buyer);assert one('SELECT marketplace.read_my_city_commercial_home_test_reservation(%s)',o)['status']=='TEST_RESERVATION_HELD';actor(other);assert one('SELECT marketplace.read_my_city_commercial_home_test_reservation(%s)',o) is None;actor(buyer);c=uuid4();assert one(cancel,o,c)==o;assert one(cancel,o,c)==o;deny('22023',cancel,o,uuid4());trusted()
    assert one('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot)==before
    assert one('SELECT remaining_quantity FROM marketplace.fulfilment_slot_capacity WHERE id=%s',slot)==cap
    assert one("SELECT count(*) FROM marketplace.inventory_movements m JOIN marketplace.city_commercial_home_test_orders h ON h.stock_reservation_id=m.reference_id WHERE h.order_id=%s AND movement_type IN ('RESERVE','RELEASE')",o)==2
    # Actual elapsed hold expiry, not forced status or timestamp rewrite.
    actor(buyer);q2=one(quote,scope,slot,addr);o2=one(submit,uuid4(),gate,addr,Jsonb(q2));trusted()
    run("SELECT set_config('request.jwt.claim.sub','',true)")
    assert one('SELECT marketplace.expire_city_commercial_home_test_reservations(20)')==0
    run('SELECT pg_sleep(61)')
    actor(buyer);assert one('SELECT marketplace.read_my_city_commercial_home_test_reservation(%s)',o2)['status']=='EXPIRED_RELEASE_PENDING';trusted();run("SELECT set_config('request.jwt.claim.sub','',true)")
    assert one('SELECT marketplace.expire_city_commercial_home_test_reservations(20)')==1
    assert one('SELECT marketplace.expire_city_commercial_home_test_reservations(20)')==0
    assert one('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot)==before
    assert one('SELECT remaining_quantity FROM marketplace.fulfilment_slot_capacity WHERE id=%s',slot)==cap
    actor(buyer);assert one('SELECT marketplace.read_my_city_commercial_home_test_reservation(%s)',o2)['status']=='EXPIRED';trusted()
    print('PASS home test reservation: canonical order/lot/slot; exact replay and price denial; no pickup plan, payment eligibility or dispatch; owner cancel returns stock/capacity once')
