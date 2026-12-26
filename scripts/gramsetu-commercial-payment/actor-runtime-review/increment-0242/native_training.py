"""Exact TEST-only offer/box preview, current commercial stock, no checkout or finances."""
from hashlib import sha256
from uuid import uuid4
from review_local_errors import Jsonb
from gramsetu_city_commercial_fixture import city_commercial_fixture
import json,hmac,time
from review_local_errors import DBError
def exercise_training(db):
    val=lambda s,args=():db.execute(s,args).fetchone()[0]
    dig=lambda x:sha256(('0233 synthetic '+x).encode()).hexdigest()
    def actor(uid):
        db.execute('RESET ROLE');db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(uid),));db.execute('SET LOCAL ROLE authenticated')
    def trusted():
        db.execute('RESET SESSION AUTHORIZATION');db.execute('SET SESSION AUTHORIZATION postgres');db.execute('RESET ROLE')
    lane='gs_test_training_assessment';key=bytes.fromhex('99'*32);sid=dig('session');sid2=dig('other session')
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
    deny_sql('SELECT gramsetu_training_runtime.challenge()');deny_sql('SELECT * FROM marketplace.inventory_lots');deny_sql('SELECT * FROM gramsetu_training_private.keys');deny_sql("SELECT marketplace.submit_my_city_commercial_pickup(NULL,NULL,NULL,NULL,NULL,NULL,true)")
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
        driver=uuid4();db.execute('INSERT INTO neon_auth."user"(id,"emailVerified",email) VALUES(%s,true,%s)',(driver,'qa-'+str(driver)+'@example.test'))
        fr=f['franchise_user'];db.execute('UPDATE neon_auth."user" SET "emailVerified"=true,email=%s WHERE id=%s',('qa-'+str(fr)+'@example.test',fr));fr_activation=val("SELECT id FROM marketplace.city_commercial_actor_activations WHERE actor_user_id=%s AND role='FRANCHISE'",(fr,))
        notice='GRAMSETU-REGISTRATION-PRIVACY-1.0';terms=dig('delivery terms');privacy=dig('delivery privacy');req=uuid4()
        policy=val("INSERT INTO marketplace.city_commercial_enrollment_policies(role,terms_version,terms_sha256,privacy_version,privacy_sha256,business_approval_sha256,effective_at,enabled) VALUES('DELIVERY',%s,%s,%s,%s,%s,clock_timestamp(),true) RETURNING id",('QA-DELIVERY-'+str(req)[:8],terms,notice,privacy,dig('delivery business')))
        form={'application_type':'DELIVERY','schema_version':'gramsetu-registration/1.2','client_state':'SUBMITTED','organisation':{'organisation_type':'LOCAL_PARTNER','public_name':'QA delivery partner'},'applicant':{'representative_name':'QA synthetic driver'},'operating_site':{'site_name':'QA delivery base','village':'QA village','state':'Madhya Pradesh','district':'Ujjain','pincode':'456001'},'profile':{'partner_type':'DELIVERY'},'evidence':{'upload_status':'NOT_ENABLED_PRIVATE_EVIDENCE_REQUIRED'},'consent':{'notice_version':notice,'application_processing':True,'accuracy_declaration':True,'approval_boundary_acknowledged':True}}
        consent={'privacy_notice_version':notice,'application_processing':True,'accuracy_declaration':True,'approval_boundary_acknowledged':True}
        actor(driver);eid=val('SELECT marketplace.submit_city_commercial_delivery_enrollment(%s,%s,%s,%s,%s,%s,true)',(policy,terms,privacy,Jsonb(form),Jsonb(consent),req));intake=next(x['intake_id'] for x in val('SELECT marketplace.read_my_city_commercial_enrollments()') if x['enrollment_id']==str(eid))
        actor(verifier);val("SELECT marketplace.review_registration(%s,'STARTED_REVIEW','REVIEW_STARTED',%s,'{}'::jsonb)",(intake,uuid4()));val("SELECT marketplace.review_registration(%s,'APPROVED_IN_PRINCIPLE','PRELIMINARY_REVIEW_PASSED',%s,'{}'::jsonb)",(intake,uuid4()));trusted()
        manifest_d=val("INSERT INTO marketplace.city_commercial_evidence_manifests(enrollment_id,manifest_sha256,private_storage_reference,expires_at) VALUES(%s,%s,%s,clock_timestamp()+interval '1 day') RETURNING id",(eid,dig('delivery manifest'),uuid4()))
        ident=val("INSERT INTO marketplace.city_commercial_identity_proofs(enrollment_id,verified_user_id,identity_manifest_sha256,private_identity_reference,verified_at,expires_at) VALUES(%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",(eid,driver,dig('delivery identity'),uuid4()))
        actor(verifier);val('SELECT marketplace.attest_city_commercial_business_role(%s,%s,%s,true)',(eid,dig('delivery manifest'),uuid4()));actor(ops);org=val('SELECT marketplace.bind_city_commercial_pending_role(%s,%s,true)',(eid,uuid4()));trusted()
        site_d=val("INSERT INTO marketplace.city_commercial_activation_site_reviews(enrollment_id,evidence_manifest_id,verifier_id,site_evidence_sha256,site_name,state,district,village,pincode,verified_at,expires_at) VALUES(%s,%s,%s,%s,'QA delivery base','Madhya Pradesh','Ujjain','QA village','456001',clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",(eid,manifest_d,verifier,dig('delivery site')))
        vehicle=val("INSERT INTO marketplace.city_commercial_delivery_transport_reviews(enrollment_id,evidence_manifest_id,verifier_id,transport_mode,safety_training_evidence_sha256,applicable_document_review_sha256,motor_document_evidence_sha256,private_transport_reference,max_load_grams,max_daily_deliveries,max_route_km,verified_at,expires_at) VALUES(%s,%s,%s,'MOTOR_TWO_WHEELER',%s,%s,%s,%s,5000,10,15,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",(eid,manifest_d,verifier,dig('prior independent synthetic safety evidence'),dig('delivery docs'),dig('motor docs'),uuid4()))
        actor(ops);delivery=val('SELECT marketplace.approve_city_commercial_delivery_admission(%s,%s,true)',(eid,uuid4()));trusted();admission=delivery['admission_id'];assert delivery['home_delivery_active'] is False
        cov=val("INSERT INTO marketplace.city_commercial_delivery_coverage_reviews(admission_id,verifier_id,state,district,pincode,daily_capacity,max_route_km,handling_class,coverage_evidence_sha256,private_coverage_reference,verified_at,expires_at) VALUES(%s,%s,'Madhya Pradesh','Ujjain','456001',6,10,'AMBIENT',%s,%s,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",(admission,verifier,dig('coverage'),uuid4()))
        actor(ops);coverage=val('SELECT marketplace.approve_city_commercial_delivery_coverage(%s,%s,true)',(cov,uuid4()));trusted();assert coverage['home_delivery_active'] is False
        # Actual explicit dual-signed profile, no original gates overridden, no fake LIVE release.
        now=int(time.time());time.sleep(1.1);now=int(time.time());until=now+20
        pid=uuid4();authority_ids=[uuid4(),uuid4()];ak=[bytes.fromhex('aa'*32),bytes.fromhex('bb'*32)]
        for kid,k,u,r in zip(authority_ids,ak,[sign_v,sign_o],['VERIFIER','OPERATIONS_ADMIN']):
            db.execute("INSERT INTO gramsetu_test_private.authority_keys VALUES(%s,%s,%s,decode(%s,'hex'),to_timestamp(%s),to_timestamp(%s))",(kid,u,r,k.hex(),now,until))
        pin=dict(key_id='qa-training-key',transport_review_sha256=dig('transport'),role_review_sha256=dig('role'),allowlist_sha256=val('SELECT gramsetu_actor_private.effective_allowlist_sha(%s)',(lane,)),key_sha256=sha256(key).hexdigest(),actors=[str(driver),str(f['franchise_user']),str(buyer),str(other)])
        manifest=dict(mode='test',profile_id=str(pid),project='synthetic-local',branch='br-localfixture',database=val('SELECT current_database()'),hostname='ep-localreview.c-5.ap-southeast-1.aws.neon.tech',origin='https://protected.example.invalid',auth_issuer='https://ep-localreview.neonauth.c-5.ap-southeast-1.aws.neon.tech',auth_audience='https://ep-localreview.neonauth.c-5.ap-southeast-1.aws.neon.tech',auth_base='https://ep-localreview.neonauth.c-5.ap-southeast-1.aws.neon.tech/'+val('SELECT current_database()')+'/auth',source_sha=dig('source')[:40],archive_sha256=dig('archive'),deployment_id='dpl_LOCAL0233',backend_binding_sha256=dig('backend'),offer_scope_id=str(a['scope']),pickup_slot_id=str(slot),merchant_account_id=str(merchant),provider_account_id=account,max_quantity=1,valid_from=now,valid_until=until,lanes={lane:pin})
        def insert_profile(m):
            h=sha256(json.dumps(m,sort_keys=True,separators=(',',':')).encode()).hexdigest()
            msg='GS-TEST-PROFILE-v1|'+h+'|'+str(authority_ids[0])+'|'+str(authority_ids[1])
            mac=[hmac.new(k,msg.encode(),'sha256').hexdigest() for k in ak]
            db.execute('INSERT INTO gramsetu_test_private.profiles VALUES(%s,%s,%s,%s,%s,%s,%s)',(pid,Jsonb(m),h,*authority_ids,*mac));return h
        ph=insert_profile(manifest)
        db.execute("INSERT INTO gramsetu_training_private.keys VALUES(%s,decode(%s,'hex'))",(pid,key.hex()))
        pa,fa=uuid4(),uuid4();db.execute("INSERT INTO gramsetu_training_private.assignments VALUES(%s,%s,%s,'PARTNER',%s,%s,NULL,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '4 minutes'),(%s,%s,%s,'FRANCHISE',NULL,NULL,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '4 minutes')",(pa,pid,driver,admission,cov,sign_v,sign_o,dig('partner assigned training'),fa,pid,fr,fr_activation,sign_v,sign_o,dig('franchise assigned training')))
        version='GS_ROLE_PRACTICE_HI_V1_DRAFT';partner_answers=[1,0,2,1,0,2,1,0];fr_answers=[2,0,1,2,0,1,2,0]
        def assess(user=driver,role='PARTNER',session=sid,action='LIST',offset=0,version_=None,answers=None,request=None,expired=False,wrong=False,alter=False):
            expiry=int(time.time())+(0 if expired else 15)
            try:
                with db.transaction():
                    db.execute('SET SESSION AUTHORIZATION '+lane);ch=val('SELECT gramsetu_training_runtime.challenge()');assert ch['test_profile_sha256']==ph
                    msg='|'.join(['GS-TEST-TRAINING-v1',ph,lane,ch['key_id'],ch['transport_review_sha256'],ch['role_review_sha256'],ch['allowlist_sha256'],ch['xid'],str(ch['pid']),session,str(user),role,action,str(offset),version_ or '-',','.join(map(str,answers)) if answers is not None else '-',str(request) if request else '-',str(expiry)])
                    mac='0'*64 if wrong else hmac.new(key,msg.encode(),'sha256').hexdigest()
                    # PGlite adapter passes JSON arrays; use literal safely parameterized as canonical typed int array text.
                    return val('SELECT gramsetu_training_runtime.assess(%s,%s,%s,%s,%s,%s,%s::integer[],%s,%s,%s)',(user,sid2 if alter else session,role,action,offset,version_,('{'+','.join(map(str,answers))+'}') if answers is not None else None,request,expiry,mac))['result']
            finally:trusted()
        def reject(**kw):
            try:assess(**kw)
            except DBError as e:
                if e.sqlstate in ('42501','P0002','22023'):return
                raise
            raise AssertionError('unexpected training accepted')
        before=lambda:tuple(val('SELECT count(*) FROM marketplace.'+t) for t in ('orders','payments','stock_reservations','inventory_movements','city_commercial_actor_activations','city_commercial_delivery_admissions','partner_assignments','city_commercial_membership_document_requests'))
        initial=before();assert assess()['rows']==[] and assess(user=fr,role='FRANCHISE')['rows']==[]
        r=uuid4();x=assess(action='SUBMIT',version_=version,answers=partner_answers,request=r);receipt=x['submitted'];assert receipt['score']==8 and receipt['criticalMissed']==0 and receipt['outcome']=='PRACTICE_THRESHOLD_MET' and receipt['official'] is False and receipt['authorizesWork'] is False
        assert assess(action='SUBMIT',version_=version,answers=partner_answers,request=r)==x and val('SELECT count(*) FROM gramsetu_training_private.receipts')==1
        different=partner_answers.copy();different[1]=1;reject(action='SUBMIT',version_=version,answers=different,request=r)
        bad=assess(action='SUBMIT',version_=version,answers=different,request=uuid4())['submitted'];assert bad['score']==7 and bad['criticalMissed']==1 and bad['outcome']=='PRACTICE_AGAIN'
        fr_wrong=fr_answers.copy();fr_wrong[0]=0;frec=assess(user=fr,role='FRANCHISE',action='SUBMIT',version_=version,answers=fr_wrong,request=uuid4())['submitted'];assert frec['score']==7 and frec['criticalMissed']==0 and frec['outcome']=='PRACTICE_THRESHOLD_MET'
        assert len(assess()['rows'])==2 and len(assess(user=fr,role='FRANCHISE')['rows'])==1 and frec['label'] not in str(assess())
        reject(user=fr);reject(user=driver,role='FRANCHISE');reject(user=buyer);reject(wrong=True);reject(expired=True);reject(alter=True);reject(action='SUBMIT',version_='wrong',answers=partner_answers,request=uuid4());reject(action='SUBMIT',version_=version,answers=[0]*7,request=uuid4())
        with db.transaction(force_rollback=True):
            db.execute('INSERT INTO gramsetu_training_private.revocations(assignment_id) VALUES(%s)',(pa,));reject();assert assess(user=fr,role='FRANCHISE')['rows']
        with db.transaction(force_rollback=True):
            db.execute('UPDATE marketplace.city_commercial_delivery_transport_reviews SET revoked_at=clock_timestamp() WHERE id=%s',(vehicle,));reject()
        with db.transaction(force_rollback=True):
            db.execute('INSERT INTO gramsetu_test_private.profile_revocations(profile_id) VALUES(%s)',(pid,));reject();reject(user=fr,role='FRANCHISE')
        assert before()==initial and val('SELECT marketplace.city_commercial_pickup_quote(%s,%s,1)',(a['scope'],slot))==a['quote'];assert val("SELECT service_status FROM marketplace.service_areas WHERE id=%s",(coverage['service_area_id'],))=='PENDING'
        assert not val("SELECT has_function_privilege(%s,'marketplace.activate_city_commercial_business_role(uuid,uuid,boolean)','EXECUTE')",(lane,))
        print('PASS actual current independently assigned DELIVERY/PARTNER and FRANCHISE, fixed 8 each server score/critical threshold, separate immutable receipts, duplicate and changed replay, foreign/wrong role/assignment/revoke/expiry denial, no operating rights or canonical commerce mutation')
        time.sleep(max(0,until-time.time()+0.2));reject();print('PASS expired signed profile denies assessment read')
    assert val('SELECT count(*) FROM marketplace.orders')==baseline and val('SELECT count(*) FROM gramsetu_training_private.receipts')==0
    print('PASS complete disposable role/assessment rollback')
if __name__=='__main__':
    from review_bridge import DB
    b=DB()
    try:exercise_training(b)
    finally:b.close()
