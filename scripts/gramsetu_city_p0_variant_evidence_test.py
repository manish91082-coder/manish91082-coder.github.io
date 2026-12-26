"""Disposable reviewed ART variant evidence and independent publication regression."""
from decimal import Decimal
from uuid import uuid4

import psycopg
from psycopg.types.json import Jsonb


def exercise_city_p0_variant_evidence(db):
    seller,reviewer,ops,other=(uuid4() for _ in range(4))
    submit="SELECT marketplace.submit_city_p0_test_variant_evidence(%s,%s,%s,%s,%s)"
    review="SELECT marketplace.review_city_p0_test_variant_evidence(%s,%s,%s,%s)"
    publish="SELECT marketplace.publish_city_p0_test_variant(%s,%s,%s,%s)"
    revoke="SELECT marketplace.revoke_city_p0_test_variant_evidence(%s,%s,%s)"
    current="SELECT marketplace.city_p0_test_variant_evidence_is_current(%s)"
    evidence=dict(origin_ref="QA-ORIGIN-1",specification_ref="QA-REFERENCE-2",
                  compliance_ref="QA-COMPLIANCE-1",media_ref="QA-MEDIA-1",
                  rights_ref="QA-RIGHTS-1",handling_ref="QA-HANDLING-1")
    counts="""SELECT (SELECT count(*) FROM marketplace.public_catalogue),
       (SELECT count(*) FROM marketplace.inventory_lots),(SELECT count(*) FROM marketplace.inventory_movements),
       (SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.payments)"""
    before=db.execute(counts).fetchone()

    def actor(user):
        db.execute("SET LOCAL ROLE authenticated")
        db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(user),))

    def scalar(query,params=()):
        return db.execute(query,params).fetchone()[0]

    def deny(query,params,code,reason=None):
        with db.transaction(force_rollback=True):
            try:
                db.execute(query,params)
            except psycopg.Error as exc:
                assert exc.sqlstate==code,repr(exc)
                assert reason is None or exc.diag.message_primary==reason,repr(exc)
            else:
                raise AssertionError(f"Expected denial: {reason}")

    with db.transaction(force_rollback=True):
        db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s),(%s),(%s),(%s)',(seller,reviewer,ops,other))
        db.execute("""INSERT INTO marketplace.platform_roles(user_id,platform_role)
            VALUES (%s,'VERIFIER'),(%s,'OPERATIONS_ADMIN'),(%s,'OPERATIONS_ADMIN')""",(reviewer,reviewer,ops))
        family=scalar("""INSERT INTO marketplace.catalogue_families
            (family_name,category_code,category_group,record_class)
            VALUES ('Synthetic handloom','ART','handicraft','OWNER_SUPPLIED_PROFILE') RETURNING id""")
        actor(seller)
        intake=scalar("SELECT marketplace.submit_my_franchise_p0_intake('SELLER',%s,true)",(uuid4(),))["intake_id"]
        scalar("SELECT marketplace.accept_my_franchise_p0_seller_agreement(%s,'P0-SELLER-1',true)",(intake,))
        actor(reviewer)
        scalar("SELECT marketplace.start_franchise_p0_intake_review(%s,%s)",(intake,uuid4()))
        scalar("SELECT marketplace.review_city_p0_test_seller(%s,%s,'APPROVE',true)",(intake,uuid4()))
        actor(ops)
        scalar("SELECT marketplace.admit_city_p0_test_seller(%s,%s,true)",(intake,uuid4()))
        site=scalar("SELECT marketplace.approve_city_p0_test_seller_draft_site(%s,%s,true)",(intake,uuid4()))["location_id"]
        draft=uuid4()
        actor(seller)
        scalar("""SELECT (marketplace.save_listing_draft_revision(%s,%s,%s,0,
          'Variant A 2 piece; Variant B 1 set','QA-REFERENCE-2',true)).revision""",(draft,site,family))
        actor(reviewer)
        scalar("""SELECT (marketplace.review_listing_draft_revision(%s,1,'REVIEWED',
          'Synthetic dimensions reviewed')).decision""",(draft,))
        actor(ops)
        materialize="SELECT marketplace.materialize_city_p0_test_variant_draft(%s,1,%s,%s,%s,%s,true)"
        first=scalar(materialize,(draft,"Variant A",2,"piece",uuid4()))
        second=scalar(materialize,(draft,"Variant B",1,"set",uuid4()))
        listing,sku=first["listing_id"],first["sku_id"]
        evidence_key=uuid4()
        db.execute("SET LOCAL ROLE anonymous")
        deny(submit,(listing,evidence_key,Jsonb(evidence),Decimal("125.50"),True),"42501")
        actor(other)
        deny(submit,(listing,evidence_key,Jsonb(evidence),Decimal("125.50"),True),
             "42501","city_p0_variant_evidence_author_required")
        actor(seller)
        deny(submit,(listing,evidence_key,Jsonb(evidence),Decimal("125.501"),True),
             "22023","city_p0_variant_evidence_confirmation_required")
        deny(submit,(listing,evidence_key,Jsonb(dict(evidence,media_ref="https://actual.invalid")),125,True),
             "22023","city_p0_variant_evidence_reference_required")
        deny(submit,(listing,evidence_key,Jsonb(dict(evidence,specification_ref="QA-WRONG-SPEC")),125,True),
             "55000","city_p0_variant_evidence_specification_mismatch")
        arguments=(listing,evidence_key,Jsonb(evidence),Decimal("125.50"),True)
        first_submit=scalar(submit,arguments)
        assert scalar(submit,arguments)==dict(first_submit,replayed=True)
        sid=first_submit["submission_id"]
        deny(submit,(listing,evidence_key,Jsonb(evidence),130,True),"22023","city_p0_variant_evidence_replay_conflict")
        deny(review,(listing,sid,uuid4(),True),"42501","city_p0_variant_evidence_independent_reviewer_required")
        actor(ops)
        deny(publish,(listing,sid,uuid4(),True),"55000","city_p0_variant_publication_review_required")
        actor(reviewer)
        review_arguments=(listing,sid,uuid4(),True)
        checked=scalar(review,review_arguments)
        assert scalar(review,review_arguments)==dict(checked,replayed=True)
        deny(publish,(listing,sid,uuid4(),True),"42501","city_p0_variant_publication_independent_operations_required")
        deny(current,(listing,),"42501")
        db.execute("RESET ROLE")
        assert scalar(current,(listing,)) is True
        assert db.execute(counts).fetchone()==before
        db.execute("UPDATE marketplace.product_media SET rights_status='EXPIRED' WHERE product_sku_id=%s",(sku,))
        assert scalar(current,(listing,)) is False
        actor(ops)
        publication_arguments=(listing,sid,uuid4(),True)
        deny(publish,publication_arguments,"55000","city_p0_variant_evidence_not_current")
        db.execute("RESET ROLE")
        db.execute("UPDATE marketplace.product_media SET rights_status='CLEARED' WHERE product_sku_id=%s",(sku,))
        actor(ops)
        published=scalar(publish,publication_arguments)
        assert scalar(publish,publication_arguments)==dict(published,replayed=True)
        db.execute("RESET ROLE")
        assert scalar(current,(listing,)) is True
        assert db.execute("SELECT listing_status,unit_price FROM marketplace.seller_listings WHERE id=%s",(listing,)).fetchone()==("PUBLISHED",Decimal("125.50"))
        assert scalar("SELECT product_status FROM marketplace.product_skus WHERE id=%s",(sku,))=="ACTIVE"
        assert scalar("SELECT count(*) FROM marketplace.price_history WHERE seller_listing_id=%s",(listing,))==1
        assert db.execute(counts).fetchone()==before
        # Isolated stocked + routed fixture: revoke the exact authority and
        # prove the actual public view loses this SKU, without mutating stock
        # or any unrelated canonical listing. Each scenario rolls back.
        with db.transaction(force_rollback=True):
            org,origin= db.execute("SELECT organisation_id,origin_claim_id FROM marketplace.seller_listings WHERE id=%s",(listing,)).fetchone()
            independent_location=scalar("""INSERT INTO marketplace.inventory_locations
              (organisation_id,location_name,district,location_status)
              VALUES (%s,'QA independent route','Ujjain','ACTIVE') RETURNING id""",(org,))
            lot=scalar("""INSERT INTO marketplace.inventory_lots
              (organisation_id,product_sku_id,inventory_location_id,lot_code,quantity_received,quantity_available,lot_status)
              VALUES (%s,%s,%s,'QA-REVOCATION-ROUTED',2,2,'AVAILABLE') RETURNING id""",(org,sku,independent_location))
            service=scalar("""INSERT INTO marketplace.service_areas
              (organisation_id,district,pincode,service_status,daily_capacity)
              VALUES (%s,'Ujjain','456001','ACTIVE',10) RETURNING id""",(org,))
            scalar("""INSERT INTO marketplace.fulfilment_routes
              (inventory_location_id,service_area_id,route_status,distance_m,eta_minutes,packaging_verified)
              VALUES (%s,%s,'VERIFIED',100,10,true) RETURNING id""",(independent_location,service))
            unrelated_sku=scalar("""INSERT INTO marketplace.product_skus
              (sku_code,product_name,category_code,product_status) VALUES (%s,'Unrelated synthetic SKU','ART','ACTIVE') RETURNING id""",
              ("QA-UNRELATED-"+uuid4().hex,))
            unrelated_listing=scalar("""INSERT INTO marketplace.seller_listings
              (organisation_id,product_sku_id,origin_claim_id,listing_status,unit_price)
              VALUES (%s,%s,%s,'PUBLISHED',10) RETURNING id""",(org,unrelated_sku,origin))
            lot_before=db.execute("SELECT quantity_received,quantity_available,lot_status FROM marketplace.inventory_lots WHERE id=%s",(lot,)).fetchone()

            def visible():
                db.execute("SET LOCAL ROLE anonymous")
                result=scalar("SELECT count(*) FROM marketplace.public_catalogue WHERE product_sku_id=%s",(sku,))
                db.execute("RESET ROLE")
                return result

            def assert_suspended():
                assert scalar(current,(listing,)) is False
                assert visible()==0
                assert scalar("SELECT product_status FROM marketplace.product_skus WHERE id=%s",(sku,))=="SUSPENDED"
                assert scalar("SELECT listing_status FROM marketplace.seller_listings WHERE id=%s",(listing,))=="SUSPENDED"
                assert scalar("SELECT product_status FROM marketplace.product_skus WHERE id=%s",(unrelated_sku,))=="ACTIVE"
                assert scalar("SELECT listing_status FROM marketplace.seller_listings WHERE id=%s",(unrelated_listing,))=="PUBLISHED"
                assert db.execute("SELECT quantity_received,quantity_available,lot_status FROM marketplace.inventory_lots WHERE id=%s",(lot,)).fetchone()==lot_before
                assert scalar("SELECT count(*) FROM marketplace.audit_events WHERE target_id=%s AND action='CITY_P0_SYNTHETIC_VARIANT_AUTHORITY_LOST'",(listing,))==1

            scenarios=(
                ("UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s AND platform_role='VERIFIER'",(reviewer,),
                 "UPDATE marketplace.platform_roles SET revoked_at=NULL WHERE user_id=%s AND platform_role='VERIFIER'"),
                ("DELETE FROM marketplace.platform_roles WHERE user_id=%s AND platform_role='VERIFIER'",(reviewer,),None),
                ("UPDATE marketplace.listing_draft_site_access SET revoked_at=clock_timestamp() WHERE location_id=%s AND user_id=%s AND capability='REVIEWER'",(site,reviewer),
                 "UPDATE marketplace.listing_draft_site_access SET revoked_at=NULL WHERE location_id=%s AND user_id=%s AND capability='REVIEWER'"),
                ("DELETE FROM marketplace.listing_draft_site_access WHERE location_id=%s AND user_id=%s AND capability='REVIEWER'",(site,reviewer,),None),
                ("UPDATE marketplace.listing_draft_site_access SET revoked_at=clock_timestamp() WHERE location_id=%s AND user_id=%s AND capability='AUTHOR'",(site,seller,),None),
                ("UPDATE marketplace.organisation_members SET membership_status='SUSPENDED' WHERE organisation_id=%s AND user_id=%s",(org,seller,),None),
                ("DELETE FROM marketplace.organisation_members WHERE organisation_id=%s AND user_id=%s",(org,seller,),None),
                ("UPDATE marketplace.inventory_locations SET location_status='SUSPENDED' WHERE id=%s",(site,),None),
            )
            assert visible()==1
            for query,params,restore in scenarios:
                with db.transaction(force_rollback=True):
                    db.execute(query,params)
                    assert_suspended()
                    if restore:
                        db.execute(restore,params)
                        assert_suspended()  # regrant alone never republishes
                assert visible()==1
                assert scalar(current,(listing,)) is True
        assert db.execute(counts).fetchone()==before
        assert scalar(current,(listing,)) is True
        actor(reviewer)
        revocation_arguments=(listing,uuid4(),True)
        revoked=scalar(revoke,revocation_arguments)
        assert scalar(revoke,revocation_arguments)==dict(revoked,replayed=True)
        db.execute("RESET ROLE")
        assert scalar(current,(listing,)) is False
        assert scalar("SELECT listing_status FROM marketplace.seller_listings WHERE id=%s",(listing,))=="SUSPENDED"
        assert scalar("SELECT product_status FROM marketplace.product_skus WHERE id=%s",(sku,))=="SUSPENDED"
        actor(ops)
        deny(publish,publication_arguments,"55000","city_p0_variant_evidence_not_current")
        actor(seller)
        scalar("""SELECT (marketplace.save_listing_draft_revision(%s,%s,%s,1,
            'Variant A and B changed','QA-REFERENCE-3',true)).revision""",(draft,site,family))
        db.execute("RESET ROLE")
        assert scalar("SELECT listing_status FROM marketplace.seller_listings WHERE id=%s",(second["listing_id"],))=="SUSPENDED"
        for table in ("city_p0_test_variant_evidence_submissions","city_p0_test_variant_evidence_reviews",
                      "city_p0_test_variant_publications","city_p0_test_variant_evidence_revocations"):
            assert scalar(f"SELECT count(*) FROM marketplace.{table}")==1
        assert db.execute(counts).fetchone()==before
    assert db.execute(counts).fetchone()==before
    print("PASS: seller evidence/price, independent verifier and operations publication, replay, evidence change denial, stocked/routed authority-loss suspension with stock retained, revocation and stale draft suspension; zero commerce")
