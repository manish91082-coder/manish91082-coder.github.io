"""Separate synthetic COD refund receipt after canonical physical return."""
from uuid import uuid4
from hashlib import sha256
from review_local_errors import DBError
def exercise_cod_refund(db,order,buyer,other,seller_actor,receiver,finance,ops,cash,build,shortage):
    def run(s,*a):return db.execute(s,a)
    def one(s,*a):return run(s,*a).fetchone()[0]
    def reset():run('RESET ROLE');run("SELECT set_config('request.jwt.claim.sub','',true)")
    def actor(uid,role=None):reset();run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(uid));role and run('SET LOCAL ROLE '+role)
    def deny(code,s,*a):
        with db.transaction(force_rollback=True):
            try:run(s,*a)
            except DBError as e:assert e.sqlstate==code,(e.sqlstate,code,str(e))
            else:raise AssertionError('unexpected COD refund success')
    reset()
    with db.transaction(force_rollback=True):
        center=one("""SELECT m.user_id FROM marketplace.city_commercial_home_checkout_orders h JOIN marketplace.city_commercial_home_return_policies p ON p.contract_id=h.contract_id JOIN marketplace.city_commercial_home_return_staff st ON st.policy_id=p.id AND st.operation='RECEIVE' JOIN marketplace.organisation_members m ON m.id=st.member_id WHERE h.order_id=%s""",order)
        ret=uuid4();req="SELECT marketplace.request_my_city_commercial_home_return(%s,%s,1,'WRONG_ITEM',true)"
        actor(other,'authenticated');deny('42501',req,order,ret)
        actor(buyer,'authenticated');assert one(req,order,ret)==ret;assert one(req,order,ret)==ret;reset()
        def stage(op,uid,condition=None):
            pkt=uuid4();run("""INSERT INTO marketplace.city_commercial_home_return_action_packets(id,return_id,operation,actor_id,quantity,condition,private_reviewed_evidence_reference,evidence_sha256,valid_until)
                 VALUES(%s,%s,%s,%s,1,%s,%s,%s,clock_timestamp()+interval '1 hour')""",pkt,ret,op,uid,condition,uuid4(),sha256(('TEST COD RETURN '+op+str(pkt)).encode()).hexdigest())
            act="SELECT marketplace.apply_my_city_commercial_home_return_packet(%s,true)"
            actor(uid,'authenticated');r=one(act,pkt);assert r['returnId']==str(ret) and r['testOnly'];assert one(act,pkt)==r;reset()
        stage('SELLER_REVIEW',seller_actor);stage('CENTER_RECEIPT',center,'WRONG_ITEM')
        assert one("SELECT marketplace.city_commercial_home_return_received_current(%s)",ret) is True
        assert one("SELECT count(*) FROM marketplace.return_receipts WHERE return_id=%s",ret)==1
        assert one("SELECT jsonb_build_array(l.quantity_received,l.quantity_available,l.lot_status) FROM marketplace.return_receipts r JOIN marketplace.inventory_lots l ON l.id=r.quarantine_lot_id WHERE r.return_id=%s",ret)==[1,0,'QUARANTINE']
        # Existing provider refund quote cannot be reused for a cash liability.
        actor(finance,'authenticated');deny('P0002',"SELECT marketplace.quote_my_city_commercial_home_refund(%s,'FINANCE')",ret);reset()
        original=one("SELECT receipt_id FROM marketplace.home_cod_test_customer_receipts WHERE order_id=%s",order)
        amount=one("""SELECT (c.seller_per_unit_minor+c.commission_per_unit_minor+c.merchant_per_unit_minor+c.tax_per_unit_minor)*r.quantity+CASE WHEN p.delivery_fee_refund_rule='ON_FULL_ORDER_RETURN' AND r.quantity=h.quantity THEN c.delivery_partner_fee_minor+c.merchant_delivery_fee_minor ELSE 0 END FROM marketplace.city_commercial_home_checkout_orders h JOIN marketplace.city_commercial_home_contracts c ON c.id=h.contract_id JOIN marketplace.city_commercial_home_return_requests r ON r.order_id=h.order_id JOIN marketplace.city_commercial_home_return_policies p ON p.id=r.policy_id WHERE h.order_id=%s""",order)
        def packet(a):
            p=uuid4();run("""INSERT INTO marketplace.home_cod_test_refund_packets(id,order_id,return_id,buyer_id,receiver_id,finance_id,ops_id,amount_minor,original_receipt_id,identity_review_sha256,disbursement_test_evidence_sha256,evidence_reference,expires_at)
              VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,repeat('8',64),repeat('9',64),%s,clock_timestamp()+interval '1 minute')""",p,order,ret,buyer,receiver,finance,ops,a,original,uuid4());return p
        p=packet(amount);bad=packet(amount+100);rec="SELECT marketplace.record_home_cod_test_refund_receipt(%s,%s,%s,true)"
        actor(other);deny('42501',rec,p,uuid4(),build);actor(receiver,'authenticated');deny('42501',rec,p,uuid4(),build)
        actor(receiver);request=uuid4()
        if shortage:
            deny('42501',rec,p,request,build);reset();assert one("SELECT count(*) FROM marketplace.home_cod_test_refund_receipts WHERE order_id=%s",order)==0
            print('PASS actual COD physical return quarantine retained on discrepancy day; synthetic cash refund receipt denied')
        else:
            deny('55000',rec,bad,uuid4(),build);x=one(rec,p,request,build);assert x=={'status':'TEST_REFUND_RECEIPT_ONLY','test_only':True,'disbursement_enabled':False,'amount_minor':amount}
            assert one(rec,p,request,build)==x;deny('22023',rec,p,uuid4(),build)
            reset();assert one("SELECT count(*) FROM marketplace.home_cod_test_refund_receipts WHERE order_id=%s AND original_receipt_id=%s",order,original)==1
            with db.transaction(force_rollback=True):
                run("UPDATE marketplace.organisation_members SET membership_status='SUSPENDED' WHERE id=(SELECT cash_receiver_member_id FROM marketplace.city_commercial_cash_channel_reviews WHERE id=%s)",cash)
                actor(receiver);deny('42501',rec,p,request,build);reset()
            print('PASS actual original COD liability + physical return quarantine, exact fee/quantity, synthetic refund receipt once, wrong role/amount/replay/revocation denied')
        reset();assert one("SELECT count(*) FROM marketplace.payments WHERE order_id=%s",order)==0
        assert one("SELECT count(*) FROM marketplace.refunds WHERE order_id=%s",order)==0
        assert one("SELECT return_status FROM marketplace.returns WHERE id=%s",ret)=='RECEIVED'
    reset();assert one("SELECT count(*) FROM marketplace.home_cod_test_refund_receipts WHERE order_id=%s",order)==0
    print('PASS separate COD refund receipt branch rollback; no real disbursement/provider refund or automatic return close')
