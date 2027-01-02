"""Actual canonical accepted unpaid HOME order; detached TEST intent only."""
from uuid import uuid4
from hashlib import sha256
from review_local_errors import DBError,Jsonb
def exercise_cod_intent(db,o,contract,buyer,other,seller_actor,verifier,ops,raw_proof):
    def run(s,*a):return db.execute(s,a)
    def one(s,*a):return run(s,*a).fetchone()[0]
    def reset():run('RESET ROLE');run("SELECT set_config('request.jwt.claim.sub','',true)")
    def principal(uid,role=None):reset();run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(uid));role and run('SET LOCAL ROLE '+role)
    def deny(code,s,*a):
        with db.transaction(force_rollback=True):
            try:run(s,*a)
            except DBError as e:assert e.sqlstate==code,(e.sqlstate,code,str(e))
            else:raise AssertionError('unexpected intent success')
    build='6eb3f10a0b12686c86c6b6815a8db04aa4592bb6';reset()
    with db.transaction(force_rollback=True):
        assert one("SELECT order_status FROM marketplace.orders WHERE id=%s",o)=='SELLER_ACCEPTED'
        dispatch=one("""INSERT INTO marketplace.city_commercial_home_dispatch_authorizations(contract_id,seller_member_id,courier_admission_id,verifier_id,ops_id,custody_policy_sha256,approved_at,valid_until,enabled)
          SELECT h.contract_id,m.id,d.id,%s,%s,repeat('d',64),clock_timestamp(),clock_timestamp()+interval '30 minutes',true FROM marketplace.city_commercial_home_checkout_orders h JOIN marketplace.organisation_members m ON m.organisation_id=h.seller_org_id AND m.user_id=%s JOIN marketplace.city_commercial_delivery_admissions d ON d.partner_profile_id=h.delivery_partner_id WHERE h.order_id=%s RETURNING id""",verifier,ops,seller_actor,o)
        policy,finance=run("SELECT p.id,c.finance_reviewer_id FROM marketplace.city_commercial_home_contracts c JOIN marketplace.city_commercial_home_return_policies p ON p.contract_id=c.id WHERE c.id=%s",contract).fetchone()
        # Same existing independently reviewed return staff setup from the
        # canonical aftercare fixture, before initial COD review. No role grants.
        center_org=one("SELECT loc.organisation_id FROM marketplace.city_commercial_home_checkout_orders h JOIN marketplace.city_commercial_offer_scopes s ON s.id=h.source_offer_scope_id JOIN marketplace.partner_pickup_site_approvals pa ON pa.id=s.pickup_approval_id JOIN marketplace.inventory_locations loc ON loc.id=pa.pickup_location_id WHERE h.order_id=%s",o)
        seller_org=one("SELECT seller_org_id FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=%s",o)
        center=one("SELECT user_id FROM marketplace.organisation_members WHERE organisation_id=%s AND membership_status='ACTIVE' AND member_role IN('OWNER','ADMIN','INVENTORY_OPERATOR','PARTNER_OPERATOR') AND user_id<>%s ORDER BY user_id LIMIT 1",center_org,seller_actor)
        for user,organisation,operation in [(seller_actor,seller_org,'REVIEW'),(center,center_org,'RECEIVE')]:
            run("INSERT INTO marketplace.city_commercial_home_return_staff(policy_id,member_id,operation,approval_sha256,valid_until) SELECT %s,id,%s,%s,clock_timestamp()+interval '1 day' FROM marketplace.organisation_members WHERE user_id=%s AND organisation_id=%s",policy,operation,sha256(('TEST '+operation).encode()).hexdigest(),user,organisation)
        bundle=one("SELECT marketplace.city_commercial_home_release_bundle(%s,%s,%s)",contract,dispatch,policy)
        evidence={k:{'reference':str(uuid4()),'sha256':sha256(('TEST '+k).encode()).hexdigest()} for k in ('SELLER_LEGAL_TAX','MERCHANT_PROVIDER_BANK','PRICE_FEES_AGREEMENT','DELIVERY_SITE_CAPACITY','SOURCE_CUSTODY_PACKAGING','PRIVATE_ADDRESS_ACCESS','FAILED_DELIVERY_AND_RECOVERY','RETURN_REFUND_AFTERCARE','HOSTED_SECURITY_REAL_DEVICE_QA','OPS_FINANCE_HANDOVER')}
        release=one("""INSERT INTO marketplace.city_commercial_home_release_reviews(contract_id,dispatch_authorization_id,return_policy_id,mode,bundle_sha256,build_sha,evidence,private_review_reference,verifier_id,finance_id,ops_id,reviewed_at,expires_at)
          VALUES(%s,%s,%s,'test',%s,%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '12 minutes') RETURNING id""",contract,dispatch,policy,bundle,build,Jsonb(evidence),uuid4(),verifier,finance,ops)
        tech=uuid4();run('INSERT INTO neon_auth."user"(id) VALUES(%s)',tech);run("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'SUPER_ADMIN')",tech)
        cash=one("""INSERT INTO marketplace.city_commercial_cash_channel_reviews(mode,channel,offer_scope_id,home_review_id,home_scope_id,home_contract_id,home_route_id,home_slot_id,courier_admission_id,coverage_review_id,collection_location_id,reconciliation_location_id,cash_collecting_org_id,cash_liability_org_id,receipt_issuer_org_id,refund_liability_org_id,collector_member_id,cash_receiver_member_id,finance_reviewer_id,ops_approver_id,tech_reviewer_id,pincode,database_name,build_sha,terms_sha256,max_order_minor,max_shift_minor,max_shift_orders,shift_opens_at,shift_closes_at,private_ledger_reference,ledger_binding_sha256,private_release_reference,release_evidence_sha256,legal_fiscal_sha256,cash_custody_sha256,failed_attempt_sha256,cash_refund_sha256,bank_reconciliation_sha256,valid_until)
          SELECT 'test','HOME_COD',s.id,r.id,h.id,c.id,h.home_route_id,c.slot_id,co.id,cv.id,co.inventory_location_id,pa.pickup_location_id,co.organisation_id,m.organisation_id,c.seller_org_id,c.seller_org_id,cm.id,m.id,c.finance_reviewer_id,c.ops_approver_id,%s,cv.pincode,current_database(),r.build_sha,h.home_terms_sha256,5000,9600,3,clock_timestamp()+interval '1 second',clock_timestamp()+interval '4 minutes',%s,repeat('a',64),%s,repeat('b',64),repeat('c',64),repeat('d',64),repeat('e',64),repeat('f',64),repeat('1',64),clock_timestamp()+interval '8 minutes'
          FROM marketplace.city_commercial_home_release_reviews r JOIN marketplace.city_commercial_home_contracts c ON c.id=r.contract_id JOIN marketplace.city_commercial_home_quote_scopes h ON h.id=c.home_scope_id JOIN marketplace.city_commercial_offer_scopes s ON s.id=h.source_offer_scope_id JOIN marketplace.partner_pickup_site_approvals pa ON pa.id=s.pickup_approval_id JOIN marketplace.organisation_members m ON m.id=s.counter_member_id JOIN marketplace.city_commercial_home_dispatch_authorizations da ON da.id=r.dispatch_authorization_id JOIN marketplace.city_commercial_delivery_admissions co ON co.id=da.courier_admission_id JOIN marketplace.organisation_members cm ON cm.organisation_id=co.organisation_id AND cm.user_id=co.actor_user_id JOIN marketplace.city_commercial_delivery_coverage_approvals ca ON ca.service_area_id=h.delivery_service_area_id JOIN marketplace.city_commercial_delivery_coverage_reviews cv ON cv.id=ca.review_id WHERE r.id=%s RETURNING id""",tech,uuid4(),uuid4(),release)
        amount=one("SELECT amount_minor FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=%s",o)
        packet=uuid4();run("""INSERT INTO marketplace.home_cod_test_intent_packets(id,order_id,cash_review_id,buyer_id,expected_minor,receipt_control_sha256,depot_control_sha256,daily_control_sha256,tech_id,ops_id,created_at,expires_at)
         VALUES(%s,%s,%s,%s,%s,repeat('a',64),repeat('d',64),repeat('1',64),%s,%s,clock_timestamp(),clock_timestamp()+interval '6 minutes')""",packet,o,cash,buyer,amount,tech,ops)
        run('SELECT pg_sleep(1.1)')
        intent="SELECT marketplace.review_home_cod_test_intent(%s,%s,%s,%s,%s)"
        request=uuid4()
        principal(other);deny('42501',intent,packet,request,amount,build,True)
        principal(buyer,'authenticated');deny('42501',intent,packet,request,amount,build,True)
        principal(buyer);deny('42501',intent,packet,request,amount+1,build,True);deny('42501',intent,packet,request,amount,'a'*40,True)
        from __main__ import cod_stage
        v,request=cod_stage(db,buyer,'BUYER','INTENT',o,packet,cash,amount,None,tech,ops,build)
        assert v=={'status':'TEST_INTENT_REVIEWED_NOT_PAYABLE','test_only':True,'sale_ready':False,'cash_enabled':False,'receipt_enabled':False,'delivery_enabled':False,'ledger_enabled':False}
        assert one(intent,packet,request,amount,build,True)['test_only'] is True
        deny('22023',intent,packet,uuid4(),amount,build,True)
        reset();assert one("SELECT count(*) FROM marketplace.home_cod_test_intent_reviews WHERE order_id=%s",o)==1
        assert one("SELECT count(*) FROM marketplace.payments WHERE order_id=%s",o)==0
        assert one("SELECT order_status FROM marketplace.orders WHERE id=%s",o)=='SELLER_ACCEPTED'
        deny('55000',"INSERT INTO marketplace.payments(order_id,payment_provider,amount,payment_status,idempotency_key) VALUES(%s,'RAZORPAY',32,'PENDING',%s)",o,'QA-REVIEW-EXCLUSION-'+str(uuid4()))
        with db.transaction(force_rollback=True):
            run("INSERT INTO marketplace.home_cod_test_intent_revocations(packet_id,reason_sha256) VALUES(%s,repeat('e',64))",packet)
            principal(buyer);deny('42501',intent,packet,request,amount,build,True);reset()
        assert one("SELECT count(*) FROM marketplace.commercial_capture_journal WHERE payment_id IN(SELECT id FROM marketplace.payments WHERE order_id=%s)",o)==0
        assert one("SELECT count(*) FROM marketplace.city_commercial_home_handovers WHERE order_id=%s",o)==0
        print('PASS actual canonical accepted unpaid HOME TEST intent review; exact review/control digests/build/amount/buyer, replay and revocation; no cash/delivery/receipt/ledger; all payment writes blocked for exact intent order')
        from cod_chain import exercise_cod_chain
        exercise_cod_chain(db,o,contract,buyer,other,seller_actor,ops,tech,cash,amount,raw_proof,build)
        print('SKIP separate prior multi-order daily COD native proof; this review only same-order signed rich COD and exact independent Finance branches')
    reset();assert one("SELECT count(*) FROM marketplace.home_cod_test_intent_reviews")==0
    print('PASS intent review rollback; original online HOME chain remains independent')
