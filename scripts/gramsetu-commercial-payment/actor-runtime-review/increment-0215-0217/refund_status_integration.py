from hashlib import sha256
from uuid import uuid4
import hmac
from review_local_errors import DBError
def exercise_refund_status(db, *,buyer,other,verifier,ops,scope,order,order_other,account,merchant,finance,refund,stage):
    def val(sql,args=()):return db.execute(sql,args).fetchone()[0]
    def digest(x):return sha256(('0217 SYNTHETIC '+x).encode()).hexdigest()
    lane='gs_refund_status_read';sid=digest('session A');key=bytes.fromhex('33'*32)
    challenge='SELECT gramsetu_refund_read_runtime.challenge()'
    status='SELECT gramsetu_refund_read_runtime.status(%s,%s,%s,%s,%s,%s,%s,%s,%s)'
    def restore():
        db.execute('RESET SESSION AUTHORIZATION');db.execute('SET SESSION AUTHORIZATION postgres');db.execute('RESET ROLE')
    def as_lane(sql,args=()):
        try:
            with db.transaction():
                db.execute('RESET ROLE');db.execute('SET SESSION AUTHORIZATION '+lane)
                return val(sql,args)
        finally:restore()
    def deny_sql(sql,args=()):
        try:as_lane(sql,args)
        except DBError as e:
            assert e.sqlstate=='42501',e.sqlstate;return
        raise AssertionError('unexpected allowed '+sql)
    if stage=='APPROVED':
        restore();deny_sql(challenge);deny_sql('SELECT * FROM gramsetu_refund_read_private.binding');deny_sql('SELECT * FROM marketplace.refunds');deny_sql("SELECT gramsetu_refund_runtime.claim(%s,%s,'test')",(refund,account))
        deny_sql("SELECT gramsetu_aftercare_runtime.view(%s,%s,'test',%s)",(refund,account,'a'*64))
        assert val("SELECT rolcanlogin FROM pg_roles WHERE rolname=%s",(lane,)) is False
        acl=val("SELECT gramsetu_actor_private.effective_allowlist_sha(%s)",(lane,));assert acl=='ac3b42808549f5d75d0f27d1742594efa081786cbd6081d268efd37bfcd5a5b3'
        db.execute('UPDATE neon_auth."user" SET "emailVerified"=true WHERE id IN(%s,%s,%s)',(buyer,other,finance))
        db.execute("CREATE OR REPLACE FUNCTION gramsetu_refund_read_private.reviewed_wiring() RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$ SELECT current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' $$")
        db.execute("""INSERT INTO gramsetu_refund_read_private.binding(lane,project_id,branch_id,database_name,deployment_id,source_sha,hostname,backend_binding_sha256,mode,test_offer_scope_id,provider_account_id,merchant_account_id,key_id,key_material,transport_review_sha256,role_review_sha256,allowlist_sha256,reviewer_id,approver_id,valid_from,valid_until)
        VALUES(%s,'project-qa-only','br-qa-only',current_database(),'dpl_SYNTHETIC','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','refund.example.invalid',%s,'test',%s,%s,%s,'qa-refund-key',decode(%s,'hex'),%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 hour')""",(lane,digest('backend'),scope,account,merchant,key.hex(),digest('transport'),digest('role'),acl,verifier,ops))
    def read(actor=buyer,role='OWNER',order_id=order,refund_id=refund,session=sid,changed=None,wrong_mode=None,wrong_account=None,expired=False,wrong_mac=False):
        expiry=val("SELECT floor(extract(epoch FROM clock_timestamp()))::bigint")+(0 if expired else 15)
        try:
            with db.transaction():
                db.execute('RESET ROLE');db.execute('SET SESSION AUTHORIZATION '+lane)
                ch=val(challenge)
                fields=['GS-REFUND-STATUS-v1',ch['deploymentId'],ch['project'],ch['branch'],ch['database'],ch['sourceSha'],ch['hostname'],ch['backendBindingSha256'],ch['releaseId'] or '-',ch['testOfferScopeId'] or '-',ch['mode'],ch['accountId'],ch['merchantId'],ch['lane'],ch['keyId'],ch['transportReviewSha256'],ch['roleReviewSha256'],ch['allowlistSha256'],ch['xid'],str(ch['pid']),session,str(actor),str(order_id),str(refund_id),role,str(expiry)]
                mac=hmac.new(key,'|'.join(fields).encode(),'sha256').hexdigest()
                return val(status,(actor,changed or session,order_id,refund_id,role,wrong_mode or 'test',wrong_account or account,expiry,'0'*64 if wrong_mac else mac))
        finally:restore()
    def rejected(**kw):
        try:read(**kw)
        except DBError as e:
            assert e.sqlstate=='42501',e.sqlstate;return
        raise AssertionError('unexpected approved scoped refund read')
    expected={'orderId':str(order),'refundId':str(refund),'state':stage,'amountMinor':2500,'recordedRefundMinor':2500 if stage=='REFUNDED' else 0,'currency':'INR','kind':'RETURN','canonicalRecorded':stage=='REFUNDED'}
    first=read();assert first['status']==expected and first['authorized'] is True and set(first)=={'authorized','provider','mode','accountId','userId','sessionSha256','orderId','refundId','role','status'}
    assert read()==first
    rejected(actor=other);rejected(order_id=order_other);rejected(refund_id=uuid4());rejected(changed=digest('session B'));rejected(wrong_mode='live');rejected(wrong_account='acc_WRONG');rejected(expired=True);rejected(wrong_mac=True)
    if stage=='APPROVED':
        rejected(actor=finance,role='FINANCE_STATUS')
        db.execute("INSERT INTO gramsetu_refund_read_private.staff_scope(user_id,refund_id,merchant_account_id,evidence_sha256,reviewer_id,approver_id,valid_from,valid_until) VALUES(%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 hour')",(finance,refund,merchant,digest('staff grant'),verifier,ops))
    assert read(actor=finance,role='FINANCE_STATUS')['status']==expected
    rejected(actor=buyer,role='FINANCE_STATUS');rejected(actor=finance)
    for sql in ("UPDATE gramsetu_refund_read_private.staff_scope SET revoked_at=clock_timestamp()","UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE platform_role='FINANCE'"):
        with db.transaction(force_rollback=True):
            db.execute(sql);rejected(actor=finance,role='FINANCE_STATUS');assert read()['status']==expected
    for sql in ("UPDATE gramsetu_refund_read_private.binding SET revoked_at=clock_timestamp()","UPDATE gramsetu_refund_read_private.binding SET valid_from=clock_timestamp()-interval '2 hours',valid_until=clock_timestamp()-interval '1 hour'"):
        with db.transaction(force_rollback=True):
            db.execute(sql);deny_sql(challenge)
    assert val("SELECT count(*) FROM marketplace.refunds WHERE order_id=%s",(order,))==1
    assert val("SELECT count(*) FROM marketplace.commercial_refund_journal WHERE refund_id=%s",(refund,))==(1 if stage=='REFUNDED' else 0)
    assert val("SELECT sales_enabled FROM marketplace.commercial_merchant_accounts WHERE id=%s",(merchant,)) is False
    print('PASS 0217 exact refund '+stage+' owner/assigned Finance read, sales off, outsider/wrong proof/role/order/refund/scope/expiry/revocation denied; no provider reference or mutation')
