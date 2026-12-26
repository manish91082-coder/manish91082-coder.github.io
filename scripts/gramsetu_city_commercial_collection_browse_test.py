"""0203 canonical collection regression on an existing verified test scope.
Synthetic revisions are rollback-only; no new stock, sales or public listings."""
from uuid import uuid4
import psycopg
def exercise_city_commercial_collection_browse(db,art_scope):
    def run(q,*a):return db.execute(q,a)
    def one(q,*a):return run(q,*a).fetchone()[0]
    def deny(q,*a):
        with db.transaction(force_rollback=True):
            try:one(q,*a)
            except psycopg.Error:return
            raise AssertionError('unexpected browse privilege or argument: '+q)
    sql='SELECT marketplace.list_city_commercial_pickup_collection_offers(%s,%s,%s,%s)'
    with db.transaction(force_rollback=True):
        assert one('SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)',art_scope) is True
        ids=[]
        for revision in range(2,15):
            sid=uuid4();category='VILLAGE_NONFOOD' if revision==14 else 'MP_ART_HANDLOOM'
            run("""INSERT INTO marketplace.city_commercial_offer_scopes
              SELECT (jsonb_populate_record(NULL::marketplace.city_commercial_offer_scopes,
                to_jsonb(s)||jsonb_build_object('id',%s::uuid,'revision',%s::bigint,'category_class',%s::text))).*
              FROM marketplace.city_commercial_offer_scopes s WHERE s.id=%s""",sid,revision,category,art_scope)
            assert one('SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)',sid) is True
            ids.append(sid)
        village=ids[-1]
        run('SET LOCAL ROLE anonymous')
        old=one("SELECT marketplace.list_city_commercial_pickup_offers('456001',12)")
        assert len(old)==12 and all(x['category_class']=='MP_ART_HANDLOOM' for x in old)
        actual=one(sql,'456001','VILLAGE_ORIGIN','test',12)
        assert actual['limited'] is False and [x['id'] for x in actual['offers']]==[str(village)]
        art=one(sql,'456001','MP_ART_HANDLOOM','test',12)
        assert art['limited'] is True and len(art['offers'])==12 and all(x['category_class']=='MP_ART_HANDLOOM' for x in art['offers'])
        assert one(sql,'456001','MP_LOCAL_FOOD','test',12)=={'offers':[],'limited':False}
        assert one(sql,'456001','VILLAGE_ORIGIN','live',12)=={'offers':[],'limited':False}
        deny(sql,'456001','anything','test',12);deny(sql,'456001','ALL','test',21)
        deny(sql,'bad','ALL','test',12);deny('SELECT count(*) FROM marketplace.city_commercial_offer_scopes')
        run('RESET ROLE')
        run('UPDATE marketplace.city_commercial_offer_scopes SET sales_enabled=false,fulfilment_enabled=false,revoked_at=clock_timestamp() WHERE id=%s',village)
        run('SET LOCAL ROLE anonymous')
        assert one(sql,'456001','VILLAGE_ORIGIN','test',12)=={'offers':[],'limited':False}
        run('RESET ROLE')
    print('PASS 0203 actual canonical category before limit, exact stock/merchant gate, anonymous scope and revoked denial')
