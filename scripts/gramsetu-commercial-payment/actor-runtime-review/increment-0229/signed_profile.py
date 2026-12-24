"""Actual local dual-signed TEST profile, no reviewed gate overrides or LIVE rows."""
from hashlib import sha256
from uuid import uuid4
from review_local_errors import Jsonb
import json,hmac,time
from review_local_errors import DBError
lanes=['gs_payment_buyer_preflight','gs_refund_status_read','gs_refund_status_discovery']
private=['gramsetu_payment_buyer_private','gramsetu_refund_read_private','gramsetu_refund_discovery_private']
runtime=['gramsetu_payment_buyer_runtime','gramsetu_refund_read_runtime','gramsetu_refund_discovery_runtime']
keys=[bytes.fromhex(x*32) for x in ('22','33','44')]
def profile_fixture(db,*,buyer,other,scope,slot,account,merchant,order_s,order_f,statement_actors):
    def val(s,args=()):return db.execute(s,args).fetchone()[0]
    def restore():
        db.execute('RESET SESSION AUTHORIZATION');db.execute('SET SESSION AUTHORIZATION postgres');db.execute('RESET ROLE')
    def call(i,sql,args=()):
        try:
            with db.transaction():
                db.execute('RESET ROLE');db.execute('SET SESSION AUTHORIZATION '+lanes[i])
                return val(sql,args)
        finally:restore()
    def deny(i,sql,args=()):
        try:call(i,sql,args)
        except DBError as e:
            if e.sqlstate in ("42501","P0002"):return
            raise
        raise AssertionError('unexpected permission '+sql)
    for i in range(3):
        assert val('SELECT '+private[i]+'.reviewed_wiring()') is False
        deny(i,'SELECT '+runtime[i]+'.challenge()')
        deny(i,'SELECT * FROM marketplace.orders')
        deny(i,'SELECT * FROM gramsetu_test_private.authority_keys')
        deny(i,'SELECT * FROM gramsetu_test_private.profiles')
        deny(i,'SELECT * FROM '+private[i]+'.binding')
        assert val('SELECT rolcanlogin FROM pg_roles WHERE rolname=%s',(lanes[i],)) is False
    # Independent profile approval identities are distinct from actual business 
    # seller/counter/application actors and exact Finance role.
    reviewer,approver,finance=uuid4(),uuid4(),uuid4()
    for u,r in ((reviewer,'VERIFIER'),(approver,'OPERATIONS_ADMIN'),(finance,'FINANCE')):
        db.execute('INSERT INTO neon_auth."user"(id,"emailVerified",email) VALUES(%s,true,%s)',(u,'qa-'+str(u)+'@example.test'))
        db.execute('INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,%s)',(u,r))
    for u in set([buyer,other,*statement_actors]):db.execute('UPDATE neon_auth."user" SET "emailVerified"=true,email=%s WHERE id=%s',('qa-'+str(u)+'@example.test',u))
    time.sleep(1.1);now=int(time.time());until=now+1200
    # Explicit dummy independent signer material; never provider keys.
    authority_ids=[uuid4(),uuid4()];authority_keys=[bytes.fromhex('55'*32),bytes.fromhex('66'*32)]
    for kid,k,u,r in zip(authority_ids,authority_keys,[reviewer,approver],['VERIFIER','OPERATIONS_ADMIN']):
        db.execute("INSERT INTO gramsetu_test_private.authority_keys VALUES(%s,%s,%s,decode(%s,'hex'),to_timestamp(%s),to_timestamp(%s))",(kid,u,r,k.hex(),now,until+60))
    digest=lambda x:sha256(x.encode()).hexdigest()
    p_id=uuid4()
    lps={l:dict(key_id='qa-signed-lane-'+str(i),transport_review_sha256=digest('transport-'+l),role_review_sha256=digest('role-'+l),allowlist_sha256=val('SELECT gramsetu_actor_private.effective_allowlist_sha(%s)',(l,)),key_sha256=sha256(keys[i]).hexdigest(),actors=[str(buyer)] if i==0 else [str(buyer),str(finance)]) for i,l in enumerate(lanes)}
    slane='gs_test_commercial_statement_read';skey=bytes.fromhex('88'*32)
    lps[slane]=dict(key_id='qa-statement-key',transport_review_sha256=digest('statement transport'),role_review_sha256=digest('statement role'),allowlist_sha256=val('SELECT gramsetu_actor_private.effective_allowlist_sha(%s)',(slane,)),key_sha256=sha256(skey).hexdigest(),actors=[str(x) for x in statement_actors])
    m=dict(mode='test',profile_id=str(p_id),project='synthetic-local',branch='br-localfixture',database=val('SELECT current_database()'),hostname='ep-localreview.c-5.ap-southeast-1.aws.neon.tech',origin='https://protected.example.invalid',auth_issuer='https://ep-localreview.neonauth.c-5.ap-southeast-1.aws.neon.tech',auth_audience='https://ep-localreview.neonauth.c-5.ap-southeast-1.aws.neon.tech',auth_base='https://ep-localreview.neonauth.c-5.ap-southeast-1.aws.neon.tech/'+val('SELECT current_database()')+'/auth',source_sha=digest('source')[:40],archive_sha256=digest('archive'),deployment_id='dpl_LOCAL0226',backend_binding_sha256=digest('backend'),offer_scope_id=str(scope),pickup_slot_id=str(slot),merchant_account_id=str(merchant),provider_account_id=account,max_quantity=1,valid_from=now,valid_until=until,lanes=lps)
    def insert_profile(value,corrupt=False):
        sha=digest(json.dumps(value,sort_keys=True,separators=(',',':'),ensure_ascii=False))
        msg='GS-TEST-PROFILE-v1|'+sha+'|'+str(authority_ids[0])+'|'+str(authority_ids[1])
        mac=[hmac.new(k,msg.encode(),'sha256').hexdigest() for k in authority_keys]
        if corrupt:mac[1]='a'*64
        db.execute('INSERT INTO gramsetu_test_private.profiles VALUES(%s,%s,%s,%s,%s,%s,%s)',(p_id,Jsonb(value),sha,*authority_ids,*mac));return sha
    for i,lane in enumerate(lanes):
        pin=lps[lane]
        db.execute("INSERT INTO "+private[i]+".binding(lane,project_id,branch_id,database_name,deployment_id,source_sha,hostname,backend_binding_sha256,mode,test_offer_scope_id,provider_account_id,merchant_account_id,key_id,key_material,transport_review_sha256,role_review_sha256,allowlist_sha256,reviewer_id,approver_id,valid_from,valid_until) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,'test',%s,%s,%s,%s,decode(%s,'hex'),%s,%s,%s,%s,%s,to_timestamp(%s),to_timestamp(%s))",(lane,m['project'],m['branch'],m['database'],m['deployment_id'],m['source_sha'],'protected.example.invalid',m['backend_binding_sha256'],scope,account,merchant,pin['key_id'],keys[i].hex(),pin['transport_review_sha256'],pin['role_review_sha256'],pin['allowlist_sha256'],reviewer,approver,now,until))
    for i in range(3):deny(i,'SELECT '+runtime[i]+'.challenge()')
    for bad,corrupt in [({**m,'database':'gramsetu_stock_test_aaaaaaaaaaaa'},False),({**m,'valid_from':now-60,'valid_until':now-1},False),({**m,'mode':'live'},False),(m,True),({**m,'provider_account_id':'acc_WRONG'},False),({**m,'origin':'https://wrong.example.invalid'},False),({**m,'source_sha':'b'*40},False)]:
        with db.transaction(force_rollback=True):
            insert_profile(bad,corrupt)
            for i in range(3):deny(i,'SELECT '+runtime[i]+'.challenge()')
    profile_sha=insert_profile(m)
    db.execute("INSERT INTO gramsetu_statement_private.keys VALUES(%s,decode(%s,'hex'))",(p_id,skey.hex()))
    pins={}
    for i,lane in enumerate(lanes):
        pin=lps[lane]
        ch=call(i,'SELECT '+runtime[i]+'.challenge()')
        assert ch['test_profile_sha256']==profile_sha
        pins[lane]={k:v for k,v in ch.items() if k not in ('xid','pid','test_profile_sha256')}
        pins[lane]['testProfileSha256']=profile_sha
        assert val('SELECT '+private[i]+'.reviewed_wiring()') is False
        for bad in ["hostname='wrong.example.invalid'","source_sha=repeat('b',40)","backend_binding_sha256=repeat('b',64)","provider_account_id='acc_WRONG'","key_material=decode(repeat('77',32),'hex')","valid_until=clock_timestamp()-interval '1 second',valid_from=clock_timestamp()-interval '1 hour'"]:
            with db.transaction(force_rollback=True):
                db.execute('UPDATE '+private[i]+'.binding SET '+bad);deny(i,'SELECT '+runtime[i]+'.challenge()')
    with db.transaction(force_rollback=True):
        db.execute('INSERT INTO gramsetu_test_private.profile_revocations(profile_id) VALUES(%s)',(p_id,))
        for i in range(3):deny(i,'SELECT '+runtime[i]+'.challenge()')
    # Direct old unsigned proof domain and valid signed cross-lane actor or wrong
    # exact slot/offer order never pass. Real JS commissioning checks same too.
    def auth(user,order,op='START',old=False):
        expiry=int(time.time())+15;sid=digest('verified dummy session')
        try:
            with db.transaction():
                db.execute('SET SESSION AUTHORIZATION '+lanes[0])
                ch=val('SELECT '+runtime[0]+'.challenge()')
                msg=(['GS-PAYMENT-BUYER-v1'] if old else ['GS-PAYMENT-TEST-BUYER-v1',profile_sha])+[ch['deploymentId'],ch['project'],ch['branch'],ch['database'],ch['sourceSha'],ch['hostname'],ch['backendBindingSha256'],'-',ch['testOfferScopeId'],ch['mode'],ch['accountId'],ch['merchantId'],ch['lane'],ch['keyId'],ch['transportReviewSha256'],ch['roleReviewSha256'],ch['allowlistSha256'],ch['xid'],str(ch['pid']),sid,str(user),str(order),op,str(expiry)]
                mac=hmac.new(keys[0],'|'.join(msg).encode(),'sha256').hexdigest()
                return val('SELECT '+runtime[0]+'.authorize(%s,%s,%s,%s,%s,%s,%s,%s)',(user,sid,order,op,'test',account,expiry,mac))
        finally:restore()
    assert auth(buyer,order_s)['authorized']
    for args in [(buyer,order_s,'START',True),(other,order_s,'START',False),(finance,order_s,'START',False),(buyer,order_f,'START',False)]:
        try:auth(*args)
        except DBError as e:
            if e.sqlstate!="42501":raise
        else:raise AssertionError('unexpected TEST actor/order/old domain proof')
    assert val("SELECT count(*) FROM marketplace.city_commercial_live_launch_releases WHERE mode='live'")==0
    print('PASS 0226 single explicit signed TEST profile across 3 exact native lanes; all LIVE gates false, no fake LIVE release; default empty, wrong DB/mode/expiry/signature/account/origin/source/key/binding/foreign actor/old unsigned proof denied')
    def grant_status(fin,refund):
        assert fin==finance
        db.execute("INSERT INTO gramsetu_refund_read_private.staff_scope(user_id,refund_id,merchant_account_id,evidence_sha256,reviewer_id,approver_id,valid_from,valid_until) VALUES(%s,%s,%s,%s,%s,%s,clock_timestamp(),to_timestamp(%s))",(fin,refund,merchant,digest('independently assigned status'),reviewer,approver,until))
    def verify_final():
        assert auth(buyer,order_s,'STATUS')['authorized']
        assert val("SELECT count(*) FROM marketplace.city_commercial_live_launch_releases WHERE mode='live'")==0
        for i in range(3):assert val('SELECT '+private[i]+'.reviewed_wiring()') is False
    def switch_retail(scope_f,slot_f,merchant_f,account_f):
        nonlocal p_id,profile_sha
        db.execute('INSERT INTO gramsetu_test_private.profile_revocations(profile_id) VALUES(%s)',(p_id,))
        p_id=uuid4()
        retail={**m,'profile_id':str(p_id),'offer_scope_id':str(scope_f),'pickup_slot_id':str(slot_f),'merchant_account_id':str(merchant_f),'provider_account_id':account_f,'lanes':{slane:lps[slane]}}
        profile_sha=insert_profile(retail)
        db.execute("INSERT INTO gramsetu_statement_private.keys VALUES(%s,decode(%s,'hex'))",(p_id,skey.hex()))
    return pins,finance,grant_status,verify_final,switch_retail
