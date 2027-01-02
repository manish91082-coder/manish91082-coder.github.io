"""0186 actual canonical center cash: reviewed packet-only actor/UI regression."""
from hashlib import sha256
from uuid import uuid4
import psycopg
from gramsetu_city_commercial_center_cash_ui_browser_test import exercise_city_commercial_center_cash_ui

def exercise_city_commercial_center_cash_packets(db,f):
    def run(s,*a):return db.execute(s,a)
    def one(s,*a):return run(s,*a).fetchone()[0]
    def trusted():run('RESET ROLE')
    def actor(uid):trusted();run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(uid));run('SET LOCAL ROLE authenticated')
    def deny(code,s,*a):
        with db.transaction(force_rollback=True):
            try:run(s,*a)
            except psycopg.Error as e:assert e.sqlstate==code,(e.sqlstate,code,str(e))
            else:raise AssertionError('unexpected cash packet success')
    def digest(s):return sha256(('SYNTHETIC PACKET '+s).encode()).hexdigest()
    o,buyer,other,seller,sm,counter,cm,finance,ops,scope,approval,partner,raw=(f[k] for k in ('order','buyer','other','seller_actor','seller_member','counter_actor','counter_member','finance','ops','scope','approval','partner_org','raw'))
    trusted();receiver=uuid4();run('INSERT INTO neon_auth."user"(id) VALUES(%s)',receiver);rm=one("INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status) VALUES(%s,%s,'PARTNER_OPERATOR','ACTIVE') RETURNING id",partner,receiver)
    grant=one("INSERT INTO marketplace.city_commercial_center_cash_authorizations(offer_scope_id,pickup_approval_id,collector_member_id,receiver_member_id,finance_reviewer_id,ops_approver_id,cash_policy_sha256,max_amount_minor,approved_at,valid_until) VALUES(%s,%s,%s,%s,%s,%s,%s,10000,clock_timestamp(),clock_timestamp()+interval '1 hour') RETURNING id",scope,approval,cm,rm,finance,ops,digest('policy'))
    choose='SELECT marketplace.choose_my_city_commercial_center_cash(%s,%s,%s,true)';rawrecord='SELECT marketplace.record_city_commercial_center_cash(%s,%s,%s,%s,%s,true)';apply='SELECT marketplace.apply_my_city_commercial_center_cash_packet(%s,%s,true)';ready='SELECT marketplace.commercial_payment_ready_for_fulfilment(%s)';claim='SELECT marketplace.commercial_gateway_claim_intent(%s,%s,%s,%s)'
    account=one('SELECT a.provider_account_id FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.commercial_merchant_seller_scopes s ON s.id=c.merchant_scope_id JOIN marketplace.commercial_merchant_accounts a ON a.id=s.merchant_account_id WHERE c.order_id=%s',o)
    actor(other);deny('42501',choose,o,grant,uuid4());actor(buyer);deny('55000',choose,o,grant,uuid4());trusted();run('UPDATE marketplace.city_commercial_center_cash_authorizations SET enabled=true WHERE id=%s',grant)
    from gramsetu_city_commercial_center_cash_release_test import prepare_city_commercial_cash_release_contract, exercise_city_commercial_cash_liability_receipt
    prepared=prepare_city_commercial_cash_release_contract(db,f,rm)
    with db.transaction(force_rollback=True):
        bound=one(claim,buyer,o,account,'test')
        run("SELECT marketplace.commercial_gateway_mark_ambiguous(%s,%s,%s,%s,%s)",bound['paymentId'],bound['claimId'],account,'test',None)
        from gramsetu_city_commercial_ops_health_test import exercise_city_commercial_ops_health
        exercise_city_commercial_ops_health(db,dict(f,order=o),'PROVIDER_INTENT_REVIEW')
        actor(buyer);deny('55000',choose,o,grant,uuid4());trusted()
    exercise_city_commercial_center_cash_ui(db,dict(order=o,actor=buyer,other=other,stage='BUYER',packet=None));trusted()
    pid=one('SELECT payment_id FROM marketplace.city_commercial_center_cash_orders WHERE order_id=%s',o);assert pid is not None
    assert one('SELECT count(*) FROM marketplace.payments WHERE order_id=%s',o)==1
    run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(finance))
    deny('55000','SELECT marketplace.issue_city_commercial_center_cash_liability_receipt(%s,%s,%s,%s,true)',o,prepared['policy'],uuid4(),digest('premature liability'))
    deny('55000',claim,buyer,o,account,'test');assert one(ready,o) is False
    actor(counter);deny('42501',rawrecord,o,uuid4(),'COLLECTED',3000,digest('fabricated'));trusted()
    def packet(stage,who,amount,reviewer=ops):
        trusted();return one("INSERT INTO marketplace.city_commercial_center_cash_review_packets(order_id,stage,expected_actor,observed_minor,evidence_sha256,private_evidence_reference,independent_reviewer_id,reviewed_at,expires_at) VALUES(%s,%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '10 minutes') RETURNING id",o,stage,who,amount,digest(stage+str(uuid4())),uuid4(),reviewer)
    # Wrong stage actor, self-review, and predecessor missing cannot provision.
    with db.transaction(force_rollback=True):
        try:packet('COUNTED',receiver,3000)
        except psycopg.Error as e:assert e.sqlstate=='55000'
        else:raise AssertionError('count before collection permitted')
    with db.transaction(force_rollback=True):
        try:packet('COLLECTED',counter,3000,counter)
        except psycopg.Error:pass
        else:raise AssertionError('self review permitted')
    with db.transaction(force_rollback=True):
        for stage,who in [('COLLECTED',counter),('COUNTED',receiver),('FINANCE',finance)]:
            p=packet(stage,who,2900);actor(who);v=one(apply,p,uuid4());trusted()
        assert v['stage']=='FINANCE_DISCREPANCY' and not one(ready,o)
        from gramsetu_city_commercial_ops_health_test import exercise_city_commercial_ops_health
        exercise_city_commercial_ops_health(db,dict(f,order=o),'CASH_DISCREPANCY')
        assert one('SELECT payment_status FROM marketplace.payments WHERE id=%s',pid)=='PENDING'
        deny('55000',"UPDATE marketplace.stock_reservations SET released_at=clock_timestamp(),release_reason='ORDER_TERMINATED' WHERE id=(SELECT stock_reservation_id FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s)",o)
    # Exact current reviewed packet and assigned actor only; revoked packet denied.
    p=packet('COLLECTED',counter,3000);actor(other);deny('42501',apply,p,uuid4());trusted()
    with db.transaction(force_rollback=True):
        run('UPDATE marketplace.city_commercial_center_cash_review_packets SET revoked_at=clock_timestamp() WHERE id=%s',p);actor(counter);deny('55000',apply,p,uuid4());trusted()
    exercise_city_commercial_center_cash_ui(db,dict(order=o,actor=counter,other=other,stage='COLLECTED',packet=p));trusted()
    app=one('SELECT request_id FROM marketplace.city_commercial_center_cash_packet_applications WHERE packet_id=%s',p);actor(counter);assert one(apply,p,app)['stage']=='COLLECTED';deny('22023',apply,p,uuid4());trusted();assert not one(ready,o)
    p=packet('COUNTED',receiver,3000);exercise_city_commercial_center_cash_ui(db,dict(order=o,actor=receiver,other=other,stage='COUNTED',packet=p));trusted();assert not one(ready,o)
    p=packet('FINANCE',finance,3000);exercise_city_commercial_center_cash_ui(db,dict(order=o,actor=finance,other=other,stage='FINANCE',packet=p));trusted();assert one(ready,o)
    assert one('SELECT count(*) FROM marketplace.city_commercial_center_cash_packet_applications a JOIN marketplace.city_commercial_center_cash_review_packets p ON p.id=a.packet_id WHERE p.order_id=%s',o)==3
    assert one('SELECT count(*) FROM marketplace.payment_events WHERE payment_id=%s AND NOT signature_verified',pid)==3
    assert one('SELECT count(*) FROM marketplace.commercial_capture_journal WHERE payment_id=%s',pid)==0
    for m,operation in ((sm,'PACK'),(cm,'HANDOVER')):run("INSERT INTO marketplace.city_commercial_pickup_staff_authorizations(pickup_approval_id,organisation_member_id,operation,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 hour')",approval,m,operation,digest(operation))
    actor(seller);one('SELECT marketplace.pack_city_commercial_pickup(%s,%s,%s,true)',o,uuid4(),digest('pack'));actor(counter);one('SELECT marketplace.handover_city_commercial_pickup(%s,%s,%s,true)',o,uuid4(),raw);trusted();assert one('SELECT order_status FROM marketplace.orders WHERE id=%s',o)=='DELIVERED'
    assert one('SELECT count(*) FROM marketplace.payments WHERE order_id=%s',o)==1
    exercise_city_commercial_cash_liability_receipt(db,f,prepared)
    from gramsetu_city_commercial_customer_receipt_test import exercise_city_commercial_customer_receipt
    with db.transaction(force_rollback=True):
        exercise_city_commercial_customer_receipt(db,o,buyer,other,'PICKUP',3000)
    trusted()
    print('PASS 0186 exact reviewed packet-only center cash and four actual browser roles, direct raw action denied, mismatch freeze and independent canonical pickup delivery')
