"""Non-authorizing home release candidate: actual disposable home fixture."""
from hashlib import sha256
from uuid import uuid4
from psycopg.types.json import Jsonb
import psycopg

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
            except psycopg.Error as e:assert e.sqlstate=='42501'
            else:raise AssertionError('buyer release review accessible')
    print('PASS 0191 exact scoped home release assessment: complete test packet non-authorizing, stale, mode, build, role and revoked review denied; no live activation')
