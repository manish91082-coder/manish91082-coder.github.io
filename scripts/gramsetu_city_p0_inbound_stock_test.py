"""Disposable actual City P0 inbound receipt, independent inspection and canonical stock regression.
Invoke exercise_city_p0_inbound_stock(db) after proposed 0130 and 0131 on the synthetic database.
No fixture data survives, no actual commerce.
"""
from decimal import Decimal
from hashlib import sha256
from uuid import uuid4

import psycopg
from psycopg.types.json import Jsonb

def exercise_city_p0_inbound_stock(db):
    seller, reviewer, ops, stranger=(uuid4() for _ in range(4))
    receive="SELECT marketplace.receive_city_p0_test_inventory(%s,%s,%s,%s,%s,%s,true)"
    inspect="SELECT marketplace.inspect_city_p0_test_inventory(%s,%s,%s,%s,%s,true)"
    lot_q="SELECT quantity_received,quantity_available,lot_status FROM marketplace.inventory_lots WHERE id=%s"
    reserve="SELECT (marketplace.reserve_order_line_stock(%s,%s,5)).id"
    hash_proof=lambda label: sha256(("synthetic incoming QA "+label).encode()).hexdigest()
    baseline=db.execute("""SELECT (SELECT count(*) FROM marketplace.inventory_lots),
      (SELECT count(*) FROM marketplace.inventory_movements),(SELECT count(*) FROM marketplace.payments)""").fetchone()

    def actor(user):
        db.execute("SET LOCAL ROLE authenticated")
        db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(user),))

    def deny(statement, values, state):
        with db.transaction(force_rollback=True):
            try:
                db.execute(statement, values)
            except psycopg.Error as err:
                assert err.sqlstate==state, repr(err)
            else:
                raise AssertionError("expected SQLSTATE "+state)

    def scalar(statement, values=()):
        return db.execute(statement, values).fetchone()[0]

    with db.transaction(force_rollback=True):
        db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s),(%s),(%s),(%s)',(seller,reviewer,ops,stranger))
        db.execute("""INSERT INTO marketplace.platform_roles(user_id,platform_role)
            VALUES (%s,'VERIFIER'),(%s,'OPERATIONS_ADMIN'),(%s,'VERIFIER')""",(reviewer,ops,stranger))
        family=scalar("""INSERT INTO marketplace.catalogue_families(family_name,category_code,category_group,record_class)
            VALUES ('Synthetic incoming handloom','ART','handicraft','OWNER_SUPPLIED_PROFILE') RETURNING id""")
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
        assert scalar("SELECT (marketplace.save_listing_draft_revision(%s,%s,%s,0,%s,%s,true)).revision",
                      (draft,location,family,"Variant A 20 cm","QA-REFERENCE-INBOUND"))==1
        actor(reviewer)
        assert scalar("SELECT (marketplace.review_listing_draft_revision(%s,1,'REVIEWED','Synthetic review')).decision",(draft,))=="REVIEWED"
        actor(ops)
        variant=scalar("SELECT marketplace.materialize_city_p0_test_variant_draft(%s,1,'Variant A',1,'piece',%s,true)",(draft,uuid4()))
        listing,sku=variant["listing_id"],variant["sku_id"]
        receipt_a,receipt_b,receipt_c,receipt_d=(uuid4() for _ in range(4))
        a=(listing,location,receipt_a,uuid4(),3,hash_proof("lot A"))
        b=(listing,location,receipt_b,uuid4(),2,hash_proof("lot B"))
        c=(listing,location,receipt_c,uuid4(),1,hash_proof("lot C"))
        d=(listing,location,receipt_d,uuid4(),1,hash_proof("lot D"))
        db.execute("SET LOCAL ROLE anonymous")
        deny(receive,a,"42501")
        actor(stranger)
        deny(receive,a,"42501")
        actor(seller)
        deny("SELECT marketplace.receive_city_p0_test_inventory(%s,%s,%s,%s,%s,%s,false)",a,"22023")
        deny(receive,(listing,uuid4(),*a[2:]),"42501")
        deny(receive,(*a[:4],0,a[5]),"22023")
        first=scalar(receive,a)
        assert not first["replayed"] and first["received_quantity"]==3
        assert scalar(receive,a)==dict(first,replayed=True)
        deny(receive,(*a[:4],4,a[5]),"22023")
        deny(receive,(a[0],a[1],uuid4(),*a[3:]),"22023")
        second=scalar(receive,b)
        full=scalar(receive,c)
        held=scalar(receive,d)
        inspect_a=(receipt_a,uuid4(),3,2,hash_proof("inspection A"))
        inspect_b=(receipt_b,uuid4(),1,0,hash_proof("inspection B"))
        inspect_c=(receipt_c,uuid4(),1,1,hash_proof("inspection C"))
        inspect_d=(receipt_d,uuid4(),1,1,hash_proof("inspection D"))
        deny(inspect,inspect_a,"42501")
        actor(stranger)
        deny(inspect,inspect_a,"42501")
        actor(reviewer)
        deny(inspect,inspect_a,"55000") # Listing draft does not release physical stock.
        deny(inspect,(receipt_b,uuid4(),1,1,hash_proof("mismatch")),"22023")
        deny(inspect,(receipt_b,uuid4(),2,0,b[5]),"22023")
        mismatch=scalar(inspect,inspect_b)
        assert mismatch["disposition"]=="COUNT_MISMATCH" and mismatch["quarantine_quantity"]==2
        assert mismatch["accepted_lot_id"] is None and mismatch["accepted_quantity"]==0
        assert scalar(inspect,inspect_b)==dict(mismatch,replayed=True)
        db.execute("RESET ROLE")
        for outcome,quantity in ((first,3),(second,2),(full,1),(held,1)):
            assert db.execute(lot_q,(outcome["quarantine_lot_id"],)).fetchone()==(Decimal(quantity),Decimal(0),"QUARANTINE")
        assert scalar("SELECT count(*) FROM marketplace.inventory_movements WHERE reference_type='CITY_P0_INBOUND_RECEIPT' AND reference_id IN (%s,%s,%s,%s)",
                      (receipt_a,receipt_b,receipt_c,receipt_d))==4

        evidence={"origin_ref":"QA-ORIGIN-INBOUND","specification_ref":"QA-REFERENCE-INBOUND",
          "compliance_ref":"QA-COMPLIANCE-INBOUND","media_ref":"QA-MEDIA-INBOUND","rights_ref":"QA-RIGHTS-INBOUND","handling_ref":"QA-HANDLING-INBOUND"}
        actor(seller)
        completion=scalar("SELECT marketplace.submit_city_p0_test_variant_evidence(%s,%s,%s,12,true)",(listing,uuid4(),Jsonb(evidence)))
        submission=completion["submission_id"]
        actor(reviewer)
        scalar("SELECT marketplace.review_city_p0_test_variant_evidence(%s,%s,%s,true)",(listing,submission,uuid4()))
        deny(inspect,inspect_a,"55000") # Evidence reviewed but publication not yet approved.
        actor(ops)
        scalar("SELECT marketplace.publish_city_p0_test_variant(%s,%s,%s,true)",(listing,submission,uuid4()))
        db.execute("RESET ROLE")
        assert scalar("SELECT marketplace.city_p0_test_variant_evidence_is_current(%s)",(listing,)) is True
        actor(reviewer)
        partial=scalar(inspect,inspect_a)
        assert partial["disposition"]=="PARTIAL_ACCEPTED" and partial["accepted_quantity"]==2 and partial["quarantine_quantity"]==1
        assert scalar(inspect,inspect_a)==dict(partial,replayed=True)
        deny(inspect,(*inspect_a[:3],3,inspect_a[4]),"22023")
        deny(inspect,(inspect_c[0],inspect_a[1],*inspect_c[2:]),"22023")
        accepted=scalar(inspect,inspect_c)
        assert accepted["disposition"]=="ACCEPTED" and accepted["accepted_quantity"]==1 and accepted["quarantine_quantity"]==0
        db.execute("RESET ROLE")
        assert db.execute(lot_q,(first["quarantine_lot_id"],)).fetchone()==(Decimal(1),Decimal(0),"QUARANTINE")
        assert db.execute(lot_q,(partial["accepted_lot_id"],)).fetchone()==(Decimal(2),Decimal(2),"AVAILABLE")
        assert db.execute(lot_q,(full["quarantine_lot_id"],)).fetchone()==(Decimal(0),Decimal(0),"CLOSED")
        assert db.execute(lot_q,(accepted["accepted_lot_id"],)).fetchone()==(Decimal(1),Decimal(1),"AVAILABLE")
        assert db.execute(lot_q,(second["quarantine_lot_id"],)).fetchone()==(Decimal(2),Decimal(0),"QUARANTINE")
        assert db.execute(lot_q,(held["quarantine_lot_id"],)).fetchone()==(Decimal(1),Decimal(0),"QUARANTINE")
        assert db.execute("SELECT sum(quantity_received),sum(quantity_available) FROM marketplace.inventory_lots WHERE product_sku_id=%s",(sku,)).fetchone()==(Decimal(7),Decimal(3))
        assert db.execute("""SELECT count(*),sum(quantity_delta) FROM marketplace.inventory_movements m
            JOIN marketplace.inventory_lots lot ON lot.id=m.inventory_lot_id WHERE lot.product_sku_id=%s""",(sku,)).fetchone()==(8,Decimal(7))
        assert scalar("SELECT received_quantity FROM marketplace.city_p0_inbound_receipts WHERE id=%s",(receipt_a,))==3
        deny("UPDATE marketplace.city_p0_inbound_receipts SET received_quantity=4 WHERE id=%s",(receipt_a,),"55000")
        deny("DELETE FROM marketplace.city_p0_inbound_inspections WHERE id=%s",(inspect_a[1],),"55000")
        deny("UPDATE marketplace.inventory_movements SET quantity_delta=1 WHERE reference_id=%s",(receipt_a,),"55000")
        actor(seller)
        deny("SELECT id FROM marketplace.city_p0_inbound_receipts",(),"42501")
        actor(reviewer)
        deny("SELECT marketplace.city_p0_inbound_context(%s,%s)",(listing,location),"42501")
        db.execute("RESET ROLE")
        # Actual canonical reservation sees only accepted stock, not the held remainder.
        with db.transaction(force_rollback=True):
            customer=scalar("INSERT INTO marketplace.customer_profiles(user_id) VALUES (%s) RETURNING id",(stranger,))
            order=scalar("""INSERT INTO marketplace.orders(order_number,customer_profile_id,seller_organisation_id,
                delivery_address_snapshot,subtotal,grand_total,idempotency_key,order_status)
                VALUES (%s,%s,%s,'{}',12,12,%s,'PAYMENT_PENDING') RETURNING id""",("INBOUND-"+str(uuid4()),customer,organisation,str(uuid4())))
            line=scalar("""INSERT INTO marketplace.order_lines(order_id,product_sku_id,seller_listing_id,
                product_name_snapshot,sku_code_snapshot,quantity,unit_price_snapshot,line_total)
                SELECT %s,id,%s,product_name,sku_code,1,12,12 FROM marketplace.product_skus WHERE id=%s RETURNING id""",
                (order,listing,sku))
            deny(reserve,(line,first["quarantine_lot_id"]),"55000")
            assert scalar(reserve,(line,partial["accepted_lot_id"])) is not None
            assert db.execute(lot_q,(partial["accepted_lot_id"],)).fetchone()==(Decimal(2),Decimal(1),"AVAILABLE")
        actor(reviewer)
        scalar("SELECT marketplace.revoke_city_p0_test_variant_evidence(%s,%s,true)",(listing,uuid4()))
        deny(inspect,inspect_d,"42501")
        db.execute("RESET ROLE")
        assert db.execute(lot_q,(held["quarantine_lot_id"],)).fetchone()==(Decimal(1),Decimal(0),"QUARANTINE")
        assert scalar("SELECT count(*) FROM marketplace.payments")==baseline[2]
    assert db.execute("""SELECT (SELECT count(*) FROM marketplace.inventory_lots),
      (SELECT count(*) FROM marketplace.inventory_movements),(SELECT count(*) FROM marketplace.payments)""").fetchone()==baseline
    print("PASS: City P0 canonical inbound, idempotent quarantine, independent evidence/count inspection, partial/full split, mismatch hold, actual stock reservation, revocation and immutable movement. No money.")
