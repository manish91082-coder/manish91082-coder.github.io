"""Actual 0146 dual-capability QA; no title, stock, order or payment."""
from uuid import uuid4
from hashlib import sha256
import psycopg
from gramsetu_city_commercial_fixture import city_commercial_fixture


def exercise_city_commercial_franchise_retail_scope(db):
    def v(sql,args=()):return db.execute(sql,args).fetchone()[0]
    def actor(u):
        db.execute("SET LOCAL ROLE authenticated")
        db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(u),))
    def admin():db.execute("RESET ROLE")
    def deny(sql,args,code):
        with db.transaction(force_rollback=True):
            try:db.execute(sql,args)
            except psycopg.Error as e: assert e.sqlstate==code,repr(e)
            else:raise AssertionError("expected denial")
    counts="""SELECT (SELECT count(*) FROM marketplace.inventory_lots),(SELECT count(*) FROM marketplace.inventory_movements),
      (SELECT count(*) FROM marketplace.orders),(SELECT count(*) FROM marketplace.payments),
      (SELECT count(*) FROM marketplace.seller_listings),(SELECT count(*) FROM marketplace.commercial_payment_intents)"""
    before=db.execute(counts).fetchone()
    approve="SELECT marketplace.approve_city_commercial_franchise_retail(%s,%s,true)"
    current="SELECT marketplace.city_commercial_franchise_retail_scope_is_current(%s,%s,%s,%s)"
    locked="SELECT marketplace.lock_city_commercial_franchise_retail_scope_current(%s,%s,%s,%s)"
    d=lambda x:sha256(("synthetic QA "+x).encode()).hexdigest()
    with city_commercial_fixture(db) as f:
        org,site,act=f["franchise_org"],f["franchise_site"],f["franchise_activation"]
        assert v("SELECT marketplace.city_commercial_seller_is_current(%s)",(org,)) is False
        assert v("SELECT marketplace.city_commercial_seller_is_current(%s)",(f["seller_org"],)) is True
        assert v("SELECT count(*) FROM marketplace.seller_profiles WHERE organisation_id=%s",(org,))==0
        staff=uuid4()
        db.execute('INSERT INTO neon_auth."user"(id) VALUES(%s)',(staff,))
        member=v("""INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status)
          VALUES(%s,%s,'SELLER_OPERATOR','ACTIVE') RETURNING id""",(org,staff))
        merchant=v("""INSERT INTO marketplace.commercial_merchant_accounts(provider,mode,provider_account_id,agreement_sha256,verified_by,approved_by,verified_at,approved_at,verification_enabled)
          VALUES('RAZORPAY','test',%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),true) RETURNING id""",("acc_QA"+uuid4().hex,d("merchant"),f["verifier"],f["ops"]))
        scope=v("""INSERT INTO marketplace.commercial_merchant_seller_scopes(merchant_account_id,seller_organisation_id,agreement_sha256,verified_by,approved_by,verified_at,approved_at,active)
          VALUES(%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),true) RETURNING id""",(merchant,org,d("scope"),f["verifier"],f["ops"]))
        def review(member_id,authorized=False):
            return v("""INSERT INTO marketplace.city_commercial_franchise_retail_reviews(franchise_activation_id,seller_operator_member_id,merchant_scope_id,mode,
              private_legal_evidence_reference,legal_tax_service_contract_sha256,operator_authority_evidence_sha256,verifier_id,verified_at,expires_at,retail_authorized)
              VALUES(%s,%s,%s,'test',%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 day',%s) RETURNING id""",
              (act,member_id,scope,uuid4(),d("legal"),d("staff"),f["verifier"],authorized))
        r=review(member)
        actor(f["ops"]);deny(approve,(r,uuid4()),"42501");admin()
        db.execute("UPDATE marketplace.city_commercial_franchise_retail_reviews SET revoked_at=clock_timestamp() WHERE id=%s",(r,))
        r=review(f["franchise_member"],True)
        actor(f["ops"]);deny(approve,(r,uuid4()),"42501");admin()
        db.execute("UPDATE marketplace.city_commercial_franchise_retail_reviews SET revoked_at=clock_timestamp() WHERE id=%s",(r,))
        r=review(member,True)
        req=uuid4()
        for u in (f["franchise_user"],staff,f["verifier"],f["other_user"]):
            actor(u);deny(approve,(r,req),"42501");admin()
        args=(org,site,scope,"test")
        assert v(current,args) is False
        actor(f["ops"])
        assert v(approve,(r,req))==r
        assert v(approve,(r,req))==r
        deny(approve,(r,uuid4()),"22023");admin()
        assert v("SELECT organisation_type FROM marketplace.organisations WHERE id=%s",(org,))=="FRANCHISE_OPERATOR"
        assert v("SELECT count(*) FROM marketplace.city_commercial_actor_activations WHERE organisation_id=%s",(org,))==1
        assert v("SELECT verification_status FROM marketplace.seller_profiles WHERE organisation_id=%s",(org,))=="VERIFIED"
        assert v(current,args) is False  # merchant sales default off
        assert v("SELECT marketplace.city_commercial_seller_is_current(%s)",(org,)) is False
        db.execute("UPDATE marketplace.commercial_merchant_accounts SET sales_enabled=true WHERE id=%s",(merchant,))
        assert v(current,args) is True and v(locked,args) is True
        assert v("SELECT marketplace.city_commercial_seller_site_is_current(%s,%s)",(org,site)) is True
        assert v("SELECT marketplace.lock_city_commercial_seller_site_current(%s,%s)",(org,site)) is True
        assert v("SELECT marketplace.lock_city_commercial_seller_current(%s)",(org,)) is True
        operator="SELECT marketplace.city_commercial_franchise_retail_operator_is_current(%s,%s,%s,%s,%s)"
        assert v(operator,(org,site,staff,scope,"test")) is True
        assert v(operator,(org,site,f["franchise_user"],scope,"test")) is False
        assert v(current,(org,uuid4(),scope,"test")) is False
        assert v(current,(org,site,uuid4(),"test")) is False
        assert v(current,(org,site,scope,"live")) is False
        actor(f["franchise_user"]);deny(current,args,"42501");deny("UPDATE marketplace.city_commercial_franchise_retail_reviews SET revoked_at=clock_timestamp() WHERE id=%s",(r,),"42501");admin()
        for sql,param in (
            ("UPDATE marketplace.organisation_members SET membership_status='SUSPENDED' WHERE id=%s",member),
            ("UPDATE marketplace.commercial_merchant_accounts SET sales_enabled=false WHERE id=%s",merchant),
            ("UPDATE marketplace.commercial_merchant_seller_scopes SET active=false WHERE id=%s",scope),
            ("UPDATE marketplace.city_commercial_identity_proofs SET revoked_at=clock_timestamp() WHERE id=%s",f["franchise_identity_proof"]),
            ("UPDATE marketplace.city_commercial_franchise_retail_reviews SET revoked_at=clock_timestamp() WHERE id=%s",r)):
            with db.transaction(force_rollback=True):
                db.execute(sql,(param,))
                assert v(current,args) is False and v(locked,args) is False
                assert v("SELECT marketplace.city_commercial_seller_is_current(%s)",(org,)) is False
                assert v("SELECT marketplace.city_commercial_seller_is_current(%s)",(f["seller_org"],)) is True
        assert db.execute(counts).fetchone()==before
    assert db.execute(counts).fetchone()==before
    print("PASS: distinct franchise retail reviewed legal/staff/merchant scope, default-off and independent exact approval/replay, current locks/revocation; existing seller unchanged; zero title/stock/order/payment")
