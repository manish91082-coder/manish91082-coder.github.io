from hashlib import sha256
from uuid import uuid4
import hmac
from review_local_errors import DBError
def exercise_discovery(db, *,buyer,other,verifier,ops,scope,order,order_other,account,merchant,finance,refund,stage):
    def val(s,args=()):return db.execute(s,args).fetchone()[0]
    def dig(x):return sha256(('0222 SYNTHETIC '+x).encode()).hexdigest()
    lane='gs_refund_status_discovery';sid=dig('session A');sid2=dig('session B');key=bytes.fromhex('44'*32)
    challenge='SELECT gramsetu_refund_discovery_runtime.challenge()'
    def restore():
        db.execute('RESET SESSION AUTHORIZATION');db.execute('SET SESSION AUTHORIZATION postgres');db.execute('RESET ROLE')
    def call(sql,args=()):
        try:
            with db.transaction():
                db.execute('RESET ROLE');db.execute('SET SESSION AUTHORIZATION '+lane)
                return val(sql,args)
        finally:restore()
    def deny(sql,args=()):
        try:call(sql,args)
        except DBError as e:
            assert e.sqlstate=='42501',e.sqlstate;return
        raise AssertionError('unexpected allowed '+sql)
    if stage=='APPROVED':
        deny(challenge);deny("SELECT * FROM marketplace.refunds");deny("SELECT * FROM gramsetu_refund_read_private.binding");deny("SELECT * FROM gramsetu_refund_discovery_private.binding")
        deny("SELECT gramsetu_refund_runtime.claim(%s,%s,'test')",(refund,account));deny("SELECT gramsetu_refund_read_runtime.challenge()")
        acl=val("SELECT gramsetu_actor_private.effective_allowlist_sha(%s)",(lane,));assert acl=='6b64fdcdd158707a3d3e066e1ecdb6deb74662b99e360135acef303cf558bbf3'
        assert val("SELECT rolcanlogin FROM pg_roles WHERE rolname=%s",(lane,)) is False
        db.execute("CREATE OR REPLACE FUNCTION gramsetu_refund_discovery_private.reviewed_wiring() RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$ SELECT current_database()~'^gramsetu_stock_test_[a-f0-9]{12}$' $$")
        db.execute("""INSERT INTO gramsetu_refund_discovery_private.binding(lane,project_id,branch_id,database_name,deployment_id,source_sha,hostname,backend_binding_sha256,mode,release_id,test_offer_scope_id,provider_account_id,merchant_account_id,key_id,key_material,transport_review_sha256,role_review_sha256,allowlist_sha256,reviewer_id,approver_id,valid_from,valid_until)
        SELECT %s,project_id,branch_id,database_name,deployment_id,source_sha,hostname,backend_binding_sha256,mode,release_id,test_offer_scope_id,provider_account_id,merchant_account_id,'qa-discovery-key',decode(%s,'hex'),%s,%s,%s,reviewer_id,approver_id,clock_timestamp(),clock_timestamp()+interval '1 hour' FROM gramsetu_refund_read_private.binding""",(lane,key.hex(),dig('transport'),dig('role'),acl))
    def query(actor=buyer,role='OWNER',action='LIST',offset=0,handle=None,session=sid,changed=None,expired=False,wrong_mac=False):
        expiry=val("SELECT floor(extract(epoch FROM clock_timestamp()))::bigint")+(0 if expired else 15)
        try:
            with db.transaction():
                db.execute('RESET ROLE');db.execute('SET SESSION AUTHORIZATION '+lane)
                ch=val(challenge)
                fields=['GS-REFUND-DISCOVERY-v1',ch['deploymentId'],ch['project'],ch['branch'],ch['database'],ch['sourceSha'],ch['hostname'],ch['backendBindingSha256'],ch['releaseId'] or '-',ch['testOfferScopeId'] or '-',ch['mode'],ch['accountId'],ch['merchantId'],ch['lane'],ch['keyId'],ch['transportReviewSha256'],ch['roleReviewSha256'],ch['allowlistSha256'],ch['xid'],str(ch['pid']),session,str(actor),role,action,str(offset),handle or '-',str(expiry)]
                mac='0'*64 if wrong_mac else hmac.new(key,'|'.join(fields).encode(),'sha256').hexdigest()
                if action=='LIST':return val('SELECT gramsetu_refund_discovery_runtime.list_status(%s,%s,%s,%s,%s,%s)',(actor,changed or session,role,offset,expiry,mac))
                return val('SELECT gramsetu_refund_discovery_runtime.read_status(%s,%s,%s,%s,%s,%s,%s)',(actor,changed or session,role,offset,handle,expiry,mac))
        finally:restore()
    def rejected(**kw):
        try:query(**kw)
        except DBError as e:
            assert e.sqlstate=='42501',e.sqlstate;return
        raise AssertionError('unexpected allowed discovery')
    result=query()['result'];assert result['nextOffset'] is None and len(result['rows'])==1
    row=result['rows'][0];assert set(row)=={'handle','orderLabel','state','amountMinor','recordedRefundMinor','currency','kind','canonicalRecorded'}
    assert row['state']==stage and row['amountMinor']==2500 and row['recordedRefundMinor']==(2500 if stage=='REFUNDED' else 0)
    assert row['orderLabel'].startswith('GS-REF-') and len(row['orderLabel'])==19 and len(row['handle'])==64
    assert str(order) not in str(result) and str(refund) not in str(result) and str(buyer) not in str(result) and str(order_other) not in str(result)
    assert query()['result']==result and query(action='READ',handle=row['handle'])['result']==row
    assert query(actor=other)['result']=={'rows':[],'nextOffset':None}
    assert query(offset=20)['result']=={'rows':[],'nextOffset':None}
    rejected(offset=1);rejected(offset=1001);rejected(changed=sid2);rejected(expired=True);rejected(wrong_mac=True);rejected(action='READ',handle='a'*64)
    rejected(actor=other,action='READ',handle=row['handle']);rejected(session=sid2,action='READ',handle=row['handle']);rejected(offset=20,action='READ',handle=row['handle'])
    newer=query(session=sid2)['result']['rows'][0];assert newer['handle']!=row['handle'] and newer['orderLabel']!=row['orderLabel']
    rejected(role='FINANCE_STATUS')
    frow=query(actor=finance,role='FINANCE_STATUS')['result']['rows'][0];assert frow['state']==stage and frow['handle']!=row['handle'] and query(actor=finance,role='FINANCE_STATUS',action='READ',handle=frow['handle'])['result']==frow
    rejected(actor=finance,role='FINANCE_STATUS',action='READ',handle=row['handle']);assert query(actor=finance)['result']['rows']==[]
    with db.transaction(force_rollback=True):
        db.execute('UPDATE gramsetu_refund_read_private.staff_scope SET revoked_at=clock_timestamp()')
        assert query(actor=finance,role='FINANCE_STATUS')['result']['rows']==[];rejected(actor=finance,role='FINANCE_STATUS',action='READ',handle=frow['handle']);assert query()['result']==result
    with db.transaction(force_rollback=True):
        db.execute("UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s AND platform_role='FINANCE'",(finance,));rejected(actor=finance,role='FINANCE_STATUS');assert query()['result']==result
    for sql in ("UPDATE gramsetu_refund_discovery_private.binding SET revoked_at=clock_timestamp()","UPDATE gramsetu_refund_read_private.binding SET revoked_at=clock_timestamp()","UPDATE gramsetu_refund_read_private.binding SET valid_from=clock_timestamp()-interval '2 hours',valid_until=clock_timestamp()-interval '1 hour'"):
        with db.transaction(force_rollback=True):
            db.execute(sql);rejected()
    assert val("SELECT sales_enabled FROM marketplace.commercial_merchant_accounts WHERE id=%s",(merchant,)) is False
    assert val("SELECT count(*) FROM marketplace.refunds WHERE order_id=%s",(order,))==1
    print('PASS 0222 '+stage+' exact aftercare owner/Finance opaque discovery/read, no embedded order/customer/refund UUIDs, scoped session/key/role/offset/expiry/revoke denials, new sales off')
