"""Actual disposable approved public derivative authorization; no private/public storage access."""
from uuid import uuid4
from hashlib import sha256
import psycopg

def exercise_city_commercial_public_media(db,f):
    scope,sku,seller,verifier,ops=(f[k] for k in ('scope','sku','seller','verifier','ops'))
    def one(sql,*args):return db.execute(sql,args).fetchone()[0]
    def deny(sql,*args):
        with db.transaction(force_rollback=True):
            try:one(sql,*args)
            except psycopg.errors.InsufficientPrivilege:
                return
            raise AssertionError('unexpected allowed '+sql)
    assert one('SELECT marketplace.list_city_commercial_offer_media(ARRAY[%s]::uuid[],\'test\')',scope)==[]
    media=one("SELECT id FROM marketplace.product_media WHERE product_sku_id=%s AND organisation_id=%s AND rights_status='CLEARED'",sku,seller)
    asset=uuid4();h=sha256(b'synthetic approved derivative bytes metadata only').hexdigest();key=f'commercial-public/{asset}/{h}.webp'
    db.execute("""INSERT INTO marketplace.city_commercial_public_media(id,offer_scope_id,source_media_id,revision,mode,public_object_key,content_sha256,mime_type,byte_count,width,height,review_evidence_sha256,verified_by,approved_by,approved_at,expires_at)
    VALUES(%s,%s,%s,1,'test',%s,%s,'image/webp',100,800,600,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 day')""",(asset,scope,media,key,h,'e'*64,verifier,ops))
    db.execute('SET LOCAL ROLE anonymous')
    rows=one("SELECT marketplace.list_city_commercial_offer_media(ARRAY[%s]::uuid[],'test')",scope)
    assert len(rows)==1 and rows[0]['asset_id']==str(asset) and rows[0]['sha256']==h and rows[0]['width']==800
    assert 'logicalKey' not in rows[0] and 'public_object_key' not in rows[0]
    assert one("SELECT marketplace.list_city_commercial_offer_media(ARRAY[%s]::uuid[],'live')",scope)==[]
    deny('SELECT * FROM marketplace.city_commercial_public_media')
    deny("SELECT gramsetu_public_media_runtime.authorize_asset(%s,'test')",asset)
    db.execute('RESET ROLE');db.execute('SET LOCAL ROLE gramsetu_commercial_public_media_runtime')
    desc=one("SELECT gramsetu_public_media_runtime.authorize_asset(%s,'test')",asset)
    assert desc['logicalKey']==key and desc['sha256']==h and desc['mimeType']=='image/webp'
    assert one("SELECT gramsetu_public_media_runtime.authorize_asset(%s,'live')",asset) is None
    deny('SELECT * FROM marketplace.product_media')
    db.execute('RESET ROLE')
    def current_reads(*, offer_visible, derivative_visible):
        pin = one('SELECT pincode FROM marketplace.city_commercial_offer_scopes WHERE id=%s', scope)
        db.execute('SET LOCAL ROLE anonymous')
        try:
            offers = one('SELECT marketplace.list_city_commercial_pickup_offers(%s,12)', pin)
            assert any(row['id'] == str(scope) for row in offers) is offer_visible
            rows = one("SELECT marketplace.list_city_commercial_offer_media(ARRAY[%s]::uuid[],'test')", scope)
            assert any(row['asset_id'] == str(asset) for row in rows) is derivative_visible
        finally:
            db.execute('RESET ROLE')
        db.execute('SET LOCAL ROLE gramsetu_commercial_public_media_runtime')
        try:
            result = one("SELECT gramsetu_public_media_runtime.authorize_asset(%s,'test')", asset)
            assert (result is not None) is derivative_visible
        finally:
            db.execute('RESET ROLE')

    current_reads(offer_visible=True, derivative_visible=True)
    with db.transaction(force_rollback=True):
        db.execute("UPDATE marketplace.product_media SET rights_status='EXPIRED' WHERE id=%s", (media,))
        current_reads(offer_visible=False, derivative_visible=False)
    current_reads(offer_visible=True, derivative_visible=True)
    with db.transaction(force_rollback=True):
        db.execute('UPDATE marketplace.city_commercial_offer_scopes SET sales_enabled=false WHERE id=%s', (scope,))
        current_reads(offer_visible=False, derivative_visible=False)
    db.execute("SET LOCAL ROLE authenticated")
    deny('SELECT * FROM marketplace.city_commercial_public_media')
    deny("SELECT gramsetu_public_media_runtime.authorize_asset(%s,'test')", asset)
    db.execute('RESET ROLE')
    with db.transaction(force_rollback=True):
        try:
            one("UPDATE marketplace.city_commercial_public_media SET content_sha256=%s WHERE id=%s RETURNING id", 'f'*64, asset)
        except psycopg.Error as exc:
            assert exc.sqlstate == '55000'
        else:
            raise AssertionError('derivative history could be rewritten')
    db.execute("UPDATE marketplace.city_commercial_public_media SET revoked_at=clock_timestamp() WHERE id=%s", (asset,))
    current_reads(offer_visible=True, derivative_visible=False)
    assert one("SELECT gramsetu_runtime_security.consume('public_media_global','shared')") is False
    with db.transaction(force_rollback=True):
        db.execute("INSERT INTO gramsetu_runtime_security.budgets(scope,requests_per_minute,enabled,reviewed_evidence_sha256) VALUES('public_media_global',1,true,%s)",('f'*64,))
        assert one("SELECT gramsetu_runtime_security.consume('public_media_global','wrong')") is False
        assert one("SELECT gramsetu_runtime_security.consume('public_media_global','shared')") is True
        minute=one("SELECT date_trunc('minute',clock_timestamp(),'UTC')")
        denied_rate=one("SELECT gramsetu_runtime_security.consume('public_media_global','shared')")
        if minute==one("SELECT date_trunc('minute',clock_timestamp(),'UTC')"):
            assert denied_rate is False
    print('PASS native media ACL, source rights expiry hides offer and derivative, derivative-only revocation keeps valid offer')
