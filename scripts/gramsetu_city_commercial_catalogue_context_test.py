"""0163 exact read-only discovery and role scope, rollback-only actual DB."""
from hashlib import sha256
import psycopg
from gramsetu_city_commercial_fixture import city_commercial_fixture


def exercise_city_commercial_catalogue_context(db):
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
            else:raise AssertionError("expected denial")
    read="SELECT marketplace.read_my_city_commercial_catalogue_context(%s,%s,%s)"
    digest=lambda x:sha256(("QA synthetic "+x).encode()).hexdigest()
    with city_commercial_fixture(db) as f:
        db.execute("INSERT INTO marketplace.city_commercial_catalogue_policies(mode,category_code,approval_sha256,supply_terms_sha256,required_compliance_types,effective_at,expires_at,enabled) VALUES('test','ART',%s,%s,ARRAY['QA_ART'],clock_timestamp(),clock_timestamp()+interval '1 day',true)",(digest("approval"),digest("terms")))
        db.execute("INSERT INTO marketplace.catalogue_families(family_name,category_code,record_class) VALUES('QA scoped family','ART','OWNER_SUPPLIED_PROFILE'),('QA hidden food','FOOD','OWNER_SUPPLIED_PROFILE')")
        db.execute("INSERT INTO marketplace.listing_draft_site_access(location_id,user_id,capability) VALUES(%s,%s,'AUTHOR')",(f["seller_site"],f["seller_user"]))
        actor(f["seller_user"]);r=v(read,("ART","QA scoped",20));assert len(r["seller_sites"])==1 and len(r["families"])==1 and r["sources"]==[];admin()
        gid=v("INSERT INTO marketplace.city_commercial_catalogue_source_discovery_grants(seller_organisation_id,seller_location_id,producer_organisation_id,producer_site_id,consent_evidence_sha256,expires_at) VALUES(%s,%s,%s,%s,%s,clock_timestamp()+interval '1 day') RETURNING id",(f["seller_org"],f["seller_site"],f["producer_org"],f["producer_site"],digest("consent")))
        actor(f["seller_user"]);r=v(read,("ART","QA scoped",20));assert len(r["sources"])==1 and r["sources"][0]["producer_site_id"]==str(f["producer_site"])
        assert "consent_evidence_sha256" not in r["sources"][0]
        deny("UPDATE marketplace.city_commercial_catalogue_source_discovery_grants SET revoked_at=clock_timestamp() WHERE id=%s",(gid,),"42501")
        deny(read,("ART","",100),"42501")
        for u in (f["other_user"],f["franchise_user"],f["producer_user"],f["verifier"]):
            actor(u);r=v(read,("ART","",20));assert r["seller_sites"]==[] and r["sources"]==[] and r["families"]==[]
        admin()
        # Reuse actual enrolled seller, scoped AUTHOR and independent source
        # discovery. Browser submissions live only inside a nested rollback.
        from gramsetu_city_commercial_actual_browser_test import ENABLED, run_case
        if ENABLED:
            counts="SELECT (SELECT count(*) FROM marketplace.city_commercial_catalogue_submissions),(SELECT count(*) FROM marketplace.seller_listings),(SELECT count(*) FROM marketplace.inventory_lots),(SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.payments)"
            before=db.execute(counts).fetchone()
            with db.transaction(force_rollback=True):
                family=v("INSERT INTO marketplace.catalogue_families(family_name,category_code,category_group,record_class) VALUES('QA art family','ART','handicraft','OWNER_SUPPLIED_PROFILE') RETURNING id")
                policy=v("SELECT id FROM marketplace.city_commercial_catalogue_policies WHERE mode='test' AND category_code='ART' AND enabled")
                fixture={"seller":str(f["seller_user"]),"other":str(f["other_user"]),"location":str(f["seller_site"]),"source":str(f["producer_site"]),"family":str(family),"policy":str(policy)}
                actor(f["seller_user"]);context=v(read,("ART","",30));admin()
                assert [x["location_id"] for x in context["seller_sites"]]==[fixture["location"]]
                assert [x["producer_site_id"] for x in context["sources"]]==[fixture["source"]]
                assert context["policy"]["policy_id"]==fixture["policy"] and any(x["family_id"]==fixture["family"] and x["family_name"]=="QA art family" for x in context["families"])
                calls=run_case(db,"catalogue",fixture,"desktop-chromium")
                assert sum(name=="submit_city_commercial_catalogue_draft" for name,_,_ in calls)==2
                assert any(name=="read_my_city_commercial_catalogue_context" and who==fixture["other"] for name,who,_ in calls)
                assert db.execute(counts).fetchone()==tuple(a+b for a,b in zip(before,(2,0,0,0,0)))
                rows=db.execute("SELECT product_name,variant_name,pack_quantity,pack_unit,materials,price_minor FROM marketplace.city_commercial_catalogue_submissions WHERE author_id=%s AND family_id=%s ORDER BY product_name",(f["seller_user"],family)).fetchall()
                assert rows==[("QA actual one","blue",2,"piece","wood",3025),("QA actual two","red",1,"set","clay",5000)]
                actor(f["other_user"]);assert v("SELECT marketplace.list_my_city_commercial_catalogue_work(50)")==[];admin()
                print("PASS actual local browser SQL two confirmed draft rows, foreign read denial, no sale/stock/order/payment")
            assert db.execute(counts).fetchone()==before
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.city_commercial_catalogue_source_discovery_grants SET revoked_at=clock_timestamp() WHERE id=%s",(gid,))
            actor(f["seller_user"]);assert v(read,("ART","",20))["sources"]==[];admin()
        actor(f["seller_user"]);assert v(read,("FOOD","",20))["families"]==[]
        admin()
    print("PASS 0163 current seller/site AUTHOR, bounded family search, independent trusted source discovery only, cross-role denial and grant revocation")
