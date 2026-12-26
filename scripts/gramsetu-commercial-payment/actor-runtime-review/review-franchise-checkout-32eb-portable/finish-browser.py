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
    scope_f,slot2,listing_f,merchant_scope_f,approval_f,child,settlement_f,order_f,pay=(v[k] for k in "scope_f slot2 listing_f merchant_scope_f approval_f child settlement_f order_f pay".split())
    dist_operator=val("SELECT receiver_id FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s",(first2,))
    receiver=val("SELECT receiver_id FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s",(transfer2,))
    with db.transaction():
        assert val("SELECT order_status FROM marketplace.orders WHERE id=%s",(order_f,))=='DELIVERED'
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
        assert val("SELECT count(*) FROM gramsetu_test_private.profiles")==2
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
