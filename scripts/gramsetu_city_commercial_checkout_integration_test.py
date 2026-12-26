"""Real-capable default-off integrated SQL, rollback-only disposable fixture; no actual provider calls."""
from hashlib import sha256
from uuid import uuid4
import secrets
import psycopg
from psycopg.types.json import Jsonb
from gramsetu_city_commercial_fixture import city_commercial_fixture
from gramsetu_city_commercial_public_media_test import exercise_city_commercial_public_media
from gramsetu_city_commercial_collection_browse_test import exercise_city_commercial_collection_browse
from gramsetu_city_commercial_cancellation_test import exercise_city_commercial_cancellation
from gramsetu_city_commercial_cancel_refund_test import exercise_city_commercial_cancel_refund
from gramsetu_city_commercial_pickup_reauth_test import exercise_city_commercial_pickup_reauth
from gramsetu_city_commercial_pickup_test import exercise_city_commercial_pickup_paid_order
from gramsetu_city_commercial_buyer_workflow_test import exercise_city_commercial_buyer_workflow
from gramsetu_city_commercial_operations_browser_test import exercise_city_commercial_operations_browser
from gramsetu_city_stock_interest_browser_test import exercise_city_stock_interest_browser
from gramsetu_city_buy_again_browser_test import exercise_city_buy_again_browser
from gramsetu_city_commercial_return_test import exercise_city_commercial_return
from gramsetu_city_commercial_aftercare_browser_test import exercise_city_commercial_aftercare_browser
from gramsetu_city_commercial_refund_test import exercise_city_commercial_refund
from gramsetu_city_commercial_settlement_test import settlement_contract_fixture, exercise_city_commercial_settlement


def exercise_city_commercial_checkout(db, *, stock_interest_only=False):
    def val(sql,args=()):return db.execute(sql,args).fetchone()[0]
    def actor(uid):
        db.execute('RESET ROLE');db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(uid),));db.execute('SET LOCAL ROLE authenticated')
    def trusted():db.execute('RESET ROLE')
    def deny(sql,args,code):
        with db.transaction(force_rollback=True):
            try:val(sql,args)
            except psycopg.Error as e:assert e.sqlstate==code,repr(e)
            else:raise AssertionError('unexpected allowed '+sql)
    def digest(label):return sha256(('explicit synthetic integrated QA '+label).encode()).hexdigest()
    with city_commercial_fixture(db, include_second_franchise=True) as f:
        buyer,other,customer,producer,source,seller,ss,franchise,fs,partner,verifier,ops=(f[x] for x in ('buyer_user','other_user','buyer_customer_profile','producer_org','producer_site','seller_org','seller_site','franchise_org','franchise_site','franchise_partner','verifier','ops'))
        family=val("INSERT INTO marketplace.catalogue_families(family_name,category_code,category_group,record_class) VALUES('QA woven pack commercial fixture','ART','handicraft','OWNER_SUPPLIED_PROFILE') RETURNING id")
        sku=val("""INSERT INTO marketplace.product_skus(catalogue_family_id,sku_code,product_name,category_code,category_group,net_quantity,quantity_unit,product_status)
        VALUES(%s,%s,'QA woven pack commercial fixture','ART','handicraft',1,'piece','ACTIVE') RETURNING id""",(family,'QA-COMM-'+str(uuid4())))
        origin=val("""INSERT INTO marketplace.origin_claims(organisation_id,producer_site_id,product_sku_id,activity_claim,village,district,state,claim_status,verified_by,verified_at,valid_until)
        VALUES(%s,%s,%s,'MADE',(SELECT village FROM marketplace.producer_sites WHERE id=%s),'Ujjain','Madhya Pradesh','VERIFIED',%s,clock_timestamp(),CURRENT_DATE+1) RETURNING id""",(seller,source,sku,source,verifier))
        db.execute("INSERT INTO marketplace.origin_evidence(origin_claim_id,evidence_type,private_object_key,evidence_status) VALUES(%s,'QA_TEST',%s,'ACCEPTED')",(origin,'private/synthetic/'+str(uuid4())))
        db.execute("INSERT INTO marketplace.product_specifications(product_sku_id,ingredients_or_materials,reviewed_status,reviewed_by) VALUES(%s,'QA cotton','APPROVED',%s)",(sku,verifier))
        db.execute("INSERT INTO marketplace.product_compliance_records(product_sku_id,organisation_id,compliance_type,licence_or_certificate_hash,review_status,reviewed_by) VALUES(%s,%s,'QA_ART_REVIEW',%s,'ACCEPTED',%s)",(sku,seller,digest('label'),verifier))
        db.execute("""INSERT INTO marketplace.product_media(product_sku_id,organisation_id,object_key,rights_basis,rights_status,product_match_status,visual_status,media_status,reviewed_by)
        VALUES(%s,%s,%s,'QA synthetic test rights only','CLEARED','VERIFIED','APPROVED','APPROVED_FOR_LISTING',%s)""",(sku,seller,'private/qa/'+str(uuid4()),verifier))
        listing=val("""INSERT INTO marketplace.seller_listings(organisation_id,product_sku_id,origin_claim_id,currency,unit_price,listing_status,approved_by,approved_at,published_at)
        VALUES(%s,%s,%s,'INR',25,'PUBLISHED',%s,clock_timestamp(),clock_timestamp()) RETURNING id""",(seller,sku,origin,verifier))
        db.execute("INSERT INTO marketplace.fulfilment_handling_policies(product_sku_id,handling_class,requires_lot_expiry,verification_status) VALUES(%s,'AMBIENT',false,'VERIFIED')",(sku,))
        # Trusted test-only source lot; custody at counter uses actual commercial gateway below.
        source_lot=val("""INSERT INTO marketplace.inventory_lots(organisation_id,product_sku_id,inventory_location_id,lot_code,quantity_received,quantity_available,lot_status)
        VALUES(%s,%s,%s,%s,2,2,'AVAILABLE') RETURNING id""",(seller,sku,ss,'QA-SOURCE-'+str(uuid4())))
        db.execute("INSERT INTO marketplace.inventory_movements(inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id,actor_user_id) VALUES(%s,'RECEIVE',2,'QA_REVIEWED_INBOUND',%s,%s)",(source_lot,uuid4(),verifier))
        receiver=uuid4();db.execute('INSERT INTO neon_auth."user"(id) VALUES(%s)',(receiver,));receiver_member=val("INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status) VALUES(%s,%s,'INVENTORY_OPERATOR','ACTIVE') RETURNING id",(franchise,receiver))
        route_transfer=val("INSERT INTO marketplace.inventory_transfer_routes(stock_owner_id,product_sku_id,source_location_id,destination_location_id,authorisation_status) VALUES(%s,%s,%s,%s,'VERIFIED') RETURNING id",(seller,sku,ss,fs))
        for member,direction in ((f['seller_member'],'DISPATCH'),(receiver_member,'RECEIVE')):
            db.execute("INSERT INTO marketplace.city_inventory_custody_authorizations(route_id,organisation_member_id,direction,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')",(route_transfer,member,direction,digest(direction)))
        transfer=uuid4();actor(f['seller_user']);val("SELECT marketplace.dispatch_city_inventory_custody(%s,%s,%s,1,%s,true)",(transfer,route_transfer,source_lot,digest('dispatch')))
        actor(receiver);r=val("SELECT marketplace.receive_city_inventory_custody(%s,1,true,%s,true)",(transfer,digest('receipt')));trusted()
        lot=val("SELECT destination_lot_id FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s AND received_intact AND disposition='AVAILABLE'",(transfer,))
        assert val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',(lot,))==1
        assert val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',(source_lot,))==1
        site_approval=val("INSERT INTO marketplace.partner_pickup_site_approvals(seller_organisation_id,product_sku_id,pickup_location_id,pickup_partner_id,approval_status) VALUES(%s,%s,%s,%s,'VERIFIED') RETURNING id",(seller,sku,fs,partner))
        area=val("INSERT INTO marketplace.service_areas(organisation_id,partner_profile_id,state,district,pincode,service_status,daily_capacity) VALUES(%s,%s,'Madhya Pradesh','Ujjain','456001','ACTIVE',10) RETURNING id",(franchise,partner))
        route=val("INSERT INTO marketplace.fulfilment_routes(inventory_location_id,service_area_id,route_status,distance_m,eta_minutes,is_local_route,packaging_verified) VALUES(%s,%s,'VERIFIED',100,5,true,true) RETURNING id",(fs,area))
        slot=val("INSERT INTO marketplace.assisted_pickup_slots(pickup_location_id,opens_at,closes_at,capacity,remaining_capacity) VALUES(%s,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '20 minutes',1,1) RETURNING id",(fs,))
        account='acc_QA'+uuid4().hex[:12]
        merchant=val("INSERT INTO marketplace.commercial_merchant_accounts(provider,mode,provider_account_id,agreement_sha256,verified_by,approved_by,verified_at,approved_at,sales_enabled,verification_enabled) VALUES('RAZORPAY','test',%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),true,true) RETURNING id",(account,digest('merchant'),verifier,ops))
        scope_merchant=val("INSERT INTO marketplace.commercial_merchant_seller_scopes(merchant_account_id,seller_organisation_id,agreement_sha256,verified_by,approved_by,verified_at,approved_at,active) VALUES(%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),true) RETURNING id",(merchant,seller,digest('merchant seller'),verifier,ops))
        supply=val("INSERT INTO marketplace.city_commercial_origin_supply_links(seller_organisation_id,producer_organisation_id,producer_site_id,product_sku_id,origin_claim_id,agreement_sha256,evidence_sha256,verified_by,approved_by,verified_at,approved_at,expires_at) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",(seller,producer,source,sku,origin,digest('supply agreement'),digest('origin evidence'),verifier,ops))
        scope=val("""INSERT INTO marketplace.city_commercial_offer_scopes(listing_id,origin_supply_link_id,pickup_approval_id,route_id,merchant_scope_id,counter_member_id,mode,revision,category_class,pincode,terms_sha256,approval_evidence_sha256,required_compliance_types,required_accepted_types,unit_price_minor,tax_per_unit_minor,pickup_fee_minor,max_quantity,verified_by,approved_by,verified_at,approved_at,valid_until,sales_enabled,fulfilment_enabled)
        VALUES(%s,%s,%s,%s,%s,%s,'test',1,'MP_ART_HANDLOOM','456001',%s,%s,ARRAY['QA_ART_REVIEW'],ARRAY['QA_ART_REVIEW'],2500,0,500,1,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '1 day',false,false) RETURNING id""",(listing,supply,site_approval,route,scope_merchant,f['counter_member'],digest('terms'),digest('scope review'),verifier,ops))
        assert val('SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)',(scope,)) is False
        db.execute('UPDATE marketplace.city_commercial_offer_scopes SET sales_enabled=true,fulfilment_enabled=true WHERE id=%s',(scope,))
        assert val('SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)',(scope,)) is False # no reviewed lot yet
        with db.transaction(force_rollback=True):
            wrong_lot=val("""INSERT INTO marketplace.inventory_lots
                (organisation_id,product_sku_id,inventory_location_id,lot_code,quantity_received,quantity_available,lot_status)
                VALUES(%s,%s,%s,%s,1,1,'AVAILABLE') RETURNING id""",(seller,sku,fs,'QA-WRONG-LOT-'+str(uuid4())))
            db.execute("""INSERT INTO marketplace.city_commercial_lot_evidence
                (lot_id,origin_supply_link_id,transfer_id,inspection_evidence_sha256,verified_by,approved_by,verified_at,approved_at)
                VALUES(%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp())""",
                (wrong_lot,supply,transfer,digest('destination inspection'),verifier,ops))
            assert val('SELECT marketplace.city_commercial_lot_is_current(%s,%s,1)',(wrong_lot,scope)) is False
            assert val('SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)',(scope,)) is False
            db.execute('SET LOCAL ROLE anonymous')
            assert val("SELECT marketplace.list_city_commercial_pickup_offers('456001',12)")==[]
            actor(buyer)
            deny('SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)',(scope,slot),'55000')
            trusted()
        print('PASS copied inspection and custody receipt cannot sell a different lot at the same counter')
        db.execute("INSERT INTO marketplace.city_commercial_lot_evidence(lot_id,origin_supply_link_id,transfer_id,inspection_evidence_sha256,verified_by,approved_by,verified_at,approved_at) VALUES(%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp())",(lot,supply,transfer,digest('destination inspection'),verifier,ops))
        assert val('SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)',(scope,)) is True
        db.execute('SET LOCAL ROLE anonymous')
        cards=val("SELECT marketplace.list_city_commercial_pickup_offers('456001',12)");assert len(cards)==1 and cards[0]['id']==str(scope)
        db.execute('RESET ROLE')
        exercise_city_commercial_collection_browse(db,scope)
        with db.transaction(force_rollback=True):
            exercise_same_pin_centres(db,f,seller,ss,sku,source_lot,supply,scope,slot,lot)
        with db.transaction(force_rollback=True):
            exercise_city_test_commercial_stock_interest(db,f,scope,lot,slot)
        if stock_interest_only:
            return
        policy=val("INSERT INTO marketplace.city_commercial_return_policies(offer_scope_id,terms_sha256,general_days,wrong_damaged_days,return_collection_fee_minor,pickup_fee_refund_rule,approval_evidence_sha256,verified_by,approved_by,verified_at,approved_at,valid_until) VALUES(%s,%s,3,7,0,'NONE',%s,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",(scope,digest('terms'),digest('return policy'),verifier,ops))
        settlement_finance=uuid4()
        db.execute('INSERT INTO neon_auth."user"(id) VALUES(%s)',(settlement_finance,))
        db.execute("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'FINANCE')",(settlement_finance,))
        settlement_contract=settlement_contract_fixture(db,scope,settlement_finance,ops)
        exercise_city_commercial_cancellation(db,dict(buyer=buyer,other=other,seller=f['seller_user'],counter=f['counter_user'],ops=ops,scope=scope,slot=slot,lot=lot,account=account,merchant=merchant,approval=site_approval,seller_member=f['seller_member']))
        exercise_city_commercial_cancel_refund(db,dict(buyer=buyer,other=other,seller=f['seller_user'],ops=ops,scope=scope,slot=slot,lot=lot,account=account,merchant=merchant))
        with db.transaction(force_rollback=True):
            exercise_city_commercial_public_media(db,dict(scope=scope,sku=sku,seller=seller,verifier=verifier,ops=ops))
        # Quote review and owner confirmation derive totals from the exact canonical scope, never the browser amount.
        actor(buyer);quote=val('SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)',(scope,slot));assert quote['total_minor']==3000
        secret=secrets.token_hex(32);proof=sha256(secret.encode()).hexdigest();request=uuid4()
        submit='SELECT marketplace.submit_my_city_commercial_pickup(%s,%s,%s,1,%s,%s,%s)'
        tamper=dict(quote,total_minor=1);deny(submit,(request,scope,slot,Jsonb(tamper),proof,True),'55000')
        checkout_state="""SELECT (SELECT count(*) FROM marketplace.orders),
            (SELECT count(*) FROM marketplace.stock_reservations),
            (SELECT count(*) FROM marketplace.payments),
            (SELECT count(*) FROM marketplace.commercial_payment_intents),
            (SELECT count(*) FROM marketplace.inventory_movements),
            (SELECT count(*) FROM marketplace.outbox_events),
            (SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s),
            (SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s),
            (SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s)"""
        trusted()
        state_args=(lot,source_lot,slot)
        ready_state=db.execute(checkout_state,state_args).fetchone()
        assert ready_state[-3:]==(1,1,1)
        approved_media=val("SELECT id FROM marketplace.product_media WHERE product_sku_id=%s AND organisation_id=%s",
                           (sku,seller))
        for reason,change,target in (
            ('source photo rights expired',"UPDATE marketplace.product_media SET rights_status='EXPIRED' WHERE id=%s",approved_media),
            ('lot quarantined',"UPDATE marketplace.inventory_lots SET lot_status='QUARANTINE' WHERE id=%s",lot),
            ('lot evidence revoked',"UPDATE marketplace.city_commercial_lot_evidence SET revoked_at=clock_timestamp() WHERE lot_id=%s",lot),
        ):
            with db.transaction(force_rollback=True):
                assert db.execute(change,(target,)).rowcount==1
                assert val('SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)',(scope,)) is False
                db.execute('SET LOCAL ROLE anonymous')
                assert val("SELECT marketplace.list_city_commercial_pickup_offers('456001',12)")==[]
                actor(buyer)
                deny('SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)',(scope,slot),'55000')
                deny(submit,(request,scope,slot,Jsonb(quote),proof,True),'55000')
                trusted()
                assert db.execute(checkout_state,state_args).fetchone()==ready_state
            assert db.execute(checkout_state,state_args).fetchone()==ready_state
            print(f'PASS {reason}: listing, fresh quote and cached checkout denied; no order, hold, payment or slot change')
        actor(buyer)
        assert val('SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)',(scope,slot))==quote
        order=val(submit,(request,scope,slot,Jsonb(quote),proof,True));assert val(submit,(request,scope,slot,Jsonb(quote),proof,True))==order
        deny(submit,(request,scope,slot,Jsonb(quote),digest('changed proof'),True),'22023')
        actor(other);deny('SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)',(scope,slot),'55000') # last unit held
        trusted();assert val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',(lot,))==0
        assert val('SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s',(slot,))==0
        assert val('SELECT marketplace.city_commercial_order_payment_eligible(%s)',(order,)) is False
        accept='SELECT marketplace.accept_city_commercial_pickup_order(%s,%s,true)'
        actor(other);deny(accept,(order,uuid4()),'42501')
        trusted()
        browser_fixture=dict(order=str(order),seller=str(f['seller_user']),counter=str(f['counter_user']),other=str(other),secret=secret,hash=proof)
        from gramsetu_city_commercial_actual_browser_test import ENABLED, run_case
        def accepted_read_snapshot():
            # Same exact order and hold. Synthetic private rows compared only in
            # memory; no raw actor/order/proof data printed.
            return val("""SELECT jsonb_build_object(
              'order',to_jsonb(o),'checkout',to_jsonb(c),'reservation',to_jsonb(r),
              'lot',to_jsonb(l),'slot',to_jsonb(s),
              'acceptanceCount',(SELECT count(*) FROM marketplace.city_commercial_seller_acceptances WHERE order_id=o.id),
              'acceptanceActor',(SELECT actor_user_id FROM marketplace.city_commercial_seller_acceptances WHERE order_id=o.id),
              'eventCount',(SELECT count(*) FROM marketplace.order_events WHERE order_id=o.id),
              'payments',(SELECT count(*) FROM marketplace.payments WHERE order_id=o.id),
              'intents',(SELECT count(*) FROM marketplace.commercial_payment_intents WHERE order_id=o.id),
              'movementCount',(SELECT count(*) FROM marketplace.inventory_movements WHERE inventory_lot_id=l.id))
              FROM marketplace.orders o JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=o.id
              JOIN marketplace.stock_reservations r ON r.id=c.stock_reservation_id
              JOIN marketplace.inventory_lots l ON l.id=r.inventory_lot_id JOIN marketplace.assisted_pickup_slots s ON s.id=c.pickup_slot_id
              WHERE o.id=%s""",(order,))
        before_accept=accepted_read_snapshot() if ENABLED else None
        if ENABLED:
            assert before_accept['order']['order_status']=='ORDER_CREATED' and before_accept['acceptanceCount']==0 and before_accept['payments']==before_accept['intents']==0
        exercise_city_commercial_operations_browser(db,browser_fixture,'ACCEPT')
        assert val('SELECT marketplace.city_commercial_order_payment_eligible(%s)',(order,)) is True
        if ENABLED:
            # Existing actual ACCEPT browser ran and closed; no second mutation.
            after_accept=accepted_read_snapshot()
            assert after_accept['order']['order_status']=='SELLER_ACCEPTED' and after_accept['acceptanceCount']==1 and after_accept['acceptanceActor']==str(f['seller_user'])
            assert after_accept['eventCount']==before_accept['eventCount']+1
            assert after_accept['payments']==after_accept['intents']==0
            assert all(after_accept[k]==before_accept[k] for k in ('checkout','reservation','lot','slot','movementCount'))
            assert after_accept['lot']['quantity_available']==0 and after_accept['slot']['remaining_capacity']==0
            for who,owner in ((buyer,True),(other,False)):
                with db.transaction(force_rollback=True):
                    calls=run_case(db,"accepted_buyer",{"actor":str(who),"order":str(order),"owner":owner},"desktop-chromium")
                    assert calls==[("list_my_city_commercial_orders",str(who),False)]
                    assert accepted_read_snapshot()==after_accept
                assert accepted_read_snapshot()==after_accept
            print("PASS actual fresh buyer browser reads same unpaid seller-accepted order; distinct outsider read denied, one acceptance, hold/slot and all canonical snapshot unchanged")
        if ENABLED:
            # An alternative on the same accepted order, strictly rolled back
            # before the existing synthetic payment/capture branch.
            def cancel_snapshot():
                return val("""SELECT jsonb_build_object(
                   'request',(SELECT to_jsonb(q) FROM marketplace.city_commercial_cancellation_requests q WHERE q.order_id=%s),
                   'completion',(SELECT to_jsonb(c) FROM marketplace.city_commercial_cancellation_completions c WHERE c.order_id=%s),
                   'releaseCount',(SELECT count(*) FROM marketplace.inventory_movements m JOIN marketplace.city_commercial_checkout_orders c ON c.stock_reservation_id=m.reference_id WHERE c.order_id=%s AND m.movement_type='RELEASE'))""",(order,order,order))
            before_cancel=cancel_snapshot()
            assert before_cancel=={'request':None,'completion':None,'releaseCount':0}
            with db.transaction(force_rollback=True):
                calls=run_case(db,"cancel_buyer",{"actor":str(other),"order":str(order),"phase":"DENY"},"desktop-chromium")
                assert calls==[("list_my_city_commercial_orders",str(other),False)]
                assert accepted_read_snapshot()==after_accept and cancel_snapshot()==before_cancel
                calls=run_case(db,"cancel_buyer",{"actor":str(buyer),"order":str(order),"phase":"CANCEL"},"desktop-chromium")
                assert [a[0] for a in calls]==["list_my_city_commercial_orders","request_my_city_commercial_cancel","list_my_city_commercial_orders","read_my_city_commercial_cancel","request_my_city_commercial_cancel"]
                assert all(a[1:]==(str(buyer),False) for a in calls)
                cancelled=accepted_read_snapshot();journal=cancel_snapshot()
                assert cancelled['order']['order_status']=='CANCELLED' and cancelled['acceptanceCount']==1
                assert cancelled['eventCount']==after_accept['eventCount']+2
                assert cancelled['payments']==cancelled['intents']==0
                assert cancelled['checkout']==after_accept['checkout'] and cancelled['reservation']['released_at'] is not None and cancelled['reservation']['consumed_at'] is None
                assert cancelled['lot']['quantity_available']==1 and cancelled['slot']['remaining_capacity']==1
                assert cancelled['movementCount']==after_accept['movementCount']+1 and journal['releaseCount']==1
                assert journal['request']['buyer_user_id']==str(buyer) and journal['request']['prior_order_status']=='SELLER_ACCEPTED' and journal['request']['reason_code']=='CHANGED_MIND'
                assert journal['completion']['disposition']=='NO_PROVIDER_INTENT' and journal['completion']['request_id']==journal['request']['request_id'] and journal['completion']['completed_by']==str(buyer)
                assert journal['completion']['released_quantity']==1 and journal['completion']['stock_reservation_id']==cancelled['reservation']['id']
                calls=run_case(db,"cancel_buyer",{"actor":str(buyer),"order":str(order),"phase":"READ"},"desktop-chromium")
                assert calls==[("list_my_city_commercial_orders",str(buyer),False),("read_my_city_commercial_cancel",str(buyer),False)]
                assert accepted_read_snapshot()==cancelled and cancel_snapshot()==journal
            assert accepted_read_snapshot()==after_accept and cancel_snapshot()==before_cancel
            print("PASS actual native same-order buyer pre-pack cancellation branch, foreign denied, confirmation and exact replay, fresh cancelled read, one stock/slot release, no money; rollback restores accepted order")
        deny('SELECT marketplace.commercial_gateway_claim_intent(%s,%s,%s,%s)',(other,order,account,'test'),'42501')
        binding=val('SELECT marketplace.commercial_gateway_claim_intent(%s,%s,%s,%s)',(buyer,order,account,'test'));assert binding['state']=='CLAIMED' and binding['amountMinor']==3000
        pid=binding['paymentId'];claim=binding['claimId'];pr='order_QA'+uuid4().hex[:12];pay='pay_QA'+uuid4().hex[:12];receipt='gs_'+sha256(str(pid).encode()).hexdigest()[:36]
        result=val('SELECT marketplace.commercial_gateway_complete_intent(%s,%s,%s,%s,%s,%s,%s)',(pid,claim,account,'test',pr,'created',receipt));assert result['state']=='OPEN'
        ev='evt_QA'+uuid4().hex;evidence={'providerPaymentId':pay,'providerOrderId':pr,'amountMinor':3000,'currency':'INR','providerState':'captured','captured':True,'amountRefundedMinor':0,'captureCandidate':False}
        record='SELECT marketplace.commercial_gateway_record_evidence(%s,%s,%s,%s,%s,%s,%s,%s)';args=(account,'test','PAYMENT_FETCH',ev,digest('provider capture'),pid,order,Jsonb(evidence))
        assert val(record,args)['result']=='COMMITTED';assert val(record,args)['result']=='DUPLICATE'
        assert val('SELECT marketplace.commercial_payment_ready_for_fulfilment(%s)',(order,)) is True
        assert val('SELECT count(*) FROM marketplace.commercial_capture_journal WHERE payment_id=%s',(pid,))==1
        from gramsetu_city_commercial_fiscal_qa_test import exercise_city_commercial_fiscal_qa
        with db.transaction(force_rollback=True):
            exercise_city_commercial_fiscal_qa(db,order,buyer,other,f['seller_user'],verifier,settlement_finance,ops,scope)
        trusted()
        from gramsetu_city_commercial_owner_aftercare_read_test import exercise_city_commercial_owner_aftercare_read
        exercise_city_commercial_owner_aftercare_read(db,buyer)
        trusted()
        from gramsetu_city_commercial_external_fiscal_test import exercise_city_external_fiscal_document_boundary
        with db.transaction(force_rollback=True):
            exercise_city_external_fiscal_document_boundary(db,order,buyer,other)
        trusted()
        assert val('SELECT count(*) FROM marketplace.payments WHERE order_id=%s',(order,))==1
        with db.transaction(force_rollback=True):
            exercise_city_commercial_pickup_reauth(db,dict(order=order,buyer=buyer,other=other,proof=secret))
        old_secret=secret;secret=exercise_city_commercial_buyer_workflow(db,dict(order=order,buyer=buyer,other=other,scope=scope,slot=slot,proof=secret))
        actor(buyer)
        assert val("SELECT marketplace.read_my_city_test_buy_again_offer(%s)",(order,))["status"]=="UNAVAILABLE"
        trusted()
        exercise_city_commercial_pickup_paid_order(db,{'order_id':str(order),'seller_user_id':str(f['seller_user']),'counter_user_id':str(f['counter_user']),'seller_member_id':str(f['seller_member']),'counter_member_id':str(f['counter_member']),'other_user_id':str(other),'pickup_approval_id':str(site_approval),'pickup_raw_proof':secret,'old_pickup_raw_proof':old_secret})
        for member,direction in ((f['seller_member'],'PACK'),(f['counter_member'],'HANDOVER')):
            db.execute("INSERT INTO marketplace.city_commercial_pickup_staff_authorizations(pickup_approval_id,organisation_member_id,operation,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')",(site_approval,member,direction,digest(direction)))
        browser_fixture.update(secret=secret,hash=sha256(secret.encode()).hexdigest())
        exercise_city_commercial_operations_browser(db,browser_fixture,'FULFIL')
        assert val("SELECT order_status FROM marketplace.orders WHERE id=%s",(order,))=='DELIVERED'
        with db.transaction(force_rollback=True):
            exercise_city_test_buy_again(db,f,order,scope,slot,source_lot,route_transfer,receiver,supply)
        assert val("SELECT count(*) FROM marketplace.assisted_pickup_handovers WHERE stock_reservation_id=(SELECT stock_reservation_id FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s)",(order,))==1
        assert val('SELECT count(*) FROM marketplace.payments WHERE order_id=%s',(order,))==1
        with db.transaction(force_rollback=True):
            exercise_city_commercial_settlement(db,order,pay,buyer,settlement_contract)
        with db.transaction(force_rollback=True):
            ret=exercise_city_commercial_return(db,dict(order=order,buyer=buyer,seller=f['seller_user'],counter=f['counter_user'],outsider=other,approval=site_approval,policy=policy,scope=scope,seller_member=f['seller_member'],counter_member=f['counter_member']))
            from gramsetu_city_commercial_live_pickup_packets_test import exercise_city_commercial_live_pickup_packets
            exercise_city_commercial_live_pickup_packets(db,order,ret)
        db.execute('UPDATE marketplace.city_commercial_offer_scopes SET sales_enabled=false,fulfilment_enabled=false WHERE id=%s',(scope,))
        for member,direction in ((f['seller_member'],'REVIEW'),(f['counter_member'],'RECEIVE')):
            db.execute("INSERT INTO marketplace.city_commercial_return_staff_authorizations(pickup_approval_id,organisation_member_id,operation,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')",(site_approval,member,direction,digest(direction+' browser')))
        exercise_city_commercial_aftercare_browser(db,dict(order=str(order),buyer=str(buyer),seller=str(f['seller_user']),counter=str(f['counter_user']),other=str(other)))
        ret=val("SELECT id FROM marketplace.returns WHERE order_id=%s AND return_status='RECEIVED'",(order,))
        assert val('SELECT marketplace.city_commercial_return_received_is_current(%s)',(ret,)) is True
        assert val('SELECT count(*) FROM marketplace.return_receipts WHERE return_id=%s',(ret,))==1
        assert val('SELECT count(*) FROM marketplace.refunds WHERE order_id=%s',(order,))==0
        exercise_city_commercial_refund(db,dict(ret=ret,order=order,buyer=buyer,ops=ops,account=account,merchant=merchant,payment=pid,provider_order=pr,provider_payment=pay))
        exercise_city_commercial_aftercare_browser(db,dict(order=str(order),buyer=str(buyer),seller=str(f['seller_user']),counter=str(f['counter_user']),other=str(other)),'REFUND_READBACK')
        exercise_city_commercial_settlement(db,order,pay,buyer,settlement_contract,after_refund=True)
        print('PASS real-capable disposable City producer→seller supply, custody, exact scope, buyer checkout, seller approval, verified mock provider canonical capture, paid pickup proof and rollback; no live money')


def exercise_same_pin_centres(db, fixture, seller, source_site, sku, source_lot, supply, scope, slot, lot):
    """Decision #30: two independently approved centres can serve the same PIN."""
    def value(query, args=()):
        return db.execute(query, args).fetchone()[0]

    def scoped(user, query, args=()):
        with db.transaction():
            role = "authenticated" if user else "anonymous"
            db.execute(f"SET LOCAL ROLE {role}")
            value("SELECT set_config('request.jwt.claim.sub',%s,true)", (str(user) if user else "",))
            result = value(query, args)
            db.execute("RESET ROLE")
            return result

    buyer = fixture["buyer_user"]
    org, site, partner, member = (
        fixture["second_franchise_"+key] for key in ("org","site","partner","member")
    )
    receiver = uuid4()
    db.execute('INSERT INTO neon_auth."user"(id) VALUES(%s)', (receiver,))
    receiver_member = value("""INSERT INTO marketplace.organisation_members
      (organisation_id,user_id,member_role,membership_status)
      VALUES(%s,%s,'INVENTORY_OPERATOR','ACTIVE') RETURNING id""", (org,receiver))
    pin = "456001"
    digest = sha256(b"synthetic independently checked second centre").hexdigest()
    transfer_route = value("""INSERT INTO marketplace.inventory_transfer_routes
      (stock_owner_id,product_sku_id,source_location_id,destination_location_id,authorisation_status)
      VALUES(%s,%s,%s,%s,'VERIFIED') RETURNING id""", (seller,sku,source_site,site))
    for operator, direction in ((fixture["seller_member"],"DISPATCH"),(receiver_member,"RECEIVE")):
        db.execute("""INSERT INTO marketplace.city_inventory_custody_authorizations
          (route_id,organisation_member_id,direction,approval_evidence_sha256,valid_until)
          VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')""", (transfer_route,operator,direction,digest))
    transfer = uuid4()
    scoped(fixture["seller_user"], "SELECT marketplace.dispatch_city_inventory_custody(%s,%s,%s,1,%s,true)",
           (transfer,transfer_route,source_lot,digest))
    scoped(receiver, "SELECT marketplace.receive_city_inventory_custody(%s,1,true,%s,true)", (transfer,digest))
    second_lot = value("SELECT destination_lot_id FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s", (transfer,))
    db.execute("""INSERT INTO marketplace.city_commercial_lot_evidence
      (lot_id,origin_supply_link_id,transfer_id,inspection_evidence_sha256,verified_by,approved_by,verified_at,approved_at)
      VALUES(%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp())""",
      (second_lot,supply,transfer,digest,fixture["verifier"],fixture["ops"]))
    approval = value("""INSERT INTO marketplace.partner_pickup_site_approvals
      (seller_organisation_id,product_sku_id,pickup_location_id,pickup_partner_id,approval_status)
      VALUES(%s,%s,%s,%s,'VERIFIED') RETURNING id""", (seller,sku,site,partner))
    area = value("""INSERT INTO marketplace.service_areas
      (organisation_id,partner_profile_id,district,pincode,service_status,daily_capacity)
      VALUES(%s,%s,'Ujjain',%s,'ACTIVE',10) RETURNING id""", (org,partner,pin))
    route = value("""INSERT INTO marketplace.fulfilment_routes
      (inventory_location_id,service_area_id,route_status,distance_m,eta_minutes,is_local_route,packaging_verified)
      VALUES(%s,%s,'VERIFIED',100,5,true,true) RETURNING id""", (site,area))
    second_slot = value("""INSERT INTO marketplace.assisted_pickup_slots
      (pickup_location_id,opens_at,closes_at,capacity,remaining_capacity)
      VALUES(%s,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '20 minutes',1,1) RETURNING id""", (site,))
    second_scope = value("""INSERT INTO marketplace.city_commercial_offer_scopes
      (listing_id,origin_supply_link_id,pickup_approval_id,route_id,merchant_scope_id,counter_member_id,
       mode,revision,category_class,pincode,terms_sha256,approval_evidence_sha256,required_compliance_types,
       required_accepted_types,unit_price_minor,tax_per_unit_minor,pickup_fee_minor,max_quantity,verified_by,
       approved_by,verified_at,approved_at,valid_until,sales_enabled,fulfilment_enabled)
      SELECT listing_id,origin_supply_link_id,%s,%s,merchant_scope_id,%s,mode,revision,category_class,pincode,
       terms_sha256,%s,required_compliance_types,required_accepted_types,unit_price_minor,tax_per_unit_minor,
       pickup_fee_minor,max_quantity,verified_by,approved_by,verified_at,approved_at,valid_until,true,true
      FROM marketplace.city_commercial_offer_scopes WHERE id=%s RETURNING id""", (approval,route,member,digest,scope))

    def offers():
        result = scoped(None,"SELECT marketplace.list_city_commercial_pickup_collection_offers(%s,'MP_ART_HANDLOOM','test',12)",(pin,))
        assert result["limited"] is False
        return {item["id"]:item for item in result["offers"]}

    def quantities():
        return db.execute("""SELECT
         (SELECT sum(quantity_available) FROM marketplace.inventory_lots WHERE id IN (%s,%s)),
         (SELECT sum(remaining_capacity) FROM marketplace.assisted_pickup_slots WHERE id IN (%s,%s)),
         (SELECT count(*) FROM marketplace.stock_reservations),
         (SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.payments)
         """, (lot,second_lot,slot,second_slot)).fetchone()

    available = offers()
    first, second = available[str(scope)], available[str(second_scope)]
    assert set(available)=={str(scope),str(second_scope)}
    assert first["sku_code"]==second["sku_code"]
    assert first["location_name"]!=second["location_name"]
    # The bounded private inbox advances past active offers with no follow option.
    interests = "SELECT marketplace.list_my_city_test_commercial_stock_interest('456001',%s,1)"
    first_page = scoped(buyer,interests,(None,))
    assert first_page["choices"]==[]
    assert first_page["next_after"]==str(min(scope,second_scope))
    assert scoped(buyer,interests,(first_page["next_after"],))==dict(first_page,next_after=None)
    baseline = quantities()
    quote = "SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)"
    assert scoped(buyer,quote,(scope,slot))["pickup_site_name"]==first["location_name"]
    second_quote = scoped(buyer,quote,(second_scope,second_slot))
    assert second_quote["pickup_site_name"]==second["location_name"]
    # The public listing and a shared PIN never make another centre's slot valid.
    for selected_scope, foreign_slot in ((scope,second_slot),(second_scope,slot)):
        try:
            scoped(buyer,quote,(selected_scope,foreign_slot))
        except psycopg.Error as error:
            assert error.sqlstate=="55000"
        else:
            raise AssertionError("Quote accepted a slot from another centre")

    with db.transaction(force_rollback=True):
        db.execute("UPDATE marketplace.inventory_locations SET location_status='SUSPENDED' WHERE id=%s",
                   (fixture["franchise_site"],))
        assert offers()=={str(second_scope):second}
        assert scoped(buyer,"SELECT marketplace.list_my_city_commercial_pickup_slots(%s)",(scope,))==[]
        assert scoped(buyer,quote,(second_scope,second_slot))==second_quote
        assert quantities()==baseline

    with db.transaction(force_rollback=True):
        db.execute("UPDATE marketplace.inventory_lots SET quantity_available=0 WHERE id=%s",(second_lot,))
        choices = scoped(buyer,"SELECT marketplace.list_my_city_test_commercial_stock_interest(%s)",(pin,))["choices"]
        assert len(choices)==1
        assert choices[0]["offer_scope_id"]==str(second_scope)
        assert choices[0]["pickup_site_name"]==second["location_name"]
        assert choices[0]["can_follow"] is True
        assert str(scope) not in {row["offer_scope_id"] for row in choices}
    assert offers()==available
    assert quantities()==baseline
    print("PASS #30/#99 shared PIN and SKU: two independent centres, exact sold-out interest, distinct slots, scoped suspension and unchanged stock and orders")

def exercise_city_test_commercial_stock_interest(db, fixture, scope, lot, slot):
    """Stock interest uses canonical approvals and changes only the owner's consent."""
    buyer, other, seller = (fixture[key] for key in ("buyer_user","other_user","seller_user"))
    read = "SELECT marketplace.review_my_city_test_commercial_stock_interest(%s)"
    mutate = "SELECT marketplace.review_my_city_test_commercial_stock_interest(%s,%s,%s,%s,%s)"
    notice = "GRAMSETU-CITY-TEST-COMMERCIAL-STOCK-INTEREST-1.0"
    list_choices = "SELECT marketplace.list_my_city_test_commercial_stock_interest(%s)"

    def scoped(user, query, params):
        with db.transaction():
            db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (str(user) if user else "",))
            db.execute("SET LOCAL ROLE " + ("authenticated" if user else "anonymous"))
            result = db.execute(query,params).fetchone()[0]
            db.execute("RESET ROLE")
            return result

    def denied(state, user, query, params):
        try:
            scoped(user,query,params)
        except psycopg.Error as error:
            assert error.sqlstate==state, error.diag.message_primary
        else:
            raise AssertionError("Unexpected stock-interest access")

    def stock_and_ledger():
        return db.execute("""SELECT
          (SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s),
          (SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s),
          (SELECT count(*) FROM marketplace.orders),
          (SELECT count(*) FROM marketplace.stock_reservations),
          (SELECT count(*) FROM marketplace.inventory_movements),
          (SELECT count(*) FROM marketplace.payments)""",(lot,slot)).fetchone()

    denied("42501",None,read,(scope,))
    denied("42501",None,list_choices,("456001",))
    denied("42501",seller,list_choices,("456001",))
    denied("22023",buyer,list_choices,("045600",))
    denied("42501",seller,read,(scope,))
    denied("42501",buyer,read,(uuid4(),))
    available = scoped(buyer,read,(scope,))
    assert available=={"actor_id":str(buyer),"offer_scope_id":str(scope),"pincode":"456001",
                       "notice_version":notice,"revision":None,"following":False,
                       "available_for_sale":True,"can_follow":False}
    denied("42501",buyer,mutate,(scope,True,notice,buyer,None))
    db.execute("UPDATE marketplace.inventory_lots SET quantity_available=0 WHERE id=%s",(lot,))
    baseline = stock_and_ledger()
    sold_out = scoped(buyer,read,(scope,))
    assert sold_out==dict(available,available_for_sale=False,can_follow=True)
    first_page = scoped(buyer,list_choices,("456001",))
    assert first_page["actor_id"]==str(buyer) and first_page["next_after"] is None
    assert len(first_page["choices"])==1
    assert first_page["choices"][0]["offer_scope_id"]==str(scope)
    assert first_page["choices"][0]["product_name"] and first_page["choices"][0]["pickup_site_name"]
    assert scoped(buyer,list_choices,("456002",))["choices"]==[]
    with db.transaction(force_rollback=True):
        denied("42501",buyer,mutate,(scope,True,notice,other,None))
        denied("22023",buyer,mutate,(scope,True,"wrong-notice",buyer,None))
        grant = scoped(buyer,mutate,(scope,True,notice,buyer,None))
        revision = grant["revision"]
        assert grant==dict(sold_out,following=True,revision=revision) and revision
        assert scoped(buyer,mutate,(scope,True,notice,buyer,revision))==grant
        assert scoped(other,read,(scope,))==dict(sold_out,actor_id=str(other))
        denied("55000",other,mutate,(scope,False,notice,other,revision))
        denied("42501",buyer,"SELECT count(*) FROM marketplace.city_test_commercial_stock_interest",())
        assert stock_and_ledger()==baseline
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.inventory_lots SET quantity_available=1 WHERE id=%s",(lot,))
            assert scoped(buyer,read,(scope,))==dict(grant,available_for_sale=True,can_follow=False)
            assert stock_and_ledger()==(1,*baseline[1:])
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.city_commercial_offer_scopes SET sales_enabled=false WHERE id=%s",(scope,))
            assert scoped(buyer,read,(scope,))==dict(grant,can_follow=False)
            visible = scoped(buyer,list_choices,("456001",))["choices"]
            assert len(visible)==1 and visible[0]["following"] and not visible[0]["can_follow"]
            assert scoped(other,list_choices,("456001",))["choices"]==[]
            denied("42501",other,read,(scope,))
            withdrawn = scoped(buyer,mutate,(scope,False,notice,buyer,revision))
            assert not withdrawn["following"] and withdrawn["revision"]!=revision
            denied("55000",buyer,mutate,(scope,False,notice,buyer,revision))
            assert scoped(buyer,mutate,(scope,False,notice,buyer,withdrawn["revision"]))==withdrawn
            assert scoped(buyer,list_choices,("456001",))["choices"]==[]
            denied("42501",buyer,mutate,(scope,True,notice,buyer,withdrawn["revision"]))
            assert stock_and_ledger()==baseline
        assert scoped(buyer,read,(scope,))==grant
        print("PASS #72 private TEST consent: sold-out exact scope, isolated buyer, stock recovery, scoped withdrawal and no stock/order/payment write")
    journal_query = """SELECT c.user_id,c.consent_state
      FROM marketplace.city_test_commercial_stock_interest link
      JOIN marketplace.consent_records c ON c.id=link.consent_id
      WHERE link.offer_scope_id=%s ORDER BY c.recorded_at,c.id"""
    with db.transaction(force_rollback=True):
        browser_fixture = dict(buyer=str(buyer), other=str(other), scope=str(scope), lot=str(lot))
        exercise_city_stock_interest_browser(db,browser_fixture)
        assert db.execute(journal_query,(scope,)).fetchall()==[
            (buyer,"GRANTED"),(buyer,"WITHDRAWN"),
        ]
        assert stock_and_ledger()==baseline
        print("PASS #72 native browser journal: one grant and one withdrawal for the browser buyer, commerce unchanged")
    assert db.execute(journal_query,(scope,)).fetchall()==[]

def exercise_city_test_buy_again(db, fixture, order, scope, slot, source_lot, transfer_route, receiver, supply):
    """A historical receipt leads to a new reviewed offer, with no checkout writes."""
    buyer, other, seller = (fixture[key] for key in ("buyer_user","other_user","seller_user"))
    read = "SELECT marketplace.read_my_city_test_buy_again_offer(%s)"

    def value(query, params=()):
        return db.execute(query,params).fetchone()[0]

    def scoped(user, query, params):
        with db.transaction():
            db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(user) if user else "",))
            db.execute("SET LOCAL ROLE "+("authenticated" if user else "anonymous"))
            result=value(query,params)
            db.execute("RESET ROLE")
            return result

    for outsider in (None,other,seller):
        try:
            scoped(outsider,read,(order,))
        except psycopg.Error as error:
            assert error.sqlstate=="42501"
        else:
            raise AssertionError("Foreign buyer unexpectedly read buy-again offer")

    sold_out=scoped(buyer,read,(order,))
    assert sold_out==dict(actor_id=str(buyer),mode="test",order_id=str(order),status="UNAVAILABLE",offer=None)
    history=value("SELECT reviewed_quote FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s",(order,))
    assert history["unit_price_minor"]==2500

    # Refill from a separately received and inspected synthetic unit.
    transfer=uuid4()
    digest=sha256(b"synthetic re-order custody evidence").hexdigest()
    scoped(seller,"SELECT marketplace.dispatch_city_inventory_custody(%s,%s,%s,1,%s,true)",(transfer,transfer_route,source_lot,digest))
    scoped(receiver,"SELECT marketplace.receive_city_inventory_custody(%s,1,true,%s,true)",(transfer,digest))
    new_lot=value("SELECT destination_lot_id FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s",(transfer,))
    db.execute("""INSERT INTO marketplace.city_commercial_lot_evidence
     (lot_id,origin_supply_link_id,transfer_id,inspection_evidence_sha256,verified_by,approved_by,verified_at,approved_at)
     VALUES(%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp())""",
     (new_lot,supply,transfer,digest,fixture["verifier"],fixture["ops"]))
    assert scoped(buyer,read,(order,))["offer"]["id"]==str(scope)

    # The listing and approved offer both carry the new price. The receipt never changes.
    terms="जाँची हुई नई परीक्षण खरीद और वापसी शर्तें"
    terms_hash=sha256(terms.encode()).hexdigest()
    db.execute("""UPDATE marketplace.seller_listings SET unit_price=31 WHERE id=
      (SELECT listing_id FROM marketplace.city_commercial_offer_scopes WHERE id=%s)""",(scope,))
    new_scope=value("""INSERT INTO marketplace.city_commercial_offer_scopes
     (listing_id,origin_supply_link_id,pickup_approval_id,route_id,merchant_scope_id,counter_member_id,mode,
      revision,category_class,pincode,terms_sha256,approval_evidence_sha256,required_compliance_types,
      required_accepted_types,unit_price_minor,tax_per_unit_minor,pickup_fee_minor,max_quantity,
      verified_by,approved_by,verified_at,approved_at,valid_until,sales_enabled,fulfilment_enabled)
     SELECT listing_id,origin_supply_link_id,pickup_approval_id,route_id,merchant_scope_id,counter_member_id,mode,
      revision+1,category_class,pincode,%s,%s,required_compliance_types,required_accepted_types,
      3100,tax_per_unit_minor,pickup_fee_minor,max_quantity,verified_by,approved_by,
      clock_timestamp(),clock_timestamp(),valid_until,true,true
     FROM marketplace.city_commercial_offer_scopes WHERE id=%s RETURNING id""",(terms_hash,digest,scope))

    def state():
        return db.execute("""SELECT
         (SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s),
         (SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s),
         (SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.stock_reservations),
         (SELECT count(*) FROM marketplace.inventory_movements),(SELECT count(*) FROM marketplace.payments)
         """,(new_lot,slot)).fetchone()

    baseline=state()
    found=scoped(buyer,read,(order,))
    assert found["status"]=="AVAILABLE" and found["actor_id"]==str(buyer) and found["order_id"]==str(order)
    assert found["offer"]["id"]==str(new_scope) and found["offer"]["revision"]==2
    assert found["offer"]["unit_price_minor"]==3100 and found["offer"]["location_name"]==history["pickup_site_name"]
    assert not {"pickup_slot_id","terms_sha256","p_raw_proof","old_price","order_id"}&found["offer"].keys()
    assert value("SELECT reviewed_quote FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s",(order,))==history
    assert state()==baseline
    fresh_slot=value("""INSERT INTO marketplace.assisted_pickup_slots
      (pickup_location_id,opens_at,closes_at,capacity,remaining_capacity)
      SELECT pickup_location_id,clock_timestamp()+interval '2 minutes',
       clock_timestamp()+interval '20 minutes',2,2
      FROM marketplace.assisted_pickup_slots WHERE id=%s RETURNING id""",(slot,))
    exercise_city_buy_again_browser(db,dict(buyer=str(buyer),other=str(other),order=str(order),
        scope=str(new_scope),slot=str(fresh_slot),old_slot=str(slot),terms=terms,revision=2))
    assert value("SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s",(fresh_slot,))==2
    assert value("SELECT reviewed_quote FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s",(order,))==history
    assert state()==baseline
    print("PASS #72 native browser fresh quote leaves historical receipt, inventory, both slots, holds, orders and payments unchanged")
    db.execute("UPDATE marketplace.city_commercial_offer_scopes SET sales_enabled=false WHERE id=%s",(new_scope,))
    assert scoped(buyer,read,(order,))==sold_out
    assert state()==baseline
    print("PASS #72 delivered owner buy-again review: actual restock, current price and revision only, foreign denial and zero commerce writes")
