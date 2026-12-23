"""Disposable City MVP seller admission -> canonical draft site -> reviewed draft regression.

Call exercise_city_p0_seller_draft_site(db) after 0127–0129 and 0032–0036 are applied.
All data, including permissions and review history, rolls back; no commercial rows.
"""
from uuid import uuid4

import psycopg


def exercise_city_p0_seller_draft_site(db):
    seller, reviewer, ops, stranger = (uuid4() for _ in range(4))
    submit = "SELECT marketplace.submit_my_franchise_p0_intake('SELLER',%s,true)"
    terms = "SELECT marketplace.accept_my_franchise_p0_seller_agreement(%s,'P0-SELLER-1',true)"
    review = "SELECT marketplace.review_city_p0_test_seller(%s,%s,%s,true)"
    admit = "SELECT marketplace.admit_city_p0_test_seller(%s,%s,true)"
    activate = "SELECT marketplace.approve_city_p0_test_seller_draft_site(%s,%s,true)"
    roster = "SELECT location_id FROM marketplace.list_my_listing_draft_sites(%s)"
    search_families = "SELECT family_id FROM marketplace.search_city_p0_listing_families(%s,%s,20)"
    save = "SELECT (marketplace.save_listing_draft_revision(%s,%s,%s,%s,%s,%s,%s)).revision"
    verdict = "SELECT (marketplace.review_listing_draft_revision(%s,%s,%s,%s)).decision"
    queue = "SELECT draft_id,draft_status FROM marketplace.list_listing_draft_queue(%s,%s)"
    current = "SELECT revision,review_decision FROM marketplace.read_current_listing_draft(%s)"
    counts = """SELECT (SELECT count(*) FROM marketplace.product_skus),
        (SELECT count(*) FROM marketplace.seller_listings),(SELECT count(*) FROM marketplace.origin_claims),
        (SELECT count(*) FROM marketplace.inventory_lots),(SELECT count(*) FROM marketplace.inventory_movements),
        (SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.payments)"""
    before = db.execute(counts).fetchone()

    def as_user(actor):
        db.execute("SET LOCAL ROLE authenticated")
        db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(actor),))

    def deny(sql, params, code, message=None):
        with db.transaction(force_rollback=True):
            try:
                db.execute(sql,params)
            except psycopg.Error as error:
                assert error.sqlstate == code, repr(error)
                assert message is None or error.diag.message_primary == message, repr(error)
            else:
                raise AssertionError(f"Expected denial: {message}")

    with db.transaction(force_rollback=True):
        db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s),(%s),(%s),(%s)',
                   (seller,reviewer,ops,stranger))
        db.execute("""INSERT INTO marketplace.platform_roles(user_id,platform_role)
          VALUES (%s,'VERIFIER'),(%s,'OPERATIONS_ADMIN'),(%s,'OPERATIONS_ADMIN'),(%s,'VERIFIER')""",
                   (reviewer,reviewer,ops,stranger))
        family, = db.execute("""INSERT INTO marketplace.catalogue_families
          (family_name,category_code,category_group,record_class)
          VALUES ('Synthetic handloom draft reference','ART','handicraft','OWNER_SUPPLIED_PROFILE') RETURNING id""").fetchone()

        db.execute("""INSERT INTO marketplace.catalogue_families(family_name,category_code,category_group,record_class,family_status)
          VALUES ('Synthetic handloom service','services','services','OWNER_SUPPLIED_PROFILE','DISCOVERY_ONLY'),
            ('Synthetic handloom archive','ART','handicraft','OWNER_SUPPLIED_PROFILE','ARCHIVED')""")
        db.execute("SET LOCAL ROLE anonymous")
        deny(activate,(uuid4(),uuid4()),"42501")
        as_user(seller)
        intake = db.execute(submit,(uuid4(),)).fetchone()[0]["intake_id"]
        db.execute(terms,(intake,))
        assert db.execute(roster,("AUTHOR",)).fetchall() == []
        activation_id = uuid4()
        deny(activate,(intake,activation_id),"42501","city_p0_draft_site_operations_required")
        as_user(reviewer)
        db.execute("SELECT marketplace.start_franchise_p0_intake_review(%s,%s)",(intake,uuid4()))
        db.execute(review,(intake,uuid4(),"APPROVE"))
        as_user(ops)
        deny(activate,(intake,activation_id),"55000","city_p0_draft_site_admission_required")
        admission = db.execute(admit,(intake,uuid4())).fetchone()[0]
        deny("SELECT marketplace.approve_city_p0_test_seller_draft_site(%s,%s,false)",
             (intake,activation_id),"22023","city_p0_draft_site_confirmation_required")
        as_user(reviewer)
        deny(activate,(intake,activation_id),"42501","city_p0_draft_site_independent_reviewer_required")
        db.execute("RESET ROLE")
        db.execute("UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s AND platform_role='VERIFIER'",(reviewer,))
        as_user(ops)
        deny(activate,(intake,activation_id),"42501","city_p0_draft_site_independent_reviewer_required")
        db.execute("RESET ROLE")
        db.execute("UPDATE marketplace.platform_roles SET revoked_at=NULL WHERE user_id=%s AND platform_role='VERIFIER'",(reviewer,))
        as_user(ops)
        first, = db.execute(activate,(intake,activation_id)).fetchone()
        assert first["synthetic_only"] and not first["replayed"]
        assert db.execute(activate,(intake,activation_id)).fetchone() == (dict(first,replayed=True),)
        deny(activate,(intake,uuid4()),"22023","city_p0_draft_site_already_recorded")
        location = first["location_id"]
        assert db.execute(roster,("AUTHOR",)).fetchall() == []
        assert db.execute(roster,("REVIEWER",)).fetchall() == []
        as_user(stranger)
        assert db.execute(roster,("REVIEWER",)).fetchall() == []
        deny(queue,(location,"REVIEWER"),"42501","listing_draft_unavailable")
        deny(search_families,(location,"handloom"),"42501","listing_draft_unavailable")
        deny("SELECT intake_id FROM marketplace.city_p0_seller_draft_sites",(),"42501")
        as_user(seller)
        assert str(db.execute(roster,("AUTHOR",)).fetchone()[0]) == location
        assert db.execute(roster,("REVIEWER",)).fetchall() == []
        assert db.execute(search_families,(location,"handloom")).fetchall() == [(family,)]
        deny(search_families,(location,""),"22023","city_p0_listing_family_search_invalid")
        draft = uuid4()
        args = (draft,location,family,0,"Two synthetic handloom variants; no price or stock","QA-REFERENCE-1",True)
        assert db.execute(save,args).fetchone() == (1,)
        assert db.execute(save,args).fetchone() == (1,)
        deny(verdict,(draft,1,"REVIEWED","Not a self-review"),"42501","listing_draft_unavailable")
        as_user(stranger)
        assert db.execute(current,(draft,)).fetchall() == []
        deny(verdict,(draft,1,"REVIEWED",None),"42501","listing_draft_unavailable")
        as_user(reviewer)
        assert str(db.execute(roster,("REVIEWER",)).fetchone()[0]) == location
        assert db.execute(roster,("AUTHOR",)).fetchall() == []
        assert db.execute(queue,(location,"REVIEWER")).fetchall() == [(draft,"SUBMITTED")]
        assert db.execute("SELECT specificationS,evidence_reference FROM marketplace.read_listing_review_revision(%s,%s,1)",
                          (location,draft)).fetchone() == (args[4],args[5])
        deny(save,(uuid4(),location,family,0,"Unauthorized author","QA-REF",True),"42501","listing_draft_unavailable")
        assert db.execute(verdict,(draft,1,"NEEDS_INFORMATION","Clarify dimensions")).fetchone() == ("NEEDS_INFORMATION",)
        as_user(seller)
        assert db.execute(current,(draft,)).fetchone() == (1,"NEEDS_INFORMATION")
        corrected = (draft,location,family,1,"Variant A 20 cm; B 40 cm","QA-REFERENCE-2",True)
        assert db.execute(save,corrected).fetchone() == (2,)
        as_user(reviewer)
        assert db.execute(queue,(location,"REVIEWER")).fetchall() == [(draft,"SUBMITTED")]
        assert db.execute(verdict,(draft,2,"REVIEWED","Synthetic review completed")).fetchone() == ("REVIEWED",)
        assert db.execute(queue,(location,"REVIEWER")).fetchall() == []
        as_user(seller)
        assert db.execute(current,(draft,)).fetchone() == (2,"REVIEWED")
        db.execute("RESET ROLE")
        assert db.execute(counts).fetchone() == before
        assert db.execute("SELECT organisation_id FROM marketplace.inventory_locations WHERE id=%s",(location,)).fetchone()[0].hex == admission["organisation_id"].replace("-","")
        # The reviewed v2 can create two distinct canonical draft variants,
        # but cannot set price, verify origin, add stock or enter public catalogue.
        materialize = "SELECT marketplace.materialize_city_p0_test_variant_draft(%s,%s,%s,%s,%s,%s,true)"
        variant_args=(draft,2,"Variant A",1,"piece",uuid4())
        variant_queue="SELECT draft_id,revision,variants FROM marketplace.list_city_p0_test_reviewed_variant_queue(20)"
        as_user(seller)
        deny(variant_queue,(),"42501","city_p0_variant_operations_required")
        deny(materialize,variant_args,"42501","city_p0_variant_operations_required")
        as_user(reviewer)
        assert db.execute(variant_queue).fetchall()==[]
        deny(materialize,variant_args,"42501","city_p0_variant_independent_operations_required")
        as_user(ops)
        assert db.execute(variant_queue).fetchall()==[(draft,2,[])]
        deny(materialize,(draft,1,*variant_args[2:]),"55000","city_p0_variant_revision_stale")
        deny(materialize,(draft,2,"Not reviewed",*variant_args[3:]),"55000","city_p0_variant_not_in_reviewed_draft")
        v1,=db.execute(materialize,variant_args).fetchone()
        assert v1["synthetic_only"] and not v1["sale_ready"] and not v1["replayed"]
        assert db.execute(materialize,variant_args).fetchone()==(dict(v1,replayed=True),)
        deny(materialize,(*variant_args[:-1],uuid4()),"22023","city_p0_variant_replay_conflict")
        v2,=db.execute(materialize,(draft,2,"B 40 cm",2,"set",uuid4())).fetchone()
        assert v2["sku_id"]!=v1["sku_id"] and v2["listing_id"]!=v1["listing_id"]
        queue_row,=db.execute(variant_queue).fetchall()
        assert queue_row[:2]==(draft,2) and {v["sku_id"] for v in queue_row[2]}=={v1["sku_id"],v2["sku_id"]}
        db.execute("RESET ROLE")
        after_variants=tuple(n+2 if i<3 else n for i,n in enumerate(before))
        assert db.execute(counts).fetchone()==after_variants
        skus=[v1["sku_id"],v2["sku_id"]]
        assert db.execute("""SELECT product_status,net_quantity::integer FROM marketplace.product_skus
            WHERE id IN (%s,%s) ORDER BY net_quantity""",tuple(skus)).fetchall()==[("DRAFT",1),("DRAFT",2)]
        assert db.execute("""SELECT count(*) FROM marketplace.product_specifications WHERE product_sku_id IN (%s,%s)
            AND reviewed_status='PENDING'""",tuple(skus)).fetchone()==(2,)
        assert db.execute("""SELECT count(*) FROM marketplace.seller_listings WHERE product_sku_id IN (%s,%s)
            AND listing_status='DRAFT' AND unit_price IS NULL""",tuple(skus)).fetchone()==(2,)
        assert db.execute("""SELECT count(*) FROM marketplace.origin_claims WHERE product_sku_id IN (%s,%s)
            AND claim_status='SUBMITTED'""",tuple(skus)).fetchone()==(2,)
        assert db.execute("SELECT count(*) FROM marketplace.producer_sites WHERE organisation_id=%s",(admission["organisation_id"],)).fetchone()==(1,)
        assert db.execute("SELECT count(*) FROM marketplace.public_catalogue WHERE product_sku_id IN (%s,%s)",tuple(skus)).fetchone()==(0,)
        as_user(reviewer)
        db.execute(review,(intake,uuid4(),"REJECT"))
        assert db.execute(roster,("REVIEWER",)).fetchall() == []
        assert db.execute(current,(draft,)).fetchall() == []
        as_user(seller)
        assert db.execute(roster,("AUTHOR",)).fetchall() == []
        assert db.execute(current,(draft,)).fetchall() == []
        deny(save,(uuid4(),location,family,0,"No longer authorized","QA-REF",True),"42501","listing_draft_unavailable")
        as_user(ops)
        deny(activate,(intake,activation_id),"55000","city_p0_draft_site_admission_required")
        deny(materialize,variant_args,"42501","city_p0_variant_draft_unavailable")
        assert db.execute(variant_queue).fetchall()==[]
        db.execute("RESET ROLE")
        assert db.execute("SELECT location_status FROM marketplace.inventory_locations WHERE id=%s",(location,)).fetchone() == ("SUSPENDED",)
        assert db.execute("SELECT count(*),count(revoked_at) FROM marketplace.listing_draft_site_access WHERE location_id=%s",(location,)).fetchone() == (2,2)
        assert db.execute("SELECT count(*) FROM marketplace.listing_draft_revisions WHERE draft_id=%s",(draft,)).fetchone() == (2,)
        assert db.execute("SELECT count(*) FROM marketplace.listing_draft_reviews WHERE draft_id=%s",(draft,)).fetchone() == (2,)
        assert db.execute(counts).fetchone() == after_variants
        assert db.execute("SELECT count(*) FROM marketplace.audit_events WHERE target_id=%s AND action='CITY_P0_SYNTHETIC_DRAFT_SITE_APPROVED'",(location,)).fetchone() == (1,)
    assert db.execute(counts).fetchone() == before
    print("PASS: synthetic admitted seller site, independent draft creation/correction/review, scoped denial, idempotency and revocation; two canonical draft variants only, no sellable stock or payments")
