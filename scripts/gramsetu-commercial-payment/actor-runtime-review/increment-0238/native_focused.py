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
    lane='gs_test_commercial_ops_work_read';key=bytes.fromhex('99'*32);sid=dig('session')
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
        qa_orders=[]
        for product in (a,b):
            actor(buyer);request=uuid4()
            oid=val('SELECT marketplace.submit_my_city_commercial_pickup(%s,%s,%s,1,%s,%s,true)',(request,product['scope'],slot,Jsonb(product['quote']),dig('pickup proof'+str(request))));trusted();qa_orders.append(oid)
            if len(qa_orders)==1:
                actor(f['seller_user']);val('SELECT marketplace.accept_city_commercial_pickup_order(%s,%s,true)',(oid,uuid4()));trusted()
            db.execute("UPDATE marketplace.stock_reservations SET held_until=clock_timestamp()-interval '10 minutes' WHERE id=(SELECT stock_reservation_id FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s)",(oid,))
            db.execute("UPDATE marketplace.orders SET updated_at=clock_timestamp()-interval '10 minutes' WHERE id=%s",(oid,))
        assert len(set(qa_orders))==2
        now=int(time.time());time.sleep(1.1);now=int(time.time());until=now+600
        pid=uuid4();authority_ids=[uuid4(),uuid4()];ak=[bytes.fromhex('aa'*32),bytes.fromhex('bb'*32)]
        for kid,k,u,r in zip(authority_ids,ak,[sign_v,sign_o],['VERIFIER','OPERATIONS_ADMIN']):
            db.execute("INSERT INTO gramsetu_test_private.authority_keys VALUES(%s,%s,%s,decode(%s,'hex'),to_timestamp(%s),to_timestamp(%s))",(kid,u,r,k.hex(),now,until))
        pin=dict(key_id='qa-health-key',transport_review_sha256=dig('transport'),role_review_sha256=dig('role'),allowlist_sha256=val('SELECT gramsetu_actor_private.effective_allowlist_sha(%s)',(lane,)),key_sha256=sha256(key).hexdigest(),actors=[str(ops),str(sign_o)])
        health_key=bytes.fromhex('66'*32);health_pin=dict(key_id='qa-health-scope-key',transport_review_sha256=dig('health transport'),role_review_sha256=dig('health role'),allowlist_sha256=val('SELECT gramsetu_actor_private.effective_allowlist_sha(%s)',('gs_test_commercial_ops_health',)),key_sha256=sha256(health_key).hexdigest(),actors=[str(ops),str(sign_o)])
        manifest=dict(mode='test',profile_id=str(pid),project='synthetic-local',branch='br-localfixture',database=val('SELECT current_database()'),hostname='ep-localreview.c-5.ap-southeast-1.aws.neon.tech',origin='https://protected.example.invalid',auth_issuer='https://ep-localreview.neonauth.c-5.ap-southeast-1.aws.neon.tech',auth_audience='https://ep-localreview.neonauth.c-5.ap-southeast-1.aws.neon.tech',auth_base='https://ep-localreview.neonauth.c-5.ap-southeast-1.aws.neon.tech/'+val('SELECT current_database()')+'/auth',source_sha=dig('source')[:40],archive_sha256=dig('archive'),deployment_id='dpl_LOCAL0236',backend_binding_sha256=dig('backend'),offer_scope_id=str(a['scope']),pickup_slot_id=str(slot),merchant_account_id=str(merchant),provider_account_id=account,max_quantity=1,valid_from=now,valid_until=until,lanes={lane:pin,'gs_test_commercial_ops_health':health_pin})
        ph=sha256(json.dumps(manifest,sort_keys=True,separators=(',',':')).encode()).hexdigest();msg='GS-TEST-PROFILE-v1|'+ph+'|'+str(authority_ids[0])+'|'+str(authority_ids[1]);mac=[hmac.new(k,msg.encode(),'sha256').hexdigest() for k in ak]
        db.execute('INSERT INTO gramsetu_test_private.profiles VALUES(%s,%s,%s,%s,%s,%s,%s)',(pid,Jsonb(manifest),ph,*authority_ids,*mac))
        db.execute("INSERT INTO gramsetu_ops_work_private.keys VALUES(%s,decode(%s,'hex'))",(pid,key.hex()))
        db.execute("INSERT INTO gramsetu_ops_health_private.keys VALUES(%s,decode(%s,'hex'))",(pid,health_key.hex()))
        aid=uuid4()
        db.execute("INSERT INTO gramsetu_ops_health_private.assignments VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '8 minutes')",(aid,pid,ops,a['scope'],slot,merchant,sign_v,sign_o,dig('reviewed exact assignment')))
        db.execute("INSERT INTO marketplace.city_commercial_ops_health_policies VALUES('test',true,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '8 minutes',5,1,5,5,30,NULL)",(sign_v,sign_o,dig('reviewed health policy')))
        def read(action='ORDERS',user=ops,session=sid,limit=20,bad=False,expired=False,wrong_action=False,deny=False):
            assert action in ('ORDERS','LOGISTICS')
            try:
                with db.transaction():
                    db.execute('SET SESSION AUTHORIZATION '+lane);c=val('SELECT gramsetu_ops_work_runtime.challenge()');expiry=int(time.time())+15 if not expired else int(time.time())-1
                    fields=['GS-OPS-WORK-TEST-v1',ph,c['deployment_id'],c['project'],c['branch'],c['database'],lane,c['key_id'],c['transport_review_sha256'],c['role_review_sha256'],c['allowlist_sha256'],c['xid'],str(c['pid']),session,str(user),('LOGISTICS' if action=='ORDERS' else 'ORDERS') if wrong_action else action,str(limit),str(expiry)];mac=hmac.new(key,'|'.join(fields).encode(),'sha256').hexdigest()
                    r=val('SELECT gramsetu_ops_work_runtime.'+action.lower()+'(%s,%s,%s,%s,%s)',(user,session,limit,expiry,'f'*64 if bad else mac))
                    assert not deny and r['authorized'] and r['userId']==str(user) and r['sessionSha256']==session and r['action']==action;v=r['result']
                    assert set(v)=={'testOnly','scope','readOnly','asOf','totalOrders','rows','truncated'} and v['testOnly'] and v['readOnly'] and v['scope']=='SIGNED_PICKUP_ONLY'
                return v
            except DBError as e:
                assert deny and e.sqlstate in ('42501','P0002'),(e.sqlstate,str(e));return None
            finally:trusted()
        before=val("SELECT jsonb_build_array((SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.order_events),(SELECT count(*) FROM marketplace.stock_reservations),(SELECT count(*) FROM marketplace.payments),(SELECT count(*) FROM marketplace.assisted_pickup_handovers))");o=read();l=read('LOGISTICS');assert o['totalOrders']==l['totalOrders']==1 and len(o['rows'])==len(l['rows'])==1
        ref=o['rows'][0]['workRef'];assert l['rows'][0]['workRef']==ref and len(ref)==31 and ref.startswith('GS-OPS-')
        expected=val("SELECT jsonb_build_object('orderState',o.order_status,'reservationState','EXPIRED','lotState',lot.lot_status,'sellerAccepted',true,'packedRecorded',false,'handoverRecorded',false) FROM marketplace.orders o JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=o.id JOIN marketplace.stock_reservations r ON r.id=c.stock_reservation_id JOIN marketplace.inventory_lots lot ON lot.id=r.inventory_lot_id WHERE o.id=%s",(qa_orders[0],))
        assert o['rows'][0]=={'workRef':ref,'orderState':expected['orderState']};assert l['rows'][0]=={'workRef':ref,**expected},(l,expected)
        assert read(session=dig('new session'))['rows'][0]['workRef']!=ref
        for oid in qa_orders:assert str(oid) not in str(o) and str(oid) not in str(l)
        assert str(ops) not in str(o)
        for kw in ({'user':sign_o},{'user':buyer},{'limit':0},{'bad':True},{'expired':True},{'wrong_action':True}):assert read(deny=True,**kw) is None
        with db.transaction(force_rollback=True):
            db.execute("INSERT INTO gramsetu_ops_health_private.assignments VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp()-interval '2 minute',clock_timestamp()-interval '1 minute')",(uuid4(),pid,sign_o,a['scope'],slot,merchant,sign_v,ops,dig('expired independently assigned scope')));assert read(user=sign_o,deny=True) is None
        with db.transaction(force_rollback=True):
            db.execute('INSERT INTO gramsetu_test_private.profile_revocations(profile_id) VALUES(%s)',(pid,));assert read(deny=True) is None
        with db.transaction(force_rollback=True):
            db.execute('INSERT INTO gramsetu_ops_health_private.revocations(assignment_id) VALUES(%s)',(aid,));assert read(deny=True) is None and read('LOGISTICS',deny=True) is None
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s AND platform_role='OPERATIONS_ADMIN'",(ops,));assert read(deny=True) is None
        assert read()['rows']==o['rows']
        assert before==val("SELECT jsonb_build_array((SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.order_events),(SELECT count(*) FROM marketplace.stock_reservations),(SELECT count(*) FROM marketplace.payments),(SELECT count(*) FROM marketplace.assisted_pickup_handovers))")
        assert not val("SELECT has_table_privilege(%s,'marketplace.orders','SELECT')",(lane,)) and not val("SELECT has_function_privilege(%s,'marketplace.list_my_city_commercial_operations_work(text,integer)','EXECUTE')",(lane,)) and not val("SELECT has_function_privilege(%s,'marketplace.list_my_city_commercial_orders(integer)','EXECUTE')",(lane,))
        print('PASS native 0238 two actual canonical TEST orders, one exact scope, current accepted order and expired stock evidence, opaque same-session ref, changed session ref, no raw IDs/PII/financial fields, foreign/revoked profile and assignment/expired assignment and proof/forged denial, zero mutations')
    assert val('SELECT count(*) FROM marketplace.orders')==baseline
    assert val('SELECT count(*) FROM gramsetu_ops_work_private.keys')==0
    print('PASS native focused rollback')
if __name__=='__main__':
    from review_bridge import DB
    db=DB()
    try:exercise_preview(db)
    finally:db.p.stdin.close();db.p.wait()
