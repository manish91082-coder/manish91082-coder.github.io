"""Canonical actual disposable HOME COD lifecycle; distinct synthetic cash ledger."""
from uuid import uuid4
from hashlib import sha256
from review_local_errors import DBError
def exercise_cod_chain(db,o,contract,buyer,other,seller_actor,ops,tech,cash,amount,raw_proof,build):
    def run(s,*a):return db.execute(s,a)
    def one(s,*a):return run(s,*a).fetchone()[0]
    def reset():run('RESET ROLE');run("SELECT set_config('request.jwt.claim.sub','',true)")
    def actor(uid,role=None):reset();run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(uid));role and run('SET LOCAL ROLE '+role)
    def deny(code,s,*a):
        with db.transaction(force_rollback=True):
            try:run(s,*a)
            except DBError as e:assert e.sqlstate==code,(e.sqlstate,code,str(e))
            else:raise AssertionError('unexpected COD lifecycle success')
    reset()
    courier,receiver,finance=run("""SELECT cm.user_id,rm.user_id,c.finance_reviewer_id FROM marketplace.city_commercial_cash_channel_reviews c JOIN marketplace.organisation_members cm ON cm.id=c.collector_member_id JOIN marketplace.organisation_members rm ON rm.id=c.cash_receiver_member_id WHERE c.id=%s""",cash).fetchone()
    assert len({buyer,seller_actor,courier,receiver,finance,ops,tech})==7
    lot,slot,res,qty=run("SELECT lot_id,slot_id,stock_reservation_id,quantity FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=%s",o).fetchone()
    available=one('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot);capacity=one('SELECT remaining_quantity FROM marketplace.fulfilment_slot_capacity WHERE id=%s',slot)
    seal=sha256(b'test synthetic exact COD package seal').hexdigest()
    apply="SELECT marketplace.apply_home_cod_test_action(%s,%s,%s,%s,%s)"
    def packet(operation,user,amount=None,quantity=None,seal=None):
        reset();p=uuid4();e=sha256(('synthetic action '+operation+str(p)).encode()).hexdigest()
        run("""INSERT INTO marketplace.home_cod_test_action_packets(id,order_id,operation,actor_id,reviewer_id,amount_minor,quantity,seal_sha256,evidence_sha256,evidence_reference,expires_at)
         VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp()+interval '3 minutes')""",p,o,operation,user,ops,amount,quantity,seal,e,uuid4())
        return p
    def action(p,u,proof=None,use_ui=True):
        actor(u);r=uuid4()
        if use_ui:
            reset();operation,amt,q=run('SELECT operation,amount_minor,quantity FROM marketplace.home_cod_test_action_packets WHERE id=%s',p).fetchone()
            role='SELLER' if operation in ('PACK','OFFER') else 'COURIER' if operation in ('CUSTODY','COLLECT_HANDOVER') else 'DEPOT' if operation in ('DEPOSIT','COUNT') else 'FINANCE'
            from __main__ import cod_stage
            value,r=cod_stage(db,u,role,operation,o,p,cash,amt,q,tech,ops,build,proof);actor(u)
        else:value=one(apply,p,r,build,proof,True)
        assert value['test_only'] is True and value['real_cash_enabled'] is False and value['settlement_enabled'] is False
        assert one(apply,p,r,build,proof,True)['status']=='TEST_REPLAY';deny('22023',apply,p,uuid4(),build,proof,True)
        reset();return value
    receipt="SELECT marketplace.read_home_cod_test_receipt(%s)"
    with db.transaction(force_rollback=True):
        p=packet('PACK',seller_actor,quantity=qty,seal=seal)
        actor(other);deny('42501',apply,p,uuid4(),build,None,True)
        actor(seller_actor,'authenticated');deny('42501',apply,p,uuid4(),build,None,True)
        reset()
        # Existing generic paid path has no permission to progress this unpaid COD intent.
        assert one("SELECT marketplace.commercial_payment_ready_for_fulfilment(%s)",o) is False
        action(p,seller_actor)
        assert one("SELECT order_status FROM marketplace.orders WHERE id=%s",o)=='PACKED'
        p=packet('CUSTODY',courier,quantity=qty,seal=seal);actor(courier);deny('55000',apply,p,uuid4(),build,None,True);reset()
        action(packet('OFFER',seller_actor),seller_actor)
        wrong=packet('CUSTODY',courier,quantity=qty+1,seal=seal);actor(courier);deny('55000',apply,wrong,uuid4(),build,None,True);reset()
        with db.transaction(force_rollback=True):
            run("UPDATE marketplace.organisation_members SET membership_status='SUSPENDED' WHERE id=(SELECT collector_member_id FROM marketplace.city_commercial_cash_channel_reviews WHERE id=%s)",cash)
            actor(courier);deny('42501',apply,p,uuid4(),build,None,True);reset()
        action(p,courier)
        assignment=one("SELECT assignment_id FROM marketplace.city_commercial_home_courier_receipts WHERE order_id=%s",o)
        assert one("SELECT assignment_status FROM marketplace.partner_assignments WHERE id=%s",assignment)=='IN_PROGRESS'
        actor(buyer);assert one(receipt,o) is None;reset()
        short=packet('COLLECT_HANDOVER',courier,amount=amount-100)
        actor(courier);deny('55000',apply,short,uuid4(),build,raw_proof,True);reset()
        assert one("SELECT count(*) FROM marketplace.home_cod_test_customer_receipts WHERE order_id=%s",o)==0
        assert one("SELECT consumed_at IS NULL FROM marketplace.stock_reservations WHERE id=%s",res)
        collection=packet('COLLECT_HANDOVER',courier,amount=amount)
        actor(courier);deny('42501',apply,collection,uuid4(),build,'a'*64,True);reset()
        with db.transaction(force_rollback=True):
            run("INSERT INTO marketplace.home_cod_test_action_revocations(packet_id,reason_sha256) VALUES(%s,repeat('d',64))",collection)
            actor(courier);deny('42501',apply,collection,uuid4(),build,raw_proof,True);reset()
        # Atomic deliberate rollback immediately after collection/receipt/handover;
        # re-use same fixture afterward, not a separate manufactured order.
        with db.transaction(force_rollback=True):
            action(collection,courier,raw_proof,use_ui=False)
            assert one("SELECT count(*) FROM marketplace.home_cod_test_customer_receipts WHERE order_id=%s",o)==1
            assert one("SELECT order_status FROM marketplace.orders WHERE id=%s",o)=='DELIVERED'
        assert one("SELECT count(*) FROM marketplace.home_cod_test_customer_receipts WHERE order_id=%s",o)==0
        assert one("SELECT order_status FROM marketplace.orders WHERE id=%s",o)=='PACKED'
        assert one("SELECT consumed_at IS NULL FROM marketplace.stock_reservations WHERE id=%s",res)
        action(collection,courier,raw_proof)
        actor(buyer);r=one(receipt,o);from __main__ import cod_stage;reset();assert cod_stage(db,buyer,'BUYER','RECEIPT',o,None,cash,None,None,tech,ops,build)[0]==r;actor(buyer);assert r['amount_minor']==amount and r['status']=='TEST_SYNTHETIC_CASH_RECEIPT_NOT_FISCAL';actor(other);assert one(receipt,o) is None;reset()
        assert one("SELECT order_status FROM marketplace.orders WHERE id=%s",o)=='DELIVERED'
        assert one("SELECT assignment_status FROM marketplace.partner_assignments WHERE id=%s",assignment)=='COMPLETED'
        assert one("SELECT consumed_at IS NOT NULL AND released_at IS NULL FROM marketplace.stock_reservations WHERE id=%s",res)
        assert one("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",lot)==available and one("SELECT remaining_quantity FROM marketplace.fulfilment_slot_capacity WHERE id=%s",slot)==capacity
        assert one("SELECT count(*) FROM marketplace.inventory_movements WHERE reference_type='ORDER_LINE' AND reference_id=(SELECT order_line_id FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=%s) AND movement_type='DISPATCH'",o)==1
        assert one("SELECT count(*) FROM marketplace.payments WHERE order_id=%s",o)==0
        assert one("SELECT marketplace.commercial_payment_ready_for_fulfilment(%s)",o) is False
        with db.transaction(force_rollback=True):
            run("UPDATE marketplace.city_commercial_identity_proofs SET revoked_at=clock_timestamp() WHERE verified_user_id=%s",buyer)
            actor(buyer);assert one(receipt,o) is None;reset()
        # Different requests/packets for same stage never create a second receipt.
        duplicate=packet('COLLECT_HANDOVER',courier,amount=amount);actor(courier);deny('22023',apply,duplicate,uuid4(),build,raw_proof,True);reset()
        f=packet('FINANCE',finance);actor(finance);deny('55000',apply,f,uuid4(),build,None,True);reset()
        for shortfall in (100,0):
            with db.transaction(force_rollback=True):
                d=packet('DEPOSIT',receiver,amount=amount-shortfall)
                actor(courier);deny('42501',apply,d,uuid4(),build,None,True);reset()
                with db.transaction(force_rollback=True):
                    run("UPDATE marketplace.organisation_members SET membership_status='SUSPENDED' WHERE id=(SELECT cash_receiver_member_id FROM marketplace.city_commercial_cash_channel_reviews WHERE id=%s)",cash)
                    actor(receiver);deny('42501',apply,d,uuid4(),build,None,True);reset()
                action(d,receiver)
                action(packet('COUNT',receiver,amount=amount-shortfall),receiver)
                with db.transaction(force_rollback=True):
                    run("UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s AND platform_role='FINANCE' AND revoked_at IS NULL",finance)
                    actor(finance);deny('42501',apply,f,uuid4(),build,None,True);reset()
                outcome=action(f,finance)
                expected='TEST_DISCREPANCY_OPEN' if shortfall else 'TEST_MATCHED_NOT_SETTLED'
                assert outcome['status']==expected
                assert one("SELECT result FROM marketplace.home_cod_test_finance_reviews WHERE order_id=%s",o)==expected
                assert one("SELECT count(*) FROM marketplace.home_cod_test_custody_postings WHERE order_id=%s",o)==4
                assert one("""SELECT count(*) FROM (SELECT packet_id FROM marketplace.home_cod_test_custody_postings WHERE order_id=%s GROUP BY 1 HAVING sum(CASE side WHEN 'DEBIT' THEN amount_minor ELSE -amount_minor END)<>0)x""",o)==0
                assert one("SELECT count(*) FROM marketplace.payments WHERE order_id=%s",o)==0
                assert one("SELECT count(*) FROM marketplace.city_commercial_settlement_postings WHERE order_id=%s",o)==0
                print('PASS actual canonical TEST HOME COD '+expected+' independent courier/depot count/Finance, no settlement/payment')
        reset();assert one("SELECT count(*) FROM marketplace.home_cod_test_finance_reviews WHERE order_id=%s",o)==0
        print('PASS actual HOME COD atomic receipt + handover retry/rollback and immutable synthetic receipt once; no provider payment')
    reset();assert one("SELECT order_status FROM marketplace.orders WHERE id=%s",o)=='SELLER_ACCEPTED'
    assert one("SELECT count(*) FROM marketplace.home_cod_test_action_events WHERE order_id=%s",o)==0
    assert one("SELECT count(*) FROM marketplace.home_cod_test_customer_receipts WHERE order_id=%s",o)==0
    print('PASS entire TEST COD lifecycle rollback; exact original unpaid intent preserved for prior fixture')
