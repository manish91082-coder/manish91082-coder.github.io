"""Actual-capable actor activation, only rollback synthetic fixtures."""
from uuid import uuid4
from hashlib import sha256
import psycopg
from psycopg.types.json import Jsonb


def exercise_city_commercial_actor_activation(db):
    buyer, applicant, verifier, ops, stranger=(uuid4() for _ in range(5))
    notice="GRAMSETU-REGISTRATION-PRIVACY-1.0"
    consent={"privacy_notice_version":notice,"application_processing":True,"accuracy_declaration":True,"approval_boundary_acknowledged":True}
    digest=lambda x:sha256(("synthetic activation QA "+x).encode()).hexdigest()
    submit="SELECT marketplace.submit_city_commercial_enrollment(%s,%s,%s,%s,%s,%s,%s,true)"
    buyer_activate="SELECT marketplace.activate_my_city_commercial_buyer(%s,%s,%s)"
    business_activate="SELECT marketplace.activate_city_commercial_business_role(%s,%s,%s)"
    read="SELECT marketplace.read_my_city_commercial_actor_activations()"
    counts="""SELECT (SELECT count(*) FROM marketplace.inventory_lots),(SELECT count(*) FROM marketplace.inventory_movements),
      (SELECT count(*) FROM marketplace.seller_listings),(SELECT count(*) FROM marketplace.service_areas),
      (SELECT count(*) FROM marketplace.fulfilment_routes),(SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.payments)"""
    before=db.execute(counts).fetchone()
    def val(sql,args=()):return db.execute(sql,args).fetchone()[0]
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
    def payload(role):
        kind={"SELLER":"SELLER","PRODUCER":"SHG","FRANCHISE":"FRANCHISE_OPERATOR","DISTRIBUTOR":"LOCAL_PARTNER"}[role]
        profile={"partner_type":"DISTRIBUTOR"} if role=="DISTRIBUTOR" else ({"producer_type":"SHG","activity_types":["MADE","PACKED"]} if role=="PRODUCER" else {})
        return {"application_type":"PARTNER" if role=="DISTRIBUTOR" else role,"schema_version":"gramsetu-registration/1.2","client_state":"SUBMITTED",
          "organisation":{"organisation_type":kind,"public_name":"QA synthetic "+role},
          "applicant":{"representative_name":"QA synthetic"},
          "operating_site":{"site_name":"QA synthetic site "+role,"village":"QA synthetic village","state":"Madhya Pradesh","district":"Ujjain","pincode":"456001"},
          "profile":profile,"evidence":{"upload_status":"NOT_ENABLED_PRIVATE_EVIDENCE_REQUIRED"},
          "consent":{"notice_version":notice,"application_processing":True,"accuracy_declaration":True,"approval_boundary_acknowledged":True}}
    def proof(eid,user,role):
        return val("""INSERT INTO marketplace.city_commercial_identity_proofs(enrollment_id,verified_user_id,identity_manifest_sha256,private_identity_reference,verified_at,expires_at)
          VALUES(%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id""",(eid,user,digest(role+" identity"),uuid4()))
    with db.transaction(force_rollback=True):
        db.execute('INSERT INTO neon_auth."user"(id) VALUES(%s),(%s),(%s),(%s),(%s)',(buyer,applicant,verifier,ops,stranger))
        db.execute("""INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'VERIFIER'),(%s,'OPERATIONS_ADMIN'),(%s,'OPERATIONS_ADMIN'),(%s,'OPERATIONS_ADMIN')""",(verifier,verifier,ops,applicant))
        policies={}
        for role in ("BUYER","PRODUCER","SELLER","FRANCHISE","DISTRIBUTOR"):
            terms,privacy=digest(role+" terms"),digest(role+" privacy")
            pid=val("""INSERT INTO marketplace.city_commercial_enrollment_policies(role,terms_version,terms_sha256,privacy_version,privacy_sha256,business_approval_sha256,effective_at,enabled)
              VALUES(%s,'QA-ACTIVATION-1',%s,%s,%s,%s,clock_timestamp(),true) RETURNING id""",(role,terms,notice,privacy,digest(role+" approval")))
            policies[role]=(pid,terms,privacy)
        assert val("SELECT count(*) FROM marketplace.city_commercial_identity_proofs")==0
        actor(buyer)
        eid=val(submit,("BUYER",*policies["BUYER"],None,Jsonb(consent),uuid4()))
        req=uuid4()
        deny(buyer_activate,(eid,req,True),"55000","city_commercial_verified_identity_required")
        deny("INSERT INTO marketplace.city_commercial_identity_proofs(enrollment_id,verified_user_id,identity_manifest_sha256,private_identity_reference,verified_at,expires_at) VALUES(%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 day')",(eid,buyer,digest("bad"),uuid4()),"42501")
        actor(stranger)
        deny(buyer_activate,(eid,req,True),"42501")
        db.execute("RESET ROLE")
        identity=proof(eid,buyer,"BUYER")
        actor(buyer)
        customer=val(buyer_activate,(eid,req,True))
        assert val(buyer_activate,(eid,req,True))==customer
        deny(buyer_activate,(eid,uuid4(),True),"22023")
        assert val(read)[0]["capability_current"] is True
        deny("SELECT marketplace.city_commercial_buyer_is_current(%s)",(customer,),"42501")
        deny("SELECT marketplace.lock_city_commercial_buyer_current(%s)",(customer,),"42501")
        actor(stranger)
        assert val(read)==[]
        db.execute("RESET ROLE")
        assert val("SELECT marketplace.city_commercial_buyer_is_current(%s)",(customer,)) is True
        assert val("SELECT marketplace.lock_city_commercial_buyer_current(%s)",(customer,)) is True
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.city_commercial_identity_proofs SET revoked_at=clock_timestamp() WHERE id=%s",(identity,))
            assert val("SELECT marketplace.city_commercial_buyer_is_current(%s)",(customer,)) is False
            assert val("SELECT marketplace.lock_city_commercial_buyer_current(%s)",(customer,)) is False
        assert val("SELECT marketplace.city_commercial_buyer_is_current(%s)",(customer,)) is True
        enabled={}
        for role in ("PRODUCER","SELLER","FRANCHISE","DISTRIBUTOR"):
            actor(applicant)
            eid=val(submit,(role,*policies[role],Jsonb(payload(role)),Jsonb(consent),uuid4()))
            intake=next(v["intake_id"] for v in val("SELECT marketplace.read_my_city_commercial_enrollments()") if v["enrollment_id"]==str(eid))
            deny(business_activate,(eid,uuid4(),True),"42501")
            actor(verifier)
            val("SELECT marketplace.review_registration(%s,'STARTED_REVIEW','REVIEW_STARTED',%s,'{}'::jsonb)",(intake,uuid4()))
            val("SELECT marketplace.review_registration(%s,'APPROVED_IN_PRINCIPLE','PRELIMINARY_REVIEW_PASSED',%s,'{}'::jsonb)",(intake,uuid4()))
            db.execute("RESET ROLE")
            mf=val("""INSERT INTO marketplace.city_commercial_evidence_manifests(enrollment_id,manifest_sha256,private_storage_reference,expires_at)
              VALUES(%s,%s,%s,clock_timestamp()+interval '1 day') RETURNING id""",(eid,digest(role+" private evidence"),uuid4()))
            actor(verifier)
            val("SELECT marketplace.attest_city_commercial_business_role(%s,%s,%s,true)",(eid,digest(role+" private evidence"),uuid4()))
            actor(ops)
            org=val("SELECT marketplace.bind_city_commercial_pending_role(%s,%s,true)",(eid,uuid4()))
            req=uuid4()
            deny(business_activate,(eid,req,True),"55000","city_commercial_verified_identity_required")
            db.execute("RESET ROLE")
            iproof=proof(eid,applicant,role)
            actor(ops)
            deny(business_activate,(eid,req,True),"55000","city_commercial_exact_site_review_required")
            db.execute("RESET ROLE")
            site=val("""INSERT INTO marketplace.city_commercial_activation_site_reviews(enrollment_id,evidence_manifest_id,verifier_id,site_evidence_sha256,site_name,state,district,village,pincode,verified_at,expires_at)
              VALUES(%s,%s,%s,%s,%s,'Madhya Pradesh','Ujjain','QA synthetic village','456001',clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id""",
              (eid,mf,verifier,digest(role+" site evidence"),"QA synthetic site "+role))
            actor(verifier)
            deny(business_activate,(eid,req,True),"42501","city_commercial_independent_attestation_required")
            actor(ops)
            result=val(business_activate,(eid,req,True))
            assert val(business_activate,(eid,req,True))==result
            deny(business_activate,(eid,uuid4(),True),"22023")
            actor(applicant)
            own=next(v for v in val(read) if v["activation_id"]==result["activation_id"])
            assert own["capability_current"] is True and own["organisation_id"]==str(org)
            actor(stranger);assert val(read)==[]
            db.execute("RESET ROLE")
            assert val("SELECT marketplace.city_commercial_actor_activation_is_current(%s)",(result["activation_id"],)) is True
            if role=="SELLER":
                assert val("SELECT marketplace.city_commercial_seller_is_current(%s)",(org,)) is True
                assert val("SELECT marketplace.city_commercial_seller_site_is_current(%s,%s)",(org,result["inventory_location_id"])) is True
                assert val("SELECT marketplace.lock_city_commercial_seller_current(%s)",(org,)) is True
                assert val("SELECT marketplace.lock_city_commercial_seller_site_current(%s,%s)",(org,result["inventory_location_id"])) is True
                assert val("SELECT marketplace.city_commercial_seller_site_is_current(%s,%s)",(org,uuid4())) is False
            elif role=="PRODUCER":
                assert val("SELECT marketplace.city_commercial_producer_site_is_current(%s,%s)",(org,result["producer_site_id"])) is True
                assert val("SELECT marketplace.lock_city_commercial_producer_site_current(%s,%s)",(org,result["producer_site_id"])) is True
            elif role=="FRANCHISE":
                assert val("SELECT marketplace.city_commercial_franchise_is_current(%s,%s)",(result["partner_profile_id"],result["inventory_location_id"])) is True
                assert val("SELECT marketplace.lock_city_commercial_franchise_current(%s,%s)",(result["partner_profile_id"],result["inventory_location_id"])) is True
            else:
                assert result["partner_profile_id"] is None
                assert val("SELECT marketplace.city_commercial_distributor_is_current(%s,%s)",(org,result["inventory_location_id"])) is True
                assert val("SELECT marketplace.lock_city_commercial_distributor_current(%s,%s)",(org,result["inventory_location_id"])) is True
                assert val("SELECT count(*) FROM marketplace.partner_profiles WHERE organisation_id=%s",(org,))==0
            enabled[role]=(result,iproof,site,mf,intake)
        assert db.execute(counts).fetchone()==before
        # Each scoped dependency independently fails closed. Other role remains.
        seller,identity,site,manifest,intake=enabled["SELLER"]
        for table,id in (("city_commercial_identity_proofs",identity),("city_commercial_activation_site_reviews",site),("city_commercial_evidence_manifests",manifest),("city_commercial_enrollment_policies",policies["SELLER"][0])):
            with db.transaction(force_rollback=True):
                if table=="city_commercial_enrollment_policies":db.execute("UPDATE marketplace.city_commercial_enrollment_policies SET enabled=false,revoked_at=clock_timestamp() WHERE id=%s",(id,))
                else:db.execute("UPDATE marketplace."+table+" SET revoked_at=clock_timestamp() WHERE id=%s",(id,))
                assert val("SELECT marketplace.city_commercial_seller_is_current(%s)",(seller["organisation_id"],)) is False
                assert val("SELECT marketplace.lock_city_commercial_seller_current(%s)",(seller["organisation_id"],)) is False
                assert val("SELECT marketplace.city_commercial_actor_activation_is_current(%s)",(enabled["DISTRIBUTOR"][0]["activation_id"],)) is True
        actor(verifier)
        val("SELECT marketplace.review_registration(%s,'REJECTED','OTHER',%s,'{}'::jsonb)",(intake,uuid4()))
        db.execute("RESET ROLE")
        assert val("SELECT marketplace.city_commercial_seller_is_current(%s)",(seller["organisation_id"],)) is False
        assert db.execute(counts).fetchone()==before
    assert db.execute(counts).fetchone()==before
    print("PASS: trusted default-empty identity/site evidence; actual buyer/profile and four verified canonical role capability fixtures; exact current helpers, role isolation/replay/revocation; no stock, route, order or payment changes")
