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


def exercise_city_commercial_business_chain(db,metadata):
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
    baseline=tuple(metadata.pop('baseline'))
    def restore(v):
        if isinstance(v,dict):return {k:restore(x) for k,x in v.items()}
        if isinstance(v,str):
            try:return UUID(v)
            except ValueError:return v
        return v
    v=restore(metadata);f=v['f']
    buyer,other,customer,producer,source,seller,ss,franchise,fs,partner,verifier,ops,draft,sku,listing,supply,origin,receipt,inspection,source_lot,lot,first2,dist_lot2,transfer2,title_source,staff,finance,member,merchant_f,merchant_scope_f,review,purchase,scope,slot,route,account=(v[k] for k in "buyer other customer producer source seller ss franchise fs partner verifier ops draft sku listing supply origin receipt inspection source_lot lot first2 dist_lot2 transfer2 title_source staff finance member merchant_f merchant_scope_f review purchase scope slot route account".split())
    with db.transaction():
        child=val("SELECT destination_lot_id FROM marketplace.city_commercial_wholesale_title_conversions WHERE purchase_id=%s",(purchase,))
        assert child is not None
        assert val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(title_source,))==0
        assert val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(lot,))==1
        assert val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(child,))==1
        assert val("SELECT count(*) FROM marketplace.city_commercial_wholesale_title_conversions WHERE source_lot_id=%s",(title_source,))==1
        assert val("SELECT sum(quantity_delta) FROM marketplace.inventory_movements WHERE reference_type='CITY_COMMERCIAL_WHOLESALE_TITLE' AND reference_id=%s",(purchase,))==0
        dist_operator=val("SELECT receiver_id FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s",(first2,))
        receiver=val("SELECT receiver_id FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s",(transfer2,))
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
        order_f=checkout(other,scope_f,slot2,franchise,'FRANCHISE_RETAIL_OWNED')
        assert val("SELECT h.inventory_lot_id FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.stock_reservations h ON h.id=c.stock_reservation_id WHERE c.order_id=%s",(order_f,))==child
        assert val("SELECT count(*) FROM marketplace.city_commercial_retail_order_responsibilities WHERE order_id=%s AND seller_of_record_id=%s AND invoice_issuer_id=%s AND merchandise_beneficiary_id=%s AND refund_owner_id=%s AND merchant_scope_id=%s",(order_f,franchise,franchise,franchise,franchise,merchant_scope_f))==1
        accept='SELECT marketplace.accept_city_commercial_pickup_order(%s,%s,true)'
        for u in (f['seller_user'],f['franchise_user'],dist_operator,buyer,finance):
            actor(u);deny(accept,(order_f,uuid4()),'42501');trusted()
        actor(staff);req=uuid4();assert val(accept,(order_f,req))==order_f;assert val(accept,(order_f,req))==order_f
        trusted()
        assert val("SELECT marketplace.city_commercial_order_payment_eligible(%s)",(order_f,)) is True
        account_f=val("SELECT provider_account_id FROM marketplace.commercial_merchant_accounts WHERE id=%s",(merchant_f,))
        pay=settle_fixture_paid_delivery(db,dict(order=order_f,buyer=other,seller=staff,counter=f['counter_user'],member=member,counter_member=f['counter_member'],approval=approval_f,account=account_f,secret=secrets_by_order[str(order_f)]))
        from gramsetu_city_commercial_customer_receipt_test import exercise_city_commercial_customer_receipt
        exercise_city_commercial_customer_receipt(db,order_f,other,buyer,'PICKUP',3000)
        trusted()
        exercise_city_commercial_settlement(db,order_f,pay,other,settlement_f)
        trusted()
        assert val("SELECT count(*) FROM marketplace.commercial_capture_journal WHERE payment_id=(SELECT id FROM marketplace.payments WHERE order_id=%s)",(order_f,))==1
        assert val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(lot,))==1
        assert val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(child,))==0
        assert val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(title_source,))==0
        assert val("SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s",(slot2,))==0
        actor(other);doc=val("SELECT marketplace.read_my_city_commercial_customer_receipt(%s)",(order_f,));trusted()
        assert doc['captureMinor']==3000 and doc['subtotalMinor']==3000 and doc['fulfilmentMinor']==0
        print('PASS actual independent franchise SELLER_OPERATOR acceptance, one simulated INR30 capture, counter handover, immutable private owner receipt and Finance/Ops settlement; seller retained separate unit')
    # The derived fixture commits, unlike the frozen rollback-only source.
    with db.transaction():
        trusted()
        assert val("SELECT order_status FROM marketplace.orders WHERE id=%s",(order_f,))=='DELIVERED'
        actor(other);assert val("SELECT marketplace.read_my_city_commercial_customer_receipt(%s)",(order_f,))==doc
        actor(buyer);assert val("SELECT marketplace.read_my_city_commercial_customer_receipt(%s)",(order_f,)) is None
        trusted()
        assert val("SELECT count(*) FROM marketplace.city_commercial_wholesale_title_conversions WHERE source_lot_id=%s",(title_source,))==1
        assert val("SELECT count(*) FROM marketplace.orders") == baseline[tables.index('marketplace.orders')]+1
        assert val("SELECT count(*) FROM marketplace.commercial_capture_journal")==baseline[tables.index('marketplace.commercial_capture_journal')]+1
        assert val("SELECT count(*) FROM marketplace.commercial_refund_journal")==baseline[tables.index('marketplace.commercial_refund_journal')]
        assert val("SELECT count(*) FROM gramsetu_test_private.profiles")==1
        # Independently reconstruct exact committed lineage, not fixture labels.
        rows=db.execute("""SELECT pub.draft_id,pub.sku_id,pub.listing_id,pub.source_link_id,pc.producer_actor_id,cr.reviewer_id,pub.approved_by,
          ir.id,ii.id,ii.accepted_lot_id,d1.transfer_id,r1.destination_lot_id,d2.transfer_id,r2.destination_lot_id,
          d1.dispatcher_id,r1.receiver_id,d2.dispatcher_id,r2.receiver_id,p.id,p.finance_verified_by,t.approved_by,t.destination_lot_id,
          rf.title_lot_id,rf.seller_of_record_id,c.order_id,p.paid_minor,ii.accepted_quantity,ii.quarantine_quantity,d1.quantity,d2.quantity,sr.quantity
          FROM marketplace.city_commercial_catalogue_publications pub
          JOIN marketplace.city_commercial_catalogue_producer_consents pc ON pc.draft_id=pub.draft_id
          JOIN marketplace.city_commercial_catalogue_reviews cr ON cr.draft_id=pub.draft_id
          JOIN marketplace.city_commercial_inbound_receipts ir ON ir.listing_id=pub.listing_id AND ir.sku_id=pub.sku_id
          JOIN marketplace.city_commercial_inbound_inspections ii ON ii.receipt_id=ir.id
          JOIN marketplace.inventory_transfer_dispatches d1 ON d1.source_lot_id=ii.accepted_lot_id AND d1.product_sku_id=pub.sku_id
          JOIN marketplace.inventory_transfer_receipts r1 ON r1.transfer_id=d1.transfer_id AND r1.received_intact AND r1.disposition='AVAILABLE'
          JOIN marketplace.inventory_transfer_dispatches d2 ON d2.source_lot_id=r1.destination_lot_id AND d2.product_sku_id=pub.sku_id AND d2.stock_owner_id=d1.stock_owner_id
          JOIN marketplace.inventory_transfer_receipts r2 ON r2.transfer_id=d2.transfer_id AND r2.received_intact AND r2.disposition='AVAILABLE'
          JOIN marketplace.city_commercial_wholesale_purchase_evidence p ON p.source_lot_id=r2.destination_lot_id AND p.transfer_id=d2.transfer_id AND p.origin_supply_link_id=pub.source_link_id
          JOIN marketplace.city_commercial_wholesale_title_conversions t ON t.purchase_id=p.id AND t.source_lot_id=p.source_lot_id
          JOIN marketplace.city_commercial_retail_offer_bindings rf ON rf.title_purchase_id=p.id AND rf.title_lot_id=t.destination_lot_id
          JOIN marketplace.city_commercial_checkout_orders c ON c.offer_scope_id=rf.offer_scope_id
          JOIN marketplace.stock_reservations sr ON sr.id=c.stock_reservation_id AND sr.inventory_lot_id=t.destination_lot_id AND sr.consumed_at IS NOT NULL
          JOIN marketplace.order_lines ol ON ol.id=sr.order_line_id AND ol.order_id=c.order_id AND ol.product_sku_id=pub.sku_id
          WHERE c.order_id=%s AND p.id=%s AND ol.seller_listing_id=%s""",(order_f,purchase,listing_f)).rows
        assert len(rows)==1
        r=rows[0]
        assert tuple(r[:25])==(draft,sku,listing,supply,f['producer_user'],verifier,ops,receipt,inspection,source_lot,first2,dist_lot2,transfer2,title_source,f['seller_user'],dist_operator,dist_operator,receiver,purchase,finance,ops,child,child,franchise,order_f)
        assert tuple(r[25:])==(2000,2,1,1,1,1)
        assert len({f['producer_user'],verifier,ops,finance,dist_operator,receiver,staff})==7
        print('PASS independent committed relational SKU/ingress/distributor custody/purchase/title/retailer order lineage with distinct role IDs')
        print('PASS fresh committed native transaction retains exactly one title/order/capture/receipt, outsider denied; disposable DB cleanup only')
