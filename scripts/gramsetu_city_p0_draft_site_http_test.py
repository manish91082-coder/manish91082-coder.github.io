"""Run the City draft site browser regression against the restored PostgREST gateway."""
import json
import os
from pathlib import Path
import subprocess
from uuid import uuid4


def exercise_city_p0_draft_site_browser(db,rpc,secret,http_port,frontend,access_token):
    if not frontend:
        return
    seller,reviewer,operations,other=(uuid4() for _ in range(4))
    db.execute('INSERT INTO neon_auth."user"(id) VALUES (%s),(%s),(%s),(%s)',
               (seller,reviewer,operations,other))
    db.execute("""INSERT INTO marketplace.platform_roles(user_id,platform_role)
        VALUES (%s,'VERIFIER'),(%s,'OPERATIONS_ADMIN'),(%s,'OPERATIONS_ADMIN')""",
               (reviewer,reviewer,operations))
    actors={name:{"id":str(actor),"token":access_token(actor,secret)} for name,actor in
            (("seller",seller),("reviewer",reviewer),("ops",operations),("other",other))}
    seller_token,reviewer_token,ops_token=(actors[name]["token"] for name in ("seller","reviewer","ops"))
    intake=rpc("submit_my_franchise_p0_intake",{"p_role":"SELLER","p_request_id":str(uuid4()),
        "p_confirmed":True},seller_token)["intake_id"]
    rpc("accept_my_franchise_p0_seller_agreement",{"p_intake_id":intake,"p_version":"P0-SELLER-1",
        "p_confirmed":True},seller_token)
    rpc("start_franchise_p0_intake_review",{"p_intake_id":intake,"p_request_id":str(uuid4())},reviewer_token)
    rpc("review_city_p0_test_seller",{"p_intake_id":intake,"p_request_id":str(uuid4()),"p_action":"APPROVE",
        "p_confirmed":True},reviewer_token)
    admission=rpc("admit_city_p0_test_seller",{"p_intake_id":intake,"p_request_id":str(uuid4()),
        "p_confirmed":True},ops_token)
    search="QA-DRAFT-"+uuid4().hex
    family,=db.execute("""INSERT INTO marketplace.catalogue_families
        (family_name,category_code,category_group,record_class,district_reference)
        VALUES (%s,'ART','handicraft','OWNER_SUPPLIED_PROFILE','Ujjain') RETURNING id""",(search,)).fetchone()
    db.execute("""INSERT INTO marketplace.catalogue_families
        (family_name,category_code,category_group,record_class,family_status)
        VALUES (%s,'services','services','OWNER_SUPPLIED_PROFILE','DISCOVERY_ONLY'),
        (%s,'ART','handicraft','OWNER_SUPPLIED_PROFILE','ARCHIVED')""",
               (search+"-service",search+"-archived"))
    count_before=db.execute("""SELECT count(*) FROM marketplace.product_skus""").fetchone()
    fixture=dict(intake=intake,family=str(family),search=search,**actors)
    env=dict(os.environ,GRAMSETU_BROWSER_FRONTEND=frontend,
             GRAMSETU_BROWSER_POSTGREST=f"http://127.0.0.1:{http_port}/",
             GRAMSETU_CITY_DRAFT_SITE_FIXTURE=json.dumps(fixture))
    env.pop("PGRST_JWT_SECRET",None)
    script=Path(__file__).resolve().parents[1]/"gramsetu/marketplace/e2e/city-p0-draft-site-restore.cjs"
    subprocess.run(["node",str(script)],env=env,check=True,timeout=90)
    draft,location,revision=db.execute("""SELECT id,location_id,latest_revision FROM marketplace.listing_drafts
        WHERE organisation_id=%s AND catalogue_family_id=%s""",(admission["organisation_id"],family)).fetchone()
    assert revision==2
    assert db.execute("SELECT count(*) FROM marketplace.listing_draft_revisions WHERE draft_id=%s",(draft,)).fetchone()==(2,)
    assert db.execute("SELECT count(*) FROM marketplace.listing_draft_reviews WHERE draft_id=%s",(draft,)).fetchone()==(2,)
    assert db.execute("SELECT count(*) FROM marketplace.product_skus").fetchone()==count_before
    for table in ("seller_listings","inventory_lots"):
        assert db.execute(f"SELECT count(*) FROM marketplace.{table} WHERE organisation_id=%s",
                          (admission["organisation_id"],)).fetchone()==(0,)
    rpc("review_city_p0_test_seller",{"p_intake_id":intake,"p_request_id":str(uuid4()),"p_action":"REJECT",
        "p_confirmed":True},reviewer_token)
    assert db.execute("SELECT location_status FROM marketplace.inventory_locations WHERE id=%s",(location,)).fetchone()==("SUSPENDED",)
    assert db.execute("SELECT count(*),count(revoked_at) FROM marketplace.listing_draft_site_access WHERE location_id=%s",
                      (location,)).fetchone()==(2,2)
    print("PASS: browser activates only a synthetic seller draft site, submits exactly one draft through response loss, reviews revision 2 and closes scoped access")
