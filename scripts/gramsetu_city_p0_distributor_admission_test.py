"""Synthetic role-separated distributor admission; all fixture writes roll back."""
from uuid import uuid4
import psycopg


def exercise_city_p0_distributor_admission(db):
    applicant, verifier, ops, outsider = (uuid4() for _ in range(4))
    submit = "SELECT marketplace.submit_my_franchise_p0_intake(%s,%s,true)"
    read = "SELECT marketplace.read_my_city_p0_distributor_admission()"
    terms = "SELECT marketplace.accept_my_city_p0_test_distributor_terms(%s,%s,%s)"
    review = "SELECT marketplace.review_city_p0_test_distributor(%s,%s,%s,true)"
    admit = "SELECT marketplace.admit_city_p0_test_distributor(%s,%s,%s)"
    queue = "SELECT marketplace.list_city_p0_test_distributor_queue()"
    counts = """SELECT (SELECT count(*) FROM marketplace.seller_profiles),(SELECT count(*) FROM marketplace.partner_profiles),(SELECT count(*) FROM marketplace.inventory_locations),(SELECT count(*) FROM marketplace.product_skus),
    (SELECT count(*) FROM marketplace.seller_listings),(SELECT count(*) FROM marketplace.inventory_lots),
    (SELECT count(*) FROM marketplace.inventory_movements),(SELECT count(*) FROM marketplace.service_areas),
    (SELECT count(*) FROM marketplace.partner_pickup_site_approvals),(SELECT count(*) FROM marketplace.franchise_sandbox_pickup_counter_assignments),
    (SELECT count(*) FROM marketplace.inventory_transfer_routes),(SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.payments)"""
    def val(sql, args=()):
        return db.execute(sql,args).fetchone()[0]
    def actor(user):
        db.execute("SET LOCAL ROLE authenticated")
        db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(user),))
    def deny(sql,args,code,reason=None):
        with db.transaction(force_rollback=True):
            try:db.execute(sql,args)
            except psycopg.Error as e:
                assert e.sqlstate==code,repr(e)
                assert reason is None or (e.diag.message_primary or str(e))==reason,repr(e)
            else:raise AssertionError("Expected denial "+sql)
    initial=db.execute(counts).fetchone()
    with db.transaction(force_rollback=True):
        db.execute('INSERT INTO neon_auth."user"(id) VALUES(%s),(%s),(%s),(%s)',(applicant,verifier,ops,outsider))
        db.execute("""INSERT INTO marketplace.platform_roles(user_id,platform_role)
        VALUES(%s,'VERIFIER'),(%s,'OPERATIONS_ADMIN'),(%s,'OPERATIONS_ADMIN'),(%s,'VERIFIER'),(%s,'OPERATIONS_ADMIN')""",
        (verifier,verifier,ops,applicant,applicant))
        db.execute("SET LOCAL ROLE anonymous")
        deny(read,(),"42501")
        actor(applicant)
        f=val(submit,("DISTRIBUTOR",uuid4()))["intake_id"]
        seller=val(submit,("SELLER",uuid4()))["intake_id"]
        franchise=val(submit,("FRANCHISE",uuid4()))["intake_id"]
        assert val(read)["intake_id"]==f
        for other in (seller,franchise):
            deny(terms,(other,"P0-DISTRIBUTOR-1",True),"42501")
        deny(terms,(f,"P0-SELLER-1",True),"22023")
        deny(terms,(f,"P0-DISTRIBUTOR-1",False),"22023")
        deny(review,(f,uuid4(),"APPROVE"),"42501")
        deny(admit,(f,uuid4(),True),"42501")
        actor(outsider)
        assert val(read) is None
        deny(queue,(),"42501")
        deny(terms,(f,"P0-DISTRIBUTOR-1",True),"42501")
        deny("SELECT * FROM marketplace.city_p0_distributor_admissions",(),"42501")
        actor(verifier)
        rows=val(queue)
        assert len(rows)==1 and rows[0]["intake_id"]==f and rows[0]["can_start_review"] and not rows[0]["can_admit"]
        val("SELECT marketplace.start_franchise_p0_intake_review(%s,%s)",(f,uuid4()))
        for other in (seller,franchise):
            deny(review,(other,uuid4(),"APPROVE"),"42501")
        review_id=uuid4()
        val(review,(f,review_id,"APPROVE"))
        deny(admit,(f,uuid4(),True),"42501","city_distributor_independent_review_required")
        actor(ops)
        row=val(queue)[0]
        assert row["distributor_state"]=="DISTRIBUTOR_TERMS_PENDING" and row["can_admit"] is False
        deny(admit,(f,uuid4(),True),"55000","city_distributor_terms_required")
        actor(applicant)
        accepted=val(terms,(f,"P0-DISTRIBUTOR-1",True))
        assert accepted["terms_version"]=="P0-DISTRIBUTOR-1"
        assert val(terms,(f,"P0-DISTRIBUTOR-1",True))==accepted
        db.execute("RESET ROLE")
        db.execute("UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s AND platform_role='VERIFIER'",(verifier,))
        actor(ops)
        deny(admit,(f,uuid4(),True),"42501","city_distributor_independent_review_required")
        db.execute("RESET ROLE")
        db.execute("UPDATE marketplace.platform_roles SET revoked_at=NULL WHERE user_id=%s AND platform_role='VERIFIER'",(verifier,))
        actor(ops)
        row=val(queue)[0]
        assert row["distributor_state"]=="DISTRIBUTOR_OPERATIONS_PENDING" and row["can_admit"] is True
        req=uuid4()
        deny(admit,(f,req,False),"22023")
        admitted=val(admit,(f,req,True))
        row=val(queue)[0]
        assert row["distributor_state"]=="DISTRIBUTOR_PENDING" and row["can_admit"] is False
        assert admitted["activation_pending"] and admitted["synthetic_only"] and not admitted["replayed"]
        assert val(admit,(f,req,True))==dict(admitted,replayed=True)
        deny(admit,(f,uuid4(),True),"22023")
        deny(admit,(seller,uuid4(),True),"42501")
        deny(admit,(franchise,uuid4(),True),"42501")
        actor(applicant)
        status=val(read)
        assert status["organisation_status"]=="UNDER_REVIEW" and status["membership_status"]=="INVITED"
        assert status["distributor_capability_pending"] is True and "partner_profile_id" not in status and "location_id" not in status
        assert status["organisation_id"]==admitted["organisation_id"]
        deny("UPDATE marketplace.organisation_members SET membership_status='ACTIVE' WHERE organisation_id=%s",(admitted['organisation_id'],),"42501")
        actor(outsider)
        assert val(read) is None
        db.execute("RESET ROLE")
        assert db.execute(counts).fetchone()==initial
        assert val("SELECT count(*) FROM marketplace.city_p0_distributor_admissions WHERE intake_id=%s",(f,))==1
        assert val("SELECT count(*) FROM marketplace.partner_profiles WHERE organisation_id=%s",(admitted["organisation_id"],))==0
        assert val("SELECT count(*) FROM marketplace.inventory_locations WHERE organisation_id=%s",(admitted["organisation_id"],))==0
        assert val("SELECT organisation_type FROM marketplace.organisations WHERE id=%s",(admitted["organisation_id"],))=="LOCAL_PARTNER"
        actor(verifier)
        val(review,(f,uuid4(),"REJECT"))
        assert val(queue)[0]["distributor_state"]=="DISTRIBUTOR_SUSPENDED"
        actor(applicant)
        status=val(read)
        assert status["intake_status"]=="REJECTED"
        assert {status[k] for k in ("organisation_status","membership_status")}=={"SUSPENDED"}
        deny(terms,(f,"P0-DISTRIBUTOR-1",True),"42501")
        actor(ops)
        deny(admit,(f,req,True),"55000")
        db.execute("RESET ROLE")
        assert db.execute(counts).fetchone()==initial
    assert db.execute(counts).fetchone()==initial
    print("PASS: disposable synthetic distributor pending generic org/invited operator only (no partner/location); independent reviewer, terms, replay, role isolation, rejection; no commercial or stock/route/payment records")
