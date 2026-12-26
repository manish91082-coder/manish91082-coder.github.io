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
        family=val("INSERT INTO marketplace.catalogue_families(family_name,category_code,category_group,record_class) VALUES('QA बुना कपड़ा woven pack','ART','handicraft','OWNER_SUPPLIED_PROFILE') RETURNING id")
        # Real canonical TEST catalogue workflow, not the old trusted direct
        # sku/lot seed; all evidence is explicitly labelled synthetic.
        draft=uuid4();terms=digest('QA producer supply terms')
        policy=val("INSERT INTO marketplace.city_commercial_catalogue_policies(mode,category_code,approval_sha256,supply_terms_sha256,required_compliance_types,effective_at,expires_at,enabled) VALUES('test','ART',%s,%s,ARRAY['QA_ART_REVIEW'],clock_timestamp(),clock_timestamp()+interval '1 day',true) RETURNING id",(digest('QA catalogue policy'),terms))
        db.execute("INSERT INTO marketplace.listing_draft_site_access(location_id,user_id,capability) VALUES(%s,%s,'AUTHOR'),(%s,%s,'REVIEWER')",(ss,f['seller_user'],ss,verifier))
        actor(f['seller_user']);assert val("SELECT marketplace.submit_city_commercial_catalogue_draft(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,true)",(draft,policy,ss,family,source,'QA बुना कपड़ा woven pack','blue',1,'piece','QA cotton','MADE',2500))==draft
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

        from test_collection_page import exercise_collection_page
        exercise_collection_page(db,scope)
        print('PASS actual canonical reviewed Hindi product and 0208 lineage, category/search page tests rollback')
