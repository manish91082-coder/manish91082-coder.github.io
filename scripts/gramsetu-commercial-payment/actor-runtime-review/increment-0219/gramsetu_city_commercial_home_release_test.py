"""Non-authorizing home release candidate: actual disposable home fixture."""
from hashlib import sha256
from uuid import uuid4
from review_local_errors import Jsonb
from review_local_errors import DBError

def exercise_city_commercial_home_release(db,contract,buyer,ops):
    def run(q,*a):return db.execute(q,a)
    def one(q,*a):return run(q,*a).fetchone()[0]
    assess='SELECT marketplace.assess_city_commercial_home_release(%s,%s)'
    build='a'*40
    run('RESET ROLE')
    with db.transaction(force_rollback=True):
        assert one(assess,uuid4(),build)['review_status']=='MISSING_CURRENT_REVIEW'
        gate=one("""SELECT jsonb_build_object('dispatch',d.id,'policy',p.id,'verifier',d.verifier_id,'finance',c.finance_reviewer_id)
             FROM marketplace.city_commercial_home_contracts c JOIN marketplace.city_commercial_home_dispatch_authorizations d ON d.contract_id=c.id
             JOIN marketplace.city_commercial_home_return_policies p ON p.contract_id=c.id WHERE c.id=%s""",contract)
        evidence={k:{'reference':str(uuid4()),'sha256':sha256(k.encode()).hexdigest()} for k in ('SELLER_LEGAL_TAX','MERCHANT_PROVIDER_BANK','PRICE_FEES_AGREEMENT','DELIVERY_SITE_CAPACITY','SOURCE_CUSTODY_PACKAGING','PRIVATE_ADDRESS_ACCESS','FAILED_DELIVERY_AND_RECOVERY','RETURN_REFUND_AFTERCARE','HOSTED_SECURITY_REAL_DEVICE_QA','OPS_FINANCE_HANDOVER')}
        bundle=one('SELECT marketplace.city_commercial_home_release_bundle(%s,%s,%s)',contract,gate['dispatch'],gate['policy'])
        assert len(bundle)==64
        assert one('SELECT marketplace.city_commercial_home_release_evidence_shape(%s)',Jsonb(evidence))
        assert not one('SELECT marketplace.city_commercial_home_release_evidence_shape(%s)',Jsonb({'SELLER_LEGAL_TAX':evidence['SELLER_LEGAL_TAX']}))
        rid=uuid4()
        def row(id,mode,doc,bundle_hash=bundle):
            return run("""INSERT INTO marketplace.city_commercial_home_release_reviews(id,contract_id,dispatch_authorization_id,return_policy_id,mode,bundle_sha256,build_sha,evidence,private_review_reference,verifier_id,finance_id,ops_id,reviewed_at,expires_at)
              VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '30 seconds')""",id,contract,gate['dispatch'],gate['policy'],mode,bundle_hash,build,Jsonb(doc),uuid4(),gate['verifier'],gate['finance'],ops)
        row(rid,'test',evidence)
        v=one(assess,rid,build)
        assert v['allowed'] is False and v['live_home_enabled'] is False
        assert v['review_status']=='TEST_EVIDENCE_ONLY',v
        newassess='SELECT marketplace.assess_home_online_admission_foundation(%s,%s)'
        assert one(newassess,uuid4(),build)['review_status']=='MISSING_CURRENT_REVIEW'
        tech=uuid4();run('INSERT INTO neon_auth."user"(id) VALUES(%s)',tech);run("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'SUPER_ADMIN')",tech)
        review=one("""INSERT INTO marketplace.city_commercial_home_online_admission_reviews(release_review_id,home_scope_id,contract_id,dispatch_authorization_id,delivery_admission_id,coverage_review_id,route_id,slot_id,merchant_scope_id,mode,pincode,database_name,build_sha,exact_bundle_sha256,evidence_reference,evidence_sha256,privacy_policy_sha256,max_orders,max_amount_minor,tech_reviewer_id,ops_approver_id,valid_until)
        SELECT r.id,h.id,c.id,d.id,d.courier_admission_id,q.id,h.home_route_id,c.slot_id,c.merchant_scope_id,'test',q.pincode,current_database(),r.build_sha,r.bundle_sha256,%s,%s,%s,1,5000,%s,%s,clock_timestamp()+interval '15 seconds'
        FROM marketplace.city_commercial_home_release_reviews r JOIN marketplace.city_commercial_home_contracts c ON c.id=r.contract_id
        JOIN marketplace.city_commercial_home_quote_scopes h ON h.id=c.home_scope_id JOIN marketplace.city_commercial_home_dispatch_authorizations d ON d.id=r.dispatch_authorization_id
        JOIN marketplace.city_commercial_delivery_coverage_approvals ca ON ca.service_area_id=h.delivery_service_area_id JOIN marketplace.city_commercial_delivery_coverage_reviews q ON q.id=ca.review_id WHERE r.id=%s RETURNING id""",uuid4(),'a'*64,'b'*64,tech,ops,rid)
        x=one(newassess,review,build);assert x['review_status']=='FOUNDATION_CURRENT_RUNTIME_NOT_AUTHORIZED',x
        assert x['allowed'] is False and x['address_access_enabled'] is False and x['action_packet_apply_enabled'] is False
        codassess='SELECT marketplace.assess_city_commercial_cash_channel_foundation(%s,%s)'
        cod=one("""INSERT INTO marketplace.city_commercial_cash_channel_reviews(mode,channel,offer_scope_id,home_review_id,home_scope_id,home_contract_id,home_route_id,home_slot_id,courier_admission_id,coverage_review_id,collection_location_id,reconciliation_location_id,cash_collecting_org_id,cash_liability_org_id,receipt_issuer_org_id,refund_liability_org_id,collector_member_id,cash_receiver_member_id,finance_reviewer_id,ops_approver_id,tech_reviewer_id,pincode,database_name,build_sha,terms_sha256,max_order_minor,max_shift_minor,max_shift_orders,shift_opens_at,shift_closes_at,private_ledger_reference,ledger_binding_sha256,private_release_reference,release_evidence_sha256,legal_fiscal_sha256,cash_custody_sha256,failed_attempt_sha256,cash_refund_sha256,bank_reconciliation_sha256,valid_until)
        SELECT 'test','HOME_COD',s.id,r.id,h.id,c.id,h.home_route_id,c.slot_id,co.id,cv.id,co.inventory_location_id,pa.pickup_location_id,co.organisation_id,m.organisation_id,c.seller_org_id,c.seller_org_id,cm.id,m.id,c.finance_reviewer_id,c.ops_approver_id,%s,cv.pincode,current_database(),r.build_sha,h.home_terms_sha256,5000,10000,1,clock_timestamp()+interval '1 second',clock_timestamp()+interval '10 seconds',%s,repeat('a',64),%s,repeat('b',64),repeat('c',64),repeat('d',64),repeat('e',64),repeat('f',64),repeat('1',64),clock_timestamp()+interval '15 seconds'
        FROM marketplace.city_commercial_home_release_reviews r JOIN marketplace.city_commercial_home_contracts c ON c.id=r.contract_id JOIN marketplace.city_commercial_home_quote_scopes h ON h.id=c.home_scope_id JOIN marketplace.city_commercial_offer_scopes s ON s.id=h.source_offer_scope_id JOIN marketplace.partner_pickup_site_approvals pa ON pa.id=s.pickup_approval_id JOIN marketplace.organisation_members m ON m.id=s.counter_member_id JOIN marketplace.city_commercial_home_dispatch_authorizations da ON da.id=r.dispatch_authorization_id JOIN marketplace.city_commercial_delivery_admissions co ON co.id=da.courier_admission_id JOIN marketplace.organisation_members cm ON cm.organisation_id=co.organisation_id AND cm.user_id=co.actor_user_id JOIN marketplace.city_commercial_delivery_coverage_approvals ca ON ca.service_area_id=h.delivery_service_area_id JOIN marketplace.city_commercial_delivery_coverage_reviews cv ON cv.id=ca.review_id WHERE r.id=%s RETURNING id""",tech,uuid4(),uuid4(),rid)
        v=one(codassess,cod,build);assert v['allowed'] is False and v['home_cod_enabled'] is False and v['receipt_issuance_enabled'] is False and v['ledger_posting_enabled'] is False
        assert v['release_status']=='HOME_COD_REVIEWED_RUNTIME_NOT_AUTHORIZED',v
        with db.transaction(force_rollback=True):
            run("INSERT INTO marketplace.city_commercial_cash_channel_revocations(review_id,reason_sha256) VALUES(%s,%s)",cod,'d'*64)
            assert one(codassess,cod,build)['release_status']=='MISSING_CURRENT_REVIEW'
        print('PASS 0216 HOME_COD exact route/courier and real canonical TEST source review current but nonauthorizing, revocation, no cash/receipt/ledger')

        # TEST-only branch reachability: the actual fixture has manually
        # seeded legacy stock, deliberately denied by 0208. In a savepoint
        # stub only the source predicate and prior assessment response to
        # isolate the 0214 SQL NULL defense; no actual live evidence.
        with db.transaction(force_rollback=True):
            run("CREATE OR REPLACE FUNCTION marketplace.city_commercial_scope_lot_source_current(p_scope uuid,p_lot uuid) RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$ SELECT true $$")
            run("CREATE OR REPLACE FUNCTION marketplace.assess_city_commercial_home_release(p_review uuid,p_build_sha text) RETURNS jsonb LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$ SELECT '{}'::jsonb $$")
            missing=one(newassess,review,build)
            assert missing['review_status']=='PRIOR_RELEASE_ASSESSMENT_REQUIRED',missing
            assert missing['allowed'] is False and missing['live_home_enabled'] is False and missing['address_access_enabled'] is False
            run("CREATE OR REPLACE FUNCTION marketplace.assess_city_commercial_home_release(p_review uuid,p_build_sha text) RETURNS jsonb LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,marketplace,pg_temp AS $$ SELECT NULL::jsonb $$")
            missing=one(newassess,review,build)
            assert missing['review_status']=='PRIOR_RELEASE_ASSESSMENT_REQUIRED' and missing['allowed'] is False
        print('PASS 0214 actual missing-null prior assessment status branch, test-only stubs rolled back, no authorization')

        assert one(newassess,review,'c'*40)['review_status']=='BUILD_OR_DATABASE_MISMATCH'
        with db.transaction(force_rollback=True):
            run("UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s AND platform_role='SUPER_ADMIN'",tech)
            assert one(newassess,review,build)['review_status']=='INDEPENDENT_REVIEW_REQUIRED'
        with db.transaction(force_rollback=True):
            run("INSERT INTO marketplace.city_commercial_home_online_admission_revocations(review_id,reason_sha256) VALUES(%s,%s)",review,'d'*64)
            assert one(newassess,review,build)['review_status']=='MISSING_CURRENT_REVIEW'
        with db.transaction(force_rollback=True):
            run('SET LOCAL ROLE authenticated')
            try:one(newassess,review,build)
            except DBError as e:assert e.sqlstate=='42501'
            else:raise AssertionError('private home admission assessment exposed')
        print('PASS 0211 exact TEST reviewed predecessor with accepted source remains nonauthorizing, wrong build/reviewer/revocation denied, no authorization/PII')

        assert one(assess,rid,'b'*40)['review_status']=='BUILD_MISMATCH'
        wrong=uuid4();row(wrong,'live',evidence)
        assert one(assess,wrong,build)['review_status']=='ENVIRONMENT_MISMATCH'
        wrong=uuid4();row(wrong,'test',evidence,'c'*64)
        assert one(assess,wrong,build)['review_status']=='SCOPE_OR_REVIEW_CHANGED'
        with db.transaction(force_rollback=True):
            run("UPDATE marketplace.city_commercial_home_contracts SET checkout_enabled=false WHERE id=%s",contract)
            assert one(assess,rid,build)['review_status']=='SCOPE_OR_REVIEW_CHANGED'
        with db.transaction(force_rollback=True):
            run("UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s AND platform_role='FINANCE' AND revoked_at IS NULL",gate['finance'])
            assert one(assess,rid,build)['review_status']=='INDEPENDENT_REVIEW_OR_STAFF_REQUIRED'
        with db.transaction(force_rollback=True):
            run("INSERT INTO marketplace.city_commercial_home_release_review_revocations(review_id,reason_sha256) VALUES(%s,%s)",rid,'d'*64)
            assert one(assess,rid,build)['review_status']=='MISSING_CURRENT_REVIEW'
        with db.transaction(force_rollback=True):
            run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(buyer));run('SET LOCAL ROLE authenticated')
            try:one(assess,rid,build)
            except DBError as e:assert e.sqlstate=='42501'
            else:raise AssertionError('buyer release review accessible')
    print('PASS 0191 exact scoped home release assessment: complete test packet non-authorizing, stale, mode, build, role and revoked review denied; no live activation')
