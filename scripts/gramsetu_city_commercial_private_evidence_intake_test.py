"""Actual disposable private evidence inbox; no verification or rights grant."""
from uuid import uuid4
from hashlib import sha256
import psycopg
from gramsetu_city_commercial_fixture import city_commercial_fixture

def exercise_city_commercial_private_evidence_intake(db):
    def v(sql,args=()):return db.execute(sql,args).fetchone()[0]
    def actor(u):
        db.execute("RESET ROLE");db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(u),));db.execute("SET LOCAL ROLE authenticated")
    def admin():db.execute("RESET ROLE")
    def runtime():
        admin();db.execute("SET LOCAL ROLE gramsetu_commercial_evidence_intake_runtime")
    def deny(sql,args,code):
        with db.transaction(force_rollback=True):
            try:db.execute(sql,args)
            except psycopg.Error as e:assert e.sqlstate==code,repr(e)
            else:raise AssertionError("expected denial")
    d=lambda x:sha256(("synthetic intake QA "+x).encode()).hexdigest()
    intent="SELECT marketplace.create_my_city_commercial_evidence_upload_intent(%s,%s,%s,%s,%s,%s,%s,true)"
    auth="SELECT gramsetu_evidence_intake_runtime.authorize_upload(%s,%s)"
    commit="SELECT gramsetu_evidence_intake_runtime.commit_upload(%s,%s,%s,%s,%s)"
    counts="SELECT (SELECT count(*) FROM marketplace.city_commercial_evidence_manifests),(SELECT count(*) FROM marketplace.city_commercial_catalogue_evidence_manifests),(SELECT count(*) FROM marketplace.city_commercial_catalogue_publications),(SELECT count(*) FROM marketplace.product_media)"
    with city_commercial_fixture(db) as f:
        before=db.execute(counts).fetchone()
        assert v("SELECT rolcanlogin OR rolinherit OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls FROM pg_roles WHERE rolname='gramsetu_commercial_evidence_intake_runtime'") is False
        buyer,seller,other=(f[k] for k in ("buyer_user","seller_user","other_user"))
        req=uuid4();data=d("bytes")
        args=(req,"ENROLLMENT",f["buyer_enrollment"],"IDENTITY_DOCUMENT","image/png",123,data)
        actor(buyer);deny(intent,args,"55000");admin()
        policy=v("""INSERT INTO marketplace.city_commercial_evidence_upload_policies(mode,target_kind,file_kind,mime_type,max_bytes,approval_sha256,enabled,effective_at,expires_at)
        VALUES('test','ENROLLMENT','IDENTITY_DOCUMENT','image/png',1024,%s,true,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id""",(d("policy"),))
        actor(other);deny(intent,args,"42501")
        actor(buyer);r=v(intent,args);assert r["status"]=="AWAITING_PRIVATE_UPLOAD" and v(intent,args)==r
        iid=r["intentId"];deny(auth,(buyer,iid),"42501");deny("SELECT * FROM marketplace.city_commercial_evidence_upload_intents",(),"42501")
        altered=list(args);altered[-2]=124;deny(intent,altered,"22023")
        oversized=list(args);oversized[0]=uuid4();oversized[-2]=1025;deny(intent,oversized,"55000")
        actor(other);assert v("SELECT marketplace.list_my_city_commercial_evidence_uploads(30)")==[]
        runtime();deny(auth,(other,iid),"42501");deny("SELECT * FROM marketplace.city_commercial_evidence_upload_receipts",(),"42501")
        descriptor=v(auth,(buyer,iid));assert descriptor["logicalKey"]=="private-evidence-intake/"+iid and descriptor["sha256"]==data
        deny(commit,(buyer,iid,d("wrong"),"image/png",123),"22023")
        deny(commit,(buyer,iid,data,"application/pdf",123),"22023")
        receipt=v(commit,(buyer,iid,data,"image/png",123));assert receipt["status"]=="PENDING_REVIEW" and v(commit,(buyer,iid,data,"image/png",123))==receipt
        assert "logicalKey" not in receipt and "sha256" not in receipt
        admin()
        actor(buyer);mine=v("SELECT marketplace.list_my_city_commercial_evidence_uploads(30)");assert mine[0]["status"]=="PENDING_REVIEW" and mine[0]["receipt_id"]==receipt["receiptId"]
        assert all(k not in mine[0] for k in ("logical_key","declared_sha256","observed_sha256"));admin()
        # Independent seller onboarding document, same policy but exact distinct owner.
        actor(seller);seller_intent=v(intent,(uuid4(),"ENROLLMENT",f["seller_enrollment"],"IDENTITY_DOCUMENT","image/png",100,d("seller bytes")));admin()
        runtime();deny(auth,(buyer,seller_intent["intentId"]),"42501");admin()
        # Real catalogue author and producer independently scoped, no upload is
        # a reviewed evidence manifest or product publication.
        family=v("INSERT INTO marketplace.catalogue_families(family_name,category_code,category_group,record_class) VALUES('QA intake art','ART','handicraft','OWNER_SUPPLIED_PROFILE') RETURNING id")
        terms=d("terms");cp=v("""INSERT INTO marketplace.city_commercial_catalogue_policies(mode,category_code,approval_sha256,supply_terms_sha256,required_compliance_types,enabled,effective_at,expires_at)
         VALUES('test','ART',%s,%s,ARRAY['QA_ART'],true,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id""",(d("cat policy"),terms))
        db.execute("INSERT INTO marketplace.listing_draft_site_access(location_id,user_id,capability) VALUES(%s,%s,'AUTHOR')",(f["seller_site"],seller))
        draft=uuid4();actor(seller)
        v("SELECT marketplace.submit_city_commercial_catalogue_draft(%s,%s,%s,%s,%s,'QA product','blue',1,'piece','QA cotton','MADE',2500,true)",(draft,cp,f["seller_site"],family,f["producer_site"]))
        admin();db.execute("""INSERT INTO marketplace.city_commercial_evidence_upload_policies(mode,target_kind,file_kind,mime_type,max_bytes,approval_sha256,enabled,effective_at,expires_at)
        VALUES('test','CATALOGUE','MEDIA','image/png',1024,%s,true,clock_timestamp(),clock_timestamp()+interval '1 day')""",(d("cat upload policy"),))
        actor(f["producer_user"]);deny(intent,(uuid4(),"CATALOGUE",draft,"MEDIA","image/png",100,data),"42501")
        v("SELECT marketplace.confirm_city_commercial_catalogue_producer(%s,%s,%s,true)",(draft,terms,uuid4()))
        producer_upload=v(intent,(uuid4(),"CATALOGUE",draft,"MEDIA","image/png",100,data))
        actor(seller);product_upload=v(intent,(uuid4(),"CATALOGUE",draft,"MEDIA","image/png",100,data));admin()
        runtime();deny(auth,(buyer,product_upload["intentId"]),"42501")
        assert v(commit,(seller,product_upload["intentId"],data,"image/png",100))["status"]=="PENDING_REVIEW"
        assert v(auth,(f["producer_user"],producer_upload["intentId"]))["status"]=="AWAITING_PRIVATE_UPLOAD";admin()
        # Expired unreceived intent/disabled policy deny storage authorization.
        expired=v("""WITH stamp AS MATERIALIZED (SELECT clock_timestamp()-interval '20 minutes' AS created)
        INSERT INTO marketplace.city_commercial_evidence_upload_intents(owner_user_id,policy_id,enrollment_id,request_id,declared_mime,declared_bytes,declared_sha256,created_at,expires_at)
        SELECT %s,%s,%s,%s,'image/png',100,%s,created,created+interval '10 minutes' FROM stamp RETURNING id""",(buyer,policy,f["buyer_enrollment"],uuid4(),data))
        runtime();deny(auth,(buyer,expired),"55000");admin()
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.city_commercial_evidence_upload_policies SET enabled=false WHERE id=%s",(policy,))
            runtime();deny(auth,(seller,seller_intent["intentId"]),"42501");admin()
        assert db.execute(counts).fetchone()==before
        assert v("SELECT count(*) FROM marketplace.city_commercial_evidence_upload_receipts")==2
    # Default-empty separate ingress and subject budgets; exercise actual windows in rollback.
    with db.transaction(force_rollback=True):
        def rate(scope,subject):
            return db.execute("SELECT gramsetu_runtime_security.consume(%s,%s)",(scope,subject)).fetchone()[0]
        assert rate('private_evidence_ingress','shared') is False
        assert rate('private_evidence_actor','a'*64) is False
        db.execute("INSERT INTO gramsetu_runtime_security.budgets(scope,requests_per_minute,enabled,reviewed_evidence_sha256) VALUES('private_evidence_ingress',1,true,%s),('private_evidence_actor',1,true,%s)",('a'*64,'b'*64))
        for scope,subject in [('private_evidence_ingress','shared'),('private_evidence_actor','a'*64)]:
            assert rate(scope,'wrong') is False
            assert rate(scope,subject) is True
            minute=db.execute("SELECT date_trunc('minute',clock_timestamp(),'UTC')").fetchone()[0]
            second=rate(scope,subject)
            if minute==db.execute("SELECT date_trunc('minute',clock_timestamp(),'UTC')").fetchone()[0]:assert second is False
    print("PASS actual private upload owner buyer/seller/consenting maker, exact intent/replay/bytes, isolated runtime ACL, foreign/expired/oversize/revoked denial; no verified evidence/media/publication")
