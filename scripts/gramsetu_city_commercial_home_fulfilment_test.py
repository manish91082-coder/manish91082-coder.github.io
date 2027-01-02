"""Actual 0174 paid home order, sealed custody and buyer-held one-time proof."""
from hashlib import sha256
from uuid import uuid4
import psycopg

def exercise_city_commercial_home_fulfilment(db,f):
    def run(s,*a):return db.execute(s,a)
    def one(s,*a):return run(s,*a).fetchone()[0]
    def trusted():run('RESET ROLE')
    def actor(uid):trusted();run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(uid));run('SET LOCAL ROLE authenticated')
    def deny(code,s,*a):
        with db.transaction(force_rollback=True):
            try:run(s,*a)
            except psycopg.Error as e:assert e.sqlstate==code,(e.sqlstate,code,str(e))
            else:raise AssertionError('unexpected home fulfilment success')
    def digest(s):return sha256(('SYNTHETIC EVIDENCE '+s).encode()).hexdigest()
    o,buyer,other,seller,scope,slot,contract,verifier,ops,raw,addr,lot=(f[k] for k in ('order','buyer','other','seller_actor','scope','slot','contract','verifier','ops','raw_proof','addr','lot'))
    pack='SELECT marketplace.pack_city_commercial_home(%s,%s,%s,%s,%s,%s,true)'; offer='SELECT marketplace.offer_city_commercial_home_dispatch(%s,%s,%s,true)'; custody='SELECT marketplace.accept_city_commercial_home_custody(%s,%s,%s,%s,%s,true)'; destination='SELECT marketplace.read_my_city_commercial_home_destination(%s)'; handover='SELECT marketplace.handover_city_commercial_home(%s,%s,%s,%s,%s,true)'
    trusted();assert one('SELECT marketplace.commercial_payment_ready_for_fulfilment(%s)',o) is True
    courier=one('SELECT d.actor_user_id FROM marketplace.city_commercial_home_checkout_orders h JOIN marketplace.city_commercial_delivery_admissions d ON d.partner_profile_id=h.delivery_partner_id WHERE h.order_id=%s',o)
    grant=one("""INSERT INTO marketplace.city_commercial_home_dispatch_authorizations(contract_id,seller_member_id,courier_admission_id,verifier_id,ops_id,custody_policy_sha256,approved_at,valid_until)
       SELECT h.contract_id,m.id,d.id,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '30 minutes' FROM marketplace.city_commercial_home_checkout_orders h JOIN marketplace.organisation_members m ON m.organisation_id=h.seller_org_id AND m.user_id=%s JOIN marketplace.city_commercial_delivery_admissions d ON d.partner_profile_id=h.delivery_partner_id WHERE h.order_id=%s RETURNING id""",verifier,ops,digest('custody policy'),seller,o)
    stock=one('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot);capacity=one('SELECT remaining_quantity FROM marketplace.fulfilment_slot_capacity WHERE id=%s',slot)
    seal=digest('physical seal');evidence=digest('pack count');req=uuid4();actor(seller);deny('42501',pack,o,grant,req,1,seal,evidence);trusted();run('UPDATE marketplace.city_commercial_home_dispatch_authorizations SET enabled=true WHERE id=%s',grant)
    from gramsetu_city_commercial_home_ui_browser_test import exercise_city_commercial_home_ui
    with db.transaction(force_rollback=True):
        exercise_city_commercial_home_ui(db,dict(order=o,buyer=buyer,other=other,seller_actor=seller,courier=courier,raw_proof=raw),'FULFILMENT')
        trusted()
        assert one('SELECT order_status FROM marketplace.orders WHERE id=%s',o)=='DELIVERED'
    actor(buyer);deny('42501',pack,o,grant,req,1,seal,evidence);assert one(destination,o) is None
    actor(courier);deny('42501',pack,o,grant,req,1,seal,evidence);assert one(destination,o) is None
    actor(seller);deny('55000',pack,o,grant,req,2,seal,evidence);assert one(pack,o,grant,req,1,seal,evidence)==o;assert one(pack,o,grant,req,1,seal,evidence)==o;deny('22023',pack,o,grant,req,1,digest('changed seal'),evidence);assert one(destination,o) is None
    actor(courier);deny('55000',custody,o,uuid4(),1,seal,digest('received'));assert one(destination,o) is None
    actor(seller);r=uuid4();assert one(offer,o,r,digest('offered'))==o;assert one(offer,o,r,digest('offered'))==o;deny('42501',custody,o,uuid4(),1,seal,digest('received'))
    actor(other);deny('42501',custody,o,uuid4(),1,seal,digest('received'));assert one(destination,o) is None
    actor(courier);r=uuid4();deny('55000',custody,o,r,2,seal,digest('received'));deny('55000',custody,o,r,1,digest('wrong'),digest('received'));assignment=one(custody,o,r,1,seal,digest('received'));assert one(custody,o,r,1,seal,digest('received'))==assignment
    d=one(destination,o);assert set(d)=={'order_id','assignment_id','address_review_id','district','pincode','private_address_access_required','test_only'} and d['pincode']=='456001' and d['test_only'] is True
    actor(other);assert one(destination,o) is None;deny('42501',handover,o,uuid4(),raw,addr,digest('proof'))
    actor(courier);deny('42501',handover,o,uuid4(),sha256(raw.encode()).hexdigest(),addr,digest('proof'));deny('42501',handover,o,uuid4(),raw,uuid4(),digest('proof'))
    trusted();assert one('SELECT marketplace.commercial_payment_ready_for_fulfilment(%s)',o) is True
    with db.transaction(force_rollback=True):
        run('UPDATE marketplace.city_commercial_home_dispatch_authorizations SET enabled=false WHERE id=%s',grant);actor(courier);assert one(destination,o) is None;deny('42501',handover,o,uuid4(),raw,addr,digest('proof'));trusted()
    with db.transaction(force_rollback=True):
        run("UPDATE marketplace.fulfilment_slot_capacity SET closes_at=closes_at-interval '1 second' WHERE id=%s",slot);actor(courier);assert one(destination,o) is None;deny('42501',handover,o,uuid4(),raw,addr,digest('proof'));trusted()
    deny('55000',"UPDATE marketplace.partner_assignments SET order_id=NULL WHERE id=%s",assignment)
    deny('55000',"DELETE FROM marketplace.partner_assignments WHERE id=%s",assignment)
    actor(courier);r=uuid4();assert one(handover,o,r,raw,addr,digest('proof'))==o;assert one(handover,o,r,raw,addr,digest('proof'))==o;deny('22023',handover,o,uuid4(),raw,addr,digest('proof'));assert one(destination,o) is None;trusted()
    assert one('SELECT order_status FROM marketplace.orders WHERE id=%s',o)=='DELIVERED'
    assert one('SELECT assignment_status FROM marketplace.partner_assignments WHERE id=%s',assignment)=='COMPLETED'
    assert one('SELECT consumed_at IS NOT NULL AND released_at IS NULL FROM marketplace.stock_reservations WHERE id=(SELECT stock_reservation_id FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=%s)',o) is True
    assert one('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot)==stock
    assert one('SELECT remaining_quantity FROM marketplace.fulfilment_slot_capacity WHERE id=%s',slot)==capacity
    assert one("SELECT count(*) FROM marketplace.inventory_movements m JOIN marketplace.city_commercial_home_checkout_orders h ON h.order_line_id=m.reference_id WHERE h.order_id=%s AND m.movement_type='DISPATCH'",o)==1
    assert one('SELECT count(*) FROM marketplace.city_commercial_home_handovers WHERE order_id=%s',o)==1
    assert one('SELECT count(*) FROM marketplace.payments WHERE order_id=%s',o)==1
    assert one('SELECT count(*) FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s',o)==0
    print('PASS 0175 exact paid home: sealed pack and independent custody, assigned-minimal destination, wrong actor/secret/seal/quantity/revocation denial, delivered raw proof replay once, canonical dispatch movement and capacity consumed, no extra payment')
