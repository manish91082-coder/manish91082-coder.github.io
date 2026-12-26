from gramsetu_city_commercial_home_reservation_test import exercise_city_commercial_home_reservation
from gramsetu_city_commercial_home_checkout_test import exercise_city_commercial_home_checkout
"""Actual 0143–0168 reviewed home quote fixture; no order/hold/payment/assignment."""
from uuid import uuid4
from hashlib import sha256
from review_local_errors import DBError
from review_local_errors import Jsonb

def exercise_city_commercial_home_quote(db,f):
    def run(sql,*args):return db.execute(sql,args)
    def one(sql,*args):return run(sql,*args).fetchone()[0]
    def trusted():run('RESET ROLE')
    def actor(uid):trusted();run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(uid));run('SET LOCAL ROLE authenticated')
    def reject(code,sql,*args):
        with db.transaction(force_rollback=True):
            try:one(sql,*args)
            except DBError as e:assert e.sqlstate==code,(e.sqlstate,code,str(e))
            else:raise AssertionError('unexpected home quote success')
    def hash_(s):return sha256(('SYNTHETIC HOME QUOTE '+str(s)).encode()).hexdigest()
    buyer,other,customer,verifier,ops=(f[k] for k in ('buyer','other','customer','verifier','ops'))
    uid=str(uuid4());trusted();run('INSERT INTO neon_auth."user"(id) VALUES(%s)',uid)
    notice='GRAMSETU-REGISTRATION-PRIVACY-1.0';terms=hash_('delivery terms');privacy=hash_('delivery privacy')
    policy=one("INSERT INTO marketplace.city_commercial_enrollment_policies(role,terms_version,terms_sha256,privacy_version,privacy_sha256,business_approval_sha256,effective_at,enabled) VALUES('DELIVERY',%s,%s,%s,%s,%s,clock_timestamp(),true) RETURNING id",'QA-HOME-'+uuid4().hex[:8],terms,notice,privacy,hash_('policy'))
    form={'application_type':'DELIVERY','schema_version':'gramsetu-registration/1.2','client_state':'SUBMITTED','organisation':{'organisation_type':'LOCAL_PARTNER','public_name':'QA home rider'},'applicant':{'representative_name':'QA driver'},'operating_site':{'site_name':'QA rider base','village':'QA village','state':'Madhya Pradesh','district':'Ujjain','pincode':'456001'},'profile':{'partner_type':'DELIVERY'},'evidence':{'upload_status':'NOT_ENABLED_PRIVATE_EVIDENCE_REQUIRED'},'consent':{'notice_version':notice,'application_processing':True,'accuracy_declaration':True,'approval_boundary_acknowledged':True}}
    consent={'privacy_notice_version':notice,'application_processing':True,'accuracy_declaration':True,'approval_boundary_acknowledged':True}
    actor(uid);eid=one('SELECT marketplace.submit_city_commercial_delivery_enrollment(%s,%s,%s,%s,%s,%s,true)',policy,terms,privacy,Jsonb(form),Jsonb(consent),uuid4());trusted()
    intake=one('SELECT intake_id FROM marketplace.city_commercial_enrollments WHERE id=%s',eid)
    actor(verifier);one("SELECT marketplace.review_registration(%s,'STARTED_REVIEW','REVIEW_STARTED',%s,'{}'::jsonb)",intake,uuid4())
    one("SELECT marketplace.review_registration(%s,'APPROVED_IN_PRINCIPLE','PRELIMINARY_REVIEW_PASSED',%s,'{}'::jsonb)",intake,uuid4());trusted()
    manifest=one("INSERT INTO marketplace.city_commercial_evidence_manifests(enrollment_id,manifest_sha256,private_storage_reference,expires_at) VALUES(%s,%s,%s,clock_timestamp()+interval '1 day') RETURNING id",eid,hash_('manifest'),uuid4())
    one("INSERT INTO marketplace.city_commercial_identity_proofs(enrollment_id,verified_user_id,identity_manifest_sha256,private_identity_reference,verified_at,expires_at) VALUES(%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",eid,uid,hash_('identity'),uuid4())
    actor(verifier);one('SELECT marketplace.attest_city_commercial_business_role(%s,%s,%s,true)',eid,hash_('manifest'),uuid4())
    actor(ops);one('SELECT marketplace.bind_city_commercial_pending_role(%s,%s,true)',eid,uuid4());trusted()
    one("INSERT INTO marketplace.city_commercial_activation_site_reviews(enrollment_id,evidence_manifest_id,verifier_id,site_evidence_sha256,site_name,state,district,village,pincode,verified_at,expires_at) VALUES(%s,%s,%s,%s,'QA rider base','Madhya Pradesh','Ujjain','QA village','456001',clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",eid,manifest,verifier,hash_('site'))
    transport=one("INSERT INTO marketplace.city_commercial_delivery_transport_reviews(enrollment_id,evidence_manifest_id,verifier_id,transport_mode,safety_training_evidence_sha256,applicable_document_review_sha256,private_transport_reference,max_load_grams,max_daily_deliveries,max_route_km,verified_at,expires_at) VALUES(%s,%s,%s,'BICYCLE',%s,%s,%s,1000,10,15,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",eid,manifest,verifier,hash_('safety'),hash_('applicable docs'),uuid4())
    actor(ops);admission=one('SELECT marketplace.approve_city_commercial_delivery_admission(%s,%s,true)',eid,uuid4());trusted()
    review=one("INSERT INTO marketplace.city_commercial_delivery_coverage_reviews(admission_id,verifier_id,state,district,pincode,daily_capacity,max_route_km,handling_class,coverage_evidence_sha256,private_coverage_reference,verified_at,expires_at) VALUES(%s,%s,'Madhya Pradesh','Ujjain','456001',8,10,'AMBIENT',%s,%s,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",admission['admission_id'],verifier,hash_('coverage'),uuid4())
    actor(ops);area=one('SELECT marketplace.approve_city_commercial_delivery_coverage(%s,%s,true)',review,uuid4())['service_area_id'];trusted()
    route=one("INSERT INTO marketplace.fulfilment_routes(inventory_location_id,service_area_id,route_status,distance_m,eta_minutes,is_local_route,packaging_verified) VALUES(%s,%s,'PENDING',5000,15,true,true) RETURNING id",f['source_site'],area)
    # Disposable test must exercise a genuinely open same-IST-day slot.
    # Avoid an artificial cross-midnight expiry while testing the actual 61-second
    # hold expiration, then real pickup-time fulfilment. Never alter domain checks.
    remaining=one("SELECT extract(epoch FROM ((((date_trunc('day',clock_timestamp() AT TIME ZONE 'Asia/Kolkata')+interval '1 day') AT TIME ZONE 'Asia/Kolkata')-interval '1 second')-clock_timestamp()))")
    if remaining < 180:
        import time
        time.sleep(max(0,float(remaining))+2)
    slot=one("""INSERT INTO marketplace.fulfilment_slot_capacity(route_id,opens_at,closes_at,remaining_quantity,slot_status)
    VALUES(%s,greatest(clock_timestamp()-interval '20 minutes',date_trunc('day',clock_timestamp() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'),least(clock_timestamp()+interval '30 minutes',((date_trunc('day',clock_timestamp() AT TIME ZONE 'Asia/Kolkata')+interval '1 day') AT TIME ZONE 'Asia/Kolkata')-interval '1 second'),5,'PENDING') RETURNING id""",route)
    scope=one("""INSERT INTO marketplace.city_commercial_home_quote_scopes(source_offer_scope_id,inventory_lot_id,home_route_id,delivery_service_area_id,mode,revision,home_terms_sha256,packaging_safety_sha256,route_evidence_sha256,delivery_fee_minor,packed_unit_weight_grams,max_quantity,verified_by,approved_by,verified_at,approved_at,valid_until)
    VALUES(%s,%s,%s,%s,'test',1,%s,%s,%s,700,750,1,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '12 hours') RETURNING id""",f['offer'],f['lot'],route,area,hash_('home terms'),hash_('package'),hash_('route'),verifier,ops)
    run("INSERT INTO marketplace.city_commercial_home_slot_reviews(slot_id,route_id,service_area_id,unit_capacity,max_delivery_orders,evidence_sha256,verified_by,approved_by,verified_at,approved_at,valid_until,quotes_enabled) VALUES(%s,%s,%s,5,5,%s,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '12 hours',true)",slot,route,area,hash_('slot'),verifier,ops)
    # Canonical address fixtures use explicit synthetic ciphertext placeholders.
    # Real private address entry/encryption is a separate production service.
    address=one("INSERT INTO marketplace.customer_addresses(customer_profile_id,recipient_name,phone_ciphertext,address_line_ciphertext,district,state,pincode) VALUES(%s,'QA synthetic recipient','QA-CIPHERTEXT-ONLY','QA-CIPHERTEXT-ONLY','Ujjain','Madhya Pradesh','456001') RETURNING id",customer)
    address_hash=one('SELECT marketplace.city_commercial_home_address_digest(%s)',address)
    addr_review=one("INSERT INTO marketplace.city_commercial_home_address_reviews(address_id,customer_profile_id,address_snapshot_sha256,private_evidence_reference,address_assurance_sha256,reviewer_id,reviewed_at,expires_at) VALUES(%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '12 hours') RETURNING id",address,customer,address_hash,uuid4(),hash_('address assurance'),verifier)
    counts="SELECT jsonb_build_array((SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.stock_reservations),(SELECT count(*) FROM marketplace.payments),(SELECT count(*) FROM marketplace.partner_assignments),(SELECT count(*) FROM marketplace.fulfilment_slot_holds))"
    before=one(counts);stock_before=one('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',f['lot'])
    confirm='SELECT marketplace.confirm_my_city_commercial_home_address(%s,%s,%s)';quote='SELECT marketplace.read_my_city_commercial_home_quote(%s,%s,%s,%s)'
    actor(other);reject('42501',confirm,addr_review,uuid4(),True);reject('42501',quote,scope,slot,addr_review,1);assert one('SELECT marketplace.list_my_city_commercial_home_address_reviews()')==[]
    actor(buyer);reject('55000',quote,scope,slot,addr_review,1)
    listed=one('SELECT marketplace.list_my_city_commercial_home_address_reviews()');assert len(listed)==1 and listed[0]['confirmed'] is False
    assert set(listed[0])=={'review_id','district','pincode','confirmed','review_current'}
    req=uuid4();assert one(confirm,addr_review,req,True)==one(confirm,addr_review,req,True)
    reject('22023',confirm,addr_review,uuid4(),True)
    reject('55000',quote,scope,slot,addr_review,1) # quotes default disabled
    trusted();run('UPDATE marketplace.city_commercial_home_quote_scopes SET quotes_enabled=true WHERE id=%s',scope)
    actor(buyer);q=one(quote,scope,slot,addr_review,1)
    assert q['total_minor']==3200 and q['delivery_fee_minor']==700 and q['subtotal_minor']==2500 and q['status']=='REVIEW_ONLY_NOT_BOOKABLE'
    assert q['reserved'] is False and q['home_delivery_active'] is False
    assert not {'address','phone','recipient_name','inventory_lot_id','route_id','partner_profile_id','seller_id','customer_profile_id','pickup_fee_minor'}&set(q)
    reject('55000',quote,scope,slot,addr_review,2)
    # Exact franchise-owned title offer can share the reviewed home slot without
    # duplicating capacity or using the independent seller's legal/stock scope.
    trusted()
    retail_home=one("INSERT INTO marketplace.city_commercial_home_quote_scopes(source_offer_scope_id,inventory_lot_id,home_route_id,delivery_service_area_id,mode,revision,home_terms_sha256,packaging_safety_sha256,route_evidence_sha256,delivery_fee_minor,packed_unit_weight_grams,max_quantity,verified_by,approved_by,verified_at,approved_at,valid_until,quotes_enabled) VALUES(%s,%s,%s,%s,'test',1,%s,%s,%s,700,750,1,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '12 hours',true) RETURNING id",f['retail_offer'],f['foreign_lot'],route,area,hash_('retail home terms'),hash_('package'),hash_('route'),verifier,ops)
    actor(buyer);retail_quote=one(quote,retail_home,slot,addr_review,1)
    assert retail_quote['total_minor']==3700 and retail_quote['seller_name']!=q['seller_name'] and retail_quote['reserved'] is False
    trusted();assert one(counts)==before and one('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',f['lot'])==stock_before
    # Legacy booking still cannot use PENDING route/slot/area; status writes denied.
    reject('55000',"UPDATE marketplace.fulfilment_routes SET route_status='VERIFIED' WHERE id=%s RETURNING id",route)
    reject('55000',"UPDATE marketplace.fulfilment_slot_capacity SET slot_status='OPEN' WHERE id=%s RETURNING id",slot)
    # Wrong destination remains invalid even if its exact address review and
    # buyer confirmation are independently valid.
    with db.transaction(force_rollback=True):
        wrong_address=one("INSERT INTO marketplace.customer_addresses(customer_profile_id,recipient_name,phone_ciphertext,address_line_ciphertext,district,state,pincode) VALUES(%s,'QA recipient','QA-CIPHERTEXT','QA-CIPHERTEXT','Ujjain','Madhya Pradesh','456002') RETURNING id",customer)
        wrong_hash=one('SELECT marketplace.city_commercial_home_address_digest(%s)',wrong_address)
        wrong_review=one("INSERT INTO marketplace.city_commercial_home_address_reviews(address_id,customer_profile_id,address_snapshot_sha256,private_evidence_reference,address_assurance_sha256,reviewer_id,reviewed_at,expires_at) VALUES(%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '12 hours') RETURNING id",wrong_address,customer,wrong_hash,uuid4(),hash_('wrong pin assurance'),verifier)
        actor(buyer);one(confirm,wrong_review,uuid4(),True);reject('55000',quote,scope,slot,wrong_review,1);trusted()
    # A title owned by a different seller cannot be substituted for the exact
    # independent seller's lot, even under the same SKU and pickup location.
    with db.transaction(force_rollback=True):
        wrong_scope=one("INSERT INTO marketplace.city_commercial_home_quote_scopes(source_offer_scope_id,inventory_lot_id,home_route_id,delivery_service_area_id,mode,revision,home_terms_sha256,packaging_safety_sha256,route_evidence_sha256,delivery_fee_minor,packed_unit_weight_grams,max_quantity,verified_by,approved_by,verified_at,approved_at,valid_until,quotes_enabled) VALUES(%s,%s,%s,%s,'test',2,%s,%s,%s,700,750,1,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '12 hours',true) RETURNING id",f['offer'],f['foreign_lot'],route,area,hash_('wrong terms'),hash_('package'),hash_('route'),verifier,ops)
        actor(buyer);reject('55000',quote,wrong_scope,slot,addr_review,1);trusted()
    # Multiple reviewed slots share one area daily cap (8 deliveries). 5 + 4
    # must not be offered as reviewed capacity, even though no slot is booked.
    with db.transaction(force_rollback=True):
        extra=one("INSERT INTO marketplace.fulfilment_slot_capacity(route_id,opens_at,closes_at,remaining_quantity,slot_status) SELECT route_id,opens_at+interval '1 second',closes_at+interval '1 second',4,'PENDING' FROM marketplace.fulfilment_slot_capacity WHERE id=%s RETURNING id",slot)
        run("INSERT INTO marketplace.city_commercial_home_slot_reviews(slot_id,route_id,service_area_id,unit_capacity,max_delivery_orders,evidence_sha256,verified_by,approved_by,verified_at,approved_at,valid_until,quotes_enabled) VALUES(%s,%s,%s,4,4,%s,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '12 hours',true)",extra,route,area,hash_('extra slot'),verifier,ops)
        actor(buyer);reject('55000',quote,scope,slot,addr_review,1);trusted()
    with db.transaction(force_rollback=True):
        run("UPDATE marketplace.fulfilment_routes SET distance_m=15000 WHERE id=%s",route)
        actor(buyer);reject('55000',quote,scope,slot,addr_review,1);trusted()
    with db.transaction(force_rollback=True):
        run("UPDATE marketplace.customer_addresses SET address_line_ciphertext='QA-CHANGED-CIPHERTEXT' WHERE id=%s",address)
        actor(buyer);reject('55000',quote,scope,slot,addr_review,1);trusted()
    with db.transaction(force_rollback=True):
        run('UPDATE marketplace.city_commercial_home_slot_reviews SET quotes_enabled=false WHERE slot_id=%s',slot)
        actor(buyer);reject('55000',quote,scope,slot,addr_review,1);trusted()
    with db.transaction(force_rollback=True):
        run('UPDATE marketplace.city_commercial_offer_scopes SET sales_enabled=false,fulfilment_enabled=false WHERE id=%s',f['offer'])
        actor(buyer);reject('55000',quote,scope,slot,addr_review,1);trusted()
    with db.transaction(force_rollback=True):
        run('UPDATE marketplace.city_commercial_delivery_coverage_reviews SET revoked_at=clock_timestamp() WHERE id=%s',review)
        actor(buyer);reject('55000',quote,scope,slot,addr_review,1);trusted()
    with db.transaction(force_rollback=True):
        run('UPDATE marketplace.city_commercial_delivery_transport_reviews SET revoked_at=clock_timestamp() WHERE id=%s',transport)
        actor(buyer);reject('55000',quote,scope,slot,addr_review,1);trusted()
    assert one(counts)==before
    assert one('SELECT service_status FROM marketplace.service_areas WHERE id=%s',area)=='PENDING'
    assert one('SELECT slot_status FROM marketplace.fulfilment_slot_capacity WHERE id=%s',slot)=='PENDING'
    assert one('SELECT remaining_quantity FROM marketplace.fulfilment_slot_capacity WHERE id=%s',slot)==5
    with db.transaction(force_rollback=True):
        exercise_city_commercial_home_reservation(db,dict(buyer=buyer,other=other,verifier=verifier,ops=ops,scope=scope,slot=slot,addr=addr_review,lot=f['lot']))
    with db.transaction(force_rollback=True):
        exercise_city_commercial_home_checkout(db,dict(buyer=buyer,other=other,verifier=verifier,ops=ops,scope=scope,slot=slot,addr=addr_review,lot=f['lot']))
    with db.transaction(force_rollback=True):
        exercise_city_commercial_home_checkout(db,dict(buyer=buyer,other=other,verifier=verifier,ops=ops,scope=scope,slot=slot,addr=addr_review,lot=f['lot'],fee_rule='ON_FULL_ORDER_RETURN'))
    print('PASS commercial home REVIEW_ONLY quote: actual delivery admission/coverage + seller-owned lot/route/price, own encrypted-address review/confirmation, no PII, default-off, wrong owner/qty/stale role/stock/route/capacity denial, zero reservation/payment/assignment')
