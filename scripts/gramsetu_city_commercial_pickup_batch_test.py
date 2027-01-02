"""Real-capable default-off integrated SQL, rollback-only disposable fixture; no actual provider calls."""
from hashlib import sha256
from uuid import UUID, uuid4
import json
import os
from pathlib import Path
import secrets
import subprocess
import psycopg
from psycopg.types.json import Jsonb
from gramsetu_city_commercial_fixture import city_commercial_fixture


def exercise_city_commercial_pickup_batch(db, *, mixed_food=False, payout_schedule_only=False, return_cost_only=False):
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
        category,group,product,materials,scope_class = (
            ("FOOD","qa-food","QA separately labelled food pack","QA first food specification","VILLAGE_FOOD")
            if mixed_food else ("ART","handicraft","QA woven pack commercial fixture","QA cotton","MP_ART_HANDLOOM")
        )
        family=val("""INSERT INTO marketplace.catalogue_families(family_name,category_code,category_group,record_class)
          VALUES(%s,%s,%s,'OWNER_SUPPLIED_PROFILE') RETURNING id""",(product,category,group))
        sku=val("""INSERT INTO marketplace.product_skus(catalogue_family_id,sku_code,product_name,category_code,category_group,net_quantity,quantity_unit,product_status)
        VALUES(%s,%s,%s,%s,%s,1,'piece','ACTIVE') RETURNING id""",(family,'QA-COMM-'+str(uuid4()),product,category,group))
        origin=val("""INSERT INTO marketplace.origin_claims(organisation_id,producer_site_id,product_sku_id,activity_claim,village,district,state,claim_status,verified_by,verified_at,valid_until)
        VALUES(%s,%s,%s,'MADE',(SELECT village FROM marketplace.producer_sites WHERE id=%s),'Ujjain','Madhya Pradesh','VERIFIED',%s,clock_timestamp(),CURRENT_DATE+1) RETURNING id""",(seller,source,sku,source,verifier))
        db.execute("INSERT INTO marketplace.origin_evidence(origin_claim_id,evidence_type,private_object_key,evidence_status) VALUES(%s,'QA_TEST',%s,'ACCEPTED')",(origin,'private/synthetic/'+str(uuid4())))
        db.execute("INSERT INTO marketplace.product_specifications(product_sku_id,ingredients_or_materials,reviewed_status,reviewed_by) VALUES(%s,%s,'APPROVED',%s)",(sku,materials,verifier))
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
        VALUES(%s,%s,%s,%s,%s,%s,'test',1,%s,'456001',%s,%s,ARRAY['QA_ART_REVIEW'],ARRAY['QA_ART_REVIEW'],2500,0,500,1,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '1 day',false,false) RETURNING id""",(listing,supply,site_approval,route,scope_merchant,f['counter_member'],scope_class,digest('terms'),digest('scope review'),verifier,ops))
        assert val('SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)',(scope,)) is False
        db.execute('UPDATE marketplace.city_commercial_offer_scopes SET sales_enabled=true,fulfilment_enabled=true WHERE id=%s',(scope,))
        assert val('SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)',(scope,)) is False # no reviewed lot yet
        db.execute("INSERT INTO marketplace.city_commercial_lot_evidence(lot_id,origin_supply_link_id,transfer_id,inspection_evidence_sha256,verified_by,approved_by,verified_at,approved_at) VALUES(%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp())",(lot,supply,transfer,digest('destination inspection'),verifier,ops))
        assert val('SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)',(scope,)) is True

        if mixed_food:
            from gramsetu_city_mixed_food_batch_test import exercise_city_mixed_food_batches
            exercise_city_mixed_food_batches(db,f,dict(scope=scope,lot=lot,source_lot=source_lot,slot=slot,
                sku=sku,origin=origin,supply=supply,receiver=receiver,receiver_member=receiver_member))
            return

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

        # Opt-in same-build actual browser bridge; reuse these exact two legal
        # seller lots and slots. Each browser project is independently rolled back.
        from gramsetu_city_commercial_actual_browser_test import ENABLED, run_case
        if ENABLED:
            fixture={"user":str(buyer),"slots":{str(scope):str(slot),str(scope_f):str(slot2)},
                     "terms":{str(scope):"explicit synthetic integrated QA terms",str(scope_f):"explicit synthetic integrated QA retail terms"}}
            browser_counts="SELECT (SELECT count(*) FROM marketplace.city_commercial_pickup_batches),(SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.stock_reservations),(SELECT count(*) FROM marketplace.payments)"
            baseline=db.execute(browser_counts).fetchone()
            for project in ("desktop-chromium","mobile-chromium"):
                with db.transaction(force_rollback=True):
                    calls=run_case(db,"bag",fixture,project)
                    assert sum(name=="submit_my_city_commercial_pickup_batch" for name,_,_ in calls)==1
                    assert db.execute(browser_counts).fetchone()==tuple(a+b for a,b in zip(baseline,(1,2,2,0)))
                    receipt=db.execute("SELECT id,order_count,total_minor,total_pickup_fee_minor FROM marketplace.city_commercial_pickup_batches WHERE buyer_user_id=%s",(buyer,)).fetchall()
                    assert len(receipt)==1 and receipt[0][1:]==(2,6000,500)
                    bid=receipt[0][0]
                    assert val("SELECT count(DISTINCT seller_organisation_id) FROM marketplace.city_commercial_pickup_batch_orders WHERE batch_id=%s",(bid,))==2
                    assert val("SELECT count(DISTINCT merchant_scope_id) FROM marketplace.city_commercial_pickup_batch_orders WHERE batch_id=%s",(bid,))==2
                    for l in (lot,child):assert val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(l,))==0
                    for sl in (slot,slot2):assert val("SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s",(sl,))==0
                    rid=val("SELECT request_id FROM marketplace.city_commercial_pickup_batches WHERE id=%s",(bid,))
                    actor(other);assert val("SELECT marketplace.read_my_city_commercial_pickup_batch(%s)",(rid,)) is None;trusted()
                    print("PASS actual local browser SQL two-seller bag, exact fee and stock/slot, foreign receipt denial, no payment",project)
                assert db.execute(browser_counts).fetchone()==baseline
                for l in (lot,child):assert val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(l,))==1
                for sl in (slot,slot2):assert val("SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s",(sl,))==1
        batch="SELECT marketplace.submit_my_city_commercial_pickup_batch(%s,%s,true)"
        read_batch="SELECT marketplace.read_my_city_commercial_pickup_batch(%s)"
        actor(buyer)
        q1=val("SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)",(scope,slot))
        q2=val("SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)",(scope_f,slot2))
        assert q1['total_minor']==3000 and q2['total_minor']==3000 and q1['pickup_fee_minor']==500 and q2['pickup_fee_minor']==0
        req=uuid4()
        def ent(sc,sl,q):return {"request_id":str(uuid4()),"offer_scope_id":str(sc),"pickup_slot_id":str(sl),"quantity":1,"reviewed_quote":q,"proof_sha256":digest(str(uuid4()))}
        pickup_secret=secrets.token_hex(32)
        entries=[dict(ent(scope,slot,q1),proof_sha256=sha256(pickup_secret.encode()).hexdigest()),
                 ent(scope_f,slot2,q2)]
        # Reuse one existing slot capacity=1 for two separately valid reviewed
        # entries: aggregate batch must deny before creating either order.
        qsame=val("SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)",(scope_f,slot))
        bad_capacity=[entries[0],ent(scope_f,slot,qsame)]
        deny(batch,(req,Jsonb(bad_capacity)),"55000")
        tamper=[entries[0],dict(entries[1],reviewed_quote=dict(q2,total_minor=1))]
        deny(batch,(req,Jsonb(tamper)),"55000")
        deny(batch,(req,Jsonb([entries[0],entries[0]])),"22023")
        deny(batch,(req,Jsonb([entries[0],dict(entries[1],proof_sha256=entries[0]["proof_sha256"])])),"22023")
        trusted()
        counts="SELECT (SELECT count(*) FROM marketplace.city_commercial_pickup_batches),(SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.stock_reservations),(SELECT count(*) FROM marketplace.payments)"
        before=db.execute(counts).fetchone()
        assert val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(lot,))==1 and val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(child,))==1
        # Inject an isolated test-only canonical second-order failure AFTER
        # otherwise valid prevalidation (trigger on F order insert). First item
        # might be either physical-order sort; both must remain absent.
        with db.transaction(force_rollback=True):
            db.execute("""CREATE FUNCTION marketplace.qa_force_batch_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
            IF NEW.seller_organisation_id::text=current_setting('qa.fail_batch_seller',true) THEN RAISE EXCEPTION 'QA batch late fail' USING ERRCODE='55000'; END IF;RETURN NEW;END $$""")
            db.execute("CREATE TRIGGER qa_force_batch_failure BEFORE INSERT ON marketplace.orders FOR EACH ROW EXECUTE FUNCTION marketplace.qa_force_batch_failure()")
            db.execute("SELECT set_config('qa.fail_batch_seller',%s,true)",(str(max(seller,franchise)),))
            actor(buyer);deny(batch,(req,Jsonb(entries)),"55000");trusted()
            assert db.execute(counts).fetchone()==before
            assert val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(lot,))==1 and val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(child,))==1
        # Same legal seller, distinct SKU: actual separate custody and approved
        # offer, same merchant account, separate canonical payment obligations.
        with db.transaction(force_rollback=True):
            sku2=val("""INSERT INTO marketplace.product_skus(catalogue_family_id,sku_code,product_name,category_code,category_group,net_quantity,quantity_unit,product_status)
            VALUES(%s,%s,'QA second seller pack','ART','handicraft',1,'piece','ACTIVE') RETURNING id""",(family,'QA-SAME-SELLER-'+str(uuid4())))
            origin2=val("""INSERT INTO marketplace.origin_claims(organisation_id,producer_site_id,product_sku_id,activity_claim,village,district,state,claim_status,verified_by,verified_at,valid_until)
            VALUES(%s,%s,%s,'MADE',(SELECT village FROM marketplace.producer_sites WHERE id=%s),'Ujjain','Madhya Pradesh','VERIFIED',%s,clock_timestamp(),CURRENT_DATE+1) RETURNING id""",(seller,source,sku2,source,verifier))
            db.execute("INSERT INTO marketplace.origin_evidence(origin_claim_id,evidence_type,private_object_key,evidence_status) VALUES(%s,'QA_TEST',%s,'ACCEPTED')",(origin2,'private/qa/'+str(uuid4())))
            db.execute("INSERT INTO marketplace.product_specifications(product_sku_id,ingredients_or_materials,reviewed_status,reviewed_by) VALUES(%s,'QA cotton','APPROVED',%s)",(sku2,verifier))
            db.execute("INSERT INTO marketplace.product_compliance_records(product_sku_id,organisation_id,compliance_type,licence_or_certificate_hash,review_status,reviewed_by) VALUES(%s,%s,'QA_ART_REVIEW',%s,'ACCEPTED',%s)",(sku2,seller,digest('second label'),verifier))
            db.execute("""INSERT INTO marketplace.product_media(product_sku_id,organisation_id,object_key,rights_basis,rights_status,product_match_status,visual_status,media_status,reviewed_by)
            VALUES(%s,%s,%s,'QA synthetic rights','CLEARED','VERIFIED','APPROVED','APPROVED_FOR_LISTING',%s)""",(sku2,seller,'private/qa/'+str(uuid4()),verifier))
            listing2=val("""INSERT INTO marketplace.seller_listings(organisation_id,product_sku_id,origin_claim_id,currency,unit_price,listing_status,approved_by,approved_at,published_at)
            VALUES(%s,%s,%s,'INR',25,'PUBLISHED',%s,clock_timestamp(),clock_timestamp()) RETURNING id""",(seller,sku2,origin2,verifier))
            db.execute("INSERT INTO marketplace.fulfilment_handling_policies(product_sku_id,handling_class,requires_lot_expiry,verification_status) VALUES(%s,'AMBIENT',false,'VERIFIED')",(sku2,))
            source2=val("""INSERT INTO marketplace.inventory_lots(organisation_id,product_sku_id,inventory_location_id,lot_code,quantity_received,quantity_available,lot_status)
            VALUES(%s,%s,%s,%s,1,1,'AVAILABLE') RETURNING id""",(seller,sku2,ss,'QA-SAME-SELLER-'+str(uuid4())))
            db.execute("INSERT INTO marketplace.inventory_movements(inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id,actor_user_id) VALUES(%s,'RECEIVE',1,'QA_REVIEWED_INBOUND',%s,%s)",(source2,uuid4(),verifier))
            route2=val("INSERT INTO marketplace.inventory_transfer_routes(stock_owner_id,product_sku_id,source_location_id,destination_location_id,authorisation_status) VALUES(%s,%s,%s,%s,'VERIFIED') RETURNING id",(seller,sku2,ss,fs))
            for mem,direction in ((f['seller_member'],'DISPATCH'),(receiver_member,'RECEIVE')):
                db.execute("INSERT INTO marketplace.city_inventory_custody_authorizations(route_id,organisation_member_id,direction,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')",(route2,mem,direction,digest(direction)))
            t2=uuid4();actor(f['seller_user']);val("SELECT marketplace.dispatch_city_inventory_custody(%s,%s,%s,1,%s,true)",(t2,route2,source2,digest('second SKU dispatch')))
            actor(receiver);val("SELECT marketplace.receive_city_inventory_custody(%s,1,true,%s,true)",(t2,digest('second SKU receipt')));trusted()
            l2=val("SELECT destination_lot_id FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s",(t2,))
            ap2=val("INSERT INTO marketplace.partner_pickup_site_approvals(seller_organisation_id,product_sku_id,pickup_location_id,pickup_partner_id,approval_status) VALUES(%s,%s,%s,%s,'VERIFIED') RETURNING id",(seller,sku2,fs,partner))
            su2=val("INSERT INTO marketplace.city_commercial_origin_supply_links(seller_organisation_id,producer_organisation_id,producer_site_id,product_sku_id,origin_claim_id,agreement_sha256,evidence_sha256,verified_by,approved_by,verified_at,approved_at,expires_at) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",(seller,producer,source,sku2,origin2,digest('second supply'),digest('second evidence'),verifier,ops))
            sc2=val("""INSERT INTO marketplace.city_commercial_offer_scopes(listing_id,origin_supply_link_id,pickup_approval_id,route_id,merchant_scope_id,counter_member_id,mode,revision,category_class,pincode,terms_sha256,approval_evidence_sha256,required_compliance_types,required_accepted_types,unit_price_minor,tax_per_unit_minor,pickup_fee_minor,max_quantity,verified_by,approved_by,verified_at,approved_at,valid_until,sales_enabled,fulfilment_enabled)
            VALUES(%s,%s,%s,%s,%s,%s,'test',1,'MP_ART_HANDLOOM','456001',%s,%s,ARRAY['QA_ART_REVIEW'],ARRAY['QA_ART_REVIEW'],2500,0,500,1,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '1 day',true,true) RETURNING id""",(listing2,su2,ap2,route,scope_merchant,f['counter_member'],digest('second terms'),digest('second approval'),verifier,ops))
            db.execute("INSERT INTO marketplace.city_commercial_lot_evidence(lot_id,origin_supply_link_id,transfer_id,inspection_evidence_sha256,verified_by,approved_by,verified_at,approved_at) VALUES(%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp())",(l2,su2,t2,digest('second inspection'),verifier,ops))
            actor(buyer);qsecond=val("SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)",(sc2,slot2))
            same_result=val(batch,(uuid4(),Jsonb([entries[0],ent(sc2,slot2,qsecond)])));trusted()
            assert same_result['order_count']==2 and same_result['total_minor']==6000 and same_result['total_pickup_fee_minor']==1000
            assert val("SELECT count(DISTINCT merchant_scope_id) FROM marketplace.city_commercial_pickup_batch_orders WHERE batch_id=%s",(same_result['batch_id'],))==1
            assert val("SELECT count(DISTINCT seller_organisation_id) FROM marketplace.city_commercial_pickup_batch_orders WHERE batch_id=%s",(same_result['batch_id'],))==1
            assert all(x['separate_payment_obligation'] for x in same_result['orders'])
            assert val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(l2,))==0
            assert val("SELECT count(*) FROM marketplace.payments")==before[3]
        assert db.execute(counts).fetchone()==before
        if payout_schedule_only:
            from gramsetu_city_commercial_settlement_test import settlement_contract_fixture
            settlement=settlement_contract_fixture(db,scope,finance,ops)
        policy_sql="""INSERT INTO marketplace.city_commercial_return_policies
          (offer_scope_id,terms_sha256,general_days,wrong_damaged_days,return_collection_fee_minor,
           pickup_fee_refund_rule,approval_evidence_sha256,verified_by,approved_by,verified_at,approved_at,valid_until)
          VALUES(%s,%s,3,7,%s,'NONE',%s,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '1 day')
          RETURNING id"""
        policy_args=(scope,digest('terms'),digest('return policy'),verifier,ops)
        deny(policy_sql,(policy_args[0],policy_args[1],100,*policy_args[2:]),"23514")
        return_policy=val(policy_sql,(policy_args[0],policy_args[1],0,*policy_args[2:]))
        actor(buyer);result=val(batch,(req,Jsonb(entries)));assert result==val(batch,(req,Jsonb(list(reversed(entries)))))
        assert result["order_count"]==2 and result["total_minor"]==6000 and result["total_pickup_fee_minor"]==500
        assert result["payment_model"]=="SEPARATE_CANONICAL_ORDER_PAYMENTS"
        assert all(x["separate_payment_obligation"] and "merchant_scope_id" not in x for x in result["orders"])
        assert val(read_batch,(req,))==result
        deny(batch,(req,Jsonb([entries[0]])),"22023")
        deny(batch,(uuid4(),Jsonb(entries)),"22023")
        actor(other);assert val(read_batch,(req,)) is None
        # Different buyer cannot get prior receipt or reuse held final units.
        deny(batch,(req,Jsonb(entries)),"55000")
        trusted()
        assert db.execute(counts).fetchone()==tuple(a+b for a,b in zip(before,(1,2,2,0)))
        assert val("SELECT count(DISTINCT merchant_scope_id) FROM marketplace.city_commercial_pickup_batch_orders WHERE batch_id=%s",(result["batch_id"],))==2
        assert val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(lot,))==0 and val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(child,))==0
        assert val("SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s",(slot,))==0 and val("SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s",(slot2,))==0
        assert val("SELECT count(*) FROM marketplace.city_commercial_pickup_batch_orders WHERE batch_id=%s",(result["batch_id"],))==2
        print("PASS canonical atomic batch two legal sellers and merchants, explicit fees, capacity aggregate, late second order rollback, exact replay, foreign denial; no payment")

        # Decision #97: fulfilment progresses per canonical order.
        orders={row["offer_scope_id"]:row["order_id"] for row in result["orders"]}
        ready,waiting=orders[str(scope)],orders[str(scope_f)]
        waiting_state_sql="""SELECT to_jsonb(o),to_jsonb(h),to_jsonb(l),to_jsonb(s)
          FROM marketplace.orders o
          JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=o.id
          JOIN marketplace.stock_reservations h ON h.id=c.stock_reservation_id
          JOIN marketplace.inventory_lots l ON l.id=h.inventory_lot_id
          JOIN marketplace.assisted_pickup_slots s ON s.id=c.pickup_slot_id
          WHERE o.id=%s"""
        waiting_state=db.execute(waiting_state_sql,(waiting,)).fetchone()
        assert waiting_state[0]["order_status"]=="ORDER_CREATED"
        assert waiting_state[1]["released_at"] is None
        accept="SELECT marketplace.accept_city_commercial_pickup_order(%s,%s,true)"
        actor(f["seller_user"])
        deny(accept,(waiting,uuid4()),"42501")
        assert str(val(accept,(ready,uuid4())))==ready
        trusted()
        eligible="SELECT marketplace.city_commercial_order_payment_eligible(%s)"
        assert val(eligible,(ready,)) is True
        assert val(eligible,(waiting,)) is False
        claim="SELECT marketplace.commercial_gateway_claim_intent(%s,%s,%s,%s)"
        account_f=val("SELECT provider_account_id FROM marketplace.commercial_merchant_accounts WHERE id=%s",(merchant_f,))
        deny(claim,(buyer,waiting,account_f,"test"),"55000")
        orders_read="SELECT marketplace.list_my_city_commercial_orders(20)"
        verify_dashboard=os.environ.get("GRAMSETU_TEST_BATCH_DASHBOARD")=="1"
        if verify_dashboard:
            actor(buyer)
            before_delivery=val(orders_read)
            trusted()
        from gramsetu_city_commercial_settlement_test import settle_fixture_paid_delivery
        payment_ref=settle_fixture_paid_delivery(db,dict(order=ready,buyer=buyer,seller=f["seller_user"],counter=f["counter_user"],
            member=f["seller_member"],counter_member=f["counter_member"],approval=site_approval,
            account=account,secret=pickup_secret))
        assert db.execute(waiting_state_sql,(waiting,)).fetchone()==waiting_state
        assert db.execute("""SELECT p.order_id,p.payment_status,j.amount_minor
            FROM marketplace.payments p JOIN marketplace.commercial_capture_journal j ON j.payment_id=p.id
            WHERE p.order_id IN(%s,%s)""",(ready,waiting)).fetchall()==[(UUID(ready),"CAPTURED",3000)]
        assert val("SELECT count(*) FROM marketplace.payments WHERE order_id=%s",(waiting,))==0
        handovers=db.execute("""SELECT c.order_id
            FROM marketplace.assisted_pickup_handovers h
            JOIN marketplace.city_commercial_checkout_orders c ON c.stock_reservation_id=h.stock_reservation_id
            WHERE c.order_id IN (%s,%s)""",(ready,waiting)).fetchall()
        assert handovers==[(UUID(ready),)]
        actor(buyer)
        after_delivery=val(orders_read)
        dashboard={row["order_id"]:row["order_status"] for row in after_delivery}
        assert dashboard[ready]=="DELIVERED" and dashboard[waiting]=="ORDER_CREATED"
        trusted()
        print("PASS #97 approved order delivered with one simulated capture while pending seller order and its hold, lot, slot and payment remain independent")

        if verify_dashboard:
            browser_test=Path(__file__).resolve().parents[1]/"gramsetu/marketplace/e2e/city-commercial-sibling-orders-restore.cjs"
            subprocess.run(["node",str(browser_test)],check=True,timeout=60,text=True,
                input=json.dumps(dict(buyer=str(buyer),ready=ready,waiting=waiting,
                    before=before_delivery,after=after_delivery)))

        if payout_schedule_only:
            from gramsetu_city_commercial_settlement_test import exercise_city_commercial_settlement_packet
            exercise_city_commercial_settlement_packet(db,ready,payment_ref,buyer,settlement,schedule_only=True)
            return

        if return_cost_only:
            from gramsetu_city_test_pickup_return_cost import exercise_city_test_pickup_return_cost
            exercise_city_test_pickup_return_cost(db,ready,site_approval,f)
            return

        queue_sql="SELECT marketplace.list_my_city_commercial_return_work('BUYER',20)"
        actor(buyer)
        queue_before=val(queue_sql)
        assert len(queue_before["rows"])==1
        assert queue_before["rows"][0]["order_id"]==ready and queue_before["rows"][0]["can_request_general"] is True
        trusted()
        from gramsetu_city_commercial_return_test import exercise_city_commercial_return
        verify_return_ui=os.environ.get("GRAMSETU_TEST_CENTRE_RETURN_BROWSER")=="1"
        return_fixture=dict(order=ready,buyer=buyer,seller=f["seller_user"],
            counter=f["counter_user"],outsider=other,approval=site_approval,policy=return_policy,scope=scope,
            seller_member=f["seller_member"],counter_member=f["counter_member"])
        if verify_return_ui:
            return_fixture["approved_queue"]={}
        if os.environ.get("GRAMSETU_TEST_REFUND_RECEIPT_GATE")=="1":
            from gramsetu_city_test_refund_receipt_gate import exercise_city_test_refund_receipt_gate
            exercise_city_test_refund_receipt_gate(db,return_fixture,merchant,finance,ops)
            return
        exercise_city_commercial_return(db,return_fixture)
        assert val("SELECT return_collection_fee_minor FROM marketplace.city_commercial_return_policies WHERE id=%s",
                   (return_policy,))==0
        if verify_return_ui:
            browser_test=Path(__file__).resolve().parents[1]/"gramsetu/marketplace/e2e/city-commercial-centre-no-fee-restore.cjs"
            subprocess.run(["node",str(browser_test)],check=True,timeout=60,text=True,
                input=json.dumps(dict(eligible=queue_before,approved=return_fixture["approved_queue"])))
        print("PASS #98 eligible centre return rejects nonzero fee policy; original payment and refund counts unchanged")
