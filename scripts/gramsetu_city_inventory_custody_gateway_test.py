"""Disposable actual DB regression for commercial-capable, default-off custody."""
from uuid import uuid4
from decimal import Decimal

def exercise_city_inventory_custody_gateway(db):
    ids = {k:str(uuid4()) for k in ('seller','receiver','stranger','srcorg','dstorg','src','dst','srcmember','dstmember','dual','sku','lot','route','normal','short','damaged','surplus','stale','otherroute','foreign')}
    v=ids
    evidence='a'*64
    other='b'*64
    q=lambda sql, args=(): db.execute(sql,args).fetchone()[0]
    def one(sql,*args): return q(sql,args)
    def run(sql,*args): db.execute(sql,args)
    def actor(uid,role='authenticated'):
        run('RESET ROLE')
        one("SELECT set_config('request.jwt.claim.sub',%s,true)",uid or '')
        run('SET LOCAL ROLE '+role)
    def reject(code,sql,*args):
        run('SAVEPOINT expect_error')
        try:
            run(sql,*args)
        except Exception as exc:
            state=getattr(exc,'sqlstate',None) or getattr(exc,'code',None)
            run('ROLLBACK TO SAVEPOINT expect_error')
            run('RELEASE SAVEPOINT expect_error')
            assert state==code,(state,code,str(exc))
        else:
            run('ROLLBACK TO SAVEPOINT expect_error')
            run('RELEASE SAVEPOINT expect_error')
            raise AssertionError('unexpected success: '+sql)
    dispatch_sql="SELECT marketplace.dispatch_city_inventory_custody(%s,%s,%s,%s,%s,%s)"
    receipt_sql="SELECT marketplace.receive_city_inventory_custody(%s,%s,%s,%s,%s)"
    list_sql="SELECT marketplace.list_city_inventory_custody_work(%s,30)"
    def dispatch(which,qty=2,confirmed=True,sha=evidence): return one(dispatch_sql,v[which],v['route'],v['lot'],qty,sha,confirmed)
    def receive(which,qty=2,intact=True,confirmed=True,sha=other): return one(receipt_sql,v[which],qty,intact,sha,confirmed)
    def counts():
        run('RESET ROLE')
        return one("SELECT jsonb_build_array((SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s),(SELECT count(*) FROM marketplace.inventory_transfer_dispatches WHERE route_id=%s),(SELECT count(*) FROM marketplace.inventory_transfer_receipts WHERE transfer_id IN (SELECT transfer_id FROM marketplace.inventory_transfer_dispatches WHERE route_id=%s)),(SELECT count(*) FROM marketplace.inventory_transfer_discrepancies WHERE transfer_id IN (SELECT transfer_id FROM marketplace.inventory_transfer_dispatches WHERE route_id=%s)),(SELECT count(*) FROM marketplace.inventory_movements WHERE reference_type='INVENTORY_TRANSFER' AND reference_id IN (SELECT transfer_id FROM marketplace.inventory_transfer_dispatches WHERE route_id=%s)))",v['lot'],v['route'],v['route'],v['route'],v['route'])
    run('SAVEPOINT city_custody_fixture')
    for k in ('seller','receiver','stranger'): run('INSERT INTO neon_auth."user"(id) VALUES(%s)',v[k])
    for org,user in [('srcorg','seller'),('dstorg','receiver')]:
        run("INSERT INTO marketplace.organisations(id,organisation_type,public_name,organisation_status,created_by) VALUES(%s,'SELLER',%s,'ACTIVE',%s)",v[org],org,v[user])
    for key,org,user in [('srcmember','srcorg','seller'),('dstmember','dstorg','receiver'),('dual','dstorg','seller')]:
        run("INSERT INTO marketplace.organisation_members(id,organisation_id,user_id,member_role,membership_status) VALUES(%s,%s,%s,'INVENTORY_OPERATOR','ACTIVE')",v[key],v[org],v[user])
    for loc,org in [('src','srcorg'),('dst','dstorg')]:
        run("INSERT INTO marketplace.inventory_locations(id,organisation_id,location_name,district,location_status) VALUES(%s,%s,%s,'Ujjain','ACTIVE')",v[loc],v[org],loc)
    run("INSERT INTO marketplace.product_skus(id,sku_code,product_name,category_code,product_status) VALUES(%s,%s,'Test ambient article','ART','ACTIVE')",v['sku'],'QA-CUSTODY-'+v['sku'])
    run("INSERT INTO marketplace.fulfilment_handling_policies VALUES(%s,'AMBIENT',false,'VERIFIED')",v['sku'])
    run("INSERT INTO marketplace.inventory_lots(id,organisation_id,product_sku_id,inventory_location_id,lot_code,quantity_received,quantity_available,lot_status) VALUES(%s,%s,%s,%s,%s,12,12,'AVAILABLE')",v['lot'],v['srcorg'],v['sku'],v['src'],'QA-CUSTODY-'+v['lot'])
    run("INSERT INTO marketplace.inventory_transfer_routes(id,stock_owner_id,product_sku_id,source_location_id,destination_location_id,authorisation_status) VALUES(%s,%s,%s,%s,%s,'VERIFIED')",v['route'],v['srcorg'],v['sku'],v['src'],v['dst'])
    original_payments=one('SELECT count(*) FROM marketplace.payments')
    actor(v['seller'])
    assert one(list_sql,'DISPATCH')==[]
    reject('42501',dispatch_sql,v['normal'],v['route'],v['lot'],2,evidence,True)
    assert counts()==[12,0,0,0,0]
    actor(None,'anonymous')
    reject('42501',list_sql,'DISPATCH')
    actor(v['seller'])
    reject('42501',"INSERT INTO marketplace.city_inventory_custody_authorizations(route_id,organisation_member_id,direction,approval_evidence_sha256,valid_until) VALUES(%s,%s,'DISPATCH',%s,clock_timestamp()+interval '1 day')",v['route'],v['srcmember'],evidence)
    reject('42501',"SELECT marketplace.dispatch_inventory_transfer(%s,%s,%s,%s,2,%s)",v['normal'],v['route'],v['lot'],v['seller'],evidence)
    run('RESET ROLE')
    for member,direction in [('srcmember','DISPATCH'),('dstmember','RECEIVE'),('dual','RECEIVE')]:
        run("INSERT INTO marketplace.city_inventory_custody_authorizations(route_id,organisation_member_id,direction,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')",v['route'],v[member],direction,evidence)
    reject('55000',"UPDATE marketplace.city_inventory_custody_authorizations SET approval_evidence_sha256=%s WHERE route_id=%s",other,v['route'])
    reject('55000',"DELETE FROM marketplace.city_inventory_custody_authorizations WHERE route_id=%s",v['route'])
    actor(v['seller'])
    ready=one(list_sql,'DISPATCH')
    assert len(ready)==1 and ready[0]['source_lot_id']==v['lot'] and ready[0]['quantity']==12
    reject('22023',dispatch_sql,v['normal'],v['route'],v['lot'],2,evidence,False)
    assert dispatch('normal')==dispatch('normal')
    reject('22023',dispatch_sql,v['normal'],v['route'],v['lot'],3,evidence,True)
    assert counts()==[10,1,0,0,1]
    actor(v['seller'])
    assert one(list_sql,'RECEIVE')==[]
    reject('42501',receipt_sql,v['normal'],2,True,other,True)
    actor(v['stranger'])
    assert one(list_sql,'RECEIVE')==[]
    reject('42501',receipt_sql,v['normal'],2,True,other,True)
    actor(v['receiver'])
    queue=one(list_sql,'RECEIVE')
    assert len(queue)==1 and queue[0]['transfer_id']==v['normal'] and queue[0]['quantity']==2
    reject('22023',receipt_sql,v['normal'],2,True,other,False)
    reject('55000',receipt_sql,v['normal'],3,True,other,True)
    assert receive('normal')['status']=='AVAILABLE'
    assert receive('normal')['status']=='AVAILABLE'
    reject('22023',receipt_sql,v['normal'],2,False,other,True)
    assert one(list_sql,'RECEIVE')==[]
    assert counts()==[10,1,1,0,2]
    actor(v['seller'])
    dispatch('short',3);dispatch('damaged',2);dispatch('surplus',1);dispatch('stale',1)
    actor(v['receiver'])
    reject('22023',receipt_sql,v['short'],1,True,other,True)
    short=receive('short',1,False)
    assert short==receive('short',1,False) and short['status']=='SHORT_QUARANTINE' and short['missing_quantity']==2
    reject('55000',receipt_sql,v['short'],3,True,other,True)
    assert receive('damaged',2,False)['status']=='QUARANTINE'
    reject('55000',receipt_sql,v['surplus'],2,False,other,True)
    run('RESET ROLE')
    run("UPDATE marketplace.inventory_transfer_routes SET authorisation_status='SUSPENDED' WHERE id=%s",v['route'])
    actor(v['receiver'])
    assert receive('stale',1,True)['status']=='QUARANTINE'
    run('RESET ROLE')
    run("UPDATE marketplace.city_inventory_custody_authorizations SET revoked_at=clock_timestamp() WHERE route_id=%s AND organisation_member_id=%s AND direction='RECEIVE'",v['route'],v['dstmember'])
    actor(v['receiver'])
    assert one(list_sql,'RECEIVE')==[]
    reject('42501',receipt_sql,v['surplus'],1,True,other,True)
    assert counts()==[3,5,3,1,9]
    # Expired replacement must not restore permission. New review only creates
    # a new immutable authorization; original revoked history remains.
    run("INSERT INTO marketplace.city_inventory_custody_authorizations(route_id,organisation_member_id,direction,approval_evidence_sha256,authorized_at,valid_until) VALUES(%s,%s,'RECEIVE',%s,clock_timestamp()-interval '2 days',clock_timestamp()-interval '1 day')",v['route'],v['dstmember'],other)
    actor(v['receiver'])
    assert one(list_sql,'RECEIVE')==[]
    reject('42501',receipt_sql,v['surplus'],1,True,other,True)
    run('RESET ROLE')
    assert one("SELECT count(*) FROM marketplace.city_inventory_custody_authorizations WHERE route_id=%s AND organisation_member_id=%s",v['route'],v['dstmember'])==2
    assert one("SELECT count(*) FROM marketplace.inventory_lots WHERE inventory_location_id=%s AND lot_status='AVAILABLE'",v['dst'])==1
    assert one("SELECT sum(quantity_available) FROM marketplace.inventory_lots WHERE inventory_location_id=%s",v['dst'])==2
    run("UPDATE marketplace.inventory_lots SET lot_status='RECALLED' WHERE id=%s",v['lot'])
    assert one("SELECT count(*) FROM marketplace.inventory_lots WHERE inventory_location_id=%s AND lot_status='AVAILABLE'",v['dst'])==0
    assert one('SELECT count(*) FROM marketplace.payments')==original_payments
    run('ROLLBACK TO SAVEPOINT city_custody_fixture')
    run('RELEASE SAVEPOINT city_custody_fixture')
    print('PASS default-off commercial custody gateway: authorized independent dispatch/receive, exact replay, short/damage/recall quarantine, surplus and revocation denial, no payments, rollback')
