"""Exact TEST-only offer/box preview, current commercial stock, no checkout or finances."""
from hashlib import sha256
from uuid import uuid4
from review_local_errors import Jsonb
from gramsetu_city_commercial_fixture import city_commercial_fixture
import json,hmac,time
from review_local_errors import DBError
def exercise_address(db):
    val=lambda s,args=():db.execute(s,args).fetchone()[0]
    dig=lambda x:sha256(('0233 synthetic '+x).encode()).hexdigest()
    def actor(uid):
        db.execute('RESET ROLE');db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(uid),));db.execute('SET LOCAL ROLE authenticated')
    def trusted():
        db.execute('RESET SESSION AUTHORIZATION');db.execute('SET SESSION AUTHORIZATION postgres');db.execute('RESET ROLE')
    lane='gs_test_pending_address_write';key=__import__('secrets').token_bytes(32);sid=sha256(b'synthetic-session-A').hexdigest();sid2=sha256(b'synthetic-session-B').hexdigest();sid3=sha256(b'synthetic-session-A2').hexdigest();status_lane='gs_test_pending_address_status';status_key=__import__('secrets').token_bytes(32);summary_lane='gs_test_saved_address_read';summary_key=__import__('secrets').token_bytes(32)
    def call(sql,args=()):
        try:
            with db.transaction():
                db.execute('RESET ROLE');db.execute('SET SESSION AUTHORIZATION '+lane);return val(sql,args)
        finally:trusted()
    def deny_sql(sql,args=()):
        try:call(sql,args)
        except DBError as e:
            if e.sqlstate in ("42501","P0002"):return
            raise
        raise AssertionError('unexpected permission')
    deny_sql('SELECT gramsetu_pending_address_runtime.challenge()');deny_sql('SELECT * FROM marketplace.inventory_lots');deny_sql('SELECT * FROM gramsetu_pending_address_private.keys');deny_sql("SELECT marketplace.submit_my_city_commercial_pickup(NULL,NULL,NULL,NULL,NULL,NULL,true)")
    assert val('SELECT rolcanlogin FROM pg_roles WHERE rolname=%s',(lane,)) is False
    baseline=val('SELECT count(*) FROM marketplace.orders')
    with city_commercial_fixture(db) as f:
        buyer,other,customer,producer,source,seller,ss,franchise,fs,partner,verifier,ops=(f[x] for x in ('buyer_user','other_user','buyer_customer_profile','producer_org','producer_site','seller_org','seller_site','franchise_org','franchise_site','franchise_partner','verifier','ops'))
        finance=uuid4();sign_v,sign_o=uuid4(),uuid4()
        for u,role in ((finance,'FINANCE'),(sign_v,'VERIFIER'),(sign_o,'OPERATIONS_ADMIN')):
            db.execute('INSERT INTO neon_auth."user"(id,"emailVerified",email) VALUES(%s,true,%s)',(u,'qa-'+str(u)+'@example.test'));db.execute('INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,%s)',(u,role))
        for u in (buyer,other,f['seller_user'],verifier,ops):db.execute('UPDATE neon_auth."user" SET "emailVerified"=true,email=%s WHERE id=%s',('qa-'+str(u)+'@example.test',u))
        receiver=uuid4();db.execute('INSERT INTO neon_auth."user"(id) VALUES(%s)',(receiver,));receiver_member=val("INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status) VALUES(%s,%s,'INVENTORY_OPERATOR','ACTIVE') RETURNING id",(franchise,receiver))
        area=val("INSERT INTO marketplace.service_areas(organisation_id,partner_profile_id,state,district,pincode,service_status,daily_capacity) VALUES(%s,%s,'Madhya Pradesh','Ujjain','456001','ACTIVE',10) RETURNING id",(franchise,partner))
        route=val("INSERT INTO marketplace.fulfilment_routes(inventory_location_id,service_area_id,route_status,distance_m,eta_minutes,is_local_route,packaging_verified) VALUES(%s,%s,'VERIFIED',100,5,true,true) RETURNING id",(fs,area))
        slot=val("INSERT INTO marketplace.assisted_pickup_slots(pickup_location_id,opens_at,closes_at,capacity,remaining_capacity) VALUES(%s,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '20 minutes',4,4) RETURNING id",(fs,))
        account='acc_QA'+uuid4().hex[:12]
        merchant=val("INSERT INTO marketplace.commercial_merchant_accounts(provider,mode,provider_account_id,agreement_sha256,verified_by,approved_by,verified_at,approved_at,sales_enabled,verification_enabled) VALUES('RAZORPAY','test',%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),true,true) RETURNING id",(account,dig('merchant'),verifier,ops))
        ms=val("INSERT INTO marketplace.commercial_merchant_seller_scopes(merchant_account_id,seller_organisation_id,agreement_sha256,verified_by,approved_by,verified_at,approved_at,active) VALUES(%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),true) RETURNING id",(merchant,seller,dig('merchant seller'),verifier,ops))
        def make_product(name,price_minor):
            family=val("INSERT INTO marketplace.catalogue_families(family_name,category_code,category_group,record_class) VALUES(%s,'ART','handicraft','OWNER_SUPPLIED_PROFILE') RETURNING id",(name,))
            sku=val("INSERT INTO marketplace.product_skus(catalogue_family_id,sku_code,product_name,category_code,category_group,net_quantity,quantity_unit,product_status) VALUES(%s,%s,%s,'ART','handicraft',1,'piece','ACTIVE') RETURNING id",(family,'QA-BOX-'+str(uuid4()),name))
            origin=val("INSERT INTO marketplace.origin_claims(organisation_id,producer_site_id,product_sku_id,activity_claim,village,district,state,claim_status,verified_by,verified_at,valid_until) VALUES(%s,%s,%s,'MADE',(SELECT village FROM marketplace.producer_sites WHERE id=%s),'Ujjain','Madhya Pradesh','VERIFIED',%s,clock_timestamp(),CURRENT_DATE+1) RETURNING id",(seller,source,sku,source,verifier))
            db.execute("INSERT INTO marketplace.origin_evidence(origin_claim_id,evidence_type,private_object_key,evidence_status) VALUES(%s,'QA_TEST',%s,'ACCEPTED')",(origin,'private/synthetic/'+str(uuid4())))
            db.execute("INSERT INTO marketplace.product_specifications(product_sku_id,ingredients_or_materials,reviewed_status,reviewed_by) VALUES(%s,'QA cotton','APPROVED',%s)",(sku,verifier))
            db.execute("INSERT INTO marketplace.product_compliance_records(product_sku_id,organisation_id,compliance_type,licence_or_certificate_hash,review_status,reviewed_by) VALUES(%s,%s,'QA_ART_REVIEW',%s,'ACCEPTED',%s)",(sku,seller,dig(name+' label'),verifier))
            db.execute("INSERT INTO marketplace.product_media(product_sku_id,organisation_id,object_key,rights_basis,rights_status,product_match_status,visual_status,media_status,reviewed_by) VALUES(%s,%s,%s,'QA synthetic rights','CLEARED','VERIFIED','APPROVED','APPROVED_FOR_LISTING',%s)",(sku,seller,'private/qa/'+str(uuid4()),verifier))
            listing=val("INSERT INTO marketplace.seller_listings(organisation_id,product_sku_id,origin_claim_id,currency,unit_price,listing_status,approved_by,approved_at,published_at) VALUES(%s,%s,%s,'INR',%s,'PUBLISHED',%s,clock_timestamp(),clock_timestamp()) RETURNING id",(seller,sku,origin,price_minor/100,verifier))
            db.execute("INSERT INTO marketplace.fulfilment_handling_policies(product_sku_id,handling_class,requires_lot_expiry,verification_status) VALUES(%s,'AMBIENT',false,'VERIFIED')",(sku,))
            source_lot=val("INSERT INTO marketplace.inventory_lots(organisation_id,product_sku_id,inventory_location_id,lot_code,quantity_received,quantity_available,lot_status) VALUES(%s,%s,%s,%s,2,2,'AVAILABLE') RETURNING id",(seller,sku,ss,'QA-SOURCE-'+str(uuid4())))
            db.execute("INSERT INTO marketplace.inventory_movements(inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id,actor_user_id) VALUES(%s,'RECEIVE',2,'QA_REVIEWED_INBOUND',%s,%s)",(source_lot,uuid4(),verifier))
            transfer_route=val("INSERT INTO marketplace.inventory_transfer_routes(stock_owner_id,product_sku_id,source_location_id,destination_location_id,authorisation_status) VALUES(%s,%s,%s,%s,'VERIFIED') RETURNING id",(seller,sku,ss,fs))
            for member,direction in ((f['seller_member'],'DISPATCH'),(receiver_member,'RECEIVE')):
                db.execute("INSERT INTO marketplace.city_inventory_custody_authorizations(route_id,organisation_member_id,direction,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')",(transfer_route,member,direction,dig(name+direction)))
            t=uuid4();actor(f['seller_user']);val("SELECT marketplace.dispatch_city_inventory_custody(%s,%s,%s,1,%s,true)",(t,transfer_route,source_lot,dig(name+' dispatch')))
            actor(receiver);val("SELECT marketplace.receive_city_inventory_custody(%s,1,true,%s,true)",(t,dig(name+' receipt')));trusted()
            lot=val("SELECT destination_lot_id FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s AND received_intact AND disposition='AVAILABLE'",(t,))
            approval=val("INSERT INTO marketplace.partner_pickup_site_approvals(seller_organisation_id,product_sku_id,pickup_location_id,pickup_partner_id,approval_status) VALUES(%s,%s,%s,%s,'VERIFIED') RETURNING id",(seller,sku,fs,partner))
            supply=val("INSERT INTO marketplace.city_commercial_origin_supply_links(seller_organisation_id,producer_organisation_id,producer_site_id,product_sku_id,origin_claim_id,agreement_sha256,evidence_sha256,verified_by,approved_by,verified_at,approved_at,expires_at) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",(seller,producer,source,sku,origin,dig(name+' agreement'),dig(name+' origin'),verifier,ops))
            scope=val("""INSERT INTO marketplace.city_commercial_offer_scopes(listing_id,origin_supply_link_id,pickup_approval_id,route_id,merchant_scope_id,counter_member_id,mode,revision,category_class,pincode,terms_sha256,approval_evidence_sha256,required_compliance_types,required_accepted_types,unit_price_minor,tax_per_unit_minor,pickup_fee_minor,max_quantity,verified_by,approved_by,verified_at,approved_at,valid_until,sales_enabled,fulfilment_enabled)
            VALUES(%s,%s,%s,%s,%s,%s,'test',1,'MP_ART_HANDLOOM','456001',%s,%s,ARRAY['QA_ART_REVIEW'],ARRAY['QA_ART_REVIEW'],%s,0,500,1,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '1 day',true,true) RETURNING id""",(listing,supply,approval,route,ms,f['counter_member'],dig(name+' terms'),dig(name+' scope'),price_minor,verifier,ops))
            db.execute("INSERT INTO marketplace.city_commercial_lot_evidence(lot_id,origin_supply_link_id,transfer_id,inspection_evidence_sha256,verified_by,approved_by,verified_at,approved_at) VALUES(%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp())",(lot,supply,t,dig(name+' inspection'),verifier,ops))
            quote=val('SELECT marketplace.city_commercial_pickup_quote(%s,%s,1)',(scope,slot));assert quote and quote['total_minor']==price_minor+500
            return dict(scope=scope,lot=lot,listing=listing,quote=quote)
        a=make_product('QA Ujjain woven decorative bag',2500);b=make_product('QA Ujjain handloom table mat',1500)
        print('PASS actual two distinct canonical SKU origin/stock/custody offers same verified Ujjain pickup')
        # Dedicated ephemeral test keys, exact signed lane and distinct per-session admissions.
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
        import secrets
        enc_root=secrets.token_bytes(32);ekid='qa-ephemeral-address';eksha=sha256(enc_root).hexdigest()
        enc_key=hmac.new(enc_root,b'GS-TEST-ADDRESS-ENCRYPTION-v1','sha256').digest()
        fpkey=hmac.new(enc_root,b'GS-TEST-ADDRESS-FINGERPRINT-v1','sha256').digest()
        canonical=lambda x:json.dumps(x,sort_keys=True,separators=(',',':'),ensure_ascii=False)
        db.execute('GRANT USAGE ON SCHEMA gramsetu_pending_address_runtime TO '+lane)
        db.execute('GRANT EXECUTE ON FUNCTION gramsetu_pending_address_runtime.challenge(),gramsetu_pending_address_runtime.act(uuid,text,uuid,uuid,integer,text,boolean,text,jsonb,bigint,text) TO '+lane)
        deny_sql('SELECT gramsetu_pending_address_runtime.challenge()') # even exact grant, absent signed profile
        db.execute('GRANT USAGE ON SCHEMA gramsetu_pending_status_runtime TO '+status_lane)
        db.execute('GRANT EXECUTE ON FUNCTION gramsetu_pending_status_runtime.challenge(),gramsetu_pending_status_runtime.read(uuid,text,text,uuid,uuid,integer,bigint,text) TO '+status_lane)
        now=int(time.time());time.sleep(1.1);now=int(time.time());until=now+180
        pid=uuid4();authority_ids=[uuid4(),uuid4()];ak=[secrets.token_bytes(32),secrets.token_bytes(32)]
        for kid,k,u,r in zip(authority_ids,ak,[sign_v,sign_o],['VERIFIER','OPERATIONS_ADMIN']):
            db.execute("INSERT INTO gramsetu_test_private.authority_keys VALUES(%s,%s,%s,decode(%s,'hex'),to_timestamp(%s),to_timestamp(%s))",(kid,u,r,k.hex(),now,until))
        pin=dict(key_id='qa-pending-address-key',transport_review_sha256=dig('transport'),role_review_sha256=dig('role'),allowlist_sha256=val('SELECT gramsetu_actor_private.effective_allowlist_sha(%s)',(lane,)),key_sha256=sha256(key).hexdigest(),actors=[str(buyer),str(other),str(f['seller_user'])])
        status_pin=dict(key_id='qa-pending-status-key',transport_review_sha256=dig('status transport'),role_review_sha256=dig('status role'),allowlist_sha256=val('SELECT gramsetu_actor_private.effective_allowlist_sha(%s)',(status_lane,)),key_sha256=sha256(status_key).hexdigest(),actors=[str(buyer),str(other),str(f['seller_user'])])
        summary_pin=dict(key_id='qa-confirmed-address-summary',transport_review_sha256=dig('summary transport'),role_review_sha256=dig('summary role'),allowlist_sha256=val('SELECT gramsetu_actor_private.effective_allowlist_sha(%s)',(summary_lane,)),key_sha256=sha256(summary_key).hexdigest(),actors=[str(buyer),str(other)])
        manifest=dict(mode='test',profile_id=str(pid),project='synthetic-local',branch='br-localfixture',database=val('SELECT current_database()'),hostname='ep-localreview.c-5.ap-southeast-1.aws.neon.tech',origin='https://protected.example.invalid',auth_issuer='https://ep-localreview.neonauth.c-5.ap-southeast-1.aws.neon.tech',auth_audience='https://ep-localreview.neonauth.c-5.ap-southeast-1.aws.neon.tech',auth_base='https://ep-localreview.neonauth.c-5.ap-southeast-1.aws.neon.tech/'+val('SELECT current_database()')+'/auth',source_sha=dig('source')[:40],archive_sha256=dig('archive'),deployment_id='dpl_LOCALPENDING',backend_binding_sha256=dig('backend'),offer_scope_id=str(a['scope']),pickup_slot_id=str(slot),merchant_account_id=str(merchant),provider_account_id=account,max_quantity=1,valid_from=now,valid_until=until,lanes={lane:pin,status_lane:status_pin,summary_lane:summary_pin})
        ph=sha256(canonical(manifest).encode()).hexdigest()
        msg='GS-TEST-PROFILE-v1|'+ph+'|'+str(authority_ids[0])+'|'+str(authority_ids[1])
        mac=[hmac.new(k,msg.encode(),'sha256').hexdigest() for k in ak]
        db.execute('INSERT INTO gramsetu_test_private.profiles VALUES(%s,%s,%s,%s,%s,%s,%s)',(pid,Jsonb(manifest),ph,*authority_ids,*mac))
        deny_sql('SELECT gramsetu_pending_address_runtime.challenge()') # signed profile alone, no proof key
        db.execute("INSERT INTO gramsetu_pending_address_private.keys VALUES(%s,decode(%s,'hex'),%s,%s)",(pid,key.hex(),ekid,eksha))
        def admit(user,session,expiry=until,bad=False):
            msg='|'.join(['GS-TEST-PENDING-ADDRESS-ADMISSION-v1',ph,lane,str(user),session,ekid,eksha,str(expiry)])
            mac=[hmac.new(k,msg.encode(),'sha256').hexdigest() for k in ak]
            if bad:mac[1]='0'*64
            db.execute('INSERT INTO gramsetu_pending_address_private.admissions(profile_id,actor_id,session_sha,expires_epoch,reviewer_mac,approver_mac) VALUES(%s,%s,%s,%s,%s,%s)',(pid,user,session,expiry,*mac))
        admit(buyer,sid);admit(buyer,sid3);admit(other,sid2);admit(f['seller_user'],sid2)
        db.execute("INSERT INTO gramsetu_address_read_private.keys VALUES(%s,decode(%s,'hex'))",(pid,summary_key.hex()))
        db.execute("INSERT INTO gramsetu_pending_status_private.keys VALUES(%s,decode(%s,'hex'))",(pid,status_key.hex()))
        def admit_status(user,session,expiry=until,bad=False):
            msg='|'.join(['GS-TEST-PENDING-ADDRESS-STATUS-ADMISSION-v1',ph,status_lane,str(user),session,str(expiry)])
            sm=[hmac.new(k,msg.encode(),'sha256').hexdigest() for k in ak]
            if bad:sm[1]='0'*64
            db.execute('INSERT INTO gramsetu_pending_status_private.admissions VALUES(%s,%s,%s,%s,%s,%s)',(pid,user,session,expiry,*sm))
        admit_status(buyer,sid);admit_status(buyer,sid3);admit_status(other,sid2);admit_status(f['seller_user'],sid2)
        def fields(line='QA TEST ROAD A'):
            return dict(recipient='QA TEST RECIPIENT A',phone='0000000000',line=line,locality='QA TEST AREA A',district='Ujjain',state='Madhya Pradesh',pincode='456001')
        # Actual owner canonical address + independently verified exact digest and confirmed review.
        own=val("INSERT INTO marketplace.customer_addresses(customer_profile_id,recipient_name,phone_ciphertext,address_line_ciphertext,district,state,pincode) VALUES(%s,'QA SYNTHETIC','QA-ENCRYPTED-PHONE-PLACEHOLDER','QA-ENCRYPTED-ADDRESS-PLACEHOLDER','Ujjain','Madhya Pradesh','456001') RETURNING id",(customer,))
        own_r=val("INSERT INTO marketplace.city_commercial_home_address_reviews(address_id,customer_profile_id,address_snapshot_sha256,private_evidence_reference,address_assurance_sha256,reviewer_id,reviewed_at,expires_at) VALUES(%s,%s,marketplace.city_commercial_home_address_digest(%s),%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '10 minutes') RETURNING id",(own,customer,own,uuid4(),dig('private evidence'),verifier))
        # Canonical 0168 owner confirmation, not a direct confirmation insert.
        actor(buyer);assert val('SELECT marketplace.confirm_my_city_commercial_home_address(%s,%s,true)',(own_r,uuid4()))==own_r;trusted()
        # Historical order snapshot sentinel is synthetic DB fixture, NOT actual HOME checkout provenance.
        order=val("INSERT INTO marketplace.orders(order_number,customer_profile_id,seller_organisation_id,delivery_address_snapshot,subtotal,grand_total,order_status,idempotency_key) VALUES(%s,%s,%s,%s,30,30,'ORDER_CREATED',%s) RETURNING id",('QA-'+str(uuid4()),customer,seller,Jsonb({'address_review_id':str(own_r),'address_id':str(own),'testOnly':True}),str(uuid4())))
        tables=('customer_addresses','city_commercial_home_address_reviews','city_commercial_home_address_confirmations','orders','city_commercial_home_checkout_orders','payments','stock_reservations','inventory_movements','commercial_capture_journal','commercial_refund_journal','fulfilment_slot_holds','partner_assignments')
        snapshot=lambda:tuple(val("SELECT encode(sha256(convert_to(coalesce(jsonb_agg(to_jsonb(x) ORDER BY to_jsonb(x)::text)::text,'[]'),'UTF8')),'hex') FROM marketplace."+t+" x") for t in tables)
        before=snapshot();dg=val('SELECT marketplace.city_commercial_home_address_digest(%s)',(own,))
        # Actual UI bridge accepts only bounded encrypted typed payloads. No raw address fields.
        import sys
        def scope(user,sess):
            if (user,sess) not in ((str(buyer),sid),(str(buyer),sid3),(str(other),sid2)):return None
            ch=call('SELECT gramsetu_pending_address_runtime.challenge()')
            assert ch['test_profile_sha256']==ph and ch['encryption_key_sha256']==eksha
            current=val("SELECT marketplace.lock_city_commercial_buyer_current(id) FROM marketplace.customer_profiles WHERE user_id=%s",(user,))
            exists=val("SELECT EXISTS(SELECT 1 FROM gramsetu_pending_address_private.admissions a WHERE profile_id=%s AND actor_id=%s AND session_sha=%s AND expires_epoch>floor(extract(epoch FROM clock_timestamp())) AND NOT EXISTS(SELECT 1 FROM gramsetu_pending_address_private.admission_revocations r WHERE (r.profile_id,r.actor_id,r.session_sha)=(a.profile_id,a.actor_id,a.session_sha)))",(pid,user,sess))
            if not current or not exists:return None
            return dict(actor=user,sessionSha256=sess,profileId=str(pid),profileSha256=ph,expiresAt=until*1000,buyerCurrent=True,synthetic=True)
        def act_encrypted(v):
            assert set(v)=={'profileId','profileSha256','actor','sessionSha256','expiresAt','draftId','requestId','expectedRevision','action','confirmed','fingerprint','envelope'}
            assert v['profileId']==str(pid) and v['profileSha256']==ph and v['confirmed'] is True and v['expiresAt']<=until*1000
            user,session,draft,request,rev,action,fp,env=(v[x] for x in ('actor','sessionSha256','draftId','requestId','expectedRevision','action','fingerprint','envelope'))
            # Verify real service ciphertext is authentic and only artificial QA fields, without logging.
            aad=dict(profileId=str(pid),profileSha256=ph,actor=user,draftId=draft,revision=rev+1,keyId=ekid,purpose='GS-TEST-PENDING-ADDRESS-v1')
            field=None
            if action=='SUBMIT':
                assert set(env)=={'version','keyId','iv','tag','ciphertext'} and env['keyId']==ekid
                field=json.loads(AESGCM(enc_key).decrypt(bytes.fromhex(env['iv']),bytes.fromhex(env['ciphertext']+env['tag']),canonical(aad).encode()))
                import re
                assert set(field)==set(fields()) and all(re.fullmatch(r'QA TEST [A-Z0-9 -]{1,60}',field[x]) for x in ('recipient','line','locality'))
                assert (field['phone'],field['state'],field['district'],field['pincode'])==('0000000000','Madhya Pradesh','Ujjain','456001')
            else:assert action=='REVOKE' and env is None
            assert hmac.compare_digest(fp,hmac.new(fpkey,canonical(dict(aad,action=action,requestId=request,fields=field)).encode(),'sha256').hexdigest())
            expiry=min(int(time.time())+15,v['expiresAt']//1000)
            try:
                with db.transaction():
                    db.execute('SET SESSION AUTHORIZATION '+lane)
                    ch=val('SELECT gramsetu_pending_address_runtime.challenge()')
                    ehash=sha256(canonical(env).encode()).hexdigest() if env is not None else '-'
                    msg='|'.join(['GS-TEST-PENDING-ADDRESS-ACT-v1',ph,lane,ch['key_id'],ch['transport_review_sha256'],ch['role_review_sha256'],ch['allowlist_sha256'],ekid,eksha,ch['xid'],str(ch['pid']),session,user,draft,request,str(rev),action,'true',fp,ehash,str(expiry)])
                    mac=hmac.new(key,msg.encode(),'sha256').hexdigest()
                    out=val('SELECT gramsetu_pending_address_runtime.act(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)',(user,session,draft,request,rev,action,True,fp,Jsonb(env) if env is not None else None,expiry,mac))
                    assert out['authorized'] and out['userId']==user and out['sessionSha256']==session
                    return out['result']
            finally:trusted()
        def status_read(v,wrong=False,alter=False,expired=False):
            assert set(v)=={'actor','sessionSha256','profileId','profileSha256','expiresAt','buyerCurrent','synthetic','operation'}|({'draftId','requestId'} if v['operation']=='LOOKUP' else {'offset'})
            assert v['profileId']==str(pid) and v['profileSha256']==ph
            user,session,op=v['actor'],v['sessionSha256'],v['operation'];draft=v.get('draftId');request=v.get('requestId');offset=v.get('offset')
            expiry=min(int(time.time())+(0 if expired else 15),v['expiresAt']//1000)
            try:
                with db.transaction():
                    db.execute('SET SESSION AUTHORIZATION '+status_lane)
                    ch=val('SELECT gramsetu_pending_status_runtime.challenge()')
                    msg='|'.join(['GS-TEST-PENDING-ADDRESS-STATUS-v1',ph,status_lane,ch['key_id'],ch['transport_review_sha256'],ch['role_review_sha256'],ch['allowlist_sha256'],ch['xid'],str(ch['pid']),session,user,op,draft or '-',request or '-',str(offset) if offset is not None else '-',str(expiry)])
                    mac='0'*64 if wrong else hmac.new(status_key,msg.encode(),'sha256').hexdigest()
                    if alter:session=dig('altered read session')
                    return val('SELECT gramsetu_pending_status_runtime.read(%s,%s,%s,%s,%s,%s,%s,%s)',(user,session,op,draft,request,offset,expiry,mac))
            finally:trusted()
        def status_scope(user,sess):
            if (user,sess) not in ((str(buyer),sid),(str(buyer),sid3),(str(other),sid2)):return None
            try:
                with db.transaction():
                    db.execute('SET SESSION AUTHORIZATION '+status_lane);ch=val('SELECT gramsetu_pending_status_runtime.challenge()')
                    assert ch['test_profile_sha256']==ph
            finally:trusted()
            current=val("SELECT marketplace.lock_city_commercial_buyer_current(id) FROM marketplace.customer_profiles WHERE user_id=%s",(user,))
            exists=val("SELECT EXISTS(SELECT 1 FROM gramsetu_pending_status_private.admissions a WHERE profile_id=%s AND actor_id=%s AND session_sha=%s AND expires_epoch>floor(extract(epoch FROM clock_timestamp())) AND NOT EXISTS(SELECT 1 FROM gramsetu_pending_status_private.revocations r WHERE (r.profile_id,r.actor_id,r.session_sha)=(a.profile_id,a.actor_id,a.session_sha)))",(pid,user,sess))
            return dict(actor=user,sessionSha256=sess,profileId=str(pid),profileSha256=ph,expiresAt=until*1000,buyerCurrent=True,synthetic=True) if current and exists else None
        def status_negatives():
            body=dict(actor=str(buyer),sessionSha256=sid,profileId=str(pid),profileSha256=ph,expiresAt=until*1000,buyerCurrent=True,synthetic=True,operation='LIST',offset=0)
            def denial(v=body,**kw):
                try:status_read(v,**kw)
                except DBError as e:assert e.sqlstate in ('42501','P0002');return
                raise AssertionError('pending status unexpectedly allowed')
            denial(wrong=True);denial(alter=True);denial(expired=True);denial(dict(body,offset=1));denial(dict(body,actor=str(f['seller_user']),sessionSha256=sid2))
            with db.transaction(force_rollback=True):
                db.execute('INSERT INTO gramsetu_pending_status_private.revocations(profile_id,actor_id,session_sha) VALUES(%s,%s,%s)',(pid,buyer,sid));denial()
            with db.transaction(force_rollback=True):
                db.execute('INSERT INTO gramsetu_test_private.profile_revocations(profile_id) VALUES(%s)',(pid,));denial()
            with db.transaction(force_rollback=True):
                db.execute("UPDATE marketplace.city_commercial_identity_proofs SET revoked_at=clock_timestamp() WHERE id=%s",(f['buyer_identity_proof'],));denial()
            for q in ('SELECT * FROM gramsetu_pending_address_private.revisions','SELECT * FROM gramsetu_pending_status_private.keys','SELECT gramsetu_pending_address_runtime.challenge()','SELECT marketplace.confirm_my_city_commercial_home_address(NULL,NULL,true)'):
                try:
                    with db.transaction():db.execute('SET SESSION AUTHORIZATION '+status_lane);val(q)
                except DBError as e:assert e.sqlstate=='42501'
                else:raise AssertionError('status lane access expanded')
                finally:trusted()
            return True
        def confirmed_summary(user,session,offset):
            if (user,session) not in ((str(buyer),sid),(str(buyer),sid3),(str(other),sid2)):raise AssertionError('summary actor denied')
            expiry=int(time.time())+15
            try:
                with db.transaction():
                    db.execute('SET SESSION AUTHORIZATION '+summary_lane)
                    ch=val('SELECT gramsetu_address_read_runtime.challenge()')
                    msg='|'.join(['GS-TEST-SAVED-ADDRESS-v1',ph,summary_lane,ch['key_id'],ch['transport_review_sha256'],ch['role_review_sha256'],ch['allowlist_sha256'],ch['xid'],str(ch['pid']),session,user,str(offset),str(expiry)])
                    mac=hmac.new(summary_key,msg.encode(),'sha256').hexdigest()
                    out=val('SELECT gramsetu_address_read_runtime.list_reviews(%s,%s,%s,%s,%s)',(user,session,offset,expiry,mac))
                    assert out['authorized'] is True and out['userId']==user and out['sessionSha256']==session and out['offset']==offset
                    return out['result']
            finally:trusted()
        def inspect():
            # No secret, actual only counts + canonical digest comparison; not a customer endpoint.
            n=val('SELECT count(*) FROM gramsetu_pending_address_private.revisions')
            cipher=val("SELECT count(*) FROM gramsetu_pending_address_private.revisions WHERE action='SUBMIT' AND envelope IS NOT NULL")
            revoked=val("SELECT count(*) FROM gramsetu_pending_address_private.revisions WHERE action='REVOKE' AND envelope IS NULL")
            root_count=val('SELECT count(*) FROM gramsetu_pending_address_private.roots')
            raw=val("SELECT count(*) FROM gramsetu_pending_address_private.revisions WHERE envelope::text LIKE '%QA TEST%'")
            assert snapshot()==before and val('SELECT marketplace.city_commercial_home_address_digest(%s)',(own,))==dg
            assert val('SELECT marketplace.city_commercial_pickup_quote(%s,%s,1)',(a['scope'],slot))==a['quote']
            return dict(revisions=n,encrypted=cipher,revoked=revoked,roots=root_count,raw=raw,canonicalUnchanged=True)
        # Private test subprocess protocol, never forwarded to browser or printed by parent.
        print(json.dumps(dict(kind='ready',actor=str(buyer),other=str(other),seller=str(f['seller_user']),profileId=str(pid),profileSha256=ph,encKey=enc_root.hex(),encKeyId=ekid,encKeySha256=eksha,proofKeySha256=sha256(key).hexdigest(),expiresAt=until*1000)),flush=True)
        for line in sys.stdin:
            try:
                c=json.loads(line);op=c['op']
                if op=='close':print(json.dumps(dict(id=c['id'],ok=True,value=inspect())),flush=True);break
                elif op=='scope':v=scope(c['actor'],c['sessionSha256'])
                elif op=='act':v=act_encrypted(c['value'])
                elif op=='status_scope':v=status_scope(c['actor'],c['sessionSha256'])
                elif op=='status':v=status_read(c['value'])
                elif op=='negatives':v=status_negatives()
                elif op=='summary':v=confirmed_summary(c['actor'],c['sessionSha256'],c['offset'])
                elif op=='inspect':v=inspect()
                else:raise AssertionError('unexpected bridge operation')
                print(json.dumps(dict(id=c['id'],ok=True,value=v)),flush=True)
            except DBError as e:
                print(json.dumps(dict(id=c.get('id'),ok=False,code=e.sqlstate)),flush=True)
            except Exception:
                print(json.dumps(dict(id=c.get('id'),ok=False,code='TEST_PROOF_DENIED')),flush=True)
        assert snapshot()==before
    assert val('SELECT count(*) FROM marketplace.orders')==baseline
    assert val('SELECT count(*) FROM gramsetu_pending_address_private.revisions')==0 and val('SELECT count(*) FROM gramsetu_test_private.profiles')==0
    assert not val("SELECT has_function_privilege(%s,'gramsetu_pending_address_runtime.challenge()','EXECUTE')",(lane,))
    assert not val("SELECT has_function_privilege(%s,'gramsetu_pending_status_runtime.challenge()','EXECUTE')",(status_lane,))
    print('PASS actual address status bridge full fixture rollback',flush=True)
if __name__=='__main__':
    from review_bridge import DB
    b=DB()
    try:exercise_address(b)
    finally:b.close()
