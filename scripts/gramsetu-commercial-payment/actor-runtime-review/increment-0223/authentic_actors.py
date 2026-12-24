"""Detached synthetic-only test fixture. No network or provider call, no real approvals.
Uses canonical QA enrolment/stock RPCs with separate dummy actors. Never production."""
from hashlib import sha256
def qa_text(texts,run,kind):
    text=("केवल नियंत्रित synthetic QA परीक्षण। कोई वास्तविक सामान, पैसा, अधिकार, अनुबंध या प्रदाता सत्यापन नहीं।\n"
          +"TEST ONLY "+run+" "+kind+"\n"
          +"एक काल्पनिक nonfood pack ₹25 + pickup ₹5; वास्तविक भुगतान बंद है। QA में cancel/return का परीक्षण मात्र।\n")
    raw=text.encode("utf-8");digest=sha256(raw).hexdigest();texts[digest]=text;return digest
from contextlib import contextmanager
from hashlib import sha256
import re
from uuid import UUID, uuid4

from review_local_errors import Jsonb


@contextmanager
def qa_commercial_actors(db, issued_ids, run_id, texts, maps):
    """Yield flat scoped UUIDs; caller's operations are also rolled back on exit.

    Call from trusted native QA runner with no pre-existing active commercial
    policies. The caller uses authentic API identities.
    """
    def value(sql, params=()):
        return db.execute(sql, params).fetchone()[0]

    # Refuse a hosted/production-style database name; this helper does not
    # provision, connect to, or discover any external database.
    if not re.fullmatch(r"gramsetu_stock_test_[0-9a-f]{12}", value("SELECT current_database()")):
        raise RuntimeError("commercial_fixture_disposable_database_required")

    actor=db.select_actor
    admin=db.select_admin

    notice = "GRAMSETU-REGISTRATION-PRIVACY-1.0"
    consent = {"privacy_notice_version": notice, "application_processing": True,
               "accuracy_declaration": True, "approval_boundary_acknowledged": True}
    run = str(run_id)
    def digest(name):
        return sha256(("SYNTHETIC QA ONLY "+run+" "+name).encode()).hexdigest()

    def payload(role):
        kind = {"PRODUCER":"SHG", "SELLER":"SELLER",
                "FRANCHISE":"FRANCHISE_OPERATOR"}[role]
        return {
            "application_type":role, "schema_version":"gramsetu-registration/1.2",
            "client_state":"SUBMITTED",
            "organisation":{"organisation_type":kind,"public_name":"QA synthetic "+role},
            "applicant":{"representative_name":"QA synthetic"},
            "operating_site":{"site_name":"QA synthetic site "+role,
                              "village":"QA synthetic village",
                              "state":"Madhya Pradesh","district":"Ujjain","pincode":"456001"},
            "profile":{"producer_type":"SHG","activity_types":["MADE","PACKED"]} if role=="PRODUCER" else {},
            "evidence":{"upload_status":"NOT_ENABLED_PRIVATE_EVIDENCE_REQUIRED"},
            "consent":{"notice_version":notice,"application_processing":True,
                       "accuracy_declaration":True,"approval_boundary_acknowledged":True},
        }

    with db.fixture_guard():
        admin()
        if value("SELECT EXISTS(SELECT 1 FROM marketplace.city_commercial_enrollment_policies WHERE enabled)"):
            raise RuntimeError("commercial_fixture_requires_no_existing_active_policies")
        ids = dict(issued_ids)
        required={"buyer_user","other_user","producer_user","seller_user","franchise_user","verifier","ops","receiver_user"}
        if set(ids)!=required or len(set(ids.values()))!=8: raise RuntimeError("distinct QA roles required")
        for role,user in ids.items():
            if not value('SELECT EXISTS(SELECT 1 FROM neon_auth."user" WHERE id=%s AND email LIKE %s AND (NOT %s OR "emailVerified" IS TRUE))',(user,'%@example.invalid',True)):
                raise RuntimeError("issued synthetic identity or managed verification missing")
        db.execute("""INSERT INTO marketplace.platform_roles(user_id,platform_role)
            VALUES(%s,'VERIFIER'),(%s,'OPERATIONS_ADMIN')""", (ids["verifier"],ids["ops"]))
        policies={}
        for role in ("BUYER","PRODUCER","SELLER","FRANCHISE"):
            terms,privacy=qa_text(texts,run,role+" terms"),qa_text(texts,run,role+" privacy")
            pid=value("""INSERT INTO marketplace.city_commercial_enrollment_policies
                (role,terms_version,terms_sha256,privacy_version,privacy_sha256,business_approval_sha256,effective_at,enabled)
                VALUES(%s,%s,%s,%s,%s,%s,clock_timestamp(),true) RETURNING id""",
                      (role,"QA-FIXTURE-"+run[:8],terms,notice,privacy,digest(role+" approval")))
            policies[role]=(pid,terms,privacy)
            maps["enrollmentArtifacts"][str(pid)]={"role":role,"termsVersion":"QA-FIXTURE-"+run[:8],"privacyVersion":notice,"termsSha":terms,"privacySha":privacy}

        def enroll(user, role, business=None):
            actor(user)
            eid=UUID(db.rpc("submit_city_commercial_enrollment",dict(zip(("p_role","p_policy_id","p_terms_sha256","p_privacy_sha256","p_payload","p_consent","p_request_id","p_confirmed"),(role,*policies[role],business,consent,db.next_id(),True)))))
            admin()
            proof=value("""INSERT INTO marketplace.city_commercial_identity_proofs
                (enrollment_id,verified_user_id,identity_manifest_sha256,private_identity_reference,verified_at,expires_at)
                VALUES(%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id""",
                         (eid,user,digest(str(user)+" identity"),db.next_id()))
            return eid,proof

        for prefix in ("buyer","other"):
            user=ids[prefix+"_user"]
            eid,proof=enroll(user,"BUYER")
            actor(user)
            customer=UUID(db.rpc("activate_my_city_commercial_buyer",{"p_enrollment_id":eid,"p_request_id":db.next_id(),"p_confirmed":True}))
            admin()
            activation=value("SELECT id FROM marketplace.city_commercial_actor_activations WHERE enrollment_id=%s",(eid,))
            assert value("SELECT marketplace.lock_city_commercial_buyer_current(%s)",(customer,))
            ids.update({prefix+"_customer_profile":customer,prefix+"_enrollment":eid,
                        prefix+"_identity_proof":proof,prefix+"_activation":activation,
                        prefix+"_policy":policies["BUYER"][0]})

        for role in ("PRODUCER","SELLER","FRANCHISE"):
            prefix=role.lower()
            user=ids[prefix+"_user"]
            form=payload(role)
            eid,proof=enroll(user,role,form)
            actor(user)
            intake=UUID(next(v["intake_id"] for v in db.rpc("read_my_city_commercial_enrollments",{})
                             if v["enrollment_id"]==str(eid)))
            actor(ids["verifier"])
            db.rpc("review_registration",{"p_registration_intake_id":intake,"p_event_type":"STARTED_REVIEW","p_decision_code":"REVIEW_STARTED","p_idempotency_key":db.next_id(),"p_event_payload":{}})
            db.rpc("review_registration",{"p_registration_intake_id":intake,"p_event_type":"APPROVED_IN_PRINCIPLE","p_decision_code":"PRELIMINARY_REVIEW_PASSED","p_idempotency_key":db.next_id(),"p_event_payload":{}})
            admin()
            manifest_hash=digest(role+" private evidence")
            manifest=value("""INSERT INTO marketplace.city_commercial_evidence_manifests
                (enrollment_id,manifest_sha256,private_storage_reference,expires_at)
                VALUES(%s,%s,%s,clock_timestamp()+interval '1 day') RETURNING id""",
                           (eid,manifest_hash,db.next_id()))
            actor(ids["verifier"])
            db.rpc("attest_city_commercial_business_role",{"p_enrollment_id":eid,"p_manifest_sha256":manifest_hash,"p_request_id":db.next_id(),"p_confirmed":True})
            actor(ids["ops"])
            org=UUID(db.rpc("bind_city_commercial_pending_role",{"p_enrollment_id":eid,"p_request_id":db.next_id(),"p_confirmed":True}))
            admin()
            review=value("""INSERT INTO marketplace.city_commercial_activation_site_reviews
                (enrollment_id,evidence_manifest_id,verifier_id,site_evidence_sha256,site_name,state,district,village,pincode,verified_at,expires_at)
                VALUES(%s,%s,%s,%s,%s,'Madhya Pradesh','Ujjain','QA synthetic village','456001',clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id""",
                         (eid,manifest,ids["verifier"],digest(role+" site evidence"),form["operating_site"]["site_name"]))
            actor(ids["ops"])
            result=db.rpc("activate_city_commercial_business_role",{"p_enrollment_id":eid,"p_request_id":db.next_id(),"p_confirmed":True})
            admin()
            member=value("SELECT id FROM marketplace.organisation_members WHERE organisation_id=%s AND user_id=%s AND membership_status='ACTIVE'",(org,user))
            activation=UUID(result["activation_id"])
            location=UUID(result["inventory_location_id"])
            assert str(org)==result["organisation_id"] and value("SELECT marketplace.lock_city_commercial_actor_activation_current(%s)",(activation,))
            ids.update({prefix+"_org":org,prefix+"_site":location,prefix+"_inventory_location":location,
                        prefix+"_member":member,prefix+"_enrollment":eid,prefix+"_identity_proof":proof,
                        prefix+"_activation":activation,prefix+"_policy":policies[role][0],
                        prefix+"_evidence_manifest":manifest,prefix+"_site_review":review,prefix+"_intake":intake})
            if role=="PRODUCER":
                ids["producer_site"]=UUID(result["producer_site_id"])
                ids["producer_producer_site"]=ids["producer_site"]
            if role=="FRANCHISE":
                ids["franchise_partner"]=UUID(result["partner_profile_id"])
        ids.update(counter_user=ids["franchise_user"],counter_member=ids["franchise_member"],
                   counter_site=ids["franchise_site"],counter_partner=ids["franchise_partner"],
                   buyer_profile=ids["buyer_customer_profile"],other_profile=ids["other_customer_profile"],
                   seller_location=ids["seller_site"],producer_location=ids["producer_inventory_location"],
                   franchise_location=ids["franchise_site"],
                   verifier_user=ids["verifier"],ops_user=ids["ops"])
        try:
            yield ids
        finally:
            # Force rollback restores canonical data AND scoped state.
            # Avoid any SQL here: caller may have a failing transaction.
            pass
