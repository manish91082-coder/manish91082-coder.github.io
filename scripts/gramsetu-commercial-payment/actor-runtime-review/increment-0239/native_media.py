"""Exact TEST-only offer/box preview, current commercial stock, no checkout or finances."""
from hashlib import sha256
from uuid import uuid4
from review_local_errors import Jsonb
from gramsetu_city_commercial_fixture import city_commercial_fixture
import json,hmac,time
from review_local_errors import DBError
def exercise_media(db):
    val=lambda s,args=():db.execute(s,args).fetchone()[0]
    dig=lambda x:sha256(('0233 synthetic '+x).encode()).hexdigest()
    def actor(uid):
        db.execute('RESET ROLE');db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(uid),));db.execute('SET LOCAL ROLE authenticated')
    def trusted():
        db.execute('RESET SESSION AUTHORIZATION');db.execute('SET SESSION AUTHORIZATION postgres');db.execute('RESET ROLE')
    lane='gs_test_media_review';key=bytes.fromhex('99'*32);sid=dig('session');sid2=dig('other session')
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
    deny_sql('SELECT gramsetu_media_review_runtime.challenge()');deny_sql('SELECT * FROM marketplace.inventory_lots');deny_sql('SELECT * FROM gramsetu_media_review_private.keys');deny_sql("SELECT marketplace.submit_my_city_commercial_pickup(NULL,NULL,NULL,NULL,NULL,NULL,true)")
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
        policy=val("INSERT INTO marketplace.city_commercial_catalogue_policies(mode,category_code,approval_sha256,supply_terms_sha256,required_compliance_types,effective_at,expires_at,enabled) VALUES('test','ART',%s,%s,ARRAY['QA_ART_REVIEW'],clock_timestamp(),clock_timestamp()+interval '1 day',true) RETURNING id",(dig('catalogue approval'),dig('supply terms')))
        db.execute("INSERT INTO marketplace.listing_draft_site_access(location_id,user_id,capability) VALUES(%s,%s,'AUTHOR'),(%s,%s,'REVIEWER')",(ss,f['seller_user'],ss,verifier))
        def make_product(name,price_minor):
            family=val("INSERT INTO marketplace.catalogue_families(family_name,category_code,category_group,record_class) VALUES(%s,'ART','handicraft','OWNER_SUPPLIED_PROFILE') RETURNING id",(name,))
            draft=uuid4();actor(f['seller_user']);assert val("SELECT marketplace.submit_city_commercial_catalogue_draft(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,true)",(draft,policy,ss,family,source,name,'blue',1,'piece','QA cotton','MADE',price_minor))==draft
            actor(f['producer_user']);assert val("SELECT marketplace.confirm_city_commercial_catalogue_producer(%s,%s,%s,true)",(draft,dig('supply terms'),uuid4()))==draft
            trusted();manifest=val("INSERT INTO marketplace.city_commercial_catalogue_evidence_manifests(draft_id,private_evidence_reference,manifest_sha256,origin_private_object_key,origin_sha256,media_object_key,media_sha256,media_rights_basis,rights_evidence_sha256,compliance_evidence,expires_at) VALUES(%s,%s,%s,%s,%s,%s,%s,'QA synthetic only rights',%s,%s,clock_timestamp()+interval '1 day') RETURNING id",(draft,uuid4(),dig(name+' manifest'),'private/QA/origin-'+str(draft),dig(name+' origin'),'private/QA/media-'+str(draft),dig(name+' media'),dig(name+' rights'),Jsonb({'QA_ART_REVIEW':dig(name+' label')})))
            actor(verifier);assert val("SELECT marketplace.review_city_commercial_catalogue(%s,%s,%s,true)",(draft,manifest,uuid4()))==draft
            actor(ops);pub=val("SELECT marketplace.publish_city_commercial_catalogue(%s,%s,true)",(draft,uuid4()));trusted();assert pub['sale_ready'] is False
            from uuid import UUID
            sku,listing,supply=(UUID(pub[k]) for k in ('sku_id','listing_id','source_link_id'))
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
            scope=val("""INSERT INTO marketplace.city_commercial_offer_scopes(listing_id,origin_supply_link_id,pickup_approval_id,route_id,merchant_scope_id,counter_member_id,mode,revision,category_class,pincode,terms_sha256,approval_evidence_sha256,required_compliance_types,required_accepted_types,unit_price_minor,tax_per_unit_minor,pickup_fee_minor,max_quantity,verified_by,approved_by,verified_at,approved_at,valid_until,sales_enabled,fulfilment_enabled)
            VALUES(%s,%s,%s,%s,%s,%s,'test',1,'MP_ART_HANDLOOM','456001',%s,%s,ARRAY['QA_ART_REVIEW'],ARRAY['QA_ART_REVIEW'],%s,0,500,1,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '1 day',true,true) RETURNING id""",(listing,supply,approval,route,ms,f['counter_member'],dig(name+' terms'),dig(name+' scope'),price_minor,verifier,ops))
            db.execute("INSERT INTO marketplace.city_commercial_lot_evidence(lot_id,origin_supply_link_id,transfer_id,inspection_evidence_sha256,verified_by,approved_by,verified_at,approved_at) VALUES(%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp())",(lot,supply,t,dig(name+' inspection'),verifier,ops))
            quote=val('SELECT marketplace.city_commercial_pickup_quote(%s,%s,1)',(scope,slot));assert quote and quote['total_minor']==price_minor+500
            return dict(scope=scope,lot=lot,listing=listing,quote=quote,manifest=manifest,draft=draft,sku=sku,name=name)
        a=make_product('QA Ujjain woven decorative bag',2500);b=make_product('QA Ujjain handloom table mat',1500)
        print('PASS actual two distinct canonical SKU origin/stock/custody offers same verified Ujjain pickup')
        # Actual explicit dual-signed profile, no original gates overridden, no fake LIVE release.
        now=int(time.time());time.sleep(1.1);now=int(time.time());until=now+12
        pid=uuid4();authority_ids=[uuid4(),uuid4()];ak=[bytes.fromhex('aa'*32),bytes.fromhex('bb'*32)]
        for kid,k,u,r in zip(authority_ids,ak,[sign_v,sign_o],['VERIFIER','OPERATIONS_ADMIN']):
            db.execute("INSERT INTO gramsetu_test_private.authority_keys VALUES(%s,%s,%s,decode(%s,'hex'),to_timestamp(%s),to_timestamp(%s))",(kid,u,r,k.hex(),now,until))
        pin=dict(key_id='qa-media-key',transport_review_sha256=dig('transport'),role_review_sha256=dig('role'),allowlist_sha256=val('SELECT gramsetu_actor_private.effective_allowlist_sha(%s)',(lane,)),key_sha256=sha256(key).hexdigest(),actors=[str(ops),str(sign_o),str(buyer)])
        manifest=dict(mode='test',profile_id=str(pid),project='synthetic-local',branch='br-localfixture',database=val('SELECT current_database()'),hostname='ep-localreview.c-5.ap-southeast-1.aws.neon.tech',origin='https://protected.example.invalid',auth_issuer='https://ep-localreview.neonauth.c-5.ap-southeast-1.aws.neon.tech',auth_audience='https://ep-localreview.neonauth.c-5.ap-southeast-1.aws.neon.tech',auth_base='https://ep-localreview.neonauth.c-5.ap-southeast-1.aws.neon.tech/'+val('SELECT current_database()')+'/auth',source_sha=dig('source')[:40],archive_sha256=dig('archive'),deployment_id='dpl_LOCAL0233',backend_binding_sha256=dig('backend'),offer_scope_id=str(a['scope']),pickup_slot_id=str(slot),merchant_account_id=str(merchant),provider_account_id=account,max_quantity=1,valid_from=now,valid_until=until,lanes={lane:pin})
        def insert_profile(m):
            h=sha256(json.dumps(m,sort_keys=True,separators=(',',':')).encode()).hexdigest()
            msg='GS-TEST-PROFILE-v1|'+h+'|'+str(authority_ids[0])+'|'+str(authority_ids[1])
            mac=[hmac.new(k,msg.encode(),'sha256').hexdigest() for k in ak]
            db.execute('INSERT INTO gramsetu_test_private.profiles VALUES(%s,%s,%s,%s,%s,%s,%s)',(pid,Jsonb(m),h,*authority_ids,*mac));return h
        ph=insert_profile(manifest)
        db.execute("INSERT INTO gramsetu_media_review_private.keys VALUES(%s,decode(%s,'hex'))",(pid,key.hex()))
        aid=uuid4();db.execute("INSERT INTO gramsetu_ops_health_private.assignments VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '4 minutes')",(aid,pid,ops,a['scope'],slot,merchant,sign_v,sign_o,dig('independent assigned scope')))
        def read(user=ops,session=sid,expired=False,wrong=False,alter=False):
            expiry=int(time.time())+(0 if expired else 15)
            try:
                with db.transaction():
                    db.execute('SET SESSION AUTHORIZATION '+lane);ch=val('SELECT gramsetu_media_review_runtime.challenge()');assert ch['test_profile_sha256']==ph
                    msg='|'.join(['GS-TEST-MEDIA-METADATA-v1',ph,lane,ch['key_id'],ch['transport_review_sha256'],ch['role_review_sha256'],ch['allowlist_sha256'],ch['xid'],str(ch['pid']),session,str(user),str(expiry)])
                    mac='0'*64 if wrong else hmac.new(key,msg.encode(),'sha256').hexdigest()
                    return val('SELECT gramsetu_media_review_runtime.list_metadata(%s,%s,%s,%s)',(user,sid2 if alter else session,expiry,mac))['result']
            finally:trusted()
        def reject(**kw):
            try:read(**kw)
            except DBError as e:
                if e.sqlstate in ("42501","P0002"):return
                raise
            raise AssertionError('unexpected media read accepted')
        def locator(product,kind,h,digest_override=None):
            m=product['manifest'];db.execute("INSERT INTO marketplace.city_commercial_catalogue_artifact_locators(manifest_id,artifact_kind,compliance_type,logical_key,artifact_sha256,mime_type,byte_count) VALUES(%s,%s,%s,%s,%s,%s,100)",(m,kind,'QA_ART_REVIEW' if kind=='COMPLIANCE' else '',f'catalogue-evidence/{m}/{kind}',digest_override or dig(product['name']+' '+h),'image/webp' if kind=='MEDIA' else 'text/plain'))
        def register(product):
            for kind,h in [('MANIFEST','manifest'),('ORIGIN','origin'),('MEDIA','media'),('RIGHTS','rights'),('COMPLIANCE','label')]:locator(product,kind,h)
        counts=lambda:tuple(val('SELECT count(*) FROM marketplace.'+t) for t in ('orders','payments','stock_reservations','inventory_movements','city_commercial_catalogue_publications','product_media','city_commercial_catalogue_reviews'))
        initial=counts();first=read();assert len(first['rows'])==1 and first['rows'][0]['productName']==a['name'] and first['rows'][0]['evidenceRegistered'] is False and first['rows'][0]['reviewCurrent'] is False
        register(b);assert read()==first
        with db.transaction(force_rollback=True):
            locator(a,'MEDIA','media','a'*64);locator(a,'RIGHTS','rights');assert read()['rows'][0]['evidenceRegistered'] is False
        register(a);r=read();assert r['rows'][0]['evidenceRegistered'] is True and r['rows'][0]['reviewCurrent'] is True and r['rows'][0]['rightsStatus']=='CLEARED';assert r['rows'][0]['productName']==a['name'] and b['name'] not in str(r)
        assert not any(x in str(r) for x in (str(a['manifest']),str(a['draft']),str(a['sku']),str(ops),'private/QA','catalogue-evidence',dig(a['name']+' media')))
        reject(user=sign_o);reject(user=buyer);reject(user=verifier);reject(wrong=True);reject(expired=True);reject(alter=True)
        with db.transaction(force_rollback=True):
            db.execute("INSERT INTO gramsetu_ops_health_private.assignments VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '4 minutes')",(uuid4(),pid,sign_o,b['scope'],slot,merchant,sign_v,ops,dig('foreign scope assignment')));reject(user=sign_o)
        with db.transaction(force_rollback=True):
            db.execute("INSERT INTO marketplace.product_media(product_sku_id,organisation_id,object_key,rights_basis,rights_status,product_match_status,visual_status,media_status,reviewed_by) SELECT product_sku_id,organisation_id,object_key,rights_basis,rights_status,product_match_status,visual_status,media_status,reviewed_by FROM marketplace.product_media WHERE product_sku_id=%s",(a['sku'],));v=read()['rows'][0];assert v['reviewCurrent'] is False and v['rightsStatus'] is None
        assert not val("SELECT has_table_privilege(%s,'marketplace.product_media','SELECT')",(lane,)) and not val("SELECT has_function_privilege(%s,'gramsetu_catalogue_evidence_runtime.authorize_review_artifacts(uuid,uuid,uuid)','EXECUTE')",(lane,))
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.product_media SET rights_status='EXPIRED' WHERE product_sku_id=%s",(a['sku'],));v=read()['rows'][0];assert v['rightsStatus']=='EXPIRED' and v['reviewCurrent'] is False
        with db.transaction(force_rollback=True):
            db.execute('UPDATE marketplace.city_commercial_catalogue_evidence_manifests SET revoked_at=clock_timestamp() WHERE id=%s',(a['manifest'],));assert read()['rows'][0]['reviewCurrent'] is False
        with db.transaction(force_rollback=True):
            db.execute('INSERT INTO gramsetu_ops_health_private.revocations(assignment_id) VALUES(%s)',(aid,));reject()
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s AND platform_role='OPERATIONS_ADMIN'",(ops,));reject()
        with db.transaction(force_rollback=True):
            db.execute('INSERT INTO gramsetu_test_private.profile_revocations(profile_id) VALUES(%s)',(pid,));reject()
        assert read()==r and counts()==initial and val('SELECT marketplace.city_commercial_pickup_quote(%s,%s,1)',(a['scope'],slot))==a['quote']
        print('PASS actual canonical two independently reviewed published SKU scopes, original assignment only, scoped metadata, incorrect/missing artifact descriptor, expired rights and revoked manifest held, foreign actor and raw denied, no commerce or publication changes')
        time.sleep(max(0,until-time.time()+0.2));reject();print('PASS expired signed profile read denied')
    assert val('SELECT count(*) FROM marketplace.orders')==baseline
    print('PASS complete native disposable rollback')
if __name__=='__main__':
    from review_bridge import DB
    b=DB()
    try:exercise_media(b)
    finally:b.close()
