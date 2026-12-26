"""Rollback-only real-capable City commercial enrollment/activation QA fixture.

Uses actual 0143 + 0146 RPCs, not direct canonical role/profile/site grants.
All identity, private-evidence and policy placeholders are synthetic and inserted
only on a disposable QA database inside this context's force-rollback transaction.
No product, stock, service area, route, merchant, payment or order is created here.
"""
from contextlib import contextmanager
from hashlib import sha256
import re
from uuid import UUID, uuid4

from psycopg.types.json import Jsonb


@contextmanager
def city_commercial_fixture(db, *, include_distributor=False, include_second_franchise=False, seller_kind="SELLER"):
    """Yield flat scoped UUIDs; caller's operations are also rolled back on exit.

    Call from trusted native QA runner with no pre-existing active commercial
    policies. Optional distributor exercises the independently scoped role; existing
    fixture consumers keep exactly the original actors by default. Set seller_kind
    to SHG or FPO to exercise a group shop through the same reviewed intake.
    A second franchise can share the test PIN but has its own enrollment and site.
    """
    def value(sql, params=()):
        return db.execute(sql, params).fetchone()[0]

    # Refuse a hosted/production-style database name; this helper does not
    # provision, connect to, or discover any external database.
    if not re.fullmatch(r"gramsetu_stock_test_[0-9a-f]{12}", value("SELECT current_database()")):
        raise RuntimeError("commercial_fixture_disposable_database_required")

    def actor(user):
        db.execute("SET LOCAL ROLE authenticated")
        db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)", (str(user),))

    def admin():
        db.execute("RESET ROLE")
        db.execute("SELECT set_config('request.jwt.claim.sub','',true)")

    notice = "GRAMSETU-REGISTRATION-PRIVACY-1.0"
    consent = {"privacy_notice_version": notice, "application_processing": True,
               "accuracy_declaration": True, "approval_boundary_acknowledged": True}
    run = str(uuid4())
    def digest(name):
        return sha256(("SYNTHETIC QA ONLY "+run+" "+name).encode()).hexdigest()

    def payload(role, label):
        kind = {"PRODUCER":"SHG", "SELLER":seller_kind,
                "FRANCHISE":"FRANCHISE_OPERATOR","DISTRIBUTOR":"LOCAL_PARTNER"}[role]
        return {
            "application_type":"PARTNER" if role=="DISTRIBUTOR" else role, "schema_version":"gramsetu-registration/1.2",
            "client_state":"SUBMITTED",
            "organisation":{"organisation_type":kind,"public_name":"QA synthetic "+label},
            "applicant":{"representative_name":"QA synthetic"},
            "operating_site":{"site_name":"QA synthetic site "+label,
                              "village":"QA synthetic village",
                              "state":"Madhya Pradesh","district":"Ujjain","pincode":"456001"},
            "profile":{"producer_type":"SHG","activity_types":["MADE","PACKED"]} if role=="PRODUCER" else {"partner_type":"DISTRIBUTOR"} if role=="DISTRIBUTOR" else {},
            "evidence":{"upload_status":"NOT_ENABLED_PRIVATE_EVIDENCE_REQUIRED"},
            "consent":{"notice_version":notice,"application_processing":True,
                       "accuracy_declaration":True,"approval_boundary_acknowledged":True},
        }

    with db.transaction(force_rollback=True):
        admin()
        if value("SELECT EXISTS(SELECT 1 FROM marketplace.city_commercial_enrollment_policies WHERE enabled)"):
            raise RuntimeError("commercial_fixture_requires_no_existing_active_policies")
        business_roles=("PRODUCER","SELLER","FRANCHISE")+(("DISTRIBUTOR",) if include_distributor else ())
        business_actors = [(role, role.lower()) for role in business_roles]
        if include_second_franchise:
            business_actors.append(("FRANCHISE", "second_franchise"))
        actor_keys = ["buyer_user","other_user","verifier","ops"]
        actor_keys.extend(prefix+"_user" for _, prefix in business_actors)
        ids = {key:uuid4() for key in actor_keys}
        for user in ids.values():
            db.execute('INSERT INTO neon_auth."user"(id) VALUES(%s)', (user,))
        db.execute("""INSERT INTO marketplace.platform_roles(user_id,platform_role)
            VALUES(%s,'VERIFIER'),(%s,'OPERATIONS_ADMIN')""", (ids["verifier"],ids["ops"]))
        policies={}
        for role in ("BUYER",)+business_roles:
            terms,privacy=digest(role+" terms"),digest(role+" privacy")
            pid=value("""INSERT INTO marketplace.city_commercial_enrollment_policies
                (role,terms_version,terms_sha256,privacy_version,privacy_sha256,business_approval_sha256,effective_at,enabled)
                VALUES(%s,%s,%s,%s,%s,%s,clock_timestamp(),true) RETURNING id""",
                      (role,"QA-FIXTURE-"+run[:8],terms,notice,privacy,digest(role+" approval")))
            policies[role]=(pid,terms,privacy)

        def enroll(user, role, business=None):
            actor(user)
            eid=value("SELECT marketplace.submit_city_commercial_enrollment(%s,%s,%s,%s,%s,%s,%s,true)",
                      (role,*policies[role],Jsonb(business) if business else None,Jsonb(consent),uuid4()))
            admin()
            proof=value("""INSERT INTO marketplace.city_commercial_identity_proofs
                (enrollment_id,verified_user_id,identity_manifest_sha256,private_identity_reference,verified_at,expires_at)
                VALUES(%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id""",
                         (eid,user,digest(str(user)+" identity"),uuid4()))
            return eid,proof

        for prefix in ("buyer","other"):
            user=ids[prefix+"_user"]
            eid,proof=enroll(user,"BUYER")
            actor(user)
            customer=value("SELECT marketplace.activate_my_city_commercial_buyer(%s,%s,true)",(eid,uuid4()))
            admin()
            activation=value("SELECT id FROM marketplace.city_commercial_actor_activations WHERE enrollment_id=%s",(eid,))
            assert value("SELECT marketplace.lock_city_commercial_buyer_current(%s)",(customer,))
            ids.update({prefix+"_customer_profile":customer,prefix+"_enrollment":eid,
                        prefix+"_identity_proof":proof,prefix+"_activation":activation,
                        prefix+"_policy":policies["BUYER"][0]})

        for role, prefix in business_actors:
            user=ids[prefix+"_user"]
            label=role if prefix==role.lower() else "SECOND "+role
            form=payload(role,label)
            eid,proof=enroll(user,role,form)
            actor(user)
            intake=UUID(next(v["intake_id"] for v in value("SELECT marketplace.read_my_city_commercial_enrollments()")
                             if v["enrollment_id"]==str(eid)))
            actor(ids["verifier"])
            value("SELECT marketplace.review_registration(%s,'STARTED_REVIEW','REVIEW_STARTED',%s,'{}'::jsonb)",(intake,uuid4()))
            value("SELECT marketplace.review_registration(%s,'APPROVED_IN_PRINCIPLE','PRELIMINARY_REVIEW_PASSED',%s,'{}'::jsonb)",(intake,uuid4()))
            admin()
            manifest_hash=digest(label+" private evidence")
            manifest=value("""INSERT INTO marketplace.city_commercial_evidence_manifests
                (enrollment_id,manifest_sha256,private_storage_reference,expires_at)
                VALUES(%s,%s,%s,clock_timestamp()+interval '1 day') RETURNING id""",
                           (eid,manifest_hash,uuid4()))
            actor(ids["verifier"])
            value("SELECT marketplace.attest_city_commercial_business_role(%s,%s,%s,true)",(eid,manifest_hash,uuid4()))
            actor(ids["ops"])
            org=value("SELECT marketplace.bind_city_commercial_pending_role(%s,%s,true)",(eid,uuid4()))
            admin()
            review=value("""INSERT INTO marketplace.city_commercial_activation_site_reviews
                (enrollment_id,evidence_manifest_id,verifier_id,site_evidence_sha256,site_name,state,district,village,pincode,verified_at,expires_at)
                VALUES(%s,%s,%s,%s,%s,'Madhya Pradesh','Ujjain','QA synthetic village','456001',clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id""",
                         (eid,manifest,ids["verifier"],digest(label+" site evidence"),form["operating_site"]["site_name"]))
            actor(ids["ops"])
            result=value("SELECT marketplace.activate_city_commercial_business_role(%s,%s,true)",(eid,uuid4()))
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
                ids[prefix+"_partner"]=UUID(result["partner_profile_id"])
        ids.update(counter_user=ids["franchise_user"],counter_member=ids["franchise_member"],
                   counter_site=ids["franchise_site"],counter_partner=ids["franchise_partner"],
                   buyer_profile=ids["buyer_customer_profile"],other_profile=ids["other_customer_profile"],
                   seller_location=ids["seller_site"],producer_location=ids["producer_inventory_location"],
                   franchise_location=ids["franchise_site"],
                   verifier_user=ids["verifier"],ops_user=ids["ops"])
        try:
            yield ids
        finally:
            # Force rollback restores canonical data AND previous local role/claims.
            # Avoid any SQL here: caller may have a failing transaction.
            pass
