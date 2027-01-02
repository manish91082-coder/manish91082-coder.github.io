"""Exact canonical business fixture prefix; disposable native SQL only."""
import sys
from pathlib import Path
from hashlib import sha256
from uuid import uuid4
P=Path(__file__).resolve().parent
source=(P.parent/'0246-fixture.py').read_bytes()
assert sha256(source).hexdigest()=='2840f84cb7cfcb5f224995c3501d9134e3eadba121f1ab44c1646f0e3e856c3a'
for name,sha in {
'0210-local-db-adapter.mjs':'30397a3c678e0fbc47abd5693788983213917e05d48196258888461e2d2b6920',
'review_bridge.py':'dabaedfbf9d497c4d0729d77398b354897afd253f62e10734a4e3c36458fb651',
'review_local_errors.py':'6ad607f8bca62acbe32ce823fdd64fd914bf5fdf0ca1e6ec9424370960909195',
'gramsetu_city_commercial_fixture.py':'2d992870887b59134809c81ab1b96af1b777f8e8b1707ab7d27778576e8e3509'}.items():
    assert sha256((P.parent/name).read_bytes()).hexdigest()==sha
sys.path.insert(0,str(P.parent))
from review_bridge import DB
from review_local_errors import DBError
s=source.decode()
old="""receiver=uuid4();db.execute('INSERT INTO neon_auth."user"(id) VALUES(%s)',(receiver,));"""
assert s.count(old)==1  # Preserve independent dispatch/receive identities.
marker='        # Distinct reviewed F listing references'
assert s.count(marker)==1
s=s[:s.index(marker)] + '''
        run_scope_reviewer(db,f,sku,source_lot,lot,child,receiver,receiver_member,staff,member,route_transfer,purchase,review)
'''
def run_scope_reviewer(db,f,sku,source,lot,title,receiver,member,staff,title_member,route,purchase,retail_review):
    def val(q,*a):return db.execute(q,a).fetchone()[0]
    def deny(q,*a,code='42501'):
        with db.transaction(force_rollback=True):
            try: val(q,*a)
            except DBError as e: assert e.sqlstate==code,e
            else:raise AssertionError('unexpected allow')
    q='SELECT gramsetu_stock_scope_review_private.read_bound_lot_v1(%s,%s)'
    def bind(actor,activation,operator,site,target,kind,custody=None):
        return val("""INSERT INTO gramsetu_stock_scope_review_private.bindings(id,version,actor_id,activation_id,member_id,site_id,lot_id,scope_kind,custody_authorization_id,review_sha256,valid_from,valid_until)
        VALUES(%s,1,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp()-interval '1 second',clock_timestamp()+interval '5 minutes') RETURNING id""",
        uuid4(),actor,activation,operator,site,target,kind,custody,'d'*64)
    u=f['seller_user']; assert receiver!=u
    member=val("INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status) VALUES(%s,%s,'INVENTORY_OPERATOR','ACTIVE') RETURNING id",f['franchise_org'],u)
    db.execute("INSERT INTO marketplace.city_inventory_custody_authorizations(route_id,organisation_member_id,direction,approval_evidence_sha256,valid_until) VALUES(%s,%s,'RECEIVE',%s,clock_timestamp()+interval '1 day')",(route,member,'c'*64))
    c=val("SELECT id FROM marketplace.city_inventory_custody_authorizations WHERE route_id=%s AND organisation_member_id=%s AND direction='RECEIVE'",route,member)
    own=bind(u,f['seller_activation'],f['seller_member'],f['seller_site'],source,'SELLER_ORIGINAL')
    custody=bind(u,f['franchise_activation'],member,f['franchise_site'],lot,'FRANCHISE_CUSTODY',c)
    retail=bind(staff,f['franchise_activation'],title_member,f['franchise_site'],title,'FRANCHISE_TITLE')
    assert val(q,own,u)['view_scope']=='OWNER'
    assert val(q,custody,u)['view_scope']=='CUSTODY'
    assert val(q,retail,staff)['ownership_model']=='FRANCHISE_TITLE_OWNED'
    assert all(val(q,k,a)['sale_scope_status']=='NOT_EVALUATED_NO_SALE_AUTHORITY' for k,a in [(own,u),(custody,u),(retail,staff)])
    deny(q,retail,u);deny(q,own,staff)
    deny(q,bind(u,f['seller_activation'],f['seller_member'],f['seller_site'],lot,'SELLER_ORIGINAL'),u)
    deny(q,bind(u,f['franchise_activation'],member,f['franchise_site'],title,'FRANCHISE_CUSTODY',c),u)
    deny(q,bind(u,f['franchise_activation'],member,f['franchise_site'],lot,'DISTRIBUTOR_CUSTODY',c),u)
    deny(q,bind(staff,f['franchise_activation'],title_member,f['franchise_site'],lot,'FRANCHISE_TITLE'),staff)
    for table,key in [('gramsetu_stock_scope_review_private.bindings',custody),('marketplace.city_inventory_custody_authorizations',c)]:
        with db.transaction(force_rollback=True):
            db.execute("UPDATE "+table+" SET revoked_at=clock_timestamp() WHERE id=%s",(key,))
            deny(q,custody,u)
        assert val(q,custody,u)['view_scope']=='CUSTODY'
    with db.transaction(force_rollback=True):
        db.execute("UPDATE marketplace.city_commercial_wholesale_purchase_evidence SET revoked_at=clock_timestamp() WHERE id=%s",(purchase,))
        deny(q,retail,staff)
    deny("UPDATE gramsetu_stock_scope_review_private.bindings SET lot_id=%s WHERE id=%s RETURNING id",title,custody,code='55000')
    # Actual distributor custody: independent receipt, then current delegated inventory grant.
    def actor(uid):
        db.execute("RESET ROLE");db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(uid),));db.execute("SET LOCAL ROLE authenticated")
    def trusted():db.execute("RESET ROLE");db.execute("SET SESSION AUTHORIZATION postgres")
    seller,ss,dist,ds=f['seller_org'],f['seller_site'],f['distributor_org'],f['distributor_site']
    src2=val("INSERT INTO marketplace.inventory_lots(organisation_id,product_sku_id,inventory_location_id,lot_code,quantity_received,quantity_available,lot_status) VALUES(%s,%s,%s,%s,1,1,'AVAILABLE') RETURNING id",seller,sku,ss,'QA-DIST-'+str(uuid4()))
    db.execute("INSERT INTO marketplace.inventory_movements(inventory_lot_id,movement_type,quantity_delta,reference_type,reference_id,actor_user_id) VALUES(%s,'RECEIVE',1,'QA_REVIEWED_INBOUND',%s,%s)",(src2,uuid4(),f['verifier']))
    receiver_m=val("INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status) VALUES(%s,%s,'INVENTORY_OPERATOR','ACTIVE') RETURNING id",dist,receiver)
    dist_m=val("INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status) VALUES(%s,%s,'INVENTORY_OPERATOR','ACTIVE') RETURNING id",dist,u)
    route2=val("INSERT INTO marketplace.inventory_transfer_routes(stock_owner_id,product_sku_id,source_location_id,destination_location_id,authorisation_status) VALUES(%s,%s,%s,%s,'VERIFIED') RETURNING id",seller,sku,ss,ds)
    for operator,direction in [(f['seller_member'],'DISPATCH'),(receiver_m,'RECEIVE'),(dist_m,'RECEIVE')]:
        db.execute("INSERT INTO marketplace.city_inventory_custody_authorizations(route_id,organisation_member_id,direction,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')",(route2,operator,direction,'c'*64))
    transfer=uuid4();actor(u);val("SELECT marketplace.dispatch_city_inventory_custody(%s,%s,%s,1,%s,true)",transfer,route2,src2,'b'*64)
    actor(receiver);val("SELECT marketplace.receive_city_inventory_custody(%s,1,true,%s,true)",transfer,'b'*64);trusted()
    dist_lot=val("SELECT destination_lot_id FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s",transfer)
    c2=val("SELECT id FROM marketplace.city_inventory_custody_authorizations WHERE route_id=%s AND organisation_member_id=%s AND direction='RECEIVE'",route2,dist_m)
    d=bind(u,f['distributor_activation'],dist_m,ds,dist_lot,'DISTRIBUTOR_CUSTODY',c2)
    assert val(q,d,u)['view_scope']=='CUSTODY'
    deny(q,bind(u,f['distributor_activation'],dist_m,ds,dist_lot,'FRANCHISE_CUSTODY',c2),u)
    with db.transaction(force_rollback=True):
        db.execute("UPDATE marketplace.inventory_transfer_routes SET authorisation_status='SUSPENDED' WHERE id=%s",(route2,))
        deny(q,d,u)
    assert val(q,d,u)['view_scope']=='CUSTODY'
    print('PASS exact canonical fixture: same actor seller original + franchise custody + distributor custody; independent franchise title operator; mismatched actor/role/site/lot denials, scope/custody/purchase/route revoke, immutable binding, no sale authority')

ns={'run_scope_reviewer':run_scope_reviewer}
exec(compile(s,'pinned-0246-fixture-prefix.py','exec'),ns)
db=DB()
try:
    ns['exercise_city_commercial_pickup_batch'](db)
    for table in ['gramsetu_stock_scope_review_private.bindings','marketplace.orders','marketplace.payments','marketplace.city_commercial_actor_activations','marketplace.inventory_lots']:
        assert db.execute('SELECT count(*) FROM '+table).fetchone()[0]==0,table
    print('PASS native rollback; no persistent bindings/actors/lots/orders/payments')
finally:db.close()
