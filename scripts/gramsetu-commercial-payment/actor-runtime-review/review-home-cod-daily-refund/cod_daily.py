"""Actual multi-order same collector/shift HOME COD test-only day close."""
from uuid import uuid4
from hashlib import sha256
from secrets import token_hex
from review_local_errors import DBError,Jsonb
def exercise_cod_daily(db,o,contract,buyer,other,seller_actor,ops,tech,cash,amount,raw_proof,build):
    def run(s,*a):return db.execute(s,a)
    def one(s,*a):return run(s,*a).fetchone()[0]
    def reset():run('RESET ROLE');run("SELECT set_config('request.jwt.claim.sub','',true)")
    def actor(uid,role=None):reset();run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(uid));role and run('SET LOCAL ROLE '+role)
    def deny(code,s,*a):
        with db.transaction(force_rollback=True):
            try:run(s,*a)
            except DBError as e:assert e.sqlstate==code,(e.sqlstate,code,str(e))
            else:raise AssertionError('unexpected COD daily success')
    reset()
    courier,receiver,finance=run("""SELECT cm.user_id,rm.user_id,c.finance_reviewer_id FROM marketplace.city_commercial_cash_channel_reviews c JOIN marketplace.organisation_members cm ON cm.id=c.collector_member_id JOIN marketplace.organisation_members rm ON rm.id=c.cash_receiver_member_id WHERE c.id=%s""",cash).fetchone()
    scope,slot,addr,lot=run("SELECT home_scope_id,slot_id,address_review_id,lot_id FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=%s",o).fetchone()
    fee_rule=one("SELECT delivery_fee_refund_rule FROM marketplace.city_commercial_home_return_policies WHERE contract_id=%s",contract)
    # Two actual fee variants: first all matched, second one short deposit.
    shortage=100 if fee_rule=='ON_FULL_ORDER_RETURN' else 0
    def new_order():
        raw=token_hex(32);proof=sha256(raw.encode()).hexdigest();actor(buyer)
        q=one("SELECT marketplace.read_my_city_commercial_home_quote(%s,%s,%s,1)",scope,slot,addr)
        order=one("SELECT marketplace.submit_my_city_commercial_home_checkout(%s,%s,%s,1,%s,%s,true)",uuid4(),contract,addr,Jsonb(q),proof)
        actor(seller_actor);one("SELECT marketplace.accept_city_commercial_home_order(%s,%s,true)",order,uuid4());reset();return order,raw
    intent="SELECT marketplace.review_home_cod_test_intent(%s,%s,%s,%s,%s)"
    def intent_packet(order):
        reset();p=uuid4();run("""INSERT INTO marketplace.home_cod_test_intent_packets(id,order_id,cash_review_id,buyer_id,expected_minor,receipt_control_sha256,depot_control_sha256,daily_control_sha256,tech_id,ops_id,created_at,expires_at)
          VALUES(%s,%s,%s,%s,%s,repeat('a',64),repeat('d',64),repeat('1',64),%s,%s,clock_timestamp(),clock_timestamp()+interval '90 seconds')""",p,order,cash,buyer,amount,tech,ops);return p
    o2,raw2=new_order();o3,raw3=new_order();o4,raw4=new_order()
    p2,p3,p4=map(intent_packet,[o2,o3,o4])
    actor(buyer);assert one(intent,p2,uuid4(),amount,build,True)['status']=='TEST_INTENT_REVIEWED_NOT_PAYABLE';reset()
    with db.transaction(force_rollback=True):
        actor(buyer);assert one(intent,p3,uuid4(),amount,build,True)['status']=='TEST_INTENT_REVIEWED_NOT_PAYABLE'
        deny('55000',intent,p4,uuid4(),amount,build,True);reset()
        assert one("SELECT count(*) FROM marketplace.home_cod_test_intent_reviews WHERE cash_review_id=%s",cash)==3
        assert one("SELECT sum(amount_minor) FROM marketplace.home_cod_test_intent_reviews WHERE cash_review_id=%s",cash)==3*amount
    reset();assert one("SELECT count(*) FROM marketplace.home_cod_test_intent_reviews WHERE cash_review_id=%s",cash)==2
    print('PASS actual four canonical HOME orders, exact three-order/amount cap review, fourth denied, rollback third intent')
    apply="SELECT marketplace.apply_home_cod_test_action(%s,%s,%s,%s,%s)"
    def step(order,op,u,obs=None,qty=None,seal=None,proof=None):
        reset();p=uuid4()
        run("""INSERT INTO marketplace.home_cod_test_action_packets(id,order_id,operation,actor_id,reviewer_id,amount_minor,quantity,seal_sha256,evidence_sha256,evidence_reference,expires_at)
         VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp()+interval '1 minute')""",p,order,op,u,ops,obs,qty,seal,sha256(('TEST '+op+str(p)).encode()).hexdigest(),uuid4())
        actor(u);x=one(apply,p,uuid4(),build,proof,True);reset();return x
    for order,raw,short in [(o,raw_proof,0),(o2,raw2,shortage)]:
        seal=sha256(('TEST package '+str(order)).encode()).hexdigest()
        step(order,'PACK',seller_actor,qty=1,seal=seal);step(order,'OFFER',seller_actor);step(order,'CUSTODY',courier,qty=1,seal=seal)
        step(order,'COLLECT_HANDOVER',courier,obs=amount,proof=raw)
        step(order,'DEPOSIT',receiver,obs=amount-short);step(order,'COUNT',receiver,obs=amount-short)
        r=step(order,'FINANCE',finance);assert r['status']==('TEST_DISCREPANCY_OPEN' if short else 'TEST_MATCHED_NOT_SETTLED')
    assert one("SELECT count(*) FROM marketplace.home_cod_test_customer_receipts WHERE order_id IN(%s,%s)",o,o2)==2
    assert one("SELECT count(*) FROM marketplace.payments WHERE order_id IN(%s,%s)",o,o2)==0
    assert one("SELECT marketplace.home_cod_test_lane_review_current(%s)",cash)==(shortage==0)
    if shortage:
        actor(buyer);deny('55000',intent,p3,uuid4(),amount,build,True);reset()
        assert one("SELECT marketplace.city_commercial_home_order_payment_eligible(%s)",o3) is True
        print('PASS discrepancy freezes affected cash intent only; unrelated canonical online payment eligibility retained for third order')
    # Both accepted-unpaid non-COD orders remain independent, do not enter cash shift.
    snap=one("SELECT marketplace.home_cod_test_daily_snapshot(%s)",cash)
    assert snap['orders']==2 and snap['complete_count']==2 and snap['expected_minor']==2*amount and snap['collected_minor']==2*amount and snap['deposited_minor']==2*amount-shortage and snap['counted_minor']==2*amount-shortage
    assert snap['discrepant_count']==(1 if shortage else 0)
    # Natural shift close, no wall-clock override or financial event fabrication.
    seconds=one("SELECT greatest(0,extract(epoch FROM shift_closes_at-clock_timestamp())+0.05) FROM marketplace.city_commercial_cash_channel_reviews WHERE id=%s",cash)
    assert 0<=seconds<=46;run("SELECT pg_sleep(%s)",float(seconds))
    assert one("SELECT shift_closes_at<=clock_timestamp() FROM marketplace.city_commercial_cash_channel_reviews WHERE id=%s",cash)
    def daily_packet(snapshot_digest):
        p=uuid4();run("""INSERT INTO marketplace.home_cod_test_daily_packets(id,cash_review_id,finance_id,tech_id,ops_id,snapshot_sha256,counted_minor,synthetic_bank_evidence_sha256,evidence_reference,expires_at)
          VALUES(%s,%s,%s,%s,%s,%s,%s,repeat('9',64),%s,clock_timestamp()+interval '30 seconds')""",p,cash,finance,tech,ops,snapshot_digest,2*amount-shortage,uuid4());return p
    digest=one("SELECT encode(sha256(convert_to(marketplace.home_cod_test_daily_snapshot(%s)::text,'UTF8')),'hex')",cash)
    good,bad=daily_packet(digest),daily_packet('a'*64)
    close="SELECT marketplace.close_home_cod_test_day(%s,%s,%s,%s)"
    actor(other);deny('42501',close,good,uuid4(),build,True)
    actor(finance,'authenticated');deny('42501',close,good,uuid4(),build,True)
    actor(finance);deny('55000',close,bad,uuid4(),build,True)
    req=uuid4();result=one(close,good,req,build,True)
    expected='TEST_DAY_DISCREPANCY_OPEN' if shortage else 'TEST_DAY_MATCHED_NOT_SETTLED'
    assert result=={'status':expected,'test_only':True,'settled':False}
    assert one(close,good,req,build,True)==result;deny('22023',close,good,uuid4(),build,True);reset()
    assert one("SELECT snapshot FROM marketplace.home_cod_test_daily_closes WHERE cash_review_id=%s",cash)==snap
    print('PASS exact actual two-order day '+expected+'; aggregate receipt/collect/deposit/count/Finance current closure, wrong actor/digest/replay denied')
    if shortage:
        recover="SELECT marketplace.review_home_cod_test_daily_recovery(%s,%s)"
        actor(finance);assert one(recover,cash,build)['status']=='TEST_RECOVERY_INCOMPLETE';reset()
        # Separate independent synthetic correction evidence, no actual money
        # mutation; immutable original receipt and short observations unchanged.
        run("""INSERT INTO marketplace.home_cod_test_daily_corrections(order_id,cash_review_id,received_minor,counted_minor,receiver_id,finance_id,ops_id,correction_evidence_sha256,synthetic_bank_evidence_sha256,reference)
         VALUES(%s,%s,%s,%s,%s,%s,%s,repeat('5',64),repeat('6',64),%s)""",o2,cash,shortage,shortage,receiver,finance,ops,uuid4())
        actor(finance);assert one(recover,cash,build)['status']=='TEST_RETEST_REQUIRED';reset()
        correction_digest=one("SELECT encode(sha256(convert_to(jsonb_agg(to_jsonb(x) ORDER BY order_id)::text,'UTF8')),'hex') FROM marketplace.home_cod_test_daily_corrections x WHERE cash_review_id=%s",cash)
        run("""INSERT INTO marketplace.home_cod_test_daily_retests(cash_review_id,finance_id,tech_id,ops_id,correction_bundle_sha256,scoped_retest_sha256,reference)
          VALUES(%s,%s,%s,%s,%s,repeat('7',64),%s)""",cash,finance,tech,ops,correction_digest,uuid4())
        actor(finance);assert one(recover,cash,build)=={'status':'TEST_CORRECTION_RETEST_EVIDENCE_ONLY','reopen_allowed':False};reset()
        assert one("SELECT marketplace.home_cod_test_lane_review_current(%s)",cash) is False
        assert one("SELECT marketplace.home_cod_test_daily_snapshot(%s)",cash)==snap
        print('PASS append-only synthetic short deposit correction and separately reviewed retest evidence; no rewrite, no false reopen')
    from cod_refund import exercise_cod_refund
    exercise_cod_refund(db,o,buyer,other,seller_actor,receiver,finance,ops,cash,build,shortage)
    reset()
