"""Actual 0161 review/publication using canonical draft and 0146 actors, rollback only."""
from uuid import uuid4
from hashlib import sha256
from psycopg.types.json import Jsonb
import psycopg
from gramsetu_city_commercial_fixture import city_commercial_fixture


def exercise_city_commercial_catalogue_publication(db):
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
        from gramsetu_city_commercial_catalogue_publication_browser_test import ENABLED,run_phase
        def snapshot():
            return v("""SELECT jsonb_build_object(
              'submission',(SELECT to_jsonb(q) FROM marketplace.city_commercial_catalogue_submissions q WHERE draft_id=%s),
              'consent',(SELECT to_jsonb(q) FROM marketplace.city_commercial_catalogue_producer_consents q WHERE draft_id=%s),
              'review',(SELECT to_jsonb(q) FROM marketplace.city_commercial_catalogue_reviews q WHERE draft_id=%s),
              'publication',(SELECT to_jsonb(q) FROM marketplace.city_commercial_catalogue_publications q WHERE draft_id=%s),
              'submissions',(SELECT count(*) FROM marketplace.city_commercial_catalogue_submissions),
              'consents',(SELECT count(*) FROM marketplace.city_commercial_catalogue_producer_consents),
              'reviews',(SELECT count(*) FROM marketplace.city_commercial_catalogue_reviews),
              'publications',(SELECT count(*) FROM marketplace.city_commercial_catalogue_publications),
              'skus',(SELECT count(*) FROM marketplace.product_skus),'listings',(SELECT count(*) FROM marketplace.seller_listings),
              'media',(SELECT count(*) FROM marketplace.product_media),
              'originClaims',(SELECT count(*) FROM marketplace.origin_claims),
              'sourceLinks',(SELECT count(*) FROM marketplace.city_commercial_origin_supply_links),
              'intents',(SELECT count(*) FROM marketplace.commercial_payment_intents),
              'captures',(SELECT count(*) FROM marketplace.commercial_capture_journal),
              'refundJournal',(SELECT count(*) FROM marketplace.commercial_refund_journal),
              'lots',(SELECT count(*) FROM marketplace.inventory_lots),
              'offers',(SELECT count(*) FROM marketplace.city_commercial_offer_scopes),'orders',(SELECT count(*) FROM marketplace.orders),'payments',(SELECT count(*) FROM marketplace.payments))""",(draft,draft,draft,draft))
        last_snapshot=None
        def browser(phase,user,manifest=None):
            nonlocal draft,last_snapshot
            admin();start=snapshot()
            fixture=dict(actor=str(user),phase=phase,draft=None if phase=='AUTHOR' else str(draft),policy=str(policy),location=str(loc),family=str(family),source=str(site),manifest=str(manifest) if manifest else None)
            out=run_phase(db,fixture)
            if phase=='AUTHOR':draft,result=out;assert result==draft
            end=snapshot()
            if phase in ('DENY','REVIEW_CLOSED'):
                assert out is None and end==start
            else:
                request,result=out
                allowed={'AUTHOR':('submission','submissions'), 'CONSENT':('consent','consents'), 'PUBLISH':('publication','publications','skus','listings','media','originClaims','sourceLinks')}[phase]
                key=allowed[0];assert start[key] is None and end[key] is not None
                assert all(end[k]==start[k]+1 for k in allowed[1:])
                assert all(end[k]==start[k] for k in start if k not in allowed)
                if phase=='AUTHOR':
                    row=end[key];assert row['author_id']==str(user) and row['draft_id']==str(draft) and row['policy_id']==str(policy) and row['producer_site_id']==str(site) and row['seller_location_id']==str(loc) and row['family_id']==str(family) and row['price_minor']==2500
                elif phase=='CONSENT':
                    assert end[key]['producer_actor_id']==str(user) and end[key]['request_id']==str(request) and end[key]['terms_sha256']==terms
                else:
                    assert end[key]['approved_by']==str(user) and end[key]['request_id']==str(request) and result['sale_ready'] is False and all(end[key][k]==result[k] for k in ('sku_id','listing_id','source_link_id'))
            last_snapshot=end;actor(user);return out
        def replay_unchanged(user):
            if ENABLED:
                admin();assert snapshot()==last_snapshot;actor(user)
        if ENABLED:
            # Only the existing synthetic fixture, separate authorized source
            # discovery needed for the real author form (not a real consent).
            db.execute("""INSERT INTO marketplace.city_commercial_catalogue_source_discovery_grants
                (seller_organisation_id,seller_location_id,producer_organisation_id,producer_site_id,consent_evidence_sha256,expires_at)
                VALUES(%s,%s,%s,%s,%s,clock_timestamp()+interval '1 day')""",(seller,loc,producer,site,d('synthetic source discovery')))
        actor(f['franchise_user']);deny(submit,args,'42501')
        if ENABLED:
            browser('AUTHOR',f['seller_user']);args=(draft,*args[1:])
        actor(f['seller_user']);assert v(submit,args)==draft and v(submit,args)==draft;replay_unchanged(f['seller_user'])
        bad=list(args);bad[-1]=1;deny(submit,bad,'22023')
        assert v(queue)[0]['sale_ready'] is False
        actor(f['other_user']);assert v(queue)==[];deny(consent,(draft,terms,uuid4()),'42501')
        if ENABLED:browser('DENY',f['other_user'])
        actor(f['producer_user']);assert v(queue)[0]['producer_name']=='QA synthetic PRODUCER'
        deny(consent,(draft,d('wrong'),uuid4()),'42501')
        rq=browser('CONSENT',f['producer_user'])[0] if ENABLED else uuid4();assert v(consent,(draft,terms,rq))==draft and v(consent,(draft,terms,rq))==draft;replay_unchanged(f['producer_user'])
        deny(consent,(draft,terms,uuid4()),'22023');admin()
        m=v("""INSERT INTO marketplace.city_commercial_catalogue_evidence_manifests(draft_id,private_evidence_reference,manifest_sha256,origin_private_object_key,origin_sha256,media_object_key,media_sha256,media_rights_basis,rights_evidence_sha256,compliance_evidence,expires_at)
          VALUES(%s,%s,%s,%s,%s,%s,%s,'QA synthetic rights',%s,%s,clock_timestamp()+interval '1 day') RETURNING id""",
          (draft,uuid4(),d('manifest'),'private/qa/origin',d('origin'),'public/qa/media',d('media'),d('rights'),Jsonb({'QA_ART':d('compliance')})))
        actor(f['seller_user']);assert v(queue)[0]['manifest_id'] is None
        deny(review,(draft,m,uuid4()),'42501')
        if ENABLED:browser('REVIEW_CLOSED',verifier,m)
        actor(verifier);assert v(queue)[0]['manifest_id']==str(m)
        req=uuid4();assert v(review,(draft,m,req))==draft and v(review,(draft,m,req))==draft
        deny(review,(draft,m,uuid4()),'22023')
        deny(publish,(draft,uuid4()),'42501')
        actor(ops)
        with db.transaction(force_rollback=True):
            admin();db.execute("UPDATE marketplace.listing_drafts SET latest_revision=2 WHERE id=%s",(draft,));actor(ops);deny(publish,(draft,uuid4()),'55000');admin()
        actor(ops);req=browser('PUBLISH',ops)[0] if ENABLED else uuid4();result=v(publish,(draft,req));assert v(publish,(draft,req))==result;replay_unchanged(ops);deny(publish,(draft,uuid4()),'22023');admin()
        assert result['sale_ready'] is False
        sku,listing,link=(result[k] for k in ('sku_id','listing_id','source_link_id'))
        assert v("SELECT product_status FROM marketplace.product_skus WHERE id=%s",(sku,))=='ACTIVE'
        assert v("SELECT listing_status FROM marketplace.seller_listings WHERE id=%s",(listing,))=='PUBLISHED'
        assert v("SELECT producer_site_id FROM marketplace.city_commercial_origin_supply_links WHERE id=%s",(link,))==site
        assert v("SELECT count(*) FROM marketplace.product_media WHERE product_sku_id=%s AND rights_status='CLEARED' AND product_match_status='VERIFIED'",(sku,))==1
        assert db.execute(counts).fetchone()==before
        for sql,param in (("UPDATE marketplace.city_commercial_catalogue_evidence_manifests SET revoked_at=clock_timestamp() WHERE id=%s",m),
          ("UPDATE marketplace.city_commercial_catalogue_policies SET enabled=false WHERE id=%s",policy),
          ("UPDATE marketplace.listing_draft_site_access SET revoked_at=clock_timestamp() WHERE location_id=%s AND capability='REVIEWER'",loc)):
            with db.transaction(force_rollback=True):
                db.execute(sql,(param,))
                assert v("SELECT listing_status FROM marketplace.seller_listings WHERE id=%s",(listing,))=='SUSPENDED'
                assert v("SELECT product_status FROM marketplace.product_skus WHERE id=%s",(sku,))=='SUSPENDED'
                assert v("SELECT revoked_at IS NOT NULL FROM marketplace.city_commercial_origin_supply_links WHERE id=%s",(link,))
        assert db.execute(counts).fetchone()==before
        if ENABLED:print('PASS actual native browser same draft author, producer exact terms, Ops publication and exact replays; foreign denial, reviewer UI missing verified bytes closed, independent review native fixture, no stock/offer/order/payment')
    assert db.execute(counts).fetchone()==before
    print("PASS actual catalogue seller/producer independent consent, scoped verifier, distinct Ops publication and canonical origin/media/compliance, policy/evidence/site revocation, replay/stale/role denial; no stock/offer/payment/order.")
