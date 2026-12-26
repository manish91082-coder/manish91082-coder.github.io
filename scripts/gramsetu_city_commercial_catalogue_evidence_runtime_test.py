"""Actual 0161 review/publication using canonical draft and 0146 actors, rollback only."""
from uuid import uuid4
from hashlib import sha256
from psycopg.types.json import Jsonb
import psycopg
from gramsetu_city_commercial_fixture import city_commercial_fixture


def exercise_city_commercial_catalogue_evidence_runtime(db):
    def v(sql,args=()):return db.execute(sql,args).fetchone()[0]
    def actor(u):
        db.execute("RESET ROLE")
        db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(u),))
        db.execute("SET LOCAL ROLE authenticated")
    def admin():db.execute("RESET ROLE")
    def deny(sql,args,code):
        with db.transaction(force_rollback=True):
            try:db.execute(sql,args)
            except psycopg.Error as e:assert e.sqlstate==code,repr(e)
            else:raise AssertionError("expected denial "+sql)
    d=lambda x:sha256(("synthetic catalogue QA "+x).encode()).hexdigest()
    submit="SELECT marketplace.submit_city_commercial_catalogue_draft(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,true)"
    consent="SELECT marketplace.confirm_city_commercial_catalogue_producer(%s,%s,%s,true)"
    review="SELECT marketplace.review_city_commercial_catalogue(%s,%s,%s,true)"
    publish="SELECT marketplace.publish_city_commercial_catalogue(%s,%s,true)"
    queue="SELECT marketplace.list_my_city_commercial_catalogue_work(30)"
    counts="SELECT (SELECT count(*) FROM marketplace.inventory_lots),(SELECT count(*) FROM marketplace.city_commercial_offer_scopes),(SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.payments)"
    before=db.execute(counts).fetchone()
    with city_commercial_fixture(db) as f:
        seller,producer,loc,site,verifier,ops=(f[k] for k in ('seller_org','producer_org','seller_site','producer_site','verifier','ops'))
        family=v("INSERT INTO marketplace.catalogue_families(family_name,category_code,category_group,record_class) VALUES('QA commercial art','ART','handicraft','OWNER_SUPPLIED_PROFILE') RETURNING id")
        draft=uuid4()
        actor(f['seller_user']);assert v("SELECT marketplace.read_city_commercial_catalogue_policy('ART')") is None;admin()
        terms=d('terms')
        policy=v("""INSERT INTO marketplace.city_commercial_catalogue_policies(mode,category_code,approval_sha256,supply_terms_sha256,required_compliance_types,effective_at,expires_at)
          VALUES('test','ART',%s,%s,ARRAY['QA_ART'],clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id""",(d('approval'),terms))
        args=(draft,policy,loc,family,site,'QA woven item','blue',1,'piece','QA cotton','MADE',2500)
        actor(f['seller_user']);deny(submit,args,'55000');admin()
        db.execute("UPDATE marketplace.city_commercial_catalogue_policies SET enabled=true WHERE id=%s",(policy,))
        db.execute("INSERT INTO marketplace.listing_draft_site_access(location_id,user_id,capability) VALUES(%s,%s,'AUTHOR'),(%s,%s,'REVIEWER')",(loc,f['seller_user'],loc,verifier))
        actor(f['franchise_user']);deny(submit,args,'42501')
        actor(f['seller_user']);assert v(submit,args)==draft and v(submit,args)==draft
        bad=list(args);bad[-1]=1;deny(submit,bad,'22023')
        assert v(queue)[0]['sale_ready'] is False
        actor(f['other_user']);assert v(queue)==[];deny(consent,(draft,terms,uuid4()),'42501')
        actor(f['producer_user']);assert v(queue)[0]['producer_name']=='QA synthetic PRODUCER'
        deny(consent,(draft,d('wrong'),uuid4()),'42501')
        rq=uuid4();assert v(consent,(draft,terms,rq))==draft and v(consent,(draft,terms,rq))==draft
        deny(consent,(draft,terms,uuid4()),'22023');admin()
        m=v("""INSERT INTO marketplace.city_commercial_catalogue_evidence_manifests(draft_id,private_evidence_reference,manifest_sha256,origin_private_object_key,origin_sha256,media_object_key,media_sha256,media_rights_basis,rights_evidence_sha256,compliance_evidence,expires_at)
          VALUES(%s,%s,%s,%s,%s,%s,%s,'QA synthetic rights',%s,%s,clock_timestamp()+interval '1 day') RETURNING id""",
          (draft,uuid4(),d('manifest'),'private/qa/origin',d('origin'),'public/qa/media',d('media'),d('rights'),Jsonb({'QA_ART':d('compliance')})))

        wrapper="SELECT gramsetu_catalogue_evidence_runtime.authorize_review_artifacts(%s,%s,%s)"
        assert v("SELECT rolcanlogin OR rolinherit OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls FROM pg_roles WHERE rolname='gramsetu_commercial_catalogue_evidence_runtime'") is False
        actor(verifier);deny(wrapper,(verifier,draft,m),"42501");admin()
        def runtime():
            admin();db.execute("SET LOCAL ROLE gramsetu_commercial_catalogue_evidence_runtime")
        runtime();deny(wrapper,(verifier,draft,m),"55000");deny(wrapper,(f['other_user'],draft,m),"42501")
        deny(wrapper,(f['seller_user'],draft,m),"42501");deny(wrapper,(ops,draft,m),"42501")
        deny("SELECT * FROM marketplace.city_commercial_catalogue_artifact_locators",(),"42501");admin()
        def insert(kind,label,sha,mime="text/plain",length=32):
            db.execute("""INSERT INTO marketplace.city_commercial_catalogue_artifact_locators(manifest_id,artifact_kind,compliance_type,logical_key,artifact_sha256,mime_type,byte_count)
            VALUES(%s,%s,%s,%s,%s,%s,%s)""",(m,kind,label,"catalogue-evidence/"+str(m)+"/"+uuid4().hex,sha,mime,length))
        for kind,artifact_hash in (("MANIFEST",d("manifest")),("ORIGIN",d("origin")),("RIGHTS",d("rights"))):insert(kind,"",artifact_hash)
        insert("MEDIA","",d("media"),"image/png",100)
        with db.transaction(force_rollback=True):
            insert("COMPLIANCE","QA_ART",d("wrong"));runtime();deny(wrapper,(verifier,draft,m),"55000");admin()
        insert("COMPLIANCE","QA_ART",d("compliance"))
        runtime();result=v(wrapper,(verifier,draft,m));admin()
        assert result['draftId']==str(draft) and result['manifestId']==str(m) and len(result['artifacts'])==5
        assert {a['kind'] for a in result['artifacts']}=={'MANIFEST','ORIGIN','RIGHTS','MEDIA','COMPLIANCE'}
        assert all(a['logicalKey'].startswith("catalogue-evidence/"+str(m)+"/") for a in result['artifacts'])
        assert all('origin_private_object_key' not in a and 'private_evidence_reference' not in a for a in result['artifacts'])
        for sql,param in (
          ("UPDATE marketplace.city_commercial_catalogue_evidence_manifests SET revoked_at=clock_timestamp() WHERE id=%s",m),
          ("UPDATE marketplace.listing_draft_site_access SET revoked_at=clock_timestamp() WHERE location_id=%s AND capability='REVIEWER'",loc),
          ("UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s AND platform_role='VERIFIER'",verifier),
          ("UPDATE marketplace.city_commercial_identity_proofs SET revoked_at=clock_timestamp() WHERE verified_user_id=%s",f['producer_user'])):
            with db.transaction(force_rollback=True):
                db.execute(sql,(param,));runtime();deny(wrapper,(verifier,draft,m),"42501");admin()
        assert db.execute(counts).fetchone()==before
    assert db.execute(counts).fetchone()==before
    print("PASS actual server-only reviewer exact artifact locator authorization; missing/wrong hash, foreign actor, direct ACL, revoked manifest/site/role/identity denied; no stock/order/payment")
