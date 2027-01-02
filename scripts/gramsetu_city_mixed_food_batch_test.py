"""Canonical TEST food variant separation and exact mixed-stock hold."""

from hashlib import sha256
from uuid import uuid4

import psycopg
from psycopg.types.json import Jsonb


def exercise_city_mixed_food_batches(db, fixture, first):
    verifier, ops, buyer, seller_actor = (
        fixture[key] for key in ("verifier","ops","buyer_user","seller_user")
    )
    seller, seller_site, centre, partner = (
        fixture[key] for key in ("seller_org","seller_site","franchise_site","franchise_partner")
    )
    old_scope, old_lot, old_source, slot, old_sku = (
        first[key] for key in ("scope","lot","source_lot","slot","sku")
    )
    digest = sha256(b"synthetic variant inspection; no commercial release").hexdigest()

    def value(query, args=()):
        return db.execute(query,args).fetchone()[0]

    def scoped(user, query, args):
        with db.transaction():
            db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(user) if user else "",))
            db.execute("SET LOCAL ROLE "+("authenticated" if user else "anonymous"))
            result=value(query,args)
            db.execute("RESET ROLE")
            return result

    def denied(user, query, args, code):
        try:
            scoped(user,query,args)
        except psycopg.Error as error:
            assert error.sqlstate==code,error.diag.message_primary
        else:
            raise AssertionError("Unexpected scope or batch admission")

    def label(offer, sku, text):
        db.execute("""INSERT INTO marketplace.city_food_pack_label_reviews
          (offer_scope_id,product_sku_id,sku_code,net_quantity,quantity_unit,specification_updated_at,present_hi,
           source_label_sha256,verified_by,approved_by,verified_at,approved_at,valid_until)
          SELECT %s,s.id,s.sku_code,s.net_quantity,s.quantity_unit,p.updated_at,%s,%s,%s,%s,
           statement_timestamp(),statement_timestamp(),statement_timestamp()+interval '1 hour'
          FROM marketplace.product_skus s JOIN marketplace.product_specifications p ON p.product_sku_id=s.id
          WHERE s.id=%s""",(offer,text,sha256(("synthetic exact label "+text).encode()).hexdigest(),verifier,ops,sku))

    quote="SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)"
    label(old_scope,old_sku,"दूध")
    old_quote=scoped(buyer,quote,(old_scope,slot))
    assert old_quote["food_label_present_hi"]=="दूध"

    # A synthetic canonical seed, not the ART-only seller publication route.
    sku=value("""INSERT INTO marketplace.product_skus
      (catalogue_family_id,sku_code,product_name,category_code,category_group,net_quantity,quantity_unit,product_status)
      SELECT catalogue_family_id,%s,'QA separately labelled formula','FOOD',category_group,net_quantity,quantity_unit,'ACTIVE'
      FROM marketplace.product_skus WHERE id=%s RETURNING id""",("QA-FOOD-"+str(uuid4()),old_sku))
    claim=value("""INSERT INTO marketplace.origin_claims
      (organisation_id,producer_site_id,product_sku_id,activity_claim,village,district,state,claim_status,verified_by,verified_at,valid_until)
      SELECT organisation_id,producer_site_id,%s,activity_claim,village,district,state,claim_status,verified_by,verified_at,valid_until
      FROM marketplace.origin_claims WHERE id=%s RETURNING id""",(sku,first["origin"]))
    db.execute("""INSERT INTO marketplace.origin_evidence(origin_claim_id,evidence_type,private_object_key,evidence_status)
      VALUES(%s,'QA_TEST','private/qa-formula-origin','ACCEPTED')""",(claim,))
    db.execute("""INSERT INTO marketplace.product_specifications(product_sku_id,ingredients_or_materials,reviewed_status,reviewed_by)
      VALUES(%s,'QA alternate food specification','APPROVED',%s)""",(sku,verifier))
    db.execute("""INSERT INTO marketplace.product_compliance_records(product_sku_id,organisation_id,compliance_type,licence_or_certificate_hash,review_status,reviewed_by)
      VALUES(%s,%s,'QA_ART_REVIEW',%s,'ACCEPTED',%s)""",(sku,seller,digest,verifier))
    db.execute("""INSERT INTO marketplace.product_media(product_sku_id,organisation_id,object_key,rights_basis,rights_status,product_match_status,visual_status,media_status,reviewed_by)
      VALUES(%s,%s,'private/qa-formula-media','QA synthetic rights','CLEARED','VERIFIED','APPROVED','APPROVED_FOR_LISTING',%s)""",
      (sku,seller,verifier))
    db.execute("""INSERT INTO marketplace.fulfilment_handling_policies(product_sku_id,handling_class,requires_lot_expiry,verification_status)
      VALUES(%s,'AMBIENT',false,'VERIFIED')""",(sku,))
    listing=value("""INSERT INTO marketplace.seller_listings(organisation_id,product_sku_id,origin_claim_id,currency,unit_price,listing_status,approved_by,approved_at,published_at)
      VALUES(%s,%s,%s,'INR',25,'PUBLISHED',%s,clock_timestamp(),clock_timestamp()) RETURNING id""",(seller,sku,claim,verifier))
    supply=value("""INSERT INTO marketplace.city_commercial_origin_supply_links
      (seller_organisation_id,producer_organisation_id,producer_site_id,product_sku_id,origin_claim_id,agreement_sha256,
       evidence_sha256,verified_by,approved_by,verified_at,approved_at,expires_at)
      SELECT seller_organisation_id,producer_organisation_id,producer_site_id,%s,%s,agreement_sha256,%s,verified_by,
       approved_by,verified_at,approved_at,expires_at FROM marketplace.city_commercial_origin_supply_links
      WHERE id=%s RETURNING id""",(sku,claim,digest,first["supply"]))
    approval=value("""INSERT INTO marketplace.partner_pickup_site_approvals
      (seller_organisation_id,product_sku_id,pickup_location_id,pickup_partner_id,approval_status)
      VALUES(%s,%s,%s,%s,'VERIFIED') RETURNING id""",(seller,sku,centre,partner))
    new_scope=value("""INSERT INTO marketplace.city_commercial_offer_scopes
      (listing_id,origin_supply_link_id,pickup_approval_id,route_id,merchant_scope_id,counter_member_id,mode,revision,category_class,
       pincode,terms_sha256,approval_evidence_sha256,required_compliance_types,required_accepted_types,unit_price_minor,
       tax_per_unit_minor,pickup_fee_minor,max_quantity,verified_by,approved_by,verified_at,approved_at,valid_until,sales_enabled,fulfilment_enabled)
      SELECT %s,%s,%s,route_id,merchant_scope_id,counter_member_id,mode,revision,category_class,pincode,terms_sha256,%s,
       required_compliance_types,required_accepted_types,unit_price_minor,tax_per_unit_minor,pickup_fee_minor,max_quantity,
       verified_by,approved_by,clock_timestamp(),clock_timestamp(),valid_until,true,true
      FROM marketplace.city_commercial_offer_scopes WHERE id=%s RETURNING id""",
      (listing,supply,approval,digest,old_scope))

    source_lot=value("""INSERT INTO marketplace.inventory_lots
      (organisation_id,product_sku_id,inventory_location_id,lot_code,quantity_received,quantity_available,lot_status)
      VALUES(%s,%s,%s,%s,1,1,'AVAILABLE') RETURNING id""",(seller,sku,seller_site,"QA-FORMULA-"+str(uuid4())))
    db.execute("""INSERT INTO marketplace.inventory_movements
      (inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id,actor_user_id)
      VALUES(%s,'RECEIVE',1,'QA_REVIEWED_INBOUND',%s,%s)""",(source_lot,uuid4(),verifier))
    route=value("""INSERT INTO marketplace.inventory_transfer_routes
      (stock_owner_id,product_sku_id,source_location_id,destination_location_id,authorisation_status)
      VALUES(%s,%s,%s,%s,'VERIFIED') RETURNING id""",(seller,sku,seller_site,centre))
    for member,operation in ((fixture["seller_member"],"DISPATCH"),(first["receiver_member"],"RECEIVE")):
        db.execute("""INSERT INTO marketplace.city_inventory_custody_authorizations
          (route_id,organisation_member_id,direction,approval_evidence_sha256,valid_until)
          VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')""",(route,member,operation,digest))
    transfer=uuid4()
    scoped(seller_actor,"SELECT marketplace.dispatch_city_inventory_custody(%s,%s,%s,1,%s,true)",(transfer,route,source_lot,digest))
    scoped(first["receiver"],"SELECT marketplace.receive_city_inventory_custody(%s,1,true,%s,true)",(transfer,digest))
    new_lot=value("SELECT destination_lot_id FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s",(transfer,))
    # Corrected label alone cannot substitute a reviewed lot.
    label(new_scope,sku,"तिल")
    denied(buyer,quote,(new_scope,slot),"55000")
    db.execute("""INSERT INTO marketplace.city_commercial_lot_evidence
      (lot_id,origin_supply_link_id,transfer_id,inspection_evidence_sha256,verified_by,approved_by,verified_at,approved_at)
      VALUES(%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp())""",(new_lot,supply,transfer,digest,verifier,ops))
    assert scoped(buyer,quote,(new_scope,slot))["food_label_present_hi"]=="तिल"
    assert scoped(buyer,quote,(old_scope,slot))==old_quote
    assert value("SELECT marketplace.city_commercial_lot_is_current(%s,%s,1)",(old_lot,new_scope)) is False
    assert value("SELECT marketplace.city_commercial_lot_is_current(%s,%s,1)",(new_lot,old_scope)) is False
    with db.transaction(force_rollback=True):
        db.execute("UPDATE marketplace.city_food_pack_label_reviews SET revoked_at=clock_timestamp() WHERE offer_scope_id=%s",(new_scope,))
        denied(buyer,quote,(new_scope,slot),"55000")
        assert scoped(buyer,quote,(old_scope,slot))==old_quote

    def ledger():
        return db.execute("""SELECT
          (SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s),
          (SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s),
          (SELECT to_jsonb(lot) FROM marketplace.inventory_lots lot WHERE id=%s),
          (SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s),
          (SELECT count(*) FROM marketplace.inventory_movements),
          (SELECT count(*) FROM marketplace.stock_reservations),
          (SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.payments)
          """,(old_lot,new_lot,old_source,slot)).fetchone()

    # A genuine synthetic checkout already holding one affected lot stays visible.
    order=scoped(buyer,"SELECT marketplace.submit_my_city_commercial_pickup(%s,%s,%s,1,%s,%s,true)",
                 (uuid4(),old_scope,slot,Jsonb(old_quote),digest))
    order_read="SELECT marketplace.list_my_city_commercial_orders(20)"
    order_rows=scoped(buyer,order_read,())
    assert any(row["order_id"]==str(order) and row["order_status"]=="ORDER_CREATED" for row in order_rows)
    baseline=ledger()
    hold="SELECT marketplace.hold_city_test_mixed_food_batches(%s,%s,%s,true)"
    request=uuid4()
    for user in (None,verifier,seller_actor,buyer):
        denied(user,hold,(request,[old_lot,new_lot],digest),"42501")
    denied(ops,hold,(request,[old_lot,old_source],digest),"42501")
    denied(ops,hold,(request,[old_lot,new_lot,old_lot],digest),"22023")
    case=scoped(ops,hold,(request,[old_lot,new_lot],digest))
    assert scoped(ops,hold,(request,[new_lot,old_lot],digest))==case
    denied(ops,hold,(request,[new_lot,old_lot],"b"*64),"22023")
    assert value("SELECT count(*) FROM marketplace.city_test_mixed_food_batch_holds WHERE id=%s",(case,))==1
    assert value("SELECT count(*) FROM marketplace.inventory_lots WHERE id=ANY(%s) AND lot_status='RECALLED'",([old_lot,new_lot],))==2
    for offer in (old_scope,new_scope):
        denied(buyer,quote,(offer,slot),"55000")
        cards=scoped(None,"SELECT marketplace.list_city_commercial_pickup_collection_offers('456001','VILLAGE_ORIGIN','test',12)",())
        assert all(row["id"]!=str(offer) for row in cards["offers"])
    assert ledger()==baseline
    assert scoped(buyer,order_read,())==order_rows
    print("PASS #92 separate food labels and lots, mixed-batch scoped hold, actor/replay checks, unchanged unrelated stock and commerce")
