"""Actual 0174 paid home order, sealed custody and buyer-held one-time proof."""
from hashlib import sha256
from uuid import uuid4
from review_local_errors import DBError

def exercise_city_commercial_home_fulfilment(db,f):
    def run(s,*a):return db.execute(s,a)
    def one(s,*a):return run(s,*a).fetchone()[0]
    def trusted():run('RESET ROLE')
    def actor(uid):trusted();run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(uid));run('SET LOCAL ROLE authenticated')
    def deny(code,s,*a):
        with db.transaction(force_rollback=True):
            try:run(s,*a)
            except DBError as e:assert e.sqlstate==code,(e.sqlstate,code,str(e))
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
    print('SKIP duplicate browser FULFILMENT; direct native actor RPCs below')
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
    # Actual 0219 failure path after assigned courier has custody. Synthetic
    # packet review only, fully rolled back before normal successful delivery.
    with db.transaction(force_rollback=True):
        recovery="SELECT marketplace.apply_my_city_commercial_home_recovery_packet(%s,%s,true)"
        recover_read="SELECT marketplace.read_my_city_commercial_home_recovery(%s)"
        fields="INSERT INTO marketplace.city_commercial_home_recovery_packets(id,order_id,assignment_id,operation,actor_id,independent_reviewer_id,reason,return_location_id,receiver_member_id,quantity,seal_sha256,private_evidence_reference,evidence_sha256,observed_at,expires_at) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '5 minutes')"
        ctx=run("SELECT a.pickup_location_id,s.counter_member_id,m.user_id FROM marketplace.city_commercial_home_checkout_orders h JOIN marketplace.city_commercial_offer_scopes s ON s.id=h.source_offer_scope_id JOIN marketplace.partner_pickup_site_approvals a ON a.id=s.pickup_approval_id JOIN marketplace.organisation_members m ON m.id=s.counter_member_id WHERE h.order_id=%s",o).fetchone()
        site,receiver_member,return_receiver=ctx
        def packet(op,who,reason=None,location=None,member=None,qty=1):
            trusted();id=uuid4();run(fields,id,o,assignment,op,who,ops,reason,location,member,qty,seal,uuid4(),digest('QA recovery '+str(id)));return id
        # Independent reviewer negative: packet itself expires, not merely slot/proof.
        # Only synthetic rows and canonical read-only projection are inspected.
        short=uuid4();run(fields.replace("interval '5 minutes'","interval '1 second'"),short,o,assignment,'FAILED_ATTEMPT',courier,ops,'PROOF_UNAVAILABLE',None,None,1,seal,uuid4(),digest('short-lived packet'))
        run('SELECT pg_sleep(1.1)');actor(courier);deny('55000',recovery,short,uuid4());trusted()
        # Finance/cash/receipt and liability tables must remain byte-identical during recovery.
        money_tables=('payments','refunds','commercial_payment_intents','commercial_capture_journal','commercial_refund_journal','city_commercial_center_cash_orders','city_commercial_center_cash_journal','city_commercial_center_cash_liability_receipts','city_commercial_cash_channel_action_reviews','city_commercial_cash_channel_action_revocations','city_commercial_settlement_postings','city_commercial_home_handovers','fulfilment_slot_holds')
        def finance_snapshot():
            return tuple(one("SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text),'[]'::jsonb) FROM marketplace."+t+" t") for t in money_tables)
        before_money=finance_snapshot()
        before=run("SELECT o.order_status,a.assignment_status,l.quantity_available,h.consumed_at,h.released_at,(SELECT count(*) FROM marketplace.payments WHERE order_id=o.id),(SELECT count(*) FROM marketplace.refunds WHERE order_id=o.id),(SELECT count(*) FROM marketplace.inventory_movements WHERE inventory_lot_id=l.id) FROM marketplace.orders o JOIN marketplace.city_commercial_home_checkout_orders c ON c.order_id=o.id JOIN marketplace.stock_reservations h ON h.id=c.stock_reservation_id JOIN marketplace.inventory_lots l ON l.id=c.lot_id JOIN marketplace.partner_assignments a ON a.order_id=o.id WHERE o.id=%s",o).fetchone()
        invalid=packet('FAILED_ATTEMPT',courier,'PROOF_EXPIRED')
        actor(courier);deny('55000',recovery,invalid,uuid4());trusted()
        invalid=packet('FAILED_ATTEMPT',courier,'BUYER_UNAVAILABLE',qty=2)
        actor(courier);deny('42501',recovery,invalid,uuid4());trusted()
        valid=packet('FAILED_ATTEMPT',courier,'PROOF_UNAVAILABLE')
        actor(other);deny('42501',recovery,valid,uuid4());assert one(recover_read,o) is None;trusted()
        with db.transaction(force_rollback=True):
            run("INSERT INTO marketplace.city_commercial_home_recovery_packet_revocations(packet_id,reason_sha256) VALUES(%s,%s)",valid,digest('revoked'))
            actor(courier);deny('55000',recovery,valid,uuid4());trusted()
        # 0247: current still-eligible slot, independently reviewed failure.
        # Separate rollback branch; original expired-failure and successful
        # delivery tests below remain untouched.
        import os
        fixed=os.environ.get('GS_EXPECT_HOME_RECOVERY_0247')=='1'
        work="SELECT marketplace.list_my_city_commercial_home_work(%s,20)"
        def queue_row(uid,role):
            actor(uid);q=one(work,role);assert q['actor_id']==str(uid) and q['mode']=='test'
            return next((x for x in q['rows'] if x['order_id']==str(o)),None)
        clean=queue_row(courier,'COURIER')
        assert clean['action']=='HANDOVER' and 'recovery_status' not in clean
        assert queue_row(buyer,'BUYER')['order_status']=='PACKED'
        assert queue_row(other,'COURIER') is None
        trusted()
        with db.transaction(force_rollback=True):
            initial_snapshot=finance_snapshot()
            def verify_recovery(state):
                # Exact canonical action/status for formerly eligible courier.
                row=queue_row(courier,'COURIER')
                assert row is not None and row['order_status']=='PACKED'
                assert row['action']==('NONE' if fixed else 'HANDOVER')
                assert row.get('recovery_status')==(state if fixed else None)
                assert one(destination,o) is None
                assert one(recover_read,o)['status']==state
                for uid,role in [(buyer,'BUYER'),(seller,'SELLER')]:
                    row=queue_row(uid,role);assert row is not None and row['action']=='NONE'
                    assert row.get('recovery_status')==(state if fixed else None)
                assert queue_row(other,'COURIER') is None;assert queue_row(other,'BUYER') is None
                trusted();assert finance_snapshot()==initial_snapshot
            actor(courier);rq=uuid4();assert one(recovery,valid,rq)['operation']=='FAILED_ATTEMPT'
            assert one(recovery,valid,rq)['replayed'] is True
            verify_recovery('FAILED_HELD')
            ret_offer=packet('RETURN_OFFER',courier,None,site,receiver_member)
            actor(courier);rr=uuid4();assert one(recovery,ret_offer,rr)['operation']=='RETURN_OFFER'
            verify_recovery('RETURN_OFFERED_HELD')
            ret_receive=packet('RETURN_RECEIVED',return_receiver,None,site,receiver_member)
            actor(return_receiver);rr=uuid4();assert one(recovery,ret_receive,rr)['operation']=='RETURN_RECEIVED'
            verify_recovery('RETURNED_TO_SOURCE_HELD')
            print('PASS 0247 fixed held recovery queue NONE in all authorized roles; no finance/hold change' if fixed else 'REPRODUCED current 46f held failure still advertises HANDOVER; destination denied and money unchanged')
        trusted()
        assert queue_row(courier,'COURIER')==clean;trusted()
        # Expired slot still allows recording failure, not delivery.
        run("UPDATE marketplace.fulfilment_slot_capacity SET closes_at=clock_timestamp()-interval '1 second' WHERE id=%s",slot)
        expired=packet('FAILED_ATTEMPT',courier,'PROOF_EXPIRED')
        actor(courier);rq=uuid4();result=one(recovery,expired,rq);assert result['operation']=='FAILED_ATTEMPT' and result['stock_held'] and not result['fee_created'] and not result['cash_posted']
        assert one(recovery,expired,rq)['replayed'] is True;deny('22023',recovery,expired,uuid4())
        assert one(destination,o) is None;assert one(recover_read,o)['status']=='FAILED_HELD';trusted()
        # A raw direct canonical handover append must also deny; no stock touched.
        deny('55000',"INSERT INTO marketplace.city_commercial_home_handovers(order_id,actor_user_id,request_id,stock_reservation_id,address_review_id,evidence_sha256) SELECT order_id,%s,%s,stock_reservation_id,address_review_id,%s FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=%s",courier,uuid4(),digest('blocked handover'),o)
        ret_receive=packet('RETURN_RECEIVED',return_receiver,None,site,receiver_member)
        actor(return_receiver);deny('55000',recovery,ret_receive,uuid4());trusted()
        ret_offer=packet('RETURN_OFFER',courier,None,site,receiver_member)
        actor(courier);ref=uuid4();assert one(recovery,ret_offer,ref)['operation']=='RETURN_OFFER';trusted()
        ret_receive=packet('RETURN_RECEIVED',return_receiver,None,site,receiver_member)
        actor(courier);deny('42501',recovery,ret_receive,uuid4());trusted()
        actor(return_receiver);ref=uuid4();assert one(recovery,ret_receive,ref)['operation']=='RETURN_RECEIVED';assert one(recovery,ret_receive,ref)['replayed'] is True;trusted()
        actor(buyer);state=one(recover_read,o);assert state['status']=='RETURNED_TO_SOURCE_HELD' and state['manual_ops_review_required'] and not state['cash_posted'];actor(other);assert one(recover_read,o) is None;trusted()
        after=run("SELECT o.order_status,a.assignment_status,l.quantity_available,h.consumed_at,h.released_at,(SELECT count(*) FROM marketplace.payments WHERE order_id=o.id),(SELECT count(*) FROM marketplace.refunds WHERE order_id=o.id),(SELECT count(*) FROM marketplace.inventory_movements WHERE inventory_lot_id=l.id) FROM marketplace.orders o JOIN marketplace.city_commercial_home_checkout_orders c ON c.order_id=o.id JOIN marketplace.stock_reservations h ON h.id=c.stock_reservation_id JOIN marketplace.inventory_lots l ON l.id=c.lot_id JOIN marketplace.partner_assignments a ON a.order_id=o.id WHERE o.id=%s",o).fetchone()
        assert after==before and after[0]=='PACKED' and after[1]=='IN_PROGRESS' and after[3] is None and after[4] is None
        assert one("SELECT count(*) FROM marketplace.city_commercial_home_recovery_events WHERE order_id=%s",o)==3
        assert finance_snapshot()==before_money
        print('PASS independent 0219 expired packet deny and exact cash/payment/refund/settlement/slot-hold/handovers row parity')
        print('PASS 0219 assigned expired proof failure, foreign/wrong qty/revocation/replay denial, blocked handover and destination, independently accepted return custody, exact unchanged stock/order/assignment/payment/refund/movement journal')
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
