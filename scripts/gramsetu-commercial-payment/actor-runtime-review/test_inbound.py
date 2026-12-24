"""Actual 0161 review/publication using canonical draft and 0146 actors, rollback only."""
from uuid import uuid4
from hashlib import sha256
from review_local_errors import DBError,Jsonb
from gramsetu_city_commercial_fixture import city_commercial_fixture


def exercise_inbound(db):
    def v(sql,args=()):return db.execute(sql,args).fetchone()[0]
    def actor(u):
        db.execute("RESET ROLE")
        db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(u),))
        db.execute("SET LOCAL ROLE authenticated")
    def admin():db.execute("RESET ROLE")
    def deny(sql,args,code):
        with db.transaction(force_rollback=True):
            try:db.execute(sql,args)
            except DBError as e:assert e.sqlstate==code,repr(e)
            else:raise AssertionError("expected denial "+sql)
    d=lambda x:sha256(("synthetic catalogue QA "+x).encode()).hexdigest()
    submit="SELECT marketplace.submit_city_commercial_catalogue_draft(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,true)"
    consent="SELECT marketplace.confirm_city_commercial_catalogue_producer(%s,%s,%s,true)"
    review="SELECT marketplace.review_city_commercial_catalogue(%s,%s,%s,true)"
    publish="SELECT marketplace.publish_city_commercial_catalogue(%s,%s,true)"
    queue="SELECT marketplace.list_my_city_commercial_catalogue_work(30)"
    counts="SELECT (SELECT count(*) FROM marketplace.inventory_lots),(SELECT count(*) FROM marketplace.city_commercial_offer_scopes),(SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.payments)"
    before=db.execute(counts).fetchone()
    with city_commercial_fixture(db) as f:
        seller,producer,loc,site,verifier,ops=(f[k] for k in ('seller_org','producer_org','seller_site','producer_site','verifier','ops'))
        family=v("INSERT INTO marketplace.catalogue_families(family_name,category_code,category_group,record_class) VALUES('QA commercial art','ART','handicraft','OWNER_SUPPLIED_PROFILE') RETURNING id")
        draft=uuid4()
        actor(f['seller_user']);assert v("SELECT marketplace.read_city_commercial_catalogue_policy('ART')") is None;admin()
        terms=d('terms')
        policy=v("""INSERT INTO marketplace.city_commercial_catalogue_policies(mode,category_code,approval_sha256,supply_terms_sha256,required_compliance_types,effective_at,expires_at)
          VALUES('test','ART',%s,%s,ARRAY['QA_ART'],clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id""",(d('approval'),terms))
        args=(draft,policy,loc,family,site,'QA woven item','blue',1,'piece','QA cotton','MADE',2500)
        actor(f['seller_user']);deny(submit,args,'55000');admin()
        db.execute("UPDATE marketplace.city_commercial_catalogue_policies SET enabled=true WHERE id=%s",(policy,))
        db.execute("INSERT INTO marketplace.listing_draft_site_access(location_id,user_id,capability) VALUES(%s,%s,'AUTHOR'),(%s,%s,'REVIEWER')",(loc,f['seller_user'],loc,verifier))
        actor(f['franchise_user']);deny(submit,args,'42501')
        actor(f['seller_user']);assert v(submit,args)==draft and v(submit,args)==draft
        bad=list(args);bad[-1]=1;deny(submit,bad,'22023')
        assert v(queue)[0]['sale_ready'] is False
        actor(f['other_user']);assert v(queue)==[];deny(consent,(draft,terms,uuid4()),'42501')
        actor(f['producer_user']);assert v(queue)[0]['producer_name']=='QA synthetic PRODUCER'
        deny(consent,(draft,d('wrong'),uuid4()),'42501')
        rq=uuid4();assert v(consent,(draft,terms,rq))==draft and v(consent,(draft,terms,rq))==draft
        deny(consent,(draft,terms,uuid4()),'22023');admin()
        m=v("""INSERT INTO marketplace.city_commercial_catalogue_evidence_manifests(draft_id,private_evidence_reference,manifest_sha256,origin_private_object_key,origin_sha256,media_object_key,media_sha256,media_rights_basis,rights_evidence_sha256,compliance_evidence,expires_at)
          VALUES(%s,%s,%s,%s,%s,%s,%s,'QA synthetic rights',%s,%s,clock_timestamp()+interval '1 day') RETURNING id""",
          (draft,uuid4(),d('manifest'),'private/qa/origin',d('origin'),'public/qa/media',d('media'),d('rights'),Jsonb({'QA_ART':d('compliance')})))
        actor(f['seller_user']);assert v(queue)[0]['manifest_id'] is None
        deny(review,(draft,m,uuid4()),'42501')
        actor(verifier);assert v(queue)[0]['manifest_id']==str(m)
        req=uuid4();assert v(review,(draft,m,req))==draft and v(review,(draft,m,req))==draft
        deny(review,(draft,m,uuid4()),'22023')
        deny(publish,(draft,uuid4()),'42501')
        actor(ops)
        with db.transaction(force_rollback=True):
            admin();db.execute("UPDATE marketplace.listing_drafts SET latest_revision=2 WHERE id=%s",(draft,));actor(ops);deny(publish,(draft,uuid4()),'55000');admin()
        actor(ops);req=uuid4();result=v(publish,(draft,req));assert v(publish,(draft,req))==result;deny(publish,(draft,uuid4()),'22023');admin()
        assert result['sale_ready'] is False
        sku,listing,link=(result[k] for k in ('sku_id','listing_id','source_link_id'))
        assert v("SELECT product_status FROM marketplace.product_skus WHERE id=%s",(sku,))=='ACTIVE'
        assert v("SELECT listing_status FROM marketplace.seller_listings WHERE id=%s",(listing,))=='PUBLISHED'
        assert v("SELECT producer_site_id FROM marketplace.city_commercial_origin_supply_links WHERE id=%s",(link,))==site
        assert v("SELECT count(*) FROM marketplace.product_media WHERE product_sku_id=%s AND rights_status='CLEARED' AND product_match_status='VERIFIED'",(sku,))==1
        assert db.execute(counts).fetchone()==before

        db.execute("INSERT INTO marketplace.fulfilment_handling_policies(product_sku_id,handling_class,requires_lot_expiry,verification_status) VALUES(%s,'AMBIENT',false,'VERIFIED')",(sku,))
        seller_actor=f['seller_user']; recv="SELECT marketplace.receive_city_commercial_source_inventory(%s,%s,%s,%s,%s,true)"
        inspect="SELECT marketplace.inspect_city_commercial_source_inventory(%s,%s,%s,%s,true)"
        packet="INSERT INTO marketplace.city_commercial_inbound_packets(id,receipt_id,listing_id,location_id,shipment_ref,actor_id,approved_by,mode,operation,counted,accepted,evidence_sha256,evidence_reference,valid_until) VALUES(%s,%s,%s,%s,%s,%s,%s,'test',%s,%s,%s,%s,%s,clock_timestamp()+interval '1 hour')"
        receipt,shipment,inspection=uuid4(),uuid4(),uuid4()
        a=(listing,loc,receipt,shipment,4)
        actor(seller_actor);deny(recv,a,'42501');admin()
        db.execute(packet,(receipt,receipt,listing,loc,shipment,seller_actor,ops,'RECEIVE',4,None,d('receive'),uuid4()))
        actor(f['other_user']);deny(recv,a,'42501')
        actor(seller_actor);deny(recv,(listing,loc,receipt,shipment,3),'42501')
        r=v(recv,a);assert r['replayed'] is False; assert v(recv,a)['replayed'] is True
        lot=r['quarantine_lot_id'];admin()
        assert db.execute("SELECT quantity_received,quantity_available,lot_status FROM marketplace.inventory_lots WHERE id=%s",(lot,)).fetchone()==(4,0,'QUARANTINE')
        actor(seller_actor);deny(inspect,(receipt,inspection,4,3),'42501')
        actor(verifier);deny(inspect,(receipt,inspection,4,3),'42501');admin()
        db.execute(packet,(inspection,receipt,listing,loc,shipment,verifier,ops,'INSPECT',4,3,d('inspect'),uuid4()))
        with db.transaction(force_rollback=True):
            db.execute("INSERT INTO marketplace.city_commercial_inbound_packet_revocations(packet_id) VALUES(%s)",(receipt,))
            actor(verifier);deny(inspect,(receipt,inspection,4,3),'42501');admin()
            assert db.execute("SELECT quantity_received,quantity_available,lot_status FROM marketplace.inventory_lots WHERE id=%s",(lot,)).fetchone()==(4,0,'QUARANTINE')
            assert v("SELECT count(*) FROM marketplace.city_commercial_inbound_inspections WHERE receipt_id=%s",(receipt,))==0
        actor(verifier);deny(inspect,(receipt,inspection,4,2),'42501')
        i=v(inspect,(receipt,inspection,4,3));assert i['accepted_quantity']==3 and i['quarantine_quantity']==1 and i['disposition']=='PARTIAL_ACCEPTED'
        assert v(inspect,(receipt,inspection,4,3))['replayed'] is True;admin()
        accepted=i['accepted_lot_id']
        assert db.execute("SELECT quantity_received,quantity_available,lot_status FROM marketplace.inventory_lots WHERE id=%s",(accepted,)).fetchone()==(3,3,'AVAILABLE')
        assert db.execute("SELECT quantity_received,quantity_available,lot_status FROM marketplace.inventory_lots WHERE id=%s",(lot,)).fetchone()==(1,0,'QUARANTINE')
        assert v("SELECT sum(quantity_delta) FROM marketplace.inventory_movements WHERE inventory_lot_id IN(%s,%s)",(lot,accepted))==4
        assert v("SELECT marketplace.city_commercial_source_lineage_current(%s,%s,%s)",(accepted,seller,sku)) is True
        assert v("SELECT marketplace.city_commercial_source_lineage_current(%s,%s,%s)",(lot,seller,sku)) is False
        # Actual downstream transfer and exact scoped readback. No real provider,
        # no LIVE scope. Existing fixture mock merchant is TEST metadata only.
        source_lot=accepted; ss=loc; fs=f['franchise_site']; franchise=f['franchise_org']; partner=f['franchise_partner']; supply=link
        receiver=uuid4();db.execute('INSERT INTO neon_auth."user"(id) VALUES(%s)',(receiver,));receiver_member=v("INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status) VALUES(%s,%s,'INVENTORY_OPERATOR','ACTIVE') RETURNING id",(franchise,receiver))
        route_transfer=v("INSERT INTO marketplace.inventory_transfer_routes(stock_owner_id,product_sku_id,source_location_id,destination_location_id,authorisation_status) VALUES(%s,%s,%s,%s,'VERIFIED') RETURNING id",(seller,sku,ss,fs))
        for member,direction in ((f['seller_member'],'DISPATCH'),(receiver_member,'RECEIVE')):
            db.execute("INSERT INTO marketplace.city_inventory_custody_authorizations(route_id,organisation_member_id,direction,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')",(route_transfer,member,direction,d(direction)))
        transfer=uuid4();actor(f['seller_user']);v("SELECT marketplace.dispatch_city_inventory_custody(%s,%s,%s,1,%s,true)",(transfer,route_transfer,source_lot,d('dispatch')))
        actor(receiver);r=v("SELECT marketplace.receive_city_inventory_custody(%s,1,true,%s,true)",(transfer,d('receipt')));admin()
        lot=v("SELECT destination_lot_id FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s AND received_intact AND disposition='AVAILABLE'",(transfer,))
        assert v('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',(lot,))==1
        assert v('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',(source_lot,))==2
        site_approval=v("INSERT INTO marketplace.partner_pickup_site_approvals(seller_organisation_id,product_sku_id,pickup_location_id,pickup_partner_id,approval_status) VALUES(%s,%s,%s,%s,'VERIFIED') RETURNING id",(seller,sku,fs,partner))
        area=v("INSERT INTO marketplace.service_areas(organisation_id,partner_profile_id,state,district,pincode,service_status,daily_capacity) VALUES(%s,%s,'Madhya Pradesh','Ujjain','456001','ACTIVE',10) RETURNING id",(franchise,partner))
        route=v("INSERT INTO marketplace.fulfilment_routes(inventory_location_id,service_area_id,route_status,distance_m,eta_minutes,is_local_route,packaging_verified) VALUES(%s,%s,'VERIFIED',100,5,true,true) RETURNING id",(fs,area))
        slot=v("INSERT INTO marketplace.assisted_pickup_slots(pickup_location_id,opens_at,closes_at,capacity,remaining_capacity) VALUES(%s,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '20 minutes',1,1) RETURNING id",(fs,))
        account='acc_QA'+uuid4().hex[:12]
        merchant=v("INSERT INTO marketplace.commercial_merchant_accounts(provider,mode,provider_account_id,agreement_sha256,verified_by,approved_by,verified_at,approved_at,sales_enabled,verification_enabled) VALUES('RAZORPAY','test',%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),true,true) RETURNING id",(account,d('merchant'),verifier,ops))
        scope_merchant=v("INSERT INTO marketplace.commercial_merchant_seller_scopes(merchant_account_id,seller_organisation_id,agreement_sha256,verified_by,approved_by,verified_at,approved_at,active) VALUES(%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),true) RETURNING id",(merchant,seller,d('merchant seller'),verifier,ops))
        scope=v("""INSERT INTO marketplace.city_commercial_offer_scopes(listing_id,origin_supply_link_id,pickup_approval_id,route_id,merchant_scope_id,counter_member_id,mode,revision,category_class,pincode,terms_sha256,approval_evidence_sha256,required_compliance_types,required_accepted_types,unit_price_minor,tax_per_unit_minor,pickup_fee_minor,max_quantity,verified_by,approved_by,verified_at,approved_at,valid_until,sales_enabled,fulfilment_enabled)
        VALUES(%s,%s,%s,%s,%s,%s,'test',1,'MP_ART_HANDLOOM','456001',%s,%s,ARRAY['QA_ART_REVIEW'],ARRAY['QA_ART_REVIEW'],2500,0,500,1,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '1 day',false,false) RETURNING id""",(listing,supply,site_approval,route,scope_merchant,f['counter_member'],d('terms'),d('scope review'),verifier,ops))
        assert v("SELECT marketplace.city_commercial_scope_lot_source_current(%s,%s)",(scope,lot)) is True
        assert v("SELECT marketplace.city_commercial_scope_source_current(%s)",(scope,)) is True
        manual=v("INSERT INTO marketplace.inventory_lots(organisation_id,product_sku_id,inventory_location_id,lot_code,quantity_received,quantity_available,lot_status) VALUES(%s,%s,%s,%s,1,1,'AVAILABLE') RETURNING id",(seller,sku,fs,'QA manual not admitted '+str(uuid4())))
        assert v("SELECT marketplace.city_commercial_scope_lot_source_current(%s,%s)",(scope,manual)) is False
        assert v("SELECT marketplace.city_commercial_scope_lot_source_current(%s,%s)",(scope,accepted)) is False
        # Simulate exact canonical LIVE insertion trigger against a temporary
        # test table only; no LIVE order or commercial scope row constructed.
        db.execute("CREATE TEMP TABLE qa_inbound_new_checkout(mode text,stock_reservation_id uuid,order_id uuid,listing_id uuid,quantity integer,offer_scope_id uuid)")
        db.execute("CREATE TRIGGER qa_new_checkout BEFORE INSERT ON qa_inbound_new_checkout FOR EACH ROW EXECUTE FUNCTION marketplace.guard_city_commercial_new_checkout_source()")
        deny("INSERT INTO qa_inbound_new_checkout VALUES('live',%s,%s,%s,1,%s)",(uuid4(),uuid4(),listing,scope),'42501')
        db.execute("INSERT INTO qa_inbound_new_checkout VALUES('test',%s,%s,%s,1,%s)",(uuid4(),uuid4(),listing,scope))
        assert v("SELECT count(*) FROM qa_inbound_new_checkout")==1
        db.execute("INSERT INTO marketplace.city_commercial_inbound_packet_revocations(packet_id) VALUES(%s)",(inspection,))
        assert v("SELECT marketplace.city_commercial_source_lineage_current(%s,%s,%s)",(accepted,seller,sku)) is False
        assert v("SELECT marketplace.city_commercial_scope_source_current(%s)",(scope,)) is False
        actor(verifier);deny(inspect,(receipt,inspection,4,3),'42501');admin()
        assert db.execute(counts).fetchone()[2:]==before[2:]
    assert db.execute(counts).fetchone()==before
    print('PASS 0208 reviewed publication->receipt quarantine->independent partial release, balanced movement, exact replay, authorization/mismatch/revocation denial, lineage predicate, no orders/payments, rollback')

