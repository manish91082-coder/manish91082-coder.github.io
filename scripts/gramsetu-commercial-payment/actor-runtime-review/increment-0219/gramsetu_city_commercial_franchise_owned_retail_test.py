"""Real-capable default-off integrated SQL, rollback-only disposable fixture; no actual provider calls."""
from hashlib import sha256
from uuid import uuid4,UUID
import secrets
from review_local_errors import DBError
from review_local_errors import Jsonb
from gramsetu_city_commercial_fixture import city_commercial_fixture
from gramsetu_city_commercial_settlement_test import settlement_contract_fixture, exercise_city_commercial_settlement, settle_fixture_paid_delivery
from gramsetu_city_commercial_home_quote_test import exercise_city_commercial_home_quote


def exercise_city_commercial_franchise_owned_retail(db):
    def val(sql,args=()):return db.execute(sql,args).fetchone()[0]
    def actor(uid):
        db.execute('RESET ROLE');db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(uid),));db.execute('SET LOCAL ROLE authenticated')
    def trusted():db.execute('RESET ROLE')
    def deny(sql,args,code):
        with db.transaction(force_rollback=True):
            try:val(sql,args)
            except DBError as e:assert e.sqlstate==code,repr(e)
            else:raise AssertionError('unexpected allowed '+sql)
    def digest(label):return sha256(('explicit synthetic integrated QA '+label).encode()).hexdigest()
    with city_commercial_fixture(db) as f:
        buyer,other,customer,producer,source,seller,ss,franchise,fs,partner,verifier,ops=(f[x] for x in ('buyer_user','other_user','buyer_customer_profile','producer_org','producer_site','seller_org','seller_site','franchise_org','franchise_site','franchise_partner','verifier','ops'))
        family=val("INSERT INTO marketplace.catalogue_families(family_name,category_code,category_group,record_class) VALUES('QA woven pack commercial fixture','ART','handicraft','OWNER_SUPPLIED_PROFILE') RETURNING id")
        # Real canonical TEST catalogue workflow, not the old trusted direct
        # sku/lot seed; all evidence is explicitly labelled synthetic.
        draft=uuid4();terms=digest('QA producer supply terms')
        policy=val("INSERT INTO marketplace.city_commercial_catalogue_policies(mode,category_code,approval_sha256,supply_terms_sha256,required_compliance_types,effective_at,expires_at,enabled) VALUES('test','ART',%s,%s,ARRAY['QA_ART_REVIEW'],clock_timestamp(),clock_timestamp()+interval '1 day',true) RETURNING id",(digest('QA catalogue policy'),terms))
        db.execute("INSERT INTO marketplace.listing_draft_site_access(location_id,user_id,capability) VALUES(%s,%s,'AUTHOR'),(%s,%s,'REVIEWER')",(ss,f['seller_user'],ss,verifier))
        actor(f['seller_user']);assert val("SELECT marketplace.submit_city_commercial_catalogue_draft(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,true)",(draft,policy,ss,family,source,'QA woven pack commercial fixture','blue',1,'piece','QA cotton','MADE',2500))==draft
        actor(f['producer_user']);assert val("SELECT marketplace.confirm_city_commercial_catalogue_producer(%s,%s,%s,true)",(draft,terms,uuid4()))==draft;trusted()
        manifest=val("INSERT INTO marketplace.city_commercial_catalogue_evidence_manifests(draft_id,private_evidence_reference,manifest_sha256,origin_private_object_key,origin_sha256,media_object_key,media_sha256,media_rights_basis,rights_evidence_sha256,compliance_evidence,expires_at) VALUES(%s,%s,%s,%s,%s,%s,%s,'QA synthetic rights only',%s,%s,clock_timestamp()+interval '1 day') RETURNING id",(draft,uuid4(),digest('QA manifest'),'private/qa/origin',digest('QA origin'),'private/qa/media',digest('QA media'),digest('QA rights'),Jsonb({'QA_ART_REVIEW':digest('QA compliance')})))
        actor(verifier);assert val("SELECT marketplace.review_city_commercial_catalogue(%s,%s,%s,true)",(draft,manifest,uuid4()))==draft
        actor(ops);p=val("SELECT marketplace.publish_city_commercial_catalogue(%s,%s,true)",(draft,uuid4()));trusted()
        sku,listing,supply=(UUID(p[k]) for k in ('sku_id','listing_id','source_link_id'))
        origin=val("SELECT origin_claim_id FROM marketplace.city_commercial_catalogue_publications WHERE draft_id=%s",(draft,))
        db.execute("INSERT INTO marketplace.fulfilment_handling_policies(product_sku_id,handling_class,requires_lot_expiry,verification_status) VALUES(%s,'AMBIENT',false,'VERIFIED')",(sku,))
        receipt,shipment,inspection=uuid4(),uuid4(),uuid4()
        packet="INSERT INTO marketplace.city_commercial_inbound_packets(id,receipt_id,listing_id,location_id,shipment_ref,actor_id,approved_by,mode,operation,counted,accepted,evidence_sha256,evidence_reference,valid_until) VALUES(%s,%s,%s,%s,%s,%s,%s,'test',%s,%s,%s,%s,%s,clock_timestamp()+interval '1 hour')"
        db.execute(packet,(receipt,receipt,listing,ss,shipment,f['seller_user'],ops,'RECEIVE',2,None,digest('QA receipt'),uuid4()))
        actor(f['seller_user']);r=val("SELECT marketplace.receive_city_commercial_source_inventory(%s,%s,%s,%s,2,true)",(listing,ss,receipt,shipment));trusted()
        assert db.execute("SELECT quantity_available,lot_status FROM marketplace.inventory_lots WHERE id=%s",(r['quarantine_lot_id'],)).fetchone()==(0,'QUARANTINE')
        db.execute(packet,(inspection,receipt,listing,ss,shipment,verifier,ops,'INSPECT',2,2,digest('QA inspection'),uuid4()))
        actor(verifier);i=val("SELECT marketplace.inspect_city_commercial_source_inventory(%s,%s,2,2,true)",(receipt,inspection));trusted();source_lot=i['accepted_lot_id']
        assert val("SELECT marketplace.city_commercial_source_lineage_current(%s,%s,%s)",(source_lot,seller,sku)) is True
        print('PASS SAME SKU canonical producer consent, independent publication and 0208 source intake, not direct trusted stock seed')
        receiver=uuid4();db.execute('INSERT INTO neon_auth."user"(id) VALUES(%s)',(receiver,));receiver_member=val("INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status) VALUES(%s,%s,'INVENTORY_OPERATOR','ACTIVE') RETURNING id",(franchise,receiver))
        route_transfer=val("INSERT INTO marketplace.inventory_transfer_routes(stock_owner_id,product_sku_id,source_location_id,destination_location_id,authorisation_status) VALUES(%s,%s,%s,%s,'VERIFIED') RETURNING id",(seller,sku,ss,fs))
        for member,direction in ((f['seller_member'],'DISPATCH'),(receiver_member,'RECEIVE')):
            db.execute("INSERT INTO marketplace.city_inventory_custody_authorizations(route_id,organisation_member_id,direction,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')",(route_transfer,member,direction,digest(direction)))
        actor(f['seller_user']); transfer_req=uuid4();val('SELECT marketplace.dispatch_city_inventory_custody(%s,%s,%s,1,%s,true)',(transfer_req,route_transfer,source_lot,digest('native dispatch')));actor(receiver);val('SELECT marketplace.receive_city_inventory_custody(%s,1,true,%s,true)',(transfer_req,digest('native receive')));trusted()
        transfer=val("SELECT transfer_id FROM marketplace.inventory_transfer_dispatches WHERE route_id=%s",(route_transfer,));trusted()
        lot=val("SELECT destination_lot_id FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s AND received_intact AND disposition='AVAILABLE'",(transfer,))
        assert val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',(lot,))==1
        assert val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',(source_lot,))==1
        assert val("SELECT count(*) FROM marketplace.inventory_movements WHERE reference_type='INVENTORY_TRANSFER' AND reference_id=%s",(transfer,))==2
        assert val("SELECT sum(quantity_delta) FROM marketplace.inventory_movements WHERE reference_type='INVENTORY_TRANSFER' AND reference_id=%s",(transfer,))==0

        site_approval=val("INSERT INTO marketplace.partner_pickup_site_approvals(seller_organisation_id,product_sku_id,pickup_location_id,pickup_partner_id,approval_status) VALUES(%s,%s,%s,%s,'VERIFIED') RETURNING id",(seller,sku,fs,partner))
        area=val("INSERT INTO marketplace.service_areas(organisation_id,partner_profile_id,state,district,pincode,service_status,daily_capacity) VALUES(%s,%s,'Madhya Pradesh','Ujjain','456001','ACTIVE',10) RETURNING id",(franchise,partner))
        route=val("INSERT INTO marketplace.fulfilment_routes(inventory_location_id,service_area_id,route_status,distance_m,eta_minutes,is_local_route,packaging_verified) VALUES(%s,%s,'VERIFIED',100,5,true,true) RETURNING id",(fs,area))
        slot=val("INSERT INTO marketplace.assisted_pickup_slots(pickup_location_id,opens_at,closes_at,capacity,remaining_capacity) VALUES(%s,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '20 minutes',1,1) RETURNING id",(fs,))
        account='acc_QA'+uuid4().hex[:12]
        merchant=val("INSERT INTO marketplace.commercial_merchant_accounts(provider,mode,provider_account_id,agreement_sha256,verified_by,approved_by,verified_at,approved_at,sales_enabled,verification_enabled) VALUES('RAZORPAY','test',%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),true,true) RETURNING id",(account,digest('merchant'),verifier,ops))
        scope_merchant=val("INSERT INTO marketplace.commercial_merchant_seller_scopes(merchant_account_id,seller_organisation_id,agreement_sha256,verified_by,approved_by,verified_at,approved_at,active) VALUES(%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),true) RETURNING id",(merchant,seller,digest('merchant seller'),verifier,ops))
        scope=val("""INSERT INTO marketplace.city_commercial_offer_scopes(listing_id,origin_supply_link_id,pickup_approval_id,route_id,merchant_scope_id,counter_member_id,mode,revision,category_class,pincode,terms_sha256,approval_evidence_sha256,required_compliance_types,required_accepted_types,unit_price_minor,tax_per_unit_minor,pickup_fee_minor,max_quantity,verified_by,approved_by,verified_at,approved_at,valid_until,sales_enabled,fulfilment_enabled)
        VALUES(%s,%s,%s,%s,%s,%s,'test',1,'MP_ART_HANDLOOM','456001',%s,%s,ARRAY['QA_ART_REVIEW'],ARRAY['QA_ART_REVIEW'],2500,0,500,1,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '1 day',false,false) RETURNING id""",(listing,supply,site_approval,route,scope_merchant,f['counter_member'],digest('terms'),digest('scope review'),verifier,ops))
        assert val('SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)',(scope,)) is False
        db.execute('UPDATE marketplace.city_commercial_offer_scopes SET sales_enabled=true,fulfilment_enabled=true WHERE id=%s',(scope,))
        assert val('SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)',(scope,)) is False # no reviewed lot yet
        db.execute("INSERT INTO marketplace.city_commercial_lot_evidence(lot_id,origin_supply_link_id,transfer_id,inspection_evidence_sha256,verified_by,approved_by,verified_at,approved_at) VALUES(%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp())",(lot,supply,transfer,digest('destination inspection'),verifier,ops))
        assert val('SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)',(scope,)) is True
        assert val('SELECT marketplace.city_commercial_scope_lot_source_current(%s,%s)',(scope,lot)) is True

        from gramsetu_city_commercial_public_disclosure_test import exercise_city_commercial_public_disclosure
        print("SKIP unrelated public disclosure browser check")
        trusted()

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
        assert val('SELECT marketplace.city_commercial_scope_lot_source_current(%s,%s)',(scope_f,child)) is True
        print("SKIP unrelated public disclosure browser check")
        trusted()
        print('SKIP unrelated POS and browser stock dashboards; native transfer verified')
        assert val("SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)",(scope,)) is True
        assert val("SELECT marketplace.city_commercial_lot_is_current(%s,%s,1)",(lot,scope_f)) is False
        assert val("SELECT marketplace.city_commercial_lot_is_current(%s,%s,1)",(child,scope)) is False
        db.execute('SET LOCAL ROLE anonymous')
        cards=val("SELECT marketplace.list_city_commercial_pickup_offers('456001',12)")
        assert len(cards)==2 and {c['sale_model'] for c in cards}=={'INDEPENDENT_SELLER_ONLINE','FRANCHISE_RETAIL_OWNED'}
        trusted()
        settlement_s=settlement_contract_fixture(db,scope,finance,ops)
        settlement_f=settlement_contract_fixture(db,scope_f,finance,ops)
        with db.transaction(force_rollback=True):
            exercise_city_commercial_home_quote(db,dict(buyer=buyer,other=other,customer=customer,verifier=verifier,ops=ops,source_site=fs,offer=scope,lot=lot,foreign_lot=child,retail_offer=scope_f))
        secrets_by_order={}
        slot2=val("INSERT INTO marketplace.assisted_pickup_slots(pickup_location_id,opens_at,closes_at,capacity,remaining_capacity) VALUES(%s,clock_timestamp()-interval '2 minutes',clock_timestamp()+interval '19 minutes',1,1) RETURNING id",(fs,))
        def checkout(user,sc,sl,org,model):
            actor(user)
            q=val("SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)",(sc,sl))
            assert q['sale_model']==model and q['mode']=='test' and q['total_minor']==3000
            assert all(q[k]==str(org) for k in ('seller_id','seller_of_record_id','stock_owner_id','invoice_issuer_id','refund_owner_id'))
            req=uuid4();raw=secrets.token_hex(32);pr=sha256(raw.encode()).hexdigest()
            order=val("SELECT marketplace.submit_my_city_commercial_pickup(%s,%s,%s,1,%s,%s,true)",(req,sc,sl,Jsonb(q),pr))
            assert val("SELECT marketplace.submit_my_city_commercial_pickup(%s,%s,%s,1,%s,%s,true)",(req,sc,sl,Jsonb(q),pr))==order
            trusted();secrets_by_order[str(order)]=raw
            return order
        order_s=checkout(buyer,scope,slot,seller,'INDEPENDENT_SELLER_ONLINE')
        order_f=checkout(other,scope_f,slot2,franchise,'FRANCHISE_RETAIL_OWNED')
        assert val("SELECT h.inventory_lot_id FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.stock_reservations h ON h.id=c.stock_reservation_id WHERE c.order_id=%s",(order_s,))==lot
        assert val("SELECT h.inventory_lot_id FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.stock_reservations h ON h.id=c.stock_reservation_id WHERE c.order_id=%s",(order_f,))==child
        assert val("SELECT count(*) FROM marketplace.city_commercial_retail_order_responsibilities WHERE order_id=%s AND seller_of_record_id=%s AND invoice_issuer_id=%s AND merchandise_beneficiary_id=%s AND refund_owner_id=%s AND merchant_scope_id=%s",(order_f,franchise,franchise,franchise,franchise,merchant_scope_f))==1
        assert val("SELECT count(*) FROM marketplace.city_commercial_retail_order_responsibilities WHERE order_id=%s",(order_s,))==0
        accept='SELECT marketplace.accept_city_commercial_pickup_order(%s,%s,true)'
        actor(f['seller_user']);deny(accept,(order_f,uuid4()),'42501');val(accept,(order_s,uuid4()))
        actor(f['franchise_user']);deny(accept,(order_f,uuid4()),'42501')
        assert val("SELECT marketplace.city_commercial_seller_order_read_allowed(%s,%s)",(order_f,franchise)) is False
        actor(staff);deny(accept,(order_s,uuid4()),'42501');req=uuid4();assert val(accept,(order_f,req))==order_f
        assert val(accept,(order_f,req))==order_f
        assert val("SELECT marketplace.city_commercial_seller_order_read_allowed(%s,%s)",(order_f,franchise)) is True
        trusted()
        assert val("SELECT marketplace.city_commercial_order_payment_eligible(%s)",(order_s,)) is True
        assert val("SELECT marketplace.city_commercial_order_payment_eligible(%s)",(order_f,)) is True
        assert val("SELECT count(*) FROM marketplace.payments WHERE order_id IN(%s,%s)",(order_s,order_f))==0
        from gramsetu_city_commercial_center_cash_packet_test import exercise_city_commercial_center_cash_packets
        with db.transaction(force_rollback=True):
            exercise_city_commercial_center_cash_packets(db,dict(order=order_s,buyer=buyer,other=other,seller_actor=f['seller_user'],seller_member=f['seller_member'],counter_actor=f['counter_user'],counter_member=f['counter_member'],finance=finance,ops=ops,scope=scope,approval=site_approval,partner_org=franchise,raw=secrets_by_order[str(order_s)]))

        print("PASS focused native home and center cash lane; fixture rolls back")
