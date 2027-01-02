"""Actual 0182 owner-only printable role documents; no official credential."""
from uuid import uuid4
from hashlib import sha256
import psycopg
from psycopg.types.json import Jsonb
from gramsetu_city_commercial_fixture import city_commercial_fixture

def exercise_city_commercial_membership_documents(db):
    def v(sql,args=()):return db.execute(sql,args).fetchone()[0]
    def actor(u):
        db.execute("RESET ROLE");db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(u),));db.execute("SET LOCAL ROLE authenticated")
    def admin():db.execute("RESET ROLE")
    def deny(sql,args,code):
        with db.transaction(force_rollback=True):
            try:db.execute(sql,args)
            except psycopg.Error as e:assert e.sqlstate==code,repr(e)
            else:raise AssertionError("expected denial")
    digest=lambda x:sha256(("QA only "+x).encode()).hexdigest()
    issue="SELECT marketplace.issue_my_city_commercial_membership_document(%s,%s,%s,true)"
    read="SELECT marketplace.read_my_city_commercial_membership_document(%s)"
    listing="SELECT marketplace.list_my_city_commercial_membership_documents()"
    with city_commercial_fixture(db) as f:
        actor(f['buyer_user']);assert v(listing)[0]['templates']==[];admin()
        def template(role,kind):
            return v("""INSERT INTO marketplace.city_commercial_membership_document_policies(enrollment_policy_id,kind,template_version,template_sha256,business_approval_sha256,enabled,effective_at,expires_at)
             VALUES(%s,%s,'QA-DOC-1',%s,%s,true,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id""",
             (f[role+'_policy'],kind,digest(kind),digest(kind+' approved')))
        agree=template('buyer','AGREEMENT_RECEIPT');cert=template('buyer','MEMBERSHIP_CERTIFICATE');card=template('seller','ROLE_CARD')
        actor(f['other_user']);deny(issue,(f['buyer_enrollment'],agree,uuid4()),'42501')
        actor(f['buyer_user']);deny("SELECT * FROM marketplace.city_commercial_membership_documents",(),'42501')
        req=uuid4();receipt=v(issue,(f['buyer_enrollment'],agree,req));assert v(issue,(f['buyer_enrollment'],agree,req))==receipt
        duplicate_key=uuid4()
        assert v(issue,(f['buyer_enrollment'],agree,duplicate_key))==receipt
        assert v(issue,(f['buyer_enrollment'],agree,duplicate_key))==receipt
        deny(issue,(f['buyer_enrollment'],cert,duplicate_key),'22023')
        deny("SELECT * FROM marketplace.city_commercial_membership_document_requests",(),'42501')
        deny(issue,(f['buyer_enrollment'],cert,req),'22023')
        certdoc=v(issue,(f['buyer_enrollment'],cert,uuid4()))
        meta=v(read,(certdoc,));assert meta['status']=='CURRENT_GRAMSETU_ROLE' and meta['official_government_credential'] is False and meta['digital_signature'] is False
        assert all(k not in meta for k in ('owner_user_id','customer_profile_id','organisation_id','identity_proof_id'))
        actor(f['seller_user']);carddoc=v(issue,(f['seller_enrollment'],card,uuid4()))
        assert v(read,(carddoc,))['organisation_display_name']=='QA synthetic SELLER'
        assert v(read,(receipt,)) is None
        # Request UUID is scoped to owner, not global, and aliases do not create
        # another document or audit event.
        assert v(issue,(f['seller_enrollment'],card,duplicate_key))==carddoc
        admin()
        assert v("SELECT document_id FROM marketplace.city_commercial_membership_document_requests WHERE owner_user_id=%s AND request_id=%s",(f['buyer_user'],duplicate_key))==receipt
        assert v("SELECT document_id FROM marketplace.city_commercial_membership_document_requests WHERE owner_user_id=%s AND request_id=%s",(f['seller_user'],duplicate_key))==carddoc
        deny("DELETE FROM marketplace.city_commercial_membership_document_requests WHERE request_id=%s",(duplicate_key,),'55000')
        # Explicitly pending accepted buyer: no role document, agreement receipt
        # remains honest even after role proof revocation.
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.city_commercial_identity_proofs SET revoked_at=clock_timestamp() WHERE id=%s",(f['buyer_identity_proof'],))
            actor(f['buyer_user']);assert v(read,(certdoc,))['status']=='INACTIVE'
            deny(issue,(f['buyer_enrollment'],cert,uuid4()),'55000')
            assert v(read,(receipt,))['status']=='ACCEPTANCE_RECEIPT';admin()
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.city_commercial_membership_document_policies SET enabled=false WHERE id=%s",(card,))
            actor(f['seller_user']);assert v(read,(carddoc,))['status']=='INACTIVE';deny(issue,(f['seller_enrollment'],card,uuid4()),'55000');admin()
        # Genuine pending enrollment, not just a previously active revoked role.
        pending=uuid4();db.execute('INSERT INTO neon_auth."user"(id) VALUES(%s)',(pending,))
        policy=f['buyer_policy'];terms,privacy=db.execute("SELECT terms_sha256,privacy_sha256 FROM marketplace.city_commercial_enrollment_policies WHERE id=%s",(policy,)).fetchone()
        actor(pending)
        eid=v("SELECT marketplace.submit_city_commercial_enrollment('BUYER',%s,%s,%s,NULL,%s,%s,true)",(policy,terms,privacy,Jsonb({"privacy_notice_version":"GRAMSETU-REGISTRATION-PRIVACY-1.0","application_processing":True,"accuracy_declaration":True,"approval_boundary_acknowledged":True}),uuid4()))
        assert v(listing)[0]['role_current'] is False
        pending_receipt=v(issue,(eid,agree,uuid4()));assert v(read,(pending_receipt,))['status']=='ACCEPTANCE_RECEIPT'
        deny(issue,(eid,cert,uuid4()),'55000');admin()
        assert v("SELECT count(*) FROM marketplace.city_commercial_membership_documents")==4
        assert v("SELECT count(*) FROM marketplace.city_commercial_membership_document_requests")==6
        assert v("SELECT count(*) FROM marketplace.audit_events WHERE action='CITY_COMMERCIAL_MEMBERSHIP_DOCUMENT_ISSUED'")==4
    print("PASS actual buyer agreement/certificate, seller card, pending/revoked role honest status, owner isolation, template disabled and issuance replay; no official credential")


def exercise_city_commercial_membership_request_backfill(db,migration_sql):
    """Replay 0204 against a real historical 0182-issued document, rollback DDL and fixture."""
    def value(sql,args=()):return db.execute(sql,args).fetchone()[0]
    issue="SELECT marketplace.issue_my_city_commercial_membership_document(%s,%s,%s,true)"
    digest=lambda x:sha256(("QA 0204 historical "+x).encode()).hexdigest()
    assert value("SELECT to_regclass('marketplace.city_commercial_membership_document_requests')") is None
    # CI calls this only immediately before applying 0204 on its disposable DB.
    start=migration_sql.index("BEGIN;")+len("BEGIN;")
    end=migration_sql.rindex("COMMIT;")
    with city_commercial_fixture(db) as f:
        template=value("""INSERT INTO marketplace.city_commercial_membership_document_policies(enrollment_policy_id,kind,template_version,template_sha256,business_approval_sha256,enabled,effective_at,expires_at)
         VALUES(%s,'AGREEMENT_RECEIPT','QA-HISTORICAL-1',%s,%s,true,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id""",
         (f['buyer_policy'],digest("template"),digest("approval")))
        db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(f['buyer_user']),))
        db.execute("SET LOCAL ROLE authenticated")
        key=uuid4();doc=value(issue,(f['buyer_enrollment'],template,key))
        db.execute("RESET ROLE")
        historical=db.execute("SELECT id,owner_user_id,request_id,issued_at FROM marketplace.city_commercial_membership_documents WHERE id=%s",(doc,)).fetchone()
        audit=value("SELECT count(*) FROM marketplace.audit_events WHERE action='CITY_COMMERCIAL_MEMBERSHIP_DOCUMENT_ISSUED'")
        db.execute(migration_sql[start:end])
        assert value("SELECT document_id FROM marketplace.city_commercial_membership_document_requests WHERE owner_user_id=%s AND request_id=%s",(f['buyer_user'],key))==doc
        db.execute("SET LOCAL ROLE authenticated")
        assert value(issue,(f['buyer_enrollment'],template,key))==doc
        db.execute("RESET ROLE")
        assert db.execute("SELECT id,owner_user_id,request_id,issued_at FROM marketplace.city_commercial_membership_documents WHERE id=%s",(doc,)).fetchone()==historical
        assert value("SELECT count(*) FROM marketplace.audit_events WHERE action='CITY_COMMERCIAL_MEMBERSHIP_DOCUMENT_ISSUED'")==audit==1
    assert value("SELECT to_regclass('marketplace.city_commercial_membership_document_requests')") is None
    assert value("SELECT count(*) FROM marketplace.city_commercial_membership_documents")==0
    print("PASS 0204 historical original-key backfill, exact replay, document/audit unchanged; fixture and migration rollback")
