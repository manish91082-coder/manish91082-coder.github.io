from hashlib import sha256
from uuid import uuid4
import hmac,time
from review_local_errors import DBError
def exercise_statement(db,*,order,seller,producer,counter,franchise,finance,other,retail,merchant):
    val=lambda s,args=():db.execute(s,args).fetchone()[0]
    key=bytes.fromhex('88'*32);sid=sha256(b'QA statement session').hexdigest();lane='gs_test_commercial_statement_read'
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
            if e.sqlstate in ("42501","P0002"):return
            raise
        raise AssertionError('unexpected raw access')
    deny('SELECT * FROM marketplace.city_commercial_settlement_allocations');deny('SELECT * FROM marketplace.city_commercial_settlement_postings');deny('SELECT * FROM gramsetu_statement_private.keys')
    deny("SELECT gramsetu_refund_runtime.claim(%s,%s,'test')",(uuid4(),'acc_WRONG'))
    assert val("SELECT rolcanlogin FROM pg_roles WHERE rolname=%s",(lane,)) is False
    def list_(user,role,offset=0,session=sid,wrong=False,expired=False):
        expiry=int(time.time())+(0 if expired else 15)
        try:
            with db.transaction():
                db.execute('RESET ROLE');db.execute('SET SESSION AUTHORIZATION '+lane)
                ch=val('SELECT gramsetu_statement_runtime.challenge()')
                msg='|'.join(['GS-TEST-STATEMENT-v1',ch['test_profile_sha256'],lane,ch['key_id'],ch['transport_review_sha256'],ch['role_review_sha256'],ch['allowlist_sha256'],ch['xid'],str(ch['pid']),session,str(user),role,str(offset),str(expiry)])
                mac='0'*64 if wrong else hmac.new(key,msg.encode(),'sha256').hexdigest()
                return val('SELECT gramsetu_statement_runtime.list_statements(%s,%s,%s,%s,%s,%s)',(user,session,role,offset,expiry,mac))['result']
        finally:restore()
    def rejected(*a,**kw):
        try:list_(*a,**kw)
        except DBError as e:
            if e.sqlstate in ("42501","P0002"):return
            raise
        raise AssertionError('unexpected statement allowed')
    a=val("SELECT to_jsonb(a) FROM marketplace.city_commercial_settlement_allocations a WHERE order_id=%s",(order,))
    role='FRANCHISE' if retail else 'SELLER';user=franchise if retail else seller
    own=list_(user,role);assert own['testOnly'] is True and own['payoutsEnabled'] is False and len(own['rows'])==1
    r=own['rows'][0];assert r['kind']==('FRANCHISE_SELLER_PAYABLE' if retail else 'SELLER_PAYABLE') and r['amountMinor']==a['seller_payable_minor']
    assert r['state'] in ('REVIEWED_STATEMENT_MATCH','HISTORICAL_REVIEW_REQUIRED') and r['paidBySystem'] is False
    assert set(r)=={'label','kind','state','amountMinor','currency','reviewCurrent','paidBySystem'} and str(order) not in str(own)
    assert len(own['wholesale'])>=1 and all(w['currency']=='INR' and w['amountMinor']>0 and w['paidBySystem'] is False for w in own['wholesale'])
    assert len({w['label'] for w in own['wholesale']})==len(own['wholesale'])
    # Counter amount uses only own allocation; no seller/Finance amounts.
    c=list_(counter,'COUNTER');assert len(c['rows'])==1 and c['rows'][0]['amountMinor']==a['counter_payable_minor']
    assert set(c['rows'][0])==set(r) and c['wholesale']==[]
    p=list_(producer,'PRODUCER');assert len(p['rows'])==1 and p['rows'][0]['kind']=='PRODUCER_NO_DIRECT_ALLOCATION' and p['rows'][0]['amountMinor'] is None and p['rows'][0]['state']=='NO_DIRECT_PRODUCER_ALLOCATION'
    assert p['wholesale']==[]
    f=list_(finance,'FINANCE');assert len(f['rows'])==1 and f['rows'][0]['capturedMinor']==a['captured_minor'] and f['rows'][0]['refundedMinor']==a['refunded_minor']
    assert f['rows'][0]['amountMinor']==a['captured_minor']-a['refunded_minor']-a['provider_fee_minor']-a['provider_fee_tax_minor']
    assert f['rows'][0]['amountMinor']==sum(f['rows'][0][k] for k in ['sellerPayableMinor','counterPayableMinor','commissionPayableMinor','merchantServicePayableMinor','taxLiabilityMinor'])
    assert list_(other,role)['rows']==[] and list_(other,role)['wholesale']==[] and list_(other,role)['nextOffset'] is None
    assert list_(seller if retail else franchise,role)['rows']==[]
    assert list_(user,role,offset=20)['rows']==[] and list_(user,role,offset=20)['wholesale']==[]
    rejected(other,'FINANCE');rejected(uuid4(),role);rejected(user,role,offset=1);rejected(user,role,wrong=True);rejected(user,role,expired=True)
    assert list_(user,role)==own
    assert list_(user,role,session=sha256(b'new session').hexdigest())['rows'][0]['label']!=r['label']
    with db.transaction(force_rollback=True):
        db.execute('UPDATE marketplace.organisation_members SET membership_status=\'REMOVED\' WHERE user_id=%s',(user,));assert list_(user,role)['rows']==[]
    with db.transaction(force_rollback=True):
        related=val('SELECT merchant_receiving_org_id FROM marketplace.city_commercial_settlement_contracts WHERE id=%s',(a['contract_id'],))
        db.execute("INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status) VALUES(%s,%s,'OWNER','ACTIVE')",(related,finance));assert list_(finance,'FINANCE')['rows']==[]
    with db.transaction(force_rollback=True):
        db.execute("UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s AND platform_role='FINANCE'",(finance,));rejected(finance,'FINANCE')
    with db.transaction(force_rollback=True):
        db.execute("UPDATE marketplace.commercial_merchant_accounts SET sales_enabled=false WHERE id=%s",(merchant,));assert list_(user,role)['rows'][0]['amountMinor']==r['amountMinor']
    with db.transaction(force_rollback=True):
        p_id=val("SELECT (gramsetu_test_private.profile_current(%s)->>'profile_id')::uuid",(lane,))
        db.execute('INSERT INTO gramsetu_test_private.profile_revocations(profile_id) VALUES(%s)',(p_id,));rejected(user,role)
    print('PASS 0229 '+role+' exact own liability and paid-title evidence separated, counter own amount, producer no entitlement, assigned Finance balance, foreign/revoked/expired/forged proof denied; historical sales off, no payout')
