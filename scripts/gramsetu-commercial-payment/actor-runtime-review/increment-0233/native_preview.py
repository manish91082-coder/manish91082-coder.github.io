"""Exact TEST-only offer/box preview, current commercial stock, no checkout or finances."""
from hashlib import sha256
from uuid import uuid4
from review_local_errors import Jsonb
from gramsetu_city_commercial_fixture import city_commercial_fixture
import json,hmac,time
from review_local_errors import DBError
def exercise_preview(db):
    val=lambda s,args=():db.execute(s,args).fetchone()[0]
    dig=lambda x:sha256(('0233 synthetic '+x).encode()).hexdigest()
    def actor(uid):
        db.execute('RESET ROLE');db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(uid),));db.execute('SET LOCAL ROLE authenticated')
    def trusted():
        db.execute('RESET SESSION AUTHORIZATION');db.execute('SET SESSION AUTHORIZATION postgres');db.execute('RESET ROLE')
    lane='gs_test_commercial_offer_preview';key=bytes.fromhex('99'*32);sid=dig('session');sid2=dig('other session')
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
    deny_sql('SELECT gramsetu_offer_preview_runtime.challenge()');deny_sql('SELECT * FROM marketplace.inventory_lots');deny_sql('SELECT * FROM gramsetu_offer_preview_private.campaigns');deny_sql("SELECT marketplace.submit_my_city_commercial_pickup(NULL,NULL,NULL,NULL,NULL,NULL,true)")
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
        # Actual explicit dual-signed profile, no original gates overridden, no fake LIVE release.
        now=int(time.time());time.sleep(1.1);now=int(time.time());until=now+600
        pid=uuid4();authority_ids=[uuid4(),uuid4()];ak=[bytes.fromhex('aa'*32),bytes.fromhex('bb'*32)]
        for kid,k,u,r in zip(authority_ids,ak,[sign_v,sign_o],['VERIFIER','OPERATIONS_ADMIN']):
            db.execute("INSERT INTO gramsetu_test_private.authority_keys VALUES(%s,%s,%s,decode(%s,'hex'),to_timestamp(%s),to_timestamp(%s))",(kid,u,r,k.hex(),now,until))
        pin=dict(key_id='qa-preview-key',transport_review_sha256=dig('transport'),role_review_sha256=dig('role'),allowlist_sha256=val('SELECT gramsetu_actor_private.effective_allowlist_sha(%s)',(lane,)),key_sha256=sha256(key).hexdigest(),actors=[str(buyer)])
        manifest=dict(mode='test',profile_id=str(pid),project='synthetic-local',branch='br-localfixture',database=val('SELECT current_database()'),hostname='ep-localreview.c-5.ap-southeast-1.aws.neon.tech',origin='https://protected.example.invalid',auth_issuer='https://ep-localreview.neonauth.c-5.ap-southeast-1.aws.neon.tech',auth_audience='https://ep-localreview.neonauth.c-5.ap-southeast-1.aws.neon.tech',auth_base='https://ep-localreview.neonauth.c-5.ap-southeast-1.aws.neon.tech/'+val('SELECT current_database()')+'/auth',source_sha=dig('source')[:40],archive_sha256=dig('archive'),deployment_id='dpl_LOCAL0233',backend_binding_sha256=dig('backend'),offer_scope_id=str(a['scope']),pickup_slot_id=str(slot),merchant_account_id=str(merchant),provider_account_id=account,max_quantity=1,valid_from=now,valid_until=until,lanes={lane:pin})
        def insert_profile(m):
            h=sha256(json.dumps(m,sort_keys=True,separators=(',',':')).encode()).hexdigest()
            msg='GS-TEST-PROFILE-v1|'+h+'|'+str(authority_ids[0])+'|'+str(authority_ids[1])
            mac=[hmac.new(k,msg.encode(),'sha256').hexdigest() for k in ak]
            db.execute('INSERT INTO gramsetu_test_private.profiles VALUES(%s,%s,%s,%s,%s,%s,%s)',(pid,Jsonb(m),h,*authority_ids,*mac));return h
        ph=insert_profile(manifest)
        db.execute("INSERT INTO gramsetu_offer_preview_private.keys VALUES(%s,decode(%s,'hex'))",(pid,key.hex()))
        def review(user=buyer,session=sid,action='LIST',handle=None,quote_hash=None,expired=False,wrong=False):
            expiry=int(time.time())+(0 if expired else 15)
            try:
                with db.transaction():
                    db.execute('SET SESSION AUTHORIZATION '+lane)
                    ch=val('SELECT gramsetu_offer_preview_runtime.challenge()');assert ch['test_profile_sha256']==ph
                    msg='|'.join(['GS-TEST-CART-PREVIEW-v1',ph,lane,ch['key_id'],ch['transport_review_sha256'],ch['role_review_sha256'],ch['allowlist_sha256'],ch['xid'],str(ch['pid']),session,str(user),action,handle or '-',quote_hash or '-',str(expiry)])
                    mac='0'*64 if wrong else hmac.new(key,msg.encode(),'sha256').hexdigest()
                    return val('SELECT gramsetu_offer_preview_runtime.review_cart(%s,%s,%s,%s,%s,%s,%s)',(user,session,action,handle,quote_hash,expiry,mac))['result']
            finally:trusted()
        def reject(**kw):
            try:review(**kw)
            except DBError as e:
                if e.sqlstate in ("42501","P0002"):return
                raise
            raise AssertionError('unexpected preview accepted')
        before_counts=lambda:tuple(val('SELECT count(*) FROM marketplace.'+t) for t in ('orders','payments','stock_reservations','inventory_movements','commercial_capture_journal','commercial_refund_journal'))+(val('SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s',(slot,)),val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',(a['lot'],)),val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',(b['lot'],)))
        initial=before_counts()
        assert review()['base']['totalMinor']==3000 and review()['selected'] is None and review()['offers']==[]
        def campaign(title,discount,sc):
            id=uuid4()
            db.execute("""INSERT INTO gramsetu_offer_preview_private.campaigns(id,scope_id,slot_id,title,category,revision,terms_sha256,unit_minor,tax_minor,pickup_minor,discount_minor,gramsetu_minor,seller_minor,approval_evidence_sha256,finance_actor,ops_actor,reviewed_at,starts_at,ends_at)
             VALUES(%s,%s,%s,%s,'WEEKEND',1,%s,2500,0,500,%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '10 minutes')""",(id,a['scope'],slot,title,a['quote']['terms_sha256'],discount,discount-sc,sc,dig(title),finance,ops))
            return id
        gs=campaign('QA GramSetu contribution',500,0);mixed=campaign('QA mixed review',400,200)
        q=review();assert len(q['offers'])==1 and q['offers'][0]['sellerMinor']==0
        o=q['offers'][0];assert o['discountMinor']==500 and o['previewMinor']==2500 and o['checkoutAllowed'] is False
        assert review(action='APPLY',handle=o['handle'],quote_hash=o['quoteHash'])['selected']==o
        assert review(action='APPLY',handle=o['handle'],quote_hash=o['quoteHash'])['selected']==o
        reject(user=other);reject(user=other,action='APPLY',handle=o['handle'],quote_hash=o['quoteHash']);reject(session=sid2,action='APPLY',handle=o['handle'],quote_hash=o['quoteHash']);reject(action='APPLY',handle=o['handle'],quote_hash='0'*64);reject(expired=True);reject(wrong=True)
        def consent(member,hash_):
            db.execute("INSERT INTO gramsetu_offer_preview_private.seller_consent VALUES(%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '5 minutes')",(mixed,member,hash_,dig('consent')))
        terms=val("SELECT gramsetu_offer_preview_private.campaign_terms(c) FROM gramsetu_offer_preview_private.campaigns c WHERE c.id=%s",(mixed,))
        with db.transaction(force_rollback=True):
            consent(f['seller_member'],'a'*64);assert len(review()['offers'])==1
        with db.transaction(force_rollback=True):
            consent(f['counter_member'],terms);assert len(review()['offers'])==1
        consent(f['seller_member'],terms)
        assert any(x['sellerMinor']==200 and x['gramsetuMinor']==200 for x in review()['offers'])
        # Exact current two component price/version snapshots; same offer duplicate is denied.
        def component(p):
            q=p['quote'];return dict(scopeId=str(p['scope']),revision=q['revision'],termsSha256=q['terms_sha256'],unitMinor=q['unit_price_minor'],taxMinor=q['tax_minor'],pickupMinor=q['pickup_fee_minor'])
        def box(comps,title='QA reviewed local box'):
            id=uuid4();db.execute("""INSERT INTO gramsetu_offer_preview_private.boxes VALUES(%s,%s,%s,%s,'LOCAL',%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '10 minutes')""",(id,a['scope'],slot,title,Jsonb(comps),dig(title),verifier,ops));return id
        bid=box([component(a),component(b)]);box([component(a),component(a)],'QA duplicate component')
        q=review();boxes=[x for x in q['offers'] if x['kind']=='BOX'];assert len(boxes)==1
        bx=boxes[0];assert bx['baseMinor']==5000 and bx['previewMinor']==5000 and len(bx['components'])==2 and bx['discountMinor']==0
        assert review(action='APPLY',handle=bx['handle'],quote_hash=bx['quoteHash'])['selected']==bx
        for p in (a,b):
            with db.transaction(force_rollback=True):
                db.execute("UPDATE marketplace.inventory_lots SET lot_status='RECALLED' WHERE id=%s",(p['lot'],))
                assert not any(x['kind']=='BOX' for x in review()['offers']);reject(action='APPLY',handle=bx['handle'],quote_hash=bx['quoteHash'])
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.seller_listings SET unit_price=unit_price+1 WHERE id=%s",(b['listing'],));assert not any(x['kind']=='BOX' for x in review()['offers'])
            reject(action='APPLY',handle=bx['handle'],quote_hash=bx['quoteHash'])
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.seller_listings SET unit_price=unit_price+1 WHERE id=%s",(a['listing'],));assert review()['base'] is None and review()['offers']==[]
            reject(action='APPLY',handle=o['handle'],quote_hash=o['quoteHash'])
        with db.transaction(force_rollback=True):
            db.execute("INSERT INTO gramsetu_offer_preview_private.revocations(kind,item_id) VALUES('SELLER_CONSENT',%s)",(mixed,));assert not any(x['sellerMinor']>0 for x in review()['offers'])
        with db.transaction(force_rollback=True):
            db.execute("INSERT INTO gramsetu_offer_preview_private.revocations(kind,item_id) VALUES('CAMPAIGN',%s)",(gs,));reject(action='APPLY',handle=o['handle'],quote_hash=o['quoteHash'])
        with db.transaction(force_rollback=True):
            db.execute("INSERT INTO gramsetu_offer_preview_private.revocations(kind,item_id) VALUES('BOX',%s)",(bid,));reject(action='APPLY',handle=bx['handle'],quote_hash=bx['quoteHash'])
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s AND platform_role='FINANCE'",(finance,));assert not any(x['kind']=='OFFER' for x in review()['offers'])
        # Expiring campaign inserted with an explicit reviewed short window.
        cid=uuid4()
        db.execute("""INSERT INTO gramsetu_offer_preview_private.campaigns(id,scope_id,slot_id,title,category,revision,terms_sha256,unit_minor,tax_minor,pickup_minor,discount_minor,gramsetu_minor,seller_minor,approval_evidence_sha256,finance_actor,ops_actor,reviewed_at,starts_at,ends_at)
         VALUES(%s,%s,%s,'QA expiring preview','LOCAL',1,%s,2500,0,500,100,100,0,%s,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '2 seconds')""",(cid,a['scope'],slot,a['quote']['terms_sha256'],dig('expiry campaign'),finance,ops))
        ex=next(x for x in review()['offers'] if x['title']=='QA expiring preview');time.sleep(2.1);reject(action='APPLY',handle=ex['handle'],quote_hash=ex['quoteHash'])
        assert before_counts()==initial
        assert val('SELECT marketplace.city_commercial_pickup_quote(%s,%s,1)',(a['scope'],slot))==a['quote']
        assert val("SELECT count(*) FROM marketplace.city_commercial_live_launch_releases WHERE mode='live'")==0
        print('PASS exact signed TEST offer/box preview: explicit apply/replay no order/stock/ledger writes, buyer/forged/session/expiry/price/stock/payer/revoke/duplicate SKU denial; canonical ₹30 undiscouted unchanged; no payable box or discount checkout')
    assert val('SELECT count(*) FROM marketplace.orders')==baseline
    print('PASS isolated preview fixture rollback')
