"""Actual pickup order, center cash evidence; no real cash or provider call."""
from hashlib import sha256
from uuid import uuid4
import psycopg

def exercise_city_commercial_center_cash(db,f):
    def run(s,*a):return db.execute(s,a)
    def one(s,*a):return run(s,*a).fetchone()[0]
    def trusted():run('RESET ROLE')
    def actor(uid):trusted();run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(uid));run('SET LOCAL ROLE authenticated')
    def deny(code,s,*a):
        with db.transaction(force_rollback=True):
            try:run(s,*a)
            except psycopg.Error as e:assert e.sqlstate==code,(e.sqlstate,code,str(e))
            else:raise AssertionError('unexpected center cash success')
    def digest(s):return sha256(('SYNTHETIC CASH '+s).encode()).hexdigest()
    o,buyer,other,seller,sm,counter,cm,finance,ops,scope,approval,partner,raw=(f[k] for k in ('order','buyer','other','seller_actor','seller_member','counter_actor','counter_member','finance','ops','scope','approval','partner_org','raw'))
    trusted();receiver=uuid4();run('INSERT INTO neon_auth."user"(id) VALUES(%s)',receiver);rm=one("INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status) VALUES(%s,%s,'PARTNER_OPERATOR','ACTIVE') RETURNING id",partner,receiver)
    grant=one("INSERT INTO marketplace.city_commercial_center_cash_authorizations(offer_scope_id,pickup_approval_id,collector_member_id,receiver_member_id,finance_reviewer_id,ops_approver_id,cash_policy_sha256,max_amount_minor,approved_at,valid_until) VALUES(%s,%s,%s,%s,%s,%s,%s,10000,clock_timestamp(),clock_timestamp()+interval '1 hour') RETURNING id",scope,approval,cm,rm,finance,ops,digest('policy'))
    choose='SELECT marketplace.choose_my_city_commercial_center_cash(%s,%s,%s,true)';record='SELECT marketplace.record_city_commercial_center_cash(%s,%s,%s,%s,%s,true)';ready='SELECT marketplace.commercial_payment_ready_for_fulfilment(%s)';claim='SELECT marketplace.commercial_gateway_claim_intent(%s,%s,%s,%s)';pack='SELECT marketplace.pack_city_commercial_pickup(%s,%s,%s,true)';handover='SELECT marketplace.handover_city_commercial_pickup(%s,%s,%s,true)'
    account=one('SELECT a.provider_account_id FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.commercial_merchant_seller_scopes s ON s.id=c.merchant_scope_id JOIN marketplace.commercial_merchant_accounts a ON a.id=s.merchant_account_id WHERE c.order_id=%s',o)
    actor(other);deny('42501',choose,o,grant,uuid4());actor(buyer);req=uuid4();deny('55000',choose,o,grant,req);trusted();run('UPDATE marketplace.city_commercial_center_cash_authorizations SET enabled=true WHERE id=%s',grant)
    # Digital first excludes cash and preserves exact canonical checkout.
    with db.transaction(force_rollback=True):
        one(claim,buyer,o,account,'test');actor(buyer);deny('55000',choose,o,grant,req);trusted()
    actor(buyer);pid=one(choose,o,grant,req);assert one(choose,o,grant,req)==pid;deny('22023',choose,o,grant,uuid4());trusted()
    assert one('SELECT count(*) FROM marketplace.payments WHERE order_id=%s',o)==1
    deny('55000',claim,buyer,o,account,'test');assert one(ready,o) is False
    assert one('SELECT marketplace.stock_expiry_requires_payment_review(%s)',o) is True
    deny('55000',"UPDATE marketplace.stock_reservations SET released_at=clock_timestamp(),release_reason='ORDER_TERMINATED' WHERE id=(SELECT stock_reservation_id FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s)",o)
    deny('55000',"UPDATE marketplace.payments SET payment_status='CAPTURED' WHERE id=%s",pid)
    actor(receiver);deny('55000',record,o,uuid4(),'COUNTED',3000,digest('count before'))
    actor(other);deny('42501',record,o,uuid4(),'COLLECTED',3000,digest('wrong actor'))
    # Actual mismatch is retained/frozen and cannot be silently re-recorded.
    with db.transaction(force_rollback=True):
        actor(counter);assert one(record,o,uuid4(),'COLLECTED',2900,digest('short collected'))['stage']=='COLLECTED'
        actor(receiver);one(record,o,uuid4(),'COUNTED',2900,digest('short count'))
        actor(finance);assert one(record,o,uuid4(),'FINANCE',2900,digest('short finance'))['stage']=='FINANCE_DISCREPANCY';trusted()
        assert one(ready,o) is False;assert one('SELECT payment_status FROM marketplace.payments WHERE id=%s',pid)=='PENDING'
        actor(counter);deny('22023',record,o,uuid4(),'COLLECTED',3000,digest('overwrite'));trusted()
    actor(counter);r=uuid4();x=one(record,o,r,'COLLECTED',3000,digest('collected'));assert one(record,o,r,'COLLECTED',3000,digest('collected'))==x;deny('42501',record,o,uuid4(),'COUNTED',3000,digest('same actor'))
    actor(receiver);one(record,o,uuid4(),'COUNTED',3000,digest('counted'));trusted();assert one(ready,o) is False
    actor(finance);r=uuid4();x=one(record,o,r,'FINANCE',3000,digest('matched'));assert x['stage']=='FINANCE_MATCHED';assert one(record,o,r,'FINANCE',3000,digest('matched'))==x;trusted()
    assert one(ready,o) is True
    assert one('SELECT payment_status FROM marketplace.payments WHERE id=%s',pid)=='CAPTURED'
    assert one('SELECT count(*) FROM marketplace.payment_events WHERE payment_id=%s AND NOT signature_verified',pid)==3
    assert one('SELECT count(*) FROM marketplace.commercial_capture_journal WHERE payment_id=%s',pid)==0
    assert one('SELECT count(*) FROM marketplace.commercial_payment_intents WHERE order_id=%s',o)==0
    assert one("SELECT sum(CASE side WHEN 'DEBIT' THEN observed_minor ELSE -observed_minor END) FROM marketplace.city_commercial_center_cash_postings WHERE order_id=%s",o)==0
    for m,operation in ((sm,'PACK'),(cm,'HANDOVER')):run("INSERT INTO marketplace.city_commercial_pickup_staff_authorizations(pickup_approval_id,organisation_member_id,operation,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 hour')",approval,m,operation,digest(operation))
    actor(seller);one(pack,o,uuid4(),digest('actual test pack'));actor(counter);deny('42501',handover,o,uuid4(),sha256(raw.encode()).hexdigest());r=uuid4();result=one(handover,o,r,raw);assert one(handover,o,r,raw)==result;trusted()
    assert one('SELECT order_status FROM marketplace.orders WHERE id=%s',o)=='DELIVERED'
    assert one('SELECT count(*) FROM marketplace.payments WHERE order_id=%s',o)==1
    deny('55000',"INSERT INTO marketplace.refunds(payment_id,order_id,amount,idempotency_key) VALUES(%s,%s,30,%s)",pid,o,'QA-CASH-'+str(uuid4()))
    print('PASS 0183 center cash test: canonical mutual exclusion digital/cash, collector/receiver/Finance independent count, discrepancy durable/frozen, matched cash event journal only, actual 0147 raw pickup handover, no extra payment, digital capture/refund/real cash')
