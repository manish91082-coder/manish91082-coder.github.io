"""Production-capable prerequisite, tested only on disposable local QA.
Policy rows/terms/evidence are entirely synthetic rollback fixtures, not real approvals.
"""
from uuid import uuid4
import psycopg
from psycopg.types.json import Jsonb


def exercise_city_commercial_enrollment(db):
    from hashlib import sha256
    actors=[uuid4() for _ in range(5)]
    buyer, applicant, verifier, ops, stranger=actors
    notice="GRAMSETU-REGISTRATION-PRIVACY-1.0"
    consent={"privacy_notice_version":notice,"application_processing":True,"accuracy_declaration":True,"approval_boundary_acknowledged":True}
    counts="""SELECT (SELECT count(*) FROM marketplace.customer_profiles),(SELECT count(*) FROM marketplace.partner_profiles),
      (SELECT count(*) FROM marketplace.seller_profiles),(SELECT count(*) FROM marketplace.inventory_locations),
      (SELECT count(*) FROM marketplace.service_areas),(SELECT count(*) FROM marketplace.inventory_lots),
      (SELECT count(*) FROM marketplace.seller_listings),(SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.payments)"""
    submit="SELECT marketplace.submit_city_commercial_enrollment(%s,%s,%s,%s,%s,%s,%s,%s)"
    attest="SELECT marketplace.attest_city_commercial_business_role(%s,%s,%s,%s)"
    bind="SELECT marketplace.bind_city_commercial_pending_role(%s,%s,%s)"
    read="SELECT marketplace.read_my_city_commercial_enrollments()"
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
            else:raise AssertionError("Expected denial: "+sql)
    def digest(label):return sha256(("disposable QA only:"+label).encode()).hexdigest()
    def make_payload(role):
        app="PARTNER" if role=="DISTRIBUTOR" else role
        kind={"PRODUCER":"SHG","SELLER":"SELLER","FRANCHISE":"FRANCHISE_OPERATOR","DISTRIBUTOR":"LOCAL_PARTNER"}[role]
        return {"application_type":app,"schema_version":"gramsetu-registration/1.2","client_state":"SUBMITTED",
          "organisation":{"organisation_type":kind,"public_name":"Synthetic QA "+role},
          "applicant":{"representative_name":"Synthetic QA only"},
          "operating_site":{"state":"Madhya Pradesh","district":"Ujjain","pincode":"456001"},
          "profile":{"partner_type":"DISTRIBUTOR"} if role=="DISTRIBUTOR" else {},
          "evidence":{"upload_status":"NOT_ENABLED_PRIVATE_EVIDENCE_REQUIRED"},
          "consent":{"notice_version":notice,"application_processing":True,"accuracy_declaration":True,"approval_boundary_acknowledged":True}}
    before=db.execute(counts).fetchone()
    assert val("SELECT count(*) FROM marketplace.city_commercial_enrollment_policies WHERE enabled")==0
    with db.transaction(force_rollback=True):
        db.execute('INSERT INTO neon_auth."user"(id) VALUES(%s),(%s),(%s),(%s),(%s)',tuple(actors))
        db.execute("""INSERT INTO marketplace.platform_roles(user_id,platform_role)
          VALUES(%s,'VERIFIER'),(%s,'OPERATIONS_ADMIN'),(%s,'OPERATIONS_ADMIN'),(%s,'VERIFIER'),(%s,'OPERATIONS_ADMIN')""",
          (verifier,verifier,ops,applicant,applicant))
        policies={}
        for role in ("BUYER","PRODUCER","SELLER","FRANCHISE","DISTRIBUTOR"):
            terms,privacy,approval=digest(role+" terms"),digest(role+" privacy"),digest(role+" approval")
            pid=val("""INSERT INTO marketplace.city_commercial_enrollment_policies
              (role,terms_version,terms_sha256,privacy_version,privacy_sha256,business_approval_sha256,effective_at)
              VALUES(%s,'QA-COMMERCIAL-1',%s,%s,%s,%s,clock_timestamp()) RETURNING id""",
              (role,terms,notice,privacy,approval))
            policies[role]=(pid,terms,privacy)
        actor(buyer)
        bargs=("BUYER",*policies["BUYER"],None,Jsonb(consent),uuid4(),True)
        deny(submit,bargs,"55000","city_commercial_enrollment_closed")
        assert val("SELECT marketplace.read_city_commercial_enrollment_policy('BUYER')") is None
        deny("UPDATE marketplace.city_commercial_enrollment_policies SET enabled=true",(),"42501")
        db.execute("SET LOCAL ROLE anonymous")
        deny(submit,bargs,"42501")
        db.execute("RESET ROLE")
        # Trusted synthetic test-only provisioning. No production policy exists.
        db.execute("UPDATE marketplace.city_commercial_enrollment_policies SET enabled=true")
        actor(buyer)
        assert val("SELECT marketplace.read_city_commercial_enrollment_policy('BUYER')")["terms_sha256"]==policies["BUYER"][1]
        bad=list(bargs);bad[2]=digest("changed")
        deny(submit,bad,"42501")
        bad=list(bargs);bad[5]=Jsonb(dict(consent,application_processing=False))
        deny(submit,bad,"42501")
        bad=list(bargs);bad[7]=False
        deny(submit,bad,"22023")
        buyer_enrolled=val(submit,bargs)
        assert val(submit,bargs)==buyer_enrolled and len(val(read))==1
        bad=list(bargs);bad[6]=uuid4()
        deny(submit,bad,"22023")
        actor(stranger)
        assert val(read)==[]
        deny("SELECT * FROM marketplace.city_commercial_enrollments",(),"42501")
        actor(applicant)
        # No old/synthetic intake retrofitting. Existing test intake request is distinct.
        old=uuid4();val("SELECT marketplace.submit_my_franchise_p0_intake('SELLER',%s,true)",(old,))
        oldargs=("SELLER",*policies["SELLER"],Jsonb(make_payload("SELLER")),Jsonb(consent),old,True)
        deny(submit,oldargs,"22023","city_commercial_prior_intake_not_eligible")
        # Role, site and structured payload validation.
        payload=make_payload("DISTRIBUTOR"); payload["profile"]["partner_type"]="LOCAL_STORE"
        bad=("DISTRIBUTOR",*policies["DISTRIBUTOR"],Jsonb(payload),Jsonb(consent),uuid4(),True)
        deny(submit,bad,"22023")
        payload=make_payload("SELLER");payload["profile"]["seller_model"]={"sensitive":"not accepted"}
        deny(submit,("SELLER",*policies["SELLER"],Jsonb(payload),Jsonb(consent),uuid4(),True),"22023")
        payload=make_payload("FRANCHISE");payload["operating_site"]["pincode"]="123"
        deny(submit,("FRANCHISE",*policies["FRANCHISE"],Jsonb(payload),Jsonb(consent),uuid4(),True),"22023")
        enrolled={}
        for role in ("PRODUCER","SELLER","FRANCHISE","DISTRIBUTOR"):
            args=(role,*policies[role],Jsonb(make_payload(role)),Jsonb(consent),uuid4(),True)
            eid=val(submit,args);assert val(submit,args)==eid
            changed=make_payload(role);changed["organisation"]["public_name"]="Changed QA name"
            deny(submit,(*args[:4],Jsonb(changed),*args[5:]),"22023","city_commercial_enrollment_conflicting_replay")
            own=next(r for r in val(read) if r["enrollment_id"]==str(eid))
            assert own["commercial_activation"] is False and own["policy_current"] is True
            enrolled[role]=(eid,own["intake_id"])
            deny(attest,(eid,digest("proof"),uuid4(),True),"42501")
            deny(bind,(eid,uuid4(),True),"42501")
        actor(verifier)
        deny(attest,(buyer_enrolled,digest("proof"),uuid4(),True),"42501")
        bindings={}
        for role,(eid,intake) in enrolled.items():
            actor(verifier)
            proof=digest(role+" evidence manifest")
            req=uuid4()
            deny(attest,(eid,proof,req,True),"55000")
            val("SELECT marketplace.review_registration(%s,'STARTED_REVIEW','REVIEW_STARTED',%s,'{}'::jsonb)",(intake,uuid4()))
            val("SELECT marketplace.review_registration(%s,'APPROVED_IN_PRINCIPLE','PRELIMINARY_REVIEW_PASSED',%s,'{}'::jsonb)",(intake,uuid4()))
            deny(attest,(eid,proof,req,False),"22023")
            deny(attest,(eid,proof,req,True),"55000","city_commercial_current_private_evidence_required")
            deny("INSERT INTO marketplace.city_commercial_evidence_manifests(enrollment_id,manifest_sha256,private_storage_reference,expires_at) VALUES(%s,%s,%s,clock_timestamp()+interval '1 day')",(eid,proof,uuid4()),"42501")
            db.execute("RESET ROLE")
            db.execute("INSERT INTO marketplace.city_commercial_evidence_manifests(enrollment_id,manifest_sha256,private_storage_reference,expires_at) VALUES(%s,%s,%s,clock_timestamp()+interval '1 day')",(eid,proof,uuid4()))
            actor(verifier)
            assert val(attest,(eid,proof,req,True))==eid
            assert val(attest,(eid,proof,req,True))==eid
            deny(attest,(eid,digest("changed"),req,True),"55000")
            deny(attest,(eid,proof,uuid4(),True),"22023")
            deny(bind,(eid,uuid4(),True),"42501","city_commercial_independent_attestation_required")
            actor(ops)
            bind_req=uuid4()
            with db.transaction(force_rollback=True):
                db.execute("RESET ROLE")
                db.execute("UPDATE marketplace.city_commercial_evidence_manifests SET revoked_at=clock_timestamp() WHERE enrollment_id=%s",(eid,))
                actor(ops)
                deny(bind,(eid,bind_req,True),"55000","city_commercial_current_private_evidence_required")
            actor(ops)
            if role=="DISTRIBUTOR":
                db.execute("RESET ROLE")
                db.execute("UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s AND platform_role='VERIFIER'",(verifier,))
                actor(ops)
                deny(bind,(eid,bind_req,True),"42501","city_commercial_independent_attestation_required")
                db.execute("RESET ROLE")
                db.execute("UPDATE marketplace.platform_roles SET revoked_at=NULL WHERE user_id=%s AND platform_role='VERIFIER'",(verifier,))
                actor(ops)
            org=val(bind,(eid,bind_req,True))
            assert val(bind,(eid,bind_req,True))==org
            deny(bind,(eid,uuid4(),True),"22023")
            bindings[role]=org
            actor(applicant)
            own=next(r for r in val(read) if r["enrollment_id"]==str(eid))
            assert own["organisation_status"]=="UNDER_REVIEW" and own["membership_status"]=="INVITED" and own["commercial_activation"] is False
            deny("UPDATE marketplace.organisation_members SET membership_status='ACTIVE' WHERE organisation_id=%s",(org,),"42501")
        db.execute("RESET ROLE")
        assert val("SELECT organisation_type FROM marketplace.organisations WHERE id=%s",(bindings["DISTRIBUTOR"],))=="LOCAL_PARTNER"
        assert val("SELECT requested_role FROM marketplace.city_commercial_pending_role_bindings WHERE organisation_id=%s",(bindings["DISTRIBUTOR"],))=="DISTRIBUTOR"
        assert db.execute(counts).fetchone()==before
        actor(verifier)
        eid,intake=enrolled["SELLER"]
        val("SELECT marketplace.review_registration(%s,'REJECTED','OTHER',%s,'{}'::jsonb)",(intake,uuid4()))
        actor(applicant)
        own=next(r for r in val(read) if r["enrollment_id"]==str(eid))
        assert own["organisation_status"]=="SUSPENDED" and own["membership_status"]=="SUSPENDED"
        db.execute("RESET ROLE")
        db.execute("UPDATE marketplace.city_commercial_enrollment_policies SET enabled=false,revoked_at=clock_timestamp() WHERE id=%s",(policies["BUYER"][0],))
        actor(buyer)
        assert val(read)[0]["policy_current"] is False
        deny(submit,bargs,"55000")
        db.execute("RESET ROLE")
        assert db.execute(counts).fetchone()==before
    assert db.execute(counts).fetchone()==before
    print("PASS: default-off real-capable role policy and consent binding; owner read, immutable replay, independent evidence/Ops pending role, rejection; no live role, sites, stock, customer profile or payment.")
