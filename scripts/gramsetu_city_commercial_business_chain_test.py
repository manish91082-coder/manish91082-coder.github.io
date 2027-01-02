"""Joined disposable business-chain regression; actual canonical RPCs, no provider calls.
Source-lot inward, private evidence, merchant proof and grants are explicitly trusted
synthetic inputs; this is not real stock/vendor/merchant/provider/field proof.
Independent browser and home/COD suites retain their existing coverage.
"""
from hashlib import sha256
from uuid import uuid4, UUID
import secrets
import psycopg
from psycopg.types.json import Jsonb
from gramsetu_city_commercial_fixture import city_commercial_fixture
from gramsetu_city_commercial_settlement_test import settlement_contract_fixture, exercise_city_commercial_settlement, settle_fixture_paid_delivery


def exercise_city_commercial_business_chain(db):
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
    # Entire joined scenario must leave every relevant canonical aggregate at its
    # pre-fixture value, including auth identities, audit, finance and role docs.
    tables=('neon_auth."user"',"marketplace.city_commercial_enrollments",
      "marketplace.city_commercial_actor_activations","marketplace.city_commercial_membership_documents",
      "marketplace.city_commercial_membership_document_requests","marketplace.city_commercial_catalogue_publications",
      "marketplace.product_skus","marketplace.seller_listings","marketplace.inventory_lots",
      "marketplace.inventory_movements","marketplace.inventory_transfer_receipts",
      "marketplace.city_commercial_wholesale_title_conversions","marketplace.city_pos_synthetic_receipts",
      "marketplace.orders","marketplace.stock_reservations","marketplace.payments",
      "marketplace.commercial_payment_intents","marketplace.commercial_capture_journal",
      "marketplace.commercial_refund_journal","marketplace.returns","marketplace.return_receipts",
      "marketplace.refunds","marketplace.city_commercial_settlement_postings","marketplace.support_tickets",
      "marketplace.audit_events")
    def rollback_counts():return tuple(val("SELECT count(*) FROM "+t) for t in tables)
    baseline=rollback_counts()
    with city_commercial_fixture(db,include_distributor=True) as f:
        buyer,other,customer,producer,source,seller,ss,franchise,fs,partner,verifier,ops=(f[x] for x in ('buyer_user','other_user','buyer_customer_profile','producer_org','producer_site','seller_org','seller_site','franchise_org','franchise_site','franchise_partner','verifier','ops'))
        # Every issued document belongs to actors who will participate in this same chain.
        for role in ('buyer','producer','seller','distributor','franchise'):
            for kind in ('AGREEMENT_RECEIPT','ROLE_CARD','MEMBERSHIP_CERTIFICATE'):
                trusted()
                t=val("""INSERT INTO marketplace.city_commercial_membership_document_policies(enrollment_policy_id,kind,template_version,template_sha256,business_approval_sha256,enabled,effective_at,expires_at) VALUES(%s,%s,'QA-CHAIN-1',%s,%s,true,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id""",(f[role+'_policy'],kind,digest(role+kind),digest(role+kind+' approval')))
                actor(f[role+'_user']); key=uuid4()
                doc=val("SELECT marketplace.issue_my_city_commercial_membership_document(%s,%s,%s,true)",(f[role+'_enrollment'],t,key))
                assert val("SELECT marketplace.issue_my_city_commercial_membership_document(%s,%s,%s,true)",(f[role+'_enrollment'],t,key))==doc
                assert val("SELECT marketplace.read_my_city_commercial_membership_document(%s)",(doc,))['role']==role.upper()
                actor(other);assert val("SELECT marketplace.read_my_city_commercial_membership_document(%s)",(doc,)) is None
        trusted()
        print("PASS business chain 15 owner-private enrollment documents for the same five active actor roles")
        family=val("INSERT INTO marketplace.catalogue_families(family_name,category_code,category_group,record_class) VALUES('QA woven pack commercial fixture','ART','handicraft','OWNER_SUPPLIED_PROFILE') RETURNING id")
        policy=val("""INSERT INTO marketplace.city_commercial_catalogue_policies(mode,category_code,approval_sha256,supply_terms_sha256,required_compliance_types,effective_at,expires_at,enabled) VALUES('test','ART',%s,%s,ARRAY['QA_ART_REVIEW'],clock_timestamp(),clock_timestamp()+interval '1 day',true) RETURNING id""",(digest('catalogue approval'),digest('supply terms')))
        db.execute("INSERT INTO marketplace.listing_draft_site_access(location_id,user_id,capability) VALUES(%s,%s,'AUTHOR'),(%s,%s,'REVIEWER')",(ss,f['seller_user'],ss,verifier))
        actor(f['seller_user']);draft=uuid4();args=(draft,policy,ss,family,source,'QA synthetic Ujjain woven pack','blue',1,'piece','QA cotton','MADE',2500)
        assert val("SELECT marketplace.submit_city_commercial_catalogue_draft(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,true)",args)==draft
        actor(f['producer_user']);assert val("SELECT marketplace.confirm_city_commercial_catalogue_producer(%s,%s,%s,true)",(draft,digest('supply terms'),uuid4()))==draft
        trusted()
        manifest=val("""INSERT INTO marketplace.city_commercial_catalogue_evidence_manifests(draft_id,private_evidence_reference,manifest_sha256,origin_private_object_key,origin_sha256,media_object_key,media_sha256,media_rights_basis,rights_evidence_sha256,compliance_evidence,expires_at) VALUES(%s,%s,%s,%s,%s,%s,%s,'QA synthetic only rights',%s,%s,clock_timestamp()+interval '1 day') RETURNING id""",(draft,uuid4(),digest('manifest'),'private/qa/origin',digest('origin'),'private/qa/media',digest('media'),digest('rights'),Jsonb({'QA_ART_REVIEW':digest('label')})))
        actor(verifier);assert val("SELECT marketplace.review_city_commercial_catalogue(%s,%s,%s,true)",(draft,manifest,uuid4()))==draft
        actor(ops);result=val("SELECT marketplace.publish_city_commercial_catalogue(%s,%s,true)",(draft,uuid4()));trusted()
        assert result['sale_ready'] is False
        sku,listing,supply=(UUID(result[k]) for k in ('sku_id','listing_id','source_link_id'))
        origin=val("SELECT origin_claim_id FROM marketplace.seller_listings WHERE id=%s",(listing,))
        assert val("SELECT producer_site_id FROM marketplace.city_commercial_origin_supply_links WHERE id=%s",(supply,))==source
        assert val("SELECT count(*) FROM marketplace.inventory_lots WHERE product_sku_id=%s",(sku,))==0
        db.execute("INSERT INTO marketplace.fulfilment_handling_policies(product_sku_id,handling_class,requires_lot_expiry,verification_status) VALUES(%s,'AMBIENT',false,'VERIFIED')",(sku,))
        print("PASS business chain actual 0161 seller draft, producer consent, verifier and Ops publish exact canonical SKU/link; no stock before receipt")
        # Trusted test-only source lot; custody at counter uses actual commercial gateway below.
        source_lot=val("""INSERT INTO marketplace.inventory_lots(organisation_id,product_sku_id,inventory_location_id,lot_code,quantity_received,quantity_available,lot_status)
        VALUES(%s,%s,%s,%s,2,2,'AVAILABLE') RETURNING id""",(seller,sku,ss,'QA-SOURCE-'+str(uuid4())))
        db.execute("INSERT INTO marketplace.inventory_movements(inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id,actor_user_id) VALUES(%s,'RECEIVE',2,'QA_REVIEWED_INBOUND',%s,%s)",(source_lot,uuid4(),verifier))
        receiver=uuid4();db.execute('INSERT INTO neon_auth."user"(id) VALUES(%s)',(receiver,));receiver_member=val("INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status) VALUES(%s,%s,'INVENTORY_OPERATOR','ACTIVE') RETURNING id",(franchise,receiver))
        route_transfer=val("INSERT INTO marketplace.inventory_transfer_routes(stock_owner_id,product_sku_id,source_location_id,destination_location_id,authorisation_status) VALUES(%s,%s,%s,%s,'VERIFIED') RETURNING id",(seller,sku,ss,fs))
        for member,direction in ((f['seller_member'],'DISPATCH'),(receiver_member,'RECEIVE')):
            db.execute("INSERT INTO marketplace.city_inventory_custody_authorizations(route_id,organisation_member_id,direction,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')",(route_transfer,member,direction,digest(direction)))
        distributor=f['distributor_org'];dist_site=f['distributor_site'];dist_operator=uuid4()
        db.execute('INSERT INTO neon_auth."user"(id) VALUES(%s)',(dist_operator,))
        dist_member=val("INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status) VALUES(%s,%s,'INVENTORY_OPERATOR','ACTIVE') RETURNING id",(distributor,dist_operator))
        to_dist=val("INSERT INTO marketplace.inventory_transfer_routes(stock_owner_id,product_sku_id,source_location_id,destination_location_id,authorisation_status) VALUES(%s,%s,%s,%s,'VERIFIED') RETURNING id",(seller,sku,ss,dist_site))
        from_dist=val("INSERT INTO marketplace.inventory_transfer_routes(stock_owner_id,product_sku_id,source_location_id,destination_location_id,authorisation_status) VALUES(%s,%s,%s,%s,'VERIFIED') RETURNING id",(seller,sku,dist_site,fs))
        for rt,m,op in ((to_dist,f['seller_member'],'DISPATCH'),(to_dist,dist_member,'RECEIVE'),(from_dist,dist_member,'DISPATCH'),(from_dist,receiver_member,'RECEIVE')):
            db.execute("INSERT INTO marketplace.city_inventory_custody_authorizations(route_id,organisation_member_id,direction,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')",(rt,m,op,digest(str(rt)+op)))
        first=uuid4()
        actor(f['seller_user']);val("SELECT marketplace.dispatch_city_inventory_custody(%s,%s,%s,1,%s,true)",(first,to_dist,source_lot,digest('first dispatch')))
        actor(f['distributor_user']);deny("SELECT marketplace.receive_city_inventory_custody(%s,1,true,%s,true)",(first,digest('not operator')),'42501')
        actor(dist_operator);val("SELECT marketplace.receive_city_inventory_custody(%s,1,true,%s,true)",(first,digest('first receipt')));trusted()
        dist_lot=val("SELECT destination_lot_id FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s",(first,))
        assert val("SELECT organisation_id FROM marketplace.inventory_lots WHERE id=%s",(dist_lot,))==seller
        transfer=uuid4();actor(dist_operator);val("SELECT marketplace.dispatch_city_inventory_custody(%s,%s,%s,1,%s,true)",(transfer,from_dist,dist_lot,digest('second dispatch')))
        actor(receiver);val("SELECT marketplace.receive_city_inventory_custody(%s,1,true,%s,true)",(transfer,digest('second receipt')));trusted()
        lot=val("SELECT destination_lot_id FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s AND received_intact AND disposition='AVAILABLE'",(transfer,))
        assert val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(dist_lot,))==0
        assert val("SELECT organisation_id FROM marketplace.inventory_lots WHERE id=%s",(lot,))==seller
        print("PASS business chain actual seller→authorized distributor→franchise custody; title unchanged, applicant alone denied")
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

        with db.transaction(force_rollback=True):
            exercise_catalogue_spelling(db,f,draft,sku,scope,slot,lot,manifest)
        with db.transaction(force_rollback=True):
            exercise_catalogue_distinct_pack(db,f,dict(draft=draft,policy=policy,family=family,scope=scope,
                old_lot=lot,slot=slot,receiver=receiver,receiver_member=receiver_member))

        from gramsetu_city_commercial_public_disclosure_test import exercise_city_commercial_public_disclosure
        exercise_city_commercial_public_disclosure(db,f,scope)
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
        exercise_city_commercial_public_disclosure(db,dict(f,seller_org=franchise),scope_f,3000)
        trusted()
        with db.transaction(force_rollback=True):
            terminal,marker,a,req=uuid4(),uuid4(),uuid4(),uuid4()
            db.execute("INSERT INTO marketplace.city_pos_test_terminals(id,operator_user_id) VALUES(%s,%s)",(terminal,staff))
            val("SELECT marketplace.enroll_city_pos_test_terminal_queue(%s,%s,%s)",(staff,terminal,marker))
            grant=val("INSERT INTO marketplace.city_commercial_pos_test_authorizations(offer_scope_id,title_lot_id,terminal_id,operator_member_id,verifier_id,ops_id,permission_sha256,approved_at,valid_until,max_quantity,enabled) VALUES(%s,%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 hour',1,true) RETURNING id",(scope_f,child,terminal,member,verifier,ops,digest('POS')))
            assert val("SELECT marketplace.allocate_city_commercial_pos_test(%s,%s,%s,%s,%s,%s,1,true)",(a,req,grant,staff,terminal,marker))==a
            actor(other);deny("SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)",(scope_f,slot),'55000');trusted()
            receipt=uuid4();rr=val("SELECT marketplace.replay_city_commercial_pos_test_receipt(%s,%s,%s,%s,%s,1)",(receipt,a,staff,terminal,marker))
            assert rr['amount_minor']==3000 and not rr['payment_recorded'] and not rr['tax_invoice']
            z=val("SELECT marketplace.close_city_commercial_pos_test(%s,%s,%s,1,0,%s,%s,true)",(uuid4(),a,ops,uuid4(),digest('physical count')))
            assert z['receipt_quantity']==1 and z['returned_quantity']==0
            print("PASS business chain exact title-owned POS branch, same online unit excluded, one synthetic receipt and independent close; rollback before online path")
        assert val("SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)",(scope,)) is True
        assert val("SELECT marketplace.city_commercial_lot_is_current(%s,%s,1)",(lot,scope_f)) is False
        assert val("SELECT marketplace.city_commercial_lot_is_current(%s,%s,1)",(child,scope)) is False
        db.execute('SET LOCAL ROLE anonymous')
        cards=val("SELECT marketplace.list_city_commercial_pickup_offers('456001',12)")
        assert len(cards)==2 and {c['sale_model'] for c in cards}=={'INDEPENDENT_SELLER_ONLINE','FRANCHISE_RETAIL_OWNED'}
        trusted()
        settlement_s=settlement_contract_fixture(db,scope,finance,ops)
        settlement_f=settlement_contract_fixture(db,scope_f,finance,ops)
        # Establish exact return policy before buyer quote/order; immutable terms snapshot.
        retpolicy=val("INSERT INTO marketplace.city_commercial_return_policies(offer_scope_id,terms_sha256,general_days,wrong_damaged_days,return_collection_fee_minor,pickup_fee_refund_rule,approval_evidence_sha256,verified_by,approved_by,verified_at,approved_at,valid_until) VALUES(%s,%s,3,7,0,'NONE',%s,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",(scope,digest('terms'),digest('return policy'),verifier,ops))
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
        from gramsetu_city_commercial_live_launch_gate_test import exercise_city_commercial_live_launch_gate
        with db.transaction(force_rollback=True):
            exercise_city_commercial_live_launch_gate(db,dict(order=order_s,retail_order=order_f,scope=scope,retail_scope=scope_f,buyer=buyer,other=other,verifier=verifier,ops=ops,seller=seller,merchant_scope=scope_merchant,merchant=merchant,account=account,slot=slot))
        trusted()
        from gramsetu_city_commercial_live_existing_payment_gate_test import exercise_city_commercial_live_existing_payment_gate
        with db.transaction(force_rollback=True):
            exercise_city_commercial_live_existing_payment_gate(db,dict(order=order_s,scope=scope,buyer=buyer,other=other,slot=slot,account=account,merchant=merchant))
        trusted()
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.inventory_lots SET lot_status='RECALLED' WHERE id=%s",(source_lot,))
            assert val("SELECT marketplace.city_commercial_order_payment_eligible(%s)",(order_s,)) is False
            assert val("SELECT marketplace.city_commercial_order_payment_eligible(%s)",(order_f,)) is False
        account_f=val("SELECT provider_account_id FROM marketplace.commercial_merchant_accounts WHERE id=%s",(merchant_f,))
        for order,user,seller_actor,seller_member,pickup_approval,acct,contract in (
            (order_s,buyer,f['seller_user'],f['seller_member'],site_approval,account,settlement_s),
            (order_f,other,staff,member,approval_f,account_f,settlement_f),
        ):
            pay=settle_fixture_paid_delivery(db,dict(order=order,buyer=user,seller=seller_actor,counter=f['counter_user'],member=seller_member,counter_member=f['counter_member'],approval=pickup_approval,account=acct,secret=secrets_by_order[str(order)]))
            from gramsetu_city_commercial_customer_receipt_test import exercise_city_commercial_customer_receipt
            with db.transaction(force_rollback=True):
                exercise_city_commercial_customer_receipt(db,order,user,other if user==buyer else buyer,'PICKUP',3000)
            trusted()
            if order==order_s:
                # Exercise the same paid order's complaint/review/closure before refund and settlement.
                db.execute("INSERT INTO marketplace.city_commercial_support_policies(mode,enabled,approval_sha256,effective_at) VALUES('test',true,%s,clock_timestamp())",(digest('support approved'),))
                staff1,staff2=uuid4(),uuid4();db.execute('INSERT INTO neon_auth."user"(id) VALUES(%s),(%s)',(staff1,staff2))
                db.execute("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'SUPPORT'),(%s,'SUPPORT')",(staff1,staff2))
                open_case="SELECT marketplace.open_my_city_commercial_support(%s,%s,%s,%s,true)";read_case="SELECT marketplace.read_my_city_commercial_support_case(%s)";action="SELECT marketplace.act_my_city_commercial_support(%s,%s,%s,%s,%s,%s,true)"
                actor(other);deny(open_case,(uuid4(),order,"PRODUCT","QA wrong item"),'42501')
                actor(buyer);case=val(open_case,(uuid4(),order,"PRODUCT","QA wrong item"))
                actor(ops);val(action,(case,uuid4(),0,"ASSIGN",None,staff1))
                actor(staff1);val(action,(case,uuid4(),1,"START",None,None));val(action,(case,uuid4(),2,"RESOLVE","QA review",None))
                actor(buyer);val(action,(case,uuid4(),3,"ESCALATE","QA second review",None))
                actor(ops);val(action,(case,uuid4(),4,"ASSIGN",None,staff2))
                actor(staff2);val(action,(case,uuid4(),5,"START",None,None));val(action,(case,uuid4(),6,"RESOLVE","QA independent review",None))
                actor(buyer);val(action,(case,uuid4(),7,"CLOSE",None,None));assert val(read_case,(case,))['ticket_status']=='CLOSED'
                trusted()
                print("PASS business chain same delivered order scoped complaint, separate second review and close")
                from gramsetu_city_commercial_return_test import exercise_city_commercial_return
                ret=exercise_city_commercial_return(db,dict(order=order,buyer=buyer,seller=f['seller_user'],counter=f['counter_user'],outsider=other,approval=site_approval,policy=retpolicy,scope=scope,seller_member=f['seller_member'],counter_member=f['counter_member']))
                from gramsetu_city_commercial_refund_test import exercise_city_commercial_refund
                pid=val("SELECT id FROM marketplace.payments WHERE order_id=%s",(order,))
                pr=val("SELECT provider_order_id FROM marketplace.commercial_payment_intents WHERE payment_id=%s",(pid,))
                exercise_city_commercial_refund(db,dict(ret=ret,order=order,buyer=buyer,ops=ops,account=account,merchant=merchant,payment=pid,provider_order=pr,provider_payment=pay))
                exercise_city_commercial_settlement(db,order,pay,user,contract,after_refund=True)
            else: exercise_city_commercial_settlement(db,order,pay,user,contract)
        print('PASS business chain both legal sale models, actual scoped orders, canonical mock captures and pickup, private receipts, complaint, quarantine/refund and balanced settlements; no actual money')

    restored=rollback_counts()
    assert restored==baseline, {t:(before,after) for t,before,after in zip(tables,baseline,restored) if before!=after}
    print("PASS joined business chain rolled back all 25 auth/business/stock/order/payment/return/support/audit aggregates")


def exercise_catalogue_spelling(db, fixture, draft, sku, scope, slot, lot, manifest):
    """Correct only the reviewed display name; keep the original sale active."""
    verifier, seller, buyer = (fixture[key] for key in ("verifier","seller_user","buyer_user"))
    rpc = "SELECT marketplace.correct_city_test_catalogue_spelling(%s,%s,%s,%s,%s)"
    quote = "SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)"

    def value(query, args=()):
        return db.execute(query,args).fetchone()[0]

    def scoped(user, query, args):
        with db.transaction():
            db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(user) if user else "",))
            db.execute("SET LOCAL ROLE "+("authenticated" if user else "anonymous"))
            result=value(query,args)
            db.execute("RESET ROLE")
            return result

    def deny(user, query, args, code):
        try:
            scoped(user,query,args)
        except psycopg.Error as error:
            assert error.sqlstate==code,error.diag.message_primary
        else:
            raise AssertionError("Unexpected catalogue spelling operation")

    def commerce():
        return db.execute("""SELECT
         (SELECT to_jsonb(l) FROM marketplace.inventory_lots l WHERE id=%s),
         (SELECT to_jsonb(s) FROM marketplace.assisted_pickup_slots s WHERE id=%s),
         (SELECT to_jsonb(s)-'product_name' FROM marketplace.product_skus s WHERE id=%s),
         (SELECT to_jsonb(s) FROM marketplace.city_commercial_offer_scopes s WHERE id=%s),
         (SELECT count(*) FROM marketplace.inventory_movements),
         (SELECT count(*) FROM marketplace.stock_reservations),
         (SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.payments)""",
         (lot,slot,sku,scope)).fetchone()

    prior=scoped(buyer,quote,(scope,slot))
    assert prior["product_name"]=="QA synthetic Ujjain woven pack"
    corrected="QA synthetic Ujjain Woven pack"
    change=(draft,uuid4(),prior["product_name"],corrected,True)
    baseline=commerce()
    deny(None,rpc,change,"42501")
    deny(seller,rpc,change,"42501")
    deny(buyer,rpc,change,"42501")
    deny(verifier,rpc,(*change[:-1],False),"22023")
    applied=scoped(verifier,rpc,change)
    assert applied["sku_id"]==str(sku) and applied["corrected_name"]==corrected
    assert scoped(verifier,rpc,change)==applied
    deny(verifier,rpc,(*change[:3],"QA synthetic Ujjain woven Pack",True),"22023")
    deny(verifier,rpc,(draft,uuid4(),prior["product_name"],"QA synthetic Ujjain woven Pack",True),"55000")
    assert value("SELECT count(*) FROM marketplace.city_test_catalogue_spelling_corrections WHERE draft_id=%s",(draft,))==1
    assert value("SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)",(scope,)) is True
    fresh=scoped(buyer,quote,(scope,slot))
    assert fresh==dict(prior,product_name=corrected)
    deny(buyer,"SELECT marketplace.submit_my_city_commercial_pickup(%s,%s,%s,1,%s,%s,true)",
         (uuid4(),scope,slot,Jsonb(prior),"b"*64),"55000")
    assert commerce()==baseline

    with db.transaction(force_rollback=True):
        db.execute("UPDATE marketplace.city_commercial_catalogue_evidence_manifests SET revoked_at=clock_timestamp() WHERE id=%s",(manifest,))
        deny(verifier,rpc,(draft,uuid4(),corrected,prior["product_name"],True),"55000")
    assert commerce()==baseline
    print("PASS #92 spelling only: scoped review, one append, original offer stays saleable, stale quote rejected, no stock or checkout changes")


def exercise_catalogue_distinct_pack(db, fixture, old):
    """A changed pack needs its own reviewed publication and proven lot."""
    seller, producer, verifier, ops, buyer = (
        fixture[key] for key in ("seller_user","producer_user","verifier","ops","buyer_user")
    )
    scope, slot, old_lot = (old[key] for key in ("scope","slot","old_lot"))
    location, centre = fixture["seller_site"], fixture["franchise_site"]
    digest = sha256(b"synthetic exact two-piece pack evidence").hexdigest()

    def value(query, args=()):
        return db.execute(query,args).fetchone()[0]

    def scoped(user, query, args):
        with db.transaction():
            db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(user) if user else "",))
            db.execute("SET LOCAL ROLE "+("authenticated" if user else "anonymous"))
            result=value(query,args)
            db.execute("RESET ROLE")
            return result

    def deny(user, query, args, code):
        try:
            scoped(user,query,args)
        except psycopg.Error as error:
            assert error.sqlstate==code,error.diag.message_primary
        else:
            raise AssertionError("Unexpected access to changed pack")

    quote = "SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)"
    predecessor = scoped(buyer,quote,(scope,slot))
    assert value("SELECT net_quantity FROM marketplace.product_skus WHERE id=%s",(predecessor["sku_id"],))==1
    draft = uuid4()
    scoped(seller,"SELECT marketplace.submit_city_commercial_catalogue_draft(%s,%s,%s,%s,%s,%s,%s,2,'piece','QA cotton','MADE',4500,true)",
           (draft,old["policy"],location,old["family"],fixture["producer_site"],"QA Ujjain woven pair","Blue two-piece"))
    publish = "SELECT marketplace.publish_city_commercial_catalogue(%s,%s,true)"
    deny(ops,publish,(draft,uuid4()),"55000")
    terms=value("SELECT supply_terms_sha256 FROM marketplace.city_commercial_catalogue_policies WHERE id=%s",(old["policy"],))
    scoped(producer,"SELECT marketplace.confirm_city_commercial_catalogue_producer(%s,%s,%s,true)",(draft,terms,uuid4()))
    manifest=value("""INSERT INTO marketplace.city_commercial_catalogue_evidence_manifests
      (draft_id,private_evidence_reference,manifest_sha256,origin_private_object_key,origin_sha256,media_object_key,media_sha256,
       media_rights_basis,rights_evidence_sha256,compliance_evidence,expires_at)
      VALUES (%s,%s,%s,'private/qa/new-pack-origin',%s,'private/qa/new-pack-media',%s,
       'QA synthetic new-pack rights',%s,%s,clock_timestamp()+interval '1 day') RETURNING id""",
      (draft,uuid4(),digest,digest,digest,digest,Jsonb({"QA_ART_REVIEW":digest})))
    scoped(verifier,"SELECT marketplace.review_city_commercial_catalogue(%s,%s,%s,true)",(draft,manifest,uuid4()))
    result=scoped(ops,publish,(draft,uuid4()))
    sku, listing, source_link = (UUID(result[key]) for key in ("sku_id","listing_id","source_link_id"))
    assert result["sale_ready"] is False and str(sku)!=predecessor["sku_id"]
    db.execute("""INSERT INTO marketplace.fulfilment_handling_policies
      (product_sku_id,handling_class,requires_lot_expiry,verification_status)
      VALUES(%s,'AMBIENT',false,'VERIFIED')""",(sku,))
    approval=value("""INSERT INTO marketplace.partner_pickup_site_approvals
      (seller_organisation_id,product_sku_id,pickup_location_id,pickup_partner_id,approval_status)
      VALUES(%s,%s,%s,%s,'VERIFIED') RETURNING id""",
      (fixture["seller_org"],sku,centre,fixture["franchise_partner"]))
    new_scope=value("""INSERT INTO marketplace.city_commercial_offer_scopes
      (listing_id,origin_supply_link_id,pickup_approval_id,route_id,merchant_scope_id,counter_member_id,mode,revision,
       category_class,pincode,terms_sha256,approval_evidence_sha256,required_compliance_types,required_accepted_types,
       unit_price_minor,tax_per_unit_minor,pickup_fee_minor,max_quantity,verified_by,approved_by,verified_at,approved_at,
       valid_until,sales_enabled,fulfilment_enabled)
      SELECT %s,%s,%s,route_id,merchant_scope_id,counter_member_id,mode,revision,category_class,pincode,
       terms_sha256,%s,required_compliance_types,required_accepted_types,4500,tax_per_unit_minor,pickup_fee_minor,
       max_quantity,verified_by,approved_by,clock_timestamp(),clock_timestamp(),valid_until,true,true
      FROM marketplace.city_commercial_offer_scopes WHERE id=%s RETURNING id""",
      (listing,source_link,approval,digest,scope))
    assert value("SELECT marketplace.city_commercial_lot_is_current(%s,%s,1)",(old_lot,new_scope)) is False
    deny(buyer,quote,(new_scope,slot),"55000")
    assert scoped(buyer,quote,(scope,slot))==predecessor

    source_lot=value("""INSERT INTO marketplace.inventory_lots
      (organisation_id,product_sku_id,inventory_location_id,lot_code,quantity_received,quantity_available,lot_status)
      VALUES(%s,%s,%s,%s,1,1,'AVAILABLE') RETURNING id""",(fixture["seller_org"],sku,location,"QA-PAIR-"+str(uuid4())))
    db.execute("""INSERT INTO marketplace.inventory_movements
      (inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id,actor_user_id)
      VALUES(%s,'RECEIVE',1,'QA_REVIEWED_INBOUND',%s,%s)""",(source_lot,uuid4(),verifier))
    route=value("""INSERT INTO marketplace.inventory_transfer_routes
      (stock_owner_id,product_sku_id,source_location_id,destination_location_id,authorisation_status)
      VALUES(%s,%s,%s,%s,'VERIFIED') RETURNING id""",(fixture["seller_org"],sku,location,centre))
    for member,operation in ((fixture["seller_member"],"DISPATCH"),(old["receiver_member"],"RECEIVE")):
        db.execute("""INSERT INTO marketplace.city_inventory_custody_authorizations
          (route_id,organisation_member_id,direction,approval_evidence_sha256,valid_until)
          VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')""",(route,member,operation,digest))
    transfer=uuid4()
    scoped(seller,"SELECT marketplace.dispatch_city_inventory_custody(%s,%s,%s,1,%s,true)",(transfer,route,source_lot,digest))
    scoped(old["receiver"],"SELECT marketplace.receive_city_inventory_custody(%s,1,true,%s,true)",(transfer,digest))
    lot=value("SELECT destination_lot_id FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s",(transfer,))
    deny(buyer,quote,(new_scope,slot),"55000")
    db.execute("""INSERT INTO marketplace.city_commercial_lot_evidence
      (lot_id,origin_supply_link_id,transfer_id,inspection_evidence_sha256,verified_by,approved_by,verified_at,approved_at)
      VALUES(%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp())""",(lot,source_link,transfer,digest,verifier,ops))
    successor=scoped(buyer,quote,(new_scope,slot))
    assert successor["sku_id"]==str(sku) and successor["unit_price_minor"]==4500
    offers=scoped(None,"SELECT marketplace.list_city_commercial_pickup_collection_offers('456001','MP_ART_HANDLOOM','test',12)",())["offers"]
    packs={offer["id"]:offer["net_quantity"] for offer in offers}
    assert packs=={str(scope):1,str(new_scope):2}
    assert value("SELECT marketplace.city_commercial_lot_is_current(%s,%s,1)",(lot,scope)) is False
    assert scoped(buyer,quote,(scope,slot))==predecessor
    print("PASS #92 distinct pack: reviewed new SKU cannot borrow old lot, independent proven custody releases only the new offer, old quote preserved")
