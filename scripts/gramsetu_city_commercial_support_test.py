"""Real-capable default-off integrated SQL, rollback-only disposable fixture; no actual provider calls."""
from hashlib import sha256
from uuid import uuid4
import secrets
import psycopg
from psycopg.types.json import Jsonb
from gramsetu_city_commercial_fixture import city_commercial_fixture


def exercise_city_commercial_support(db):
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
    with city_commercial_fixture(db) as f:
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
        db.execute("INSERT INTO marketplace.city_commercial_lot_evidence(lot_id,origin_supply_link_id,transfer_id,inspection_evidence_sha256,verified_by,approved_by,verified_at,approved_at) VALUES(%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp())",(lot,supply,transfer,digest('destination inspection'),verifier,ops))
        assert val('SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)',(scope,)) is True

        # Second separately accepted sublot at same counter; first remains seller inventory.
        transfer2=uuid4();actor(f['seller_user']);val("SELECT marketplace.dispatch_city_inventory_custody(%s,%s,%s,1,%s,true)",(transfer2,route_transfer,source_lot,digest('dispatch2')))
        actor(receiver);val("SELECT marketplace.receive_city_inventory_custody(%s,1,true,%s,true)",(transfer2,digest('receipt2')));trusted()
        title_source=val("SELECT destination_lot_id FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s",(transfer2,))
        db.execute("INSERT INTO marketplace.city_commercial_lot_evidence(lot_id,origin_supply_link_id,transfer_id,inspection_evidence_sha256,verified_by,approved_by,verified_at,approved_at) VALUES(%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp())",(title_source,supply,transfer2,digest('inspection2'),verifier,ops))
        # Actual 0154 verified separate review/approval, no fake dual organisation:
        staff,finance=uuid4(),uuid4()
        db.execute('INSERT INTO neon_auth."user"(id) VALUES(%s),(%s)',(staff,finance))
        db.execute("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'FINANCE')",(finance,))
        member=val("INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status) VALUES(%s,%s,'SELLER_OPERATOR','ACTIVE') RETURNING id",(franchise,staff))
        merchant_f=val("INSERT INTO marketplace.commercial_merchant_accounts(provider,mode,provider_account_id,agreement_sha256,verified_by,approved_by,verified_at,approved_at,sales_enabled,verification_enabled) VALUES('RAZORPAY','test',%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),true,true) RETURNING id",('acc_QA'+uuid4().hex,digest('retail merchant'),verifier,ops))
        merchant_scope_f=val("INSERT INTO marketplace.commercial_merchant_seller_scopes(merchant_account_id,seller_organisation_id,agreement_sha256,verified_by,approved_by,verified_at,approved_at,active) VALUES(%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),true) RETURNING id",(merchant_f,franchise,digest('retail scope'),verifier,ops))
        review=val("""INSERT INTO marketplace.city_commercial_franchise_retail_reviews(franchise_activation_id,seller_operator_member_id,merchant_scope_id,mode,private_legal_evidence_reference,legal_tax_service_contract_sha256,operator_authority_evidence_sha256,verifier_id,verified_at,expires_at,retail_authorized)
          VALUES(%s,%s,%s,'test',%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 day',true) RETURNING id""",(f['franchise_activation'],member,merchant_scope_f,uuid4(),digest('retail legal'),digest('retail staff'),verifier))
        actor(ops);val("SELECT marketplace.approve_city_commercial_franchise_retail(%s,%s,true)",(review,uuid4()));trusted()
        purchase=val("""INSERT INTO marketplace.city_commercial_wholesale_purchase_evidence(source_lot_id,source_offer_scope_id,origin_supply_link_id,transfer_id,seller_organisation_id,franchise_organisation_id,franchise_location_id,franchise_merchant_scope_id,mode,accepted_quantity,unit_minor,paid_minor,currency,purchase_contract_sha256,supplier_invoice_sha256,physical_segregation_sha256,payment_reference_sha256,private_evidence_reference,finance_verified_by,payment_reconciled_at,evidence_verified_at,expires_at,title_authorized)
          VALUES(%s,%s,%s,%s,%s,%s,%s,%s,'test',1,2000,2000,'INR',%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '1 day',true) RETURNING id""",
          (title_source,scope,supply,transfer2,seller,franchise,fs,merchant_scope_f,digest('wholesale contract'),digest('supplier invoice'),digest('segregation'),digest('reconciled payment ref'),uuid4(),finance))
        convert="SELECT marketplace.convert_city_commercial_wholesale_title(%s,%s,true)"
        current="SELECT marketplace.city_commercial_wholesale_title_lot_is_current(%s,%s,%s,%s,%s)"
        locked="SELECT marketplace.lock_city_commercial_wholesale_title_lot_current(%s,%s,%s,%s,%s)"
        request=uuid4()
        for u in (finance,staff,buyer,f['franchise_user'],f['seller_user'],verifier):
            actor(u);deny(convert,(purchase,request),'42501');trusted()
        counts="SELECT (SELECT count(*) FROM marketplace.payments),(SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.inventory_transfer_receipts),(SELECT count(*) FROM marketplace.commercial_payment_intents)"
        before=db.execute(counts).fetchone()
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.inventory_lots SET quantity_available=0 WHERE id=%s",(title_source,))
            actor(ops);deny(convert,(purchase,request),'55000');trusted()
        actor(ops);child=val(convert,(purchase,request));assert val(convert,(purchase,request))==child
        deny(convert,(purchase,uuid4()),'22023');trusted()
        assert val("SELECT count(*) FROM marketplace.city_commercial_wholesale_title_conversions WHERE source_lot_id=%s",(title_source,))==1
        assert val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(lot,))==1
        assert val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(title_source,))==0
        assert val("SELECT lot_status FROM marketplace.inventory_lots WHERE id=%s",(title_source,))=='CLOSED'
        assert val("SELECT organisation_id FROM marketplace.inventory_lots WHERE id=%s",(child,))==franchise
        assert val("SELECT product_sku_id FROM marketplace.inventory_lots WHERE id=%s",(child,))==sku
        assert val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(child,))==1
        assert val("SELECT sum(quantity_delta) FROM marketplace.inventory_movements WHERE reference_type='CITY_COMMERCIAL_WHOLESALE_TITLE' AND reference_id=%s",(purchase,))==0
        assert val("SELECT count(*) FROM marketplace.inventory_movements WHERE reference_type='CITY_COMMERCIAL_WHOLESALE_TITLE' AND reference_id=%s",(purchase,))==2
        args=(child,franchise,fs,merchant_scope_f,'test')
        assert val(current,args) is True and val(locked,args) is True
        assert val(current,(lot,franchise,fs,merchant_scope_f,'test')) is False
        assert val("SELECT marketplace.city_commercial_lot_is_current(%s,%s,1)",(lot,scope)) is True
        assert val("SELECT marketplace.city_commercial_lot_is_current(%s,%s,1)",(child,scope)) is False
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.inventory_lots SET lot_status='RECALLED' WHERE id=%s",(source_lot,))
            assert val("SELECT lot_status FROM marketplace.inventory_lots WHERE id=%s",(child,))=='RECALLED'
            assert val(current,args) is False
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.city_commercial_wholesale_purchase_evidence SET revoked_at=clock_timestamp() WHERE id=%s",(purchase,))
            assert val(current,args) is False and val(locked,args) is False
        assert db.execute(counts).fetchone()==before
        print("PASS: actual two canonical custody lots, independent seller preserves own lot, wholesale title conversion exact paid/role proof, two balanced movements, replay/role/stock denial, recursive recall/revoked evidence; no new payment/order/physical receipt")

        # Distinct reviewed F listing references the unchanged original S origin claim,
        # with its own exact retailer compliance/media and owner responsibility evidence.
        db.execute("INSERT INTO marketplace.product_compliance_records(product_sku_id,organisation_id,compliance_type,licence_or_certificate_hash,review_status,reviewed_by) VALUES(%s,%s,'QA_ART_REVIEW',%s,'ACCEPTED',%s)",(sku,franchise,digest('retail label'),verifier))
        db.execute("""INSERT INTO marketplace.product_media(product_sku_id,organisation_id,object_key,rights_basis,rights_status,product_match_status,visual_status,media_status,reviewed_by)
        VALUES(%s,%s,%s,'QA synthetic retail rights only','CLEARED','VERIFIED','APPROVED','APPROVED_FOR_LISTING',%s)""",(sku,franchise,'private/qa/'+str(uuid4()),verifier))
        listing_f=val("""INSERT INTO marketplace.seller_listings(organisation_id,product_sku_id,origin_claim_id,currency,unit_price,listing_status,approved_by,approved_at,published_at)
        VALUES(%s,%s,%s,'INR',30,'PUBLISHED',%s,clock_timestamp(),clock_timestamp()) RETURNING id""",(franchise,sku,origin,verifier))
        approval_f=val("INSERT INTO marketplace.partner_pickup_site_approvals(seller_organisation_id,product_sku_id,pickup_location_id,pickup_partner_id,approval_status) VALUES(%s,%s,%s,%s,'VERIFIED') RETURNING id",(franchise,sku,fs,partner))
        scope_f=val("""INSERT INTO marketplace.city_commercial_offer_scopes(listing_id,origin_supply_link_id,pickup_approval_id,route_id,merchant_scope_id,counter_member_id,sale_model,mode,revision,category_class,pincode,terms_sha256,approval_evidence_sha256,required_compliance_types,required_accepted_types,unit_price_minor,tax_per_unit_minor,pickup_fee_minor,max_quantity,verified_by,approved_by,verified_at,approved_at,valid_until,sales_enabled,fulfilment_enabled)
        VALUES(%s,%s,%s,%s,%s,%s,'FRANCHISE_RETAIL_OWNED','test',1,'MP_ART_HANDLOOM','456001',%s,%s,ARRAY['QA_ART_REVIEW'],ARRAY['QA_ART_REVIEW'],3000,0,0,1,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '1 day',false,false) RETURNING id""",(listing_f,supply,approval_f,route,merchant_scope_f,f['counter_member'],digest('retail terms'),digest('retail scope review'),verifier,ops))
        assert val("SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)",(scope_f,)) is False
        db.execute("UPDATE marketplace.city_commercial_offer_scopes SET sales_enabled=true,fulfilment_enabled=true WHERE id=%s",(scope_f,))
        assert val("SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)",(scope_f,)) is False # no binding
        db.execute("""INSERT INTO marketplace.city_commercial_retail_offer_bindings(offer_scope_id,title_purchase_id,title_lot_id,seller_operator_member_id,seller_of_record_id,invoice_issuer_id,merchandise_beneficiary_id,refund_owner_id,legal_responsibility_sha256,private_legal_reference,verified_by,approved_by,verified_at,approved_at,valid_until)
        VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '1 day')""",
        (scope_f,purchase,child,member,franchise,franchise,franchise,franchise,digest('retail legal responsibility'),uuid4(),verifier,ops))
        assert val("SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)",(scope_f,)) is True
        assert val("SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)",(scope,)) is True
        assert val("SELECT marketplace.city_commercial_lot_is_current(%s,%s,1)",(lot,scope_f)) is False
        assert val("SELECT marketplace.city_commercial_lot_is_current(%s,%s,1)",(child,scope)) is False
        db.execute('SET LOCAL ROLE anonymous')
        cards=val("SELECT marketplace.list_city_commercial_pickup_offers('456001',12)")
        assert len(cards)==2 and {c['sale_model'] for c in cards}=={'INDEPENDENT_SELLER_ONLINE','FRANCHISE_RETAIL_OWNED'}
        trusted()
        slot2=val("INSERT INTO marketplace.assisted_pickup_slots(pickup_location_id,opens_at,closes_at,capacity,remaining_capacity) VALUES(%s,clock_timestamp()+interval '21 minutes',clock_timestamp()+interval '29 minutes',1,1) RETURNING id",(fs,))
        def checkout(user,sc,sl,org,model):
            actor(user)
            q=val("SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)",(sc,sl))
            assert q['sale_model']==model and q['mode']=='test' and q['total_minor']==3000
            assert all(q[k]==str(org) for k in ('seller_id','seller_of_record_id','stock_owner_id','invoice_issuer_id','refund_owner_id'))
            req=uuid4();pr=digest(str(req))
            order=val("SELECT marketplace.submit_my_city_commercial_pickup(%s,%s,%s,1,%s,%s,true)",(req,sc,sl,Jsonb(q),pr))
            assert val("SELECT marketplace.submit_my_city_commercial_pickup(%s,%s,%s,1,%s,%s,true)",(req,sc,sl,Jsonb(q),pr))==order
            trusted()
            return order
        order_s=checkout(buyer,scope,slot,seller,'INDEPENDENT_SELLER_ONLINE')
        order_f=checkout(other,scope_f,slot2,franchise,'FRANCHISE_RETAIL_OWNED')
        assert val("SELECT h.inventory_lot_id FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.stock_reservations h ON h.id=c.stock_reservation_id WHERE c.order_id=%s",(order_s,))==lot
        assert val("SELECT h.inventory_lot_id FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.stock_reservations h ON h.id=c.stock_reservation_id WHERE c.order_id=%s",(order_f,))==child

        open_case="SELECT marketplace.open_my_city_commercial_support(%s,%s,%s,%s,true)"
        read_case="SELECT marketplace.read_my_city_commercial_support_case(%s)"
        action="SELECT marketplace.act_my_city_commercial_support(%s,%s,%s,%s,%s,%s,true)"
        req=uuid4();msg="QA synthetic order concern"
        actor(buyer);deny(open_case,(req,order_s,"PRODUCT",msg),"55000");trusted()
        db.execute("INSERT INTO marketplace.city_commercial_support_policies(mode,enabled,approval_sha256,effective_at) VALUES('test',true,%s,clock_timestamp())",(digest('support approved'),))
        actor(other);deny(open_case,(req,order_s,"PRODUCT",msg),"42501")
        from gramsetu_city_commercial_support_browser_test import ENABLED,run_phase
        case=None;last_snapshot=None
        def snapshot():
            return val("""SELECT jsonb_build_object(
                'case',(SELECT to_jsonb(c) FROM marketplace.city_commercial_support_cases c WHERE c.ticket_id=%s),
                'ticket',(SELECT to_jsonb(t) FROM marketplace.support_tickets t WHERE t.id=%s),
                'history',(SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY e.revision),'[]'::jsonb) FROM marketplace.city_commercial_support_events e WHERE e.ticket_id=%s),
                'caseCount',(SELECT count(*) FROM marketplace.city_commercial_support_cases),
                'ticketCount',(SELECT count(*) FROM marketplace.support_tickets),
                'eventCount',(SELECT count(*) FROM marketplace.city_commercial_support_events),
                'commerce',(SELECT jsonb_agg(jsonb_build_array(to_jsonb(o),to_jsonb(c),to_jsonb(h),to_jsonb(l),to_jsonb(s)) ORDER BY o.id)
                    FROM marketplace.orders o JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=o.id
                    JOIN marketplace.stock_reservations h ON h.id=c.stock_reservation_id JOIN marketplace.inventory_lots l ON l.id=h.inventory_lot_id
                    JOIN marketplace.assisted_pickup_slots s ON s.id=c.pickup_slot_id WHERE o.id IN(%s,%s)),
                'movements',(SELECT count(*) FROM marketplace.inventory_movements),
                'payments',(SELECT count(*) FROM marketplace.payments),
                'intents',(SELECT count(*) FROM marketplace.commercial_payment_intents),
                'captures',(SELECT count(*) FROM marketplace.commercial_capture_journal),
                'refunds',(SELECT count(*) FROM marketplace.refunds),
                'refundJournal',(SELECT count(*) FROM marketplace.commercial_refund_journal))""",(case,case,case,order_s,order_f))
        def browser(phase,user,staff=None):
            nonlocal case,last_snapshot
            trusted();before_state=snapshot()
            result=run_phase(db,dict(actor=str(user),order=str(order_s),other_order=str(order_f),ticket=str(case) if case else None,
                          staff=str(staff) if staff else None,conflicted=str(f['seller_user']) if staff else None,phase=phase))
            if phase=='OPEN':case=result[1]
            after_state=snapshot()
            if phase=='DENY':assert result is None and after_state==before_state
            else:
                request,saved=result
                assert all(after_state[k]==before_state[k] for k in before_state if k not in ('case','ticket','history','caseCount','ticketCount','eventCount'))
                assert after_state['history'][:-1]==before_state['history'] and len(after_state['history'])==len(before_state['history'])+1
                event=after_state['history'][-1]
                rev={'OPEN':0,'ASSIGN':1,'RESOLVE':5,'ESCALATE':6}[phase]
                status={'OPEN':'OPEN','ASSIGN':'ASSIGNED','RESOLVE':'RESOLVED','ESCALATE':'OPEN'}[phase]
                assert event['request_id']==str(request) and event['actor_user_id']==str(user) and event['action']==phase and event['revision']==rev and event['next_status']==status
                assert after_state['ticket']['triage_revision']==rev and after_state['ticket']['ticket_status']==status and after_state['eventCount']==before_state['eventCount']+1
                if phase=='OPEN':
                    assert before_state['case'] is None and before_state['ticket'] is None
                    assert after_state['caseCount']==before_state['caseCount']+1 and after_state['ticketCount']==before_state['ticketCount']+1
                    assert after_state['case']['owner_user_id']==str(user) and after_state['case']['order_id']==str(order_s) and after_state['case']['request_id']==str(request) and after_state['case']['mode']=='test' and event['message']==msg
                else:
                    assert after_state['case']==before_state['case'] and after_state['caseCount']==before_state['caseCount'] and after_state['ticketCount']==before_state['ticketCount']
                    mutable={'ticket_status','triage_revision','assigned_to'}
                    assert {k:v for k,v in after_state['ticket'].items() if k not in mutable}=={k:v for k,v in before_state['ticket'].items() if k not in mutable}
                    assert saved=={'ticket_id':str(case),'revision':rev,'status':status}
                    if phase=='ASSIGN':assert event['next_assignee']==str(staff) and after_state['ticket']['assigned_to']==str(staff)
                    if phase=='ESCALATE':assert event['previous_assignee']==str(staff1) and event['next_assignee'] is None and after_state['ticket']['assigned_to'] is None
            last_snapshot=after_state;actor(user);return result
        def replay_unchanged(user):
            if ENABLED:
                trusted();assert snapshot()==last_snapshot;actor(user)
        if ENABLED:req,case=browser('OPEN',buyer)
        actor(buyer);case=val(open_case,(req,order_s,"PRODUCT",msg));assert val(open_case,(req,order_s,"PRODUCT",msg))==case;replay_unchanged(buyer)
        deny(open_case,(req,order_s,"PRODUCT","changed"),"22023")
        mine=val(read_case,(case,));assert mine["ticket_status"]=="OPEN" and mine["history"][0]["message"]==msg
        actor(other);assert val(read_case,(case,)) is None and val("SELECT marketplace.list_my_city_commercial_support(30)")==[]
        if ENABLED:browser('DENY',other)
        for u in (f["seller_user"],f["franchise_user"]):
            actor(u);assert val(read_case,(case,)) is None
        trusted()
        staff1,staff2=uuid4(),uuid4()
        db.execute('INSERT INTO neon_auth."user"(id) VALUES(%s),(%s)',(staff1,staff2))
        db.execute("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'SUPPORT'),(%s,'SUPPORT'),(%s,'SUPPORT')",(staff1,staff2,f["seller_user"]))
        actor(ops);assert val(read_case,(case,)) is None
        q=val("SELECT marketplace.list_my_city_commercial_support(30)");assert q[0]["can_assign"] is True and q[0]["order_id"] is None
        assignees=val("SELECT marketplace.list_city_commercial_support_assignees(%s)",(case,));assert {a['assignee_id'] for a in assignees}=={str(staff1),str(staff2)}
        deny(action,(case,uuid4(),0,"ASSIGN",None,f['seller_user']),"42501")
        assign=browser('ASSIGN',ops,staff1)[0] if ENABLED else uuid4();assert val(action,(case,assign,0,"ASSIGN",None,staff1))['status']=='ASSIGNED'
        assert val(action,(case,assign,0,"ASSIGN",None,staff1))['status']=='ASSIGNED';replay_unchanged(ops)
        actor(staff2);assert val(read_case,(case,)) is None
        actor(staff1);assert val(read_case,(case,))['history'][0]['message']==msg
        # Generic 0027 triage cannot bypass exact commercial event ledger.
        deny("SELECT marketplace.record_support_triage_action(%s,%s,1,'START',NULL,NULL)",(uuid4(),case),"42501")
        assert val(action,(case,uuid4(),1,"START",None,None))['status']=='IN_PROGRESS'
        assert val(action,(case,uuid4(),2,"WAIT_CUSTOMER","QA more details?",None))['status']=='WAITING_CUSTOMER'
        actor(buyer);assert val(action,(case,uuid4(),3,"CUSTOMER_REPLY","QA reply",None))['status']=='IN_PROGRESS'
        actor(staff1);resolve=browser('RESOLVE',staff1)[0] if ENABLED else uuid4();assert val(action,(case,resolve,4,"RESOLVE","QA reviewed issue",None))['status']=='RESOLVED';replay_unchanged(staff1)
        actor(buyer);escalate=browser('ESCALATE',buyer)[0] if ENABLED else uuid4();assert val(action,(case,escalate,5,"ESCALATE","QA independent recheck",None))['status']=='OPEN';replay_unchanged(buyer)
        actor(staff1);assert val(read_case,(case,)) is None
        actor(ops);deny(action,(case,uuid4(),6,"ASSIGN",None,staff1),"42501")
        assert val(action,(case,uuid4(),6,"ASSIGN",None,staff2))['status']=='ASSIGNED'
        actor(staff2);val(action,(case,uuid4(),7,"START",None,None));val(action,(case,uuid4(),8,"RESOLVE","QA second reviewer",None))
        actor(buyer);val(action,(case,uuid4(),9,"CLOSE",None,None));assert val(read_case,(case,))['ticket_status']=='CLOSED'
        assert val(action,(case,uuid4(),10,"REOPEN","QA unresolved",None))['status']=='OPEN'
        assert len(val(read_case,(case,))['history'])==12
        trusted()
        # Revoked buyer sales proof does not bar complaint intake on own past order.
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.city_commercial_identity_proofs SET revoked_at=clock_timestamp() WHERE verified_user_id=%s",(buyer,))
            actor(buyer);assert val(open_case,(uuid4(),order_s,"PAYMENT","QA historical grievance"))!=case;trusted()
        assert val("SELECT count(*) FROM marketplace.payments WHERE order_id IN(%s,%s)",(order_s,order_f))==0
        assert val("SELECT count(*) FROM marketplace.refunds WHERE payment_id IN(SELECT id FROM marketplace.payments WHERE order_id IN(%s,%s))",(order_s,order_f))==0
        if ENABLED:print('PASS actual native same-order support browser intake, foreign denial, independent Ops assignment, assigned resolution and owner escalation; exact history/replays, no stock/order/payment/refund mutation')
        print("PASS actual order owner private support 24x7 intake, independent assigned staff/Ops, canonical status history, generic triage denied, escalation/reopen, no payment/refund")
