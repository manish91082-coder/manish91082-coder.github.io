"""Actual disposable seller admission, draft, evidence, inbound, custody, and City P0 order.

Only the already-authorized synthetic city partner, route, slot and price fee configuration
are fixture rows; SKU, listing, source stock, destination stock, order, and ledger use
the existing checked procedures. All writes roll back; no actual payments.
"""
from decimal import Decimal
from hashlib import sha256
from uuid import uuid4

import psycopg
from psycopg.types.json import Jsonb


def exercise_city_p0_canonical_order(db, payment_statement_test=None):
    seller,reviewer,ops,receiver,counter,buyer,other=(uuid4() for _ in range(7))
    digest=lambda label:sha256(("SYNTHETIC CITY ORDER QA:"+label).encode()).hexdigest()
    counts="""SELECT (SELECT count(*) FROM marketplace.inventory_lots),
      (SELECT count(*) FROM marketplace.inventory_movements),(SELECT count(*) FROM marketplace.orders),
      (SELECT count(*) FROM marketplace.payments),(SELECT count(*) FROM marketplace.sandbox_capture_journal)"""
    baseline=db.execute(counts).fetchone()
    def actor(user):
        db.execute("SET LOCAL ROLE authenticated")
        db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(user),))
    def scalar(query,args=()):
        return db.execute(query,args).fetchone()[0]
    def deny(query,args,code,reason=None):
        with db.transaction(force_rollback=True):
            try: db.execute(query,args)
            except psycopg.Error as error:
                assert error.sqlstate==code,repr(error)
                assert reason is None or (error.diag.message_primary or str(error))==reason,repr(error)
            else: raise AssertionError(f"Expected denial: {reason or code}")
    def lot_available(lot):
        return scalar("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(lot,))

    with db.transaction(force_rollback=True):
        db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s),(%s),(%s),(%s),(%s),(%s),(%s)',
                   (seller,reviewer,ops,receiver,counter,buyer,other))
        db.execute("""INSERT INTO marketplace.platform_roles(user_id,platform_role)
          VALUES (%s,'VERIFIER'),(%s,'OPERATIONS_ADMIN'),(%s,'OPERATIONS_ADMIN')""",(reviewer,reviewer,ops))
        family=scalar("""INSERT INTO marketplace.catalogue_families(family_name,category_code,category_group,record_class)
          VALUES ('Synthetic canonical City handloom','ART','handicraft','OWNER_SUPPLIED_PROFILE') RETURNING id""")
        actor(seller)
        intake=scalar("SELECT marketplace.submit_my_franchise_p0_intake('SELLER',%s,true)",(uuid4(),))["intake_id"]
        scalar("SELECT marketplace.accept_my_franchise_p0_seller_agreement(%s,'P0-SELLER-1',true)",(intake,))
        actor(reviewer)
        scalar("SELECT marketplace.start_franchise_p0_intake_review(%s,%s)",(intake,uuid4()))
        scalar("SELECT marketplace.review_city_p0_test_seller(%s,%s,'APPROVE',true)",(intake,uuid4()))
        actor(ops)
        organisation=scalar("SELECT marketplace.admit_city_p0_test_seller(%s,%s,true)",(intake,uuid4()))["organisation_id"]
        location=scalar("SELECT marketplace.approve_city_p0_test_seller_draft_site(%s,%s,true)",(intake,uuid4()))["location_id"]
        draft=uuid4()
        actor(seller)
        scalar("""SELECT (marketplace.save_listing_draft_revision(%s,%s,%s,0,
          'Synthetic variant A, one piece; variant B, two pieces','QA-REFERENCE-CANONICAL',true)).revision""",(draft,location,family))
        actor(reviewer)
        scalar("SELECT (marketplace.review_listing_draft_revision(%s,1,'REVIEWED','Synthetic handloom reviewed')).decision",(draft,))
        actor(ops)
        variant=scalar("SELECT marketplace.materialize_city_p0_test_variant_draft(%s,1,'variant A',1,'piece',%s,true)",(draft,uuid4()))
        listing,sku=variant["listing_id"],variant["sku_id"]
        actor(seller)
        evidence=dict(origin_ref="QA-ORIGIN-CANONICAL",specification_ref="QA-REFERENCE-CANONICAL",
          compliance_ref="QA-COMPLIANCE-CANONICAL",media_ref="QA-MEDIA-CANONICAL",
          rights_ref="QA-RIGHTS-CANONICAL",handling_ref="QA-HANDLING-CANONICAL")
        submission=scalar("SELECT marketplace.submit_city_p0_test_variant_evidence(%s,%s,%s,25,true)",
                          (listing,uuid4(),Jsonb(evidence)))["submission_id"]
        actor(reviewer)
        scalar("SELECT marketplace.review_city_p0_test_variant_evidence(%s,%s,%s,true)",(listing,submission,uuid4()))
        actor(ops)
        scalar("SELECT marketplace.publish_city_p0_test_variant(%s,%s,%s,true)",(listing,submission,uuid4()))
        actor(seller)
        receipt=uuid4()
        receive="SELECT marketplace.receive_city_p0_test_inventory(%s,%s,%s,%s,%s,%s,true)"
        receive_args=(listing,location,receipt,uuid4(),3,digest("inbound"))
        received=scalar(receive,receive_args)
        assert scalar(receive,receive_args)==dict(received,replayed=True)
        actor(reviewer)
        inspect="SELECT marketplace.inspect_city_p0_test_inventory(%s,%s,%s,%s,%s,true)"
        inspect_args=(receipt,uuid4(),3,3,digest("inspect"))
        inspected=scalar(inspect,inspect_args)
        assert inspected["accepted_quantity"]==3 and inspected["quarantine_quantity"]==0
        assert scalar(inspect,inspect_args)==dict(inspected,replayed=True)
        source=inspected["accepted_lot_id"]
        db.execute("RESET ROLE")
        assert lot_available(source)==Decimal(3)
        assert scalar("SELECT marketplace.city_p0_test_variant_evidence_is_current(%s)",(listing,)) is True
        assert scalar("SELECT count(*) FROM marketplace.public_catalogue WHERE product_sku_id=%s",(sku,))==0

        # Existing provider-authorized synthetic counter, route and pickup terms only.
        # The inventory custodian and handover operator are different accounts.
        city_org=scalar("""INSERT INTO marketplace.organisations(organisation_type,public_name,organisation_status,created_by)
          VALUES ('FRANCHISE_OPERATOR','Synthetic city counter','VERIFIED',%s) RETURNING id""",(counter,))
        db.execute("""INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status)
          VALUES (%s,%s,'INVENTORY_OPERATOR','ACTIVE')""",(city_org,receiver))
        counter_member=scalar("""INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status)
          VALUES (%s,%s,'PARTNER_OPERATOR','ACTIVE') RETURNING id""",(city_org,counter))
        city_site=scalar("""INSERT INTO marketplace.inventory_locations(organisation_id,location_name,district,pincode,location_status)
          VALUES (%s,'Synthetic Ujjain city centre','Ujjain','456001','ACTIVE') RETURNING id""",(city_org,))
        city_partner=scalar("""INSERT INTO marketplace.partner_profiles(organisation_id,partner_type,capability_status)
          VALUES (%s,'LOCAL_STORE','ACTIVE') RETURNING id""",(city_org,))
        approval=scalar("""INSERT INTO marketplace.partner_pickup_site_approvals
          (seller_organisation_id,product_sku_id,pickup_location_id,pickup_partner_id,approval_status)
          VALUES (%s,%s,%s,%s,'VERIFIED') RETURNING id""",(organisation,sku,city_site,city_partner))
        db.execute("INSERT INTO marketplace.franchise_sandbox_pickup_counter_assignments(pickup_approval_id,organisation_member_id) VALUES (%s,%s)",
                   (approval,counter_member))
        db.execute("INSERT INTO marketplace.franchise_sandbox_pickup_terms(listing_id,pickup_approval_id,tax_total,pickup_fee,enabled) VALUES (%s,%s,0,5,true)",
                   (listing,approval))
        area=scalar("""INSERT INTO marketplace.service_areas(organisation_id,partner_profile_id,district,pincode,service_status,daily_capacity)
          VALUES (%s,%s,'Ujjain','456001','ACTIVE',5) RETURNING id""",(city_org,city_partner))
        db.execute("""INSERT INTO marketplace.fulfilment_routes(inventory_location_id,service_area_id,route_status,distance_m,eta_minutes,packaging_verified)
          VALUES (%s,%s,'VERIFIED',100,10,true)""",(city_site,area))
        route=scalar("""INSERT INTO marketplace.inventory_transfer_routes(stock_owner_id,product_sku_id,source_location_id,destination_location_id,authorisation_status)
          VALUES (%s,%s,%s,%s,'VERIFIED') RETURNING id""",(organisation,sku,location,city_site))
        slot=scalar("""INSERT INTO marketplace.assisted_pickup_slots(pickup_location_id,opens_at,closes_at,capacity,remaining_capacity)
          VALUES (%s,clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '8 minutes',2,2) RETURNING id""",(city_site,))
        actor(ops)
        approve_handoff="SELECT marketplace.approve_franchise_reviewed_listing(%s,1,%s,%s,%s,true)"
        handoff_args=(draft,listing,sku,approval)
        deny(approve_handoff,handoff_args,"55000","franchise_listing_variant_pickup_stock_required")
        actor(buyer)
        scalar("SELECT marketplace.register_my_franchise_p0_buyer('P0-BUYER-1',true)")
        deny("SELECT marketplace.read_my_franchise_sandbox_pickup_quote(%s,%s,%s,1)",
             (listing,approval,slot),"55000","franchise_sandbox_quote_unavailable")
        db.execute("RESET ROLE")
        assert scalar("SELECT count(*) FROM marketplace.public_catalogue WHERE product_sku_id=%s",(sku,))==0

        # Service-side transfer functions are not client RPCs. Verify those
        # restricted functions use the actual member identity and canonical lot.
        transfer=uuid4()
        dispatch="SELECT to_jsonb(marketplace.dispatch_inventory_transfer(%s,%s,%s,%s,%s,%s))"
        accept="SELECT to_jsonb(marketplace.receive_inventory_transfer(%s,%s,%s,%s,%s))"
        send_args=(transfer,route,source,seller,2,digest("dispatch"))
        actor(seller)
        deny(dispatch,send_args,"42501")
        db.execute("RESET ROLE")
        deny(dispatch,(transfer,route,source,other,2,digest("dispatch")),"42501","inventory_transfer_dispatcher_not_authorised")
        sent=scalar(dispatch,send_args)
        assert scalar(dispatch,send_args)==sent and lot_available(source)==Decimal(1)
        deny(dispatch,(transfer,route,source,seller,1,digest("dispatch")),"22023","conflicting_inventory_transfer_dispatch")
        deny(accept,(transfer,seller,2,True,digest("receive")),"42501","inventory_transfer_receiver_not_authorised")
        deny(accept,(transfer,receiver,1,True,digest("receive")),"55000","inventory_transfer_quantity_mismatch")
        recv_args=(transfer,receiver,2,True,digest("receive"))
        received_city=scalar(accept,recv_args)
        assert scalar(accept,recv_args)==received_city
        assert received_city["disposition"]=="AVAILABLE"
        destination=received_city["destination_lot_id"]
        assert db.execute("SELECT organisation_id,inventory_location_id,quantity_available FROM marketplace.inventory_lots WHERE id=%s",(destination,)).fetchone()==(
          db.execute("SELECT id FROM marketplace.organisations WHERE id=%s",(organisation,)).fetchone()[0],city_site,Decimal(2))
        assert scalar("SELECT count(*) FROM marketplace.public_catalogue WHERE product_sku_id=%s",(sku,))==1
        actor(ops)
        handoff=scalar(approve_handoff,handoff_args)
        assert scalar(approve_handoff,handoff_args)==handoff
        db.execute("RESET ROLE")
        # Independently reviewed second pack from the same draft and exact
        # revision; it gets its own inspected/transported lot and pickup.
        second_variant=scalar("SELECT marketplace.materialize_city_p0_test_variant_draft(%s,1,'variant B',2,'piece',%s,true)",(draft,uuid4()))
        listing_b,sku_b=second_variant["listing_id"],second_variant["sku_id"]
        actor(seller)
        evidence_b=dict(evidence,origin_ref="QA-ORIGIN-CANONICAL-B",compliance_ref="QA-COMPLIANCE-CANONICAL-B",
          media_ref="QA-MEDIA-CANONICAL-B",rights_ref="QA-RIGHTS-CANONICAL-B",handling_ref="QA-HANDLING-CANONICAL-B")
        sid_b=scalar("SELECT marketplace.submit_city_p0_test_variant_evidence(%s,%s,%s,40,true)",
                     (listing_b,uuid4(),Jsonb(evidence_b)))["submission_id"]
        actor(reviewer)
        scalar("SELECT marketplace.review_city_p0_test_variant_evidence(%s,%s,%s,true)",(listing_b,sid_b,uuid4()))
        actor(ops)
        scalar("SELECT marketplace.publish_city_p0_test_variant(%s,%s,%s,true)",(listing_b,sid_b,uuid4()))
        actor(seller)
        inbound_b=uuid4()
        scalar(receive,(listing_b,location,inbound_b,uuid4(),2,digest("inbound B")))
        actor(reviewer)
        source_b=scalar(inspect,(inbound_b,uuid4(),2,2,digest("inspect B")))["accepted_lot_id"]
        db.execute("RESET ROLE")
        approval_b=scalar("""INSERT INTO marketplace.partner_pickup_site_approvals
          (seller_organisation_id,product_sku_id,pickup_location_id,pickup_partner_id,approval_status)
          VALUES (%s,%s,%s,%s,'VERIFIED') RETURNING id""",(organisation,sku_b,city_site,city_partner))
        db.execute("INSERT INTO marketplace.franchise_sandbox_pickup_counter_assignments(pickup_approval_id,organisation_member_id) VALUES (%s,%s)",
                   (approval_b,counter_member))
        db.execute("INSERT INTO marketplace.franchise_sandbox_pickup_terms(listing_id,pickup_approval_id,tax_total,pickup_fee,enabled) VALUES (%s,%s,0,5,true)",
                   (listing_b,approval_b))
        route_b=scalar("""INSERT INTO marketplace.inventory_transfer_routes
          (stock_owner_id,product_sku_id,source_location_id,destination_location_id,authorisation_status)
          VALUES (%s,%s,%s,%s,'VERIFIED') RETURNING id""",(organisation,sku_b,location,city_site))
        actor(ops)
        args_b=(draft,listing_b,sku_b,approval_b)
        deny(approve_handoff,args_b,"55000","franchise_listing_variant_pickup_stock_required")
        deny(approve_handoff,(draft,listing_b,sku,approval_b),"55000","franchise_listing_variant_binding_required")
        deny(approve_handoff,(draft,listing_b,sku_b,approval),"55000","franchise_listing_canonical_match_required")
        db.execute("RESET ROLE")
        transfer_b=uuid4()
        scalar(dispatch,(transfer_b,route_b,source_b,seller,2,digest("dispatch B")))
        destination_b=scalar(accept,(transfer_b,receiver,2,True,digest("receive B")))["destination_lot_id"]
        actor(reviewer)
        deny(approve_handoff,args_b,"42501","franchise_listing_independent_approval_required")
        actor(ops)
        handoff_b=scalar(approve_handoff,args_b)
        assert handoff_b!=handoff and scalar(approve_handoff,args_b)==handoff_b
        assert scalar(approve_handoff,handoff_args)==handoff
        db.execute("RESET ROLE")
        assert lot_available(destination_b)==Decimal(2)
        assert scalar("SELECT count(*) FROM marketplace.franchise_reviewed_listing_handoffs WHERE draft_id=%s AND revision=1",(draft,))==2
        # Both newly admitted variants become discoverable without manually
        # binding or overwriting any of the three legacy sample placeholders.
        db.execute("SET LOCAL ROLE anonymous")
        catalogue=scalar("SELECT marketplace.list_franchise_p0_catalogue()")
        card=next(card for card in catalogue if card["handoff_id"]==str(handoff))
        assert card["division"]=="arts-crafts" and card["unit_price"]==25
        assert len(card["variants"])==1 and card["variants"][0]["handoff_id"]==str(handoff_b)
        assert card["variants"][0]["unit_price"]==40 and card["variants"][0]["net_quantity"]==2
        assert scalar("SELECT marketplace.list_franchise_p0_catalogue()")==catalogue
        db.execute("RESET ROLE")
        assert scalar("SELECT count(*) FROM marketplace.franchise_p0_catalogue WHERE handoff_id IN (%s,%s)",(handoff,handoff_b))==0
        # Legacy sample arrangement remains identical, without duplicating
        # explicitly bound packs in the dynamic path.
        with db.transaction(force_rollback=True):
            db.execute("INSERT INTO marketplace.franchise_p0_catalogue(division,handoff_id,safety_label) VALUES ('arts-crafts',%s,'Synthetic QA non-food')",(handoff,))
            db.execute("INSERT INTO marketplace.franchise_p0_catalogue_variants(division,handoff_id,position,safety_label) VALUES ('arts-crafts',%s,1,'Synthetic QA larger pack')",(handoff_b,))
            db.execute("SET LOCAL ROLE anonymous")
            fixed=scalar("SELECT marketplace.list_franchise_p0_catalogue()")
            flat=[pack["handoff_id"] for card in fixed for pack in [card,*card["variants"]]]
            assert flat.count(str(handoff))==1 and flat.count(str(handoff_b))==1
            assert next(c for c in fixed if c["handoff_id"]==str(handoff))["variants"][0]["handoff_id"]==str(handoff_b)
        db.execute("RESET ROLE")
        # If pickup terms are disabled for only one exact listing, the
        # other sibling remains discoverable on its own; no stock is changed.
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.franchise_sandbox_pickup_terms SET enabled=false WHERE listing_id=%s AND pickup_approval_id=%s",(listing,approval))
            db.execute("SET LOCAL ROLE anonymous")
            reduced=scalar("SELECT marketplace.list_franchise_p0_catalogue()")
            visible=[pack["handoff_id"] for card in reduced for pack in [card,*card["variants"]]]
            assert str(handoff) not in visible and str(handoff_b) in visible
        db.execute("RESET ROLE")
        assert lot_available(destination)==Decimal(2) and lot_available(destination_b)==Decimal(2)
        actor(buyer)
        review_quote=scalar("SELECT marketplace.read_my_reviewed_franchise_pickup(%s,%s,1)",(handoff,slot))
        pack=scalar("SELECT marketplace.read_franchise_p0_pack(%s)",(handoff,))
        assert review_quote["listing_id"]==listing and review_quote["grand_total"]==30
        request=uuid4()
        submit="SELECT marketplace.submit_my_franchise_p0_pickup(%s,%s,%s,%s,%s,true)"
        command=(handoff,request,approval,Jsonb(review_quote),Jsonb(pack))
        order=scalar(submit,command)
        assert scalar(submit,command)==order
        deny(submit,(handoff,request,approval,Jsonb(review_quote),Jsonb(dict(pack,net_quantity=2))),"22023")
        deny("SELECT marketplace.start_my_franchise_sandbox_payment(%s)",(order,),"55000","franchise_p0_seller_approval_required")
        actor(other)
        assert scalar("SELECT marketplace.read_my_franchise_p0_receipt(%s)",(order,)) is None
        deny("SELECT marketplace.decide_franchise_p0_order(%s,'ACCEPT')",(order,),"42501")
        actor(seller)
        assert scalar("SELECT marketplace.decide_franchise_p0_order(%s,'ACCEPT')",(order,))==order
        assert scalar("SELECT marketplace.decide_franchise_p0_order(%s,'ACCEPT')",(order,))==order
        actor(buyer)
        payment=scalar("SELECT marketplace.start_my_franchise_sandbox_payment(%s)",(order,))
        assert scalar("SELECT marketplace.start_my_franchise_sandbox_payment(%s)",(order,))==payment
        db.execute("RESET ROLE")
        payment_ref,amount=db.execute("SELECT provider_payment_reference,amount FROM marketplace.payments WHERE id=%s",(payment,)).fetchone()
        assert amount==Decimal(30)
        now=scalar("SELECT clock_timestamp()")
        event_args=(payment,payment_ref,"QA-CANONICAL-"+uuid4().hex,now,3000,digest("sandbox capture"))
        capture="SELECT to_jsonb(marketplace.record_verified_sandbox_payment_event(%s,%s,%s,'CAPTURED',%s,%s,'INR',%s))"
        capture_record=scalar(capture,event_args)
        assert capture_record["disposition"]=="CAPTURE_WITH_ACTIVE_HOLDS"
        assert scalar(capture,event_args)==capture_record
        journal="SELECT to_jsonb(marketplace.post_sandbox_capture_journal(%s))"
        posted=scalar(journal,(capture_record["payment_event_id"],))
        assert scalar(journal,(capture_record["payment_event_id"],))==posted
        assert posted["amount_minor"]==3000
        proof,held_lot=db.execute("""SELECT plan.proof_sha256,stock.inventory_lot_id
          FROM marketplace.assisted_pickup_plans plan JOIN marketplace.stock_reservations stock ON stock.id=plan.stock_reservation_id
          JOIN marketplace.order_lines line ON line.id=stock.order_line_id WHERE line.order_id=%s""",(order,)).fetchone()
        assert str(held_lot)==destination and lot_available(destination)==Decimal(1)
        actor(seller)
        assert scalar("SELECT marketplace.pack_franchise_sandbox_pickup(%s)",(order,))==order
        assert scalar("SELECT marketplace.pack_franchise_sandbox_pickup(%s)",(order,))==order
        handover=uuid4()
        handover_call="SELECT marketplace.handover_franchise_sandbox_pickup(%s,%s,%s)"
        actor(receiver)
        deny(handover_call,(order,handover,proof),"42501","franchise_sandbox_counter_required")
        actor(counter)
        deny(handover_call,(order,handover,digest("wrong proof")),"42501")
        assert scalar(handover_call,(order,handover,proof))==handover
        assert scalar(handover_call,(order,handover,proof))==handover
        actor(buyer)
        receipt_read="SELECT marketplace.read_my_franchise_p0_receipt(%s)"
        final=scalar(receipt_read,(order,))
        assert final["status"]=="DELIVERED" and final["grand_total"]==30 and final["quantity"]==1
        actor(other)
        assert scalar(receipt_read,(order,)) is None
        actor(buyer)
        assert scalar(receipt_read,(order,))==final
        db.execute("RESET ROLE")
        assert lot_available(source)==Decimal(1) and lot_available(destination)==Decimal(1)
        assert db.execute("SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s",(slot,)).fetchone()==(1,)
        assert db.execute("SELECT count(*),sum(quantity_delta) FROM marketplace.inventory_movements m JOIN marketplace.inventory_lots l ON l.id=m.inventory_lot_id WHERE l.product_sku_id=%s",(sku,)).fetchone()[1]==Decimal(2)
        assert scalar("SELECT count(*) FROM marketplace.orders WHERE id=%s",(order,))==1
        assert scalar("SELECT count(*) FROM marketplace.payments WHERE order_id=%s",(order,))==1
        assert scalar("SELECT count(*) FROM marketplace.sandbox_capture_journal WHERE payment_id=%s",(payment,))==1
        assert scalar("SELECT count(*) FROM marketplace.assisted_pickup_handovers WHERE handover_id=%s",(handover,))==1
        if payment_statement_test is not None:
            payment_statement_test(db,order=order,payment=payment,buyer=buyer,other=other,seller=seller,counter=counter,reviewer=reviewer,ops=ops)
        # Revoking an independently reviewed sibling removes only that pack.
        actor(reviewer)
        scalar("SELECT marketplace.revoke_city_p0_test_variant_evidence(%s,%s,true)",(listing_b,uuid4()))
        actor(ops)
        deny(approve_handoff,args_b,"55000","franchise_listing_variant_evidence_not_current")
        assert scalar(approve_handoff,handoff_args)==handoff
        db.execute("SET LOCAL ROLE anonymous")
        card=next(card for card in scalar("SELECT marketplace.list_franchise_p0_catalogue()") if card["handoff_id"]==str(handoff))
        assert card["variants"]==[]
        db.execute("RESET ROLE")
        assert lot_available(destination_b)==Decimal(2)

        # Backward compatibility only: a separate legacy reviewed draft still
        # has exactly one binding, even with two matching pre-existing offers.
        # These two direct fixture listings never become part of the City path.
        with db.transaction(force_rollback=True):
            legacy_draft=uuid4()
            actor(seller)
            scalar("""SELECT (marketplace.save_listing_draft_revision(%s,%s,%s,0,
              'Legacy reviewed descriptor','QA-LEGACY-REFERENCE',true)).revision""",(legacy_draft,location,family))
            actor(reviewer)
            scalar("SELECT (marketplace.review_listing_draft_revision(%s,1,'REVIEWED','Legacy test review')).decision",(legacy_draft,))
            db.execute("RESET ROLE")
            source_claim=scalar("SELECT origin_claim_id FROM marketplace.seller_listings WHERE id=%s",(listing,))
            fixtures=[]
            for _ in range(2):
                legacy_sku=scalar("""INSERT INTO marketplace.product_skus(catalogue_family_id,sku_code,product_name,category_code,product_status)
                  VALUES (%s,%s,'Legacy synthetic SKU','ART','ACTIVE') RETURNING id""",(family,"QA-LEGACY-"+uuid4().hex))
                db.execute("INSERT INTO marketplace.product_specifications(product_sku_id,reviewed_status) VALUES (%s,'APPROVED')",(legacy_sku,))
                origin=scalar("""INSERT INTO marketplace.origin_claims(organisation_id,producer_site_id,product_sku_id,
                  activity_claim,village,district,claim_status)
                  SELECT organisation_id,producer_site_id,%s,activity_claim,village,district,'VERIFIED'
                  FROM marketplace.origin_claims WHERE id=%s RETURNING id""",(legacy_sku,source_claim))
                legacy_listing=scalar("""INSERT INTO marketplace.seller_listings
                  (organisation_id,product_sku_id,origin_claim_id,listing_status,unit_price,published_at)
                  VALUES (%s,%s,%s,'PUBLISHED',10,clock_timestamp()) RETURNING id""",(organisation,legacy_sku,origin))
                legacy_pickup=scalar("""INSERT INTO marketplace.partner_pickup_site_approvals
                  (seller_organisation_id,product_sku_id,pickup_location_id,pickup_partner_id,approval_status)
                  VALUES (%s,%s,%s,%s,'VERIFIED') RETURNING id""",(organisation,legacy_sku,city_site,city_partner))
                db.execute("INSERT INTO marketplace.franchise_sandbox_pickup_terms(listing_id,pickup_approval_id,tax_total,pickup_fee,enabled) VALUES (%s,%s,0,0,true)",(legacy_listing,legacy_pickup))
                fixtures.append((legacy_draft,legacy_listing,legacy_sku,legacy_pickup))
            actor(ops)
            old_handoff=scalar(approve_handoff,fixtures[0])
            assert scalar(approve_handoff,fixtures[0])==old_handoff
            deny(approve_handoff,fixtures[1],"55000","franchise_listing_handoff_already_bound")
            deny(approve_handoff,(draft,*fixtures[0][1:]),"55000","franchise_listing_variant_binding_required")
            db.execute("RESET ROLE")
            assert scalar("SELECT city_variant_listing_id FROM marketplace.franchise_reviewed_listing_handoffs WHERE id=%s",(old_handoff,)) is None
        # Revisions cannot reuse stale handoff/pack approval.
        actor(seller)
        scalar("""SELECT (marketplace.save_listing_draft_revision(%s,%s,%s,1,
            'Updated variant A dimensions','QA-CANONICAL-NEW',true)).revision""",(draft,location,family))
        actor(ops)
        deny(approve_handoff,handoff_args,"42501","city_p0_variant_evidence_unavailable")
        deny("SELECT marketplace.approve_franchise_reviewed_listing(%s,2,%s,%s,%s,true)",
             (draft,listing,sku,approval),"55000","franchise_listing_variant_binding_required")
        db.execute("RESET ROLE")
        assert scalar("SELECT listing_status FROM marketplace.seller_listings WHERE id=%s",(listing,))=="SUSPENDED"
        db.execute("SET LOCAL ROLE anonymous")
        remaining=scalar("SELECT marketplace.list_franchise_p0_catalogue()")
        assert not any(pack["handoff_id"] in {str(handoff),str(handoff_b)} for card in remaining for pack in [card,*card["variants"]])
        db.execute("RESET ROLE")
    assert db.execute(counts).fetchone()==baseline
    print("PASS: actual seller admission, reviewed variant, evidence, inspected stock, custody transfer, two independently routed same-draft variants, legacy unique binding, selected City counter, buyer order and sandbox receipt; no duplicate or real money")
