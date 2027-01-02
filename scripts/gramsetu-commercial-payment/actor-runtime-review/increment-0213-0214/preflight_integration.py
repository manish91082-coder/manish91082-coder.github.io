"""Local disposable same-order proof. The explicit synthetic gate replacement is
rolled back with the original business fixture; never included in deployment."""
from hashlib import sha256
from uuid import uuid4
import hmac
from review_local_errors import DBError
def attach_preflight(db, *,buyer,other,verifier,ops,scope,scope_f,order_s,order_f,account,merchant):
    def val(sql,args=()):return db.execute(sql,args).fetchone()[0]
    def digest(x):return sha256(('0213 SYNTHETIC '+x).encode()).hexdigest()
    role='gs_payment_buyer_preflight';sid=digest('test session A');sid2=digest('test session B');testkey=bytes.fromhex('22'*32)
    challenge='SELECT gramsetu_payment_buyer_runtime.challenge()'
    auth='SELECT gramsetu_payment_buyer_runtime.authorize(%s,%s,%s,%s,%s,%s,%s,%s)'
    owner=val('SELECT session_user');assert owner=='postgres'
    def restore_owner():
        db.execute('RESET SESSION AUTHORIZATION');db.execute('SET SESSION AUTHORIZATION postgres');db.execute('RESET ROLE')
        assert db.execute('SELECT current_user,session_user').fetchone()==('postgres','postgres')
    def call(sql,args=()):
        try:
            with db.transaction():
                db.execute('RESET ROLE');db.execute('SET SESSION AUTHORIZATION '+role)
                return val(sql,args)
        finally:restore_owner()
    def deny(sql,args=()):
        try:call(sql,args)
        except DBError as e:
            assert e.sqlstate=='42501',e.sqlstate;return
        raise AssertionError('unexpected allowed: '+sql)
    deny(challenge);deny("SELECT * FROM marketplace.orders");deny("SELECT * FROM gramsetu_payment_buyer_private.binding")
    deny("SELECT gramsetu_payment_runtime.claim_intent(%s,%s,%s,'test')",(buyer,order_s,account))
    assert val("SELECT rolcanlogin FROM pg_roles WHERE rolname=%s",(role,)) is False
    assert val("SELECT gramsetu_payment_buyer_private.reviewed_wiring()") is False
    acl=val("SELECT gramsetu_actor_private.effective_allowlist_sha(%s)",(role,))
    assert acl=='950a532962ad0769d65557cf2992dde8b8605aa5f06f23372401659a825b1cd6'
    assert val("SELECT current_database()").startswith('gramsetu_stock_test_')
    db.execute('UPDATE neon_auth."user" SET "emailVerified"=true WHERE id IN(%s,%s)',(buyer,other))
    db.execute("CREATE OR REPLACE FUNCTION gramsetu_payment_buyer_private.reviewed_wiring() RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$ SELECT current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' $$")
    db.execute("""INSERT INTO gramsetu_payment_buyer_private.binding(lane,project_id,branch_id,database_name,deployment_id,source_sha,hostname,backend_binding_sha256,mode,test_offer_scope_id,provider_account_id,merchant_account_id,key_id,key_material,transport_review_sha256,role_review_sha256,allowlist_sha256,reviewer_id,approver_id,valid_from,valid_until)
    VALUES(%s,'project-qa-only','br-qa-only',current_database(),'dpl_SYNTHETIC','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','payment.example.invalid',%s,'test',%s,%s,%s,'qa-key-id',decode(%s,'hex'),%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 hour')""",(role,digest('backend'),scope,account,merchant,testkey.hex(),digest('transport'),digest('role'),acl,verifier,ops))
    def preflight(user,order,op,*,session=sid,changed=None,wrong_mode=None,wrong_account=None,expired=False,wrong_mac=False):
        expiry=val("SELECT floor(extract(epoch FROM clock_timestamp()))::bigint")+(0 if expired else 15)
        try:
            with db.transaction():
                db.execute('RESET ROLE');db.execute('SET SESSION AUTHORIZATION '+role)
                ch=val(challenge)
                fields=['GS-PAYMENT-BUYER-v1',ch['deploymentId'],ch['project'],ch['branch'],ch['database'],ch['sourceSha'],ch['hostname'],ch['backendBindingSha256'],ch['releaseId'] or '-',ch['testOfferScopeId'] or '-',ch['mode'],ch['accountId'],ch['merchantId'],ch['lane'],ch['keyId'],ch['transportReviewSha256'],ch['roleReviewSha256'],ch['allowlistSha256'],ch['xid'],str(ch['pid']),session,str(user),str(order),op,str(expiry)]
                mac=hmac.new(testkey,'|'.join(fields).encode(),'sha256').hexdigest()
                if wrong_mac:mac='0'*64
                return val(auth,(user,changed or session,order,op,wrong_mode or 'test',wrong_account or account,expiry,mac))
        finally:restore_owner()
    def rejected(*a,**kw):
        try:preflight(*a,**kw)
        except DBError as e:
            assert e.sqlstate=='42501',e.sqlstate;return
        raise AssertionError('unexpected allowed scoped proof')
    proof=preflight(buyer,order_s,'START');assert proof=={'authorized':True,'provider':'RAZORPAY','mode':'test','accountId':account,'userId':str(buyer),'sessionSha256':sid,'orderId':str(order_s),'operation':'START'}
    assert preflight(buyer,order_s,'START')==proof
    rejected(other,order_s,'START');rejected(buyer,order_f,'START')
    rejected(buyer,order_s,'START',changed=sid2);rejected(buyer,order_s,'START',wrong_mode='live');rejected(buyer,order_s,'START',wrong_account='acc_WRONG');rejected(buyer,order_s,'START',expired=True);rejected(buyer,order_s,'START',wrong_mac=True)
    for sql in ("UPDATE gramsetu_payment_buyer_private.binding SET revoked_at=clock_timestamp()","UPDATE gramsetu_payment_buyer_private.binding SET valid_from=clock_timestamp()-interval '2 hours',valid_until=clock_timestamp()-interval '1 hour'"):
        with db.transaction(force_rollback=True):
            db.execute(sql);deny(challenge)
    with db.transaction(force_rollback=True):
        db.execute("UPDATE gramsetu_payment_buyer_private.binding SET test_offer_scope_id=%s",(scope_f,));rejected(buyer,order_s,'START')
    rejected(buyer,order_s,'STATUS');rejected(buyer,order_s,'VERIFY')
    with db.transaction(force_rollback=True):
        b=val("SELECT marketplace.commercial_gateway_claim_intent(%s,%s,%s,'test')",(buyer,order_s,account));assert b['state']=='CLAIMED'
        rejected(buyer,order_s,'START');assert preflight(buyer,order_s,'STATUS')['authorized'] is True;rejected(buyer,order_s,'VERIFY')
        # Canonical bound OPEN replay is allowed, no second claim/post. This
        # synthetic completion is trusted fixture provider response, not network.
        payment=b['paymentId'];receipt='gs_'+sha256(payment.encode()).hexdigest()[:36]
        val("SELECT marketplace.commercial_gateway_complete_intent(%s,%s,%s,'test','order_QA0213','created',%s)",(payment,b['claimId'],account,receipt))
        assert preflight(buyer,order_s,'START')['authorized'] is True
        assert preflight(buyer,order_s,'VERIFY')['authorized'] is True
        assert preflight(buyer,order_s,'STATUS')['authorized'] is True
        assert val("SELECT count(*) FROM marketplace.payments WHERE order_id=%s",(order_s,))==1
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.commercial_merchant_accounts SET sales_enabled=false WHERE id=%s",(merchant,))
            rejected(buyer,order_s,'START')
            assert preflight(buyer,order_s,'VERIFY')['authorized'] is True
            assert preflight(buyer,order_s,'STATUS')['authorized'] is True
    assert val("SELECT count(*) FROM marketplace.payments WHERE order_id=%s",(order_s,))==0
    print('PASS 0213 actual native accepted order: wrong buyer/order/scope/session/mode/account/expiry/revocation/forged MAC, no finance or raw records; working unbound START/VERIFY denied; exact OPEN replay, VERIFY/STATUS preserved on sales stop; no financial mutation by proof')
    def captured():
        rejected(buyer,order_s,'START')
        assert preflight(buyer,order_s,'VERIFY')['authorized'] is True
        assert preflight(buyer,order_s,'STATUS')['authorized'] is True
        assert val("SELECT count(*) FROM marketplace.payments WHERE order_id=%s",(order_s,))==1
        assert val("SELECT count(*) FROM marketplace.commercial_capture_journal WHERE payment_id=(SELECT id FROM marketplace.payments WHERE order_id=%s)",(order_s,))==1
        print('PASS 0213 actual canonical mock capture and owner STATUS/VERIFY recheck: START denied, existing journal preserved, exactly one payment')
    return captured
