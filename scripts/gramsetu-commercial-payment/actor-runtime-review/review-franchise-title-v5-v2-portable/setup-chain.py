"""Joined disposable business-chain regression; actual canonical RPCs, no provider calls.
Source-lot inward, private evidence, merchant proof and grants are explicitly trusted
synthetic inputs; this is not real stock/vendor/merchant/provider/field proof.
Independent browser and home/COD suites retain their existing coverage.
"""
from hashlib import sha256
from uuid import uuid4, UUID
import secrets
from review_local_errors import DBError
from review_local_errors import Jsonb
from committed_fixture import city_commercial_fixture
from gramsetu_city_commercial_settlement_test import settlement_contract_fixture, exercise_city_commercial_settlement, settle_fixture_paid_delivery


def exercise_city_commercial_business_chain(db):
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
        receipt,shipment,inspection=uuid4(),uuid4(),uuid4()
        packet="INSERT INTO marketplace.city_commercial_inbound_packets(id,receipt_id,listing_id,location_id,shipment_ref,actor_id,approved_by,mode,operation,counted,accepted,evidence_sha256,evidence_reference,valid_until) VALUES(%s,%s,%s,%s,%s,%s,%s,'test',%s,%s,%s,%s,%s,clock_timestamp()+interval '1 hour')"
        db.execute(packet,(receipt,receipt,listing,ss,shipment,f['seller_user'],ops,'RECEIVE',3,None,digest('inbound receipt'),uuid4()))
        actor(f['seller_user']);inbound=val("SELECT marketplace.receive_city_commercial_source_inventory(%s,%s,%s,%s,3,true)",(listing,ss,receipt,shipment));trusted()
        assert db.execute("SELECT quantity_available,lot_status FROM marketplace.inventory_lots WHERE id=%s",(inbound['quarantine_lot_id'],)).fetchone()==(0,'QUARANTINE')
        db.execute(packet,(inspection,receipt,listing,ss,shipment,verifier,ops,'INSPECT',3,2,digest('independent inspection'),uuid4()))
        actor(verifier);ins=val("SELECT marketplace.inspect_city_commercial_source_inventory(%s,%s,3,2,true)",(receipt,inspection));trusted();source_lot=UUID(ins['accepted_lot_id'])
        assert val("SELECT marketplace.city_commercial_source_lineage_current(%s,%s,%s)",(source_lot,seller,sku)) is True
        assert db.execute("SELECT quantity_available,lot_status FROM marketplace.inventory_lots WHERE id=%s",(source_lot,)).fetchone()==(2,'AVAILABLE')
        print('PASS actual same published SKU inbound 3, inspection 2 accepted plus quarantine')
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

        # Second separately accepted sublot at same counter; first remains seller inventory.
        first2=uuid4();actor(f['seller_user']);val("SELECT marketplace.dispatch_city_inventory_custody(%s,%s,%s,1,%s,true)",(first2,to_dist,source_lot,digest('title first dispatch')))
        actor(dist_operator);val("SELECT marketplace.receive_city_inventory_custody(%s,1,true,%s,true)",(first2,digest('title first receipt')));trusted()
        dist_lot2=val("SELECT destination_lot_id FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s",(first2,))
        assert db.execute("SELECT organisation_id,product_sku_id,inventory_location_id,quantity_available FROM marketplace.inventory_lots WHERE id=%s",(dist_lot2,)).fetchone()==(seller,sku,dist_site,1)
        transfer2=uuid4();actor(dist_operator);val("SELECT marketplace.dispatch_city_inventory_custody(%s,%s,%s,1,%s,true)",(transfer2,from_dist,dist_lot2,digest('title second dispatch')))
        actor(receiver);val("SELECT marketplace.receive_city_inventory_custody(%s,1,true,%s,true)",(transfer2,digest('receipt2')));trusted()
        title_source=val("SELECT destination_lot_id FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s",(transfer2,))
        assert db.execute("SELECT organisation_id,product_sku_id,inventory_location_id,quantity_available FROM marketplace.inventory_lots WHERE id=%s",(title_source,)).fetchone()==(seller,sku,fs,1)
        assert val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(dist_lot2,))==0
        assert val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(source_lot,))==0
        assert val("SELECT count(*) FROM marketplace.inventory_transfer_receipts WHERE transfer_id IN(%s,%s) AND received_intact AND disposition='AVAILABLE'",(first2,transfer2))==2
        print('PASS exact title unit travelled through separate distributor and franchise custody; still original seller title before independent purchase')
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
        purchase=val("""INSERT INTO marketplace.city_commercial_wholesale_purchase_evidence(source_lot_id,source_offer_scope_id,origin_supply_link_id,transfer_id,seller_organisation_id,franchise_organisation_id,franchise_location_id,franchise_merchant_scope_id,mode,accepted_quantity,unit_minor,paid_minor,currency,purchase_contract_sha256,supplier_invoice_sha256,physical_segregation_sha256,payment_reference_sha256,private_evidence_reference,finance_verified_by,payment_reconciled_at,evidence_verified_at,expires_at,title_authorized)
          VALUES(%s,%s,%s,%s,%s,%s,%s,%s,'test',1,2000,2000,'INR',%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '1 day',true) RETURNING id""",
          (title_source,scope,supply,transfer2,seller,franchise,fs,merchant_scope_f,digest('wholesale contract'),digest('supplier invoice'),digest('segregation'),digest('reconciled payment ref'),uuid4(),finance))
        # All state retained only in disposable local DB; synthetic metadata
        # passed in memory to the independent test host, never API responses.
        from json import dumps
        names="buyer other customer producer source seller ss franchise fs partner verifier ops draft sku listing supply origin receipt inspection source_lot lot first2 dist_lot2 transfer2 title_source staff finance member merchant_f merchant_scope_f review purchase scope slot route account settlement_s".split()
        names.remove("settlement_s")
        values=locals().copy()
        payload={k:values[k] for k in names};payload.update(f=f,baseline=baseline)
    print("GS_STAGE_META "+__import__('json').dumps(payload,default=str),flush=True)
