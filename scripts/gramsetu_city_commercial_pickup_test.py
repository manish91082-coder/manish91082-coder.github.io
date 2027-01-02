"""Default-off and authority regression; full paid-order positive is exercised
against the real 0144/0146/0149 fixture once those migrations are integrated."""
from uuid import uuid4

def exercise_city_commercial_pickup_default_off(db):
    actor=str(uuid4()); order=str(uuid4()); request=str(uuid4()); proof='a'*64
    db.execute("SAVEPOINT pickup_gate_fixture")
    def run(sql,*args): return db.execute(sql,args)
    def reject(code,sql,*args):
        run('SAVEPOINT reject_pickup')
        try:run(sql,*args)
        except Exception as exc:
            state=getattr(exc,'sqlstate',None) or getattr(exc,'code',None)
            run('ROLLBACK TO SAVEPOINT reject_pickup')
            run('RELEASE SAVEPOINT reject_pickup')
            assert state==code,(state,code,str(exc))
        else:
            run('ROLLBACK TO SAVEPOINT reject_pickup')
            run('RELEASE SAVEPOINT reject_pickup')
            raise AssertionError('unexpected success: '+sql)
    counts='SELECT jsonb_build_array((SELECT count(*) FROM marketplace.city_commercial_pickup_staff_authorizations),(SELECT count(*) FROM marketplace.city_commercial_pickup_pack_evidence),(SELECT count(*) FROM marketplace.assisted_pickup_handovers),(SELECT count(*) FROM marketplace.inventory_movements),(SELECT count(*) FROM marketplace.payments))'
    before=run(counts).fetchone()[0]
    assert before[0]==0 and before[1]==0
    run('INSERT INTO neon_auth."user"(id) VALUES(%s)',actor)
    run("SELECT set_config('request.jwt.claim.sub',%s,true)",actor)
    run('SET LOCAL ROLE anonymous')
    reject('42501',"SELECT marketplace.list_my_city_commercial_pickup_work('PACK',30)")
    reject('42501',"SELECT marketplace.pack_city_commercial_pickup(%s,%s,%s,true)",order,request,proof)
    reject('42501',"SELECT marketplace.handover_city_commercial_pickup(%s,%s,%s,true)",order,request,proof)
    run('RESET ROLE')
    run('SET LOCAL ROLE authenticated')
    reject('42501',"SELECT * FROM marketplace.city_commercial_pickup_staff_authorizations")
    reject('42501',"SELECT * FROM marketplace.city_commercial_pickup_pack_evidence")
    reject('42501',"SELECT marketplace.lock_city_commercial_pickup_staff(%s,'PACK')",order)
    reject('42501',"SELECT marketplace.complete_assisted_pickup(%s,%s,%s,%s,%s,%s)",request,order,order,order,actor,proof)
    reject('22023',"SELECT marketplace.pack_city_commercial_pickup(%s,%s,%s,false)",order,request,proof)
    reject('22023',"SELECT marketplace.handover_city_commercial_pickup(%s,%s,%s,true)",order,request,'123456')
    reject('42501',"SELECT marketplace.pack_city_commercial_pickup(%s,%s,%s,true)",order,request,proof)
    reject('42501',"SELECT marketplace.handover_city_commercial_pickup(%s,%s,%s,true)",order,request,proof)
    run('RESET ROLE')
    assert run(counts).fetchone()[0]==before
    run('ROLLBACK TO SAVEPOINT pickup_gate_fixture')
    run('RELEASE SAVEPOINT pickup_gate_fixture')
    print('PASS commercial pickup default-off: no staff, anonymous and private RPC denial, invalid confirmation/proof/missing order, zero stock/payment mutation')

def exercise_city_commercial_pickup_paid_order(db,fixture):
    """Use a *real disposable integration* fixture produced by 0148/0149
    checkout, accepted seller, and 0144 trusted capture, not synthesized
    payment/provenance rows. Caller supplies its synthetic proof secret."""
    from hashlib import sha256
    order=fixture['order_id']; seller=fixture['seller_user_id']; counter=fixture['counter_user_id']
    seller_member=fixture['seller_member_id']; counter_member=fixture['counter_member_id']
    outsider=fixture['other_user_id']; approval=fixture['pickup_approval_id']; secret=fixture['pickup_raw_proof']
    request=str(uuid4()); handover=str(uuid4()); evidence='f'*64
    assert len(secret)==64 and seller!=counter
    def run(sql,*args): return db.execute(sql,args)
    def one(sql,*args):return run(sql,*args).fetchone()[0]
    def actor(uid):
        run('RESET ROLE')
        run("SELECT set_config('request.jwt.claim.sub',%s,true)",uid)
        run('SET LOCAL ROLE authenticated')
    def reject(code,sql,*args):
        run('SAVEPOINT reject_paid_pickup')
        try:run(sql,*args)
        except Exception as exc:
            state=getattr(exc,'sqlstate',None) or getattr(exc,'code',None)
            run('ROLLBACK TO SAVEPOINT reject_paid_pickup')
            run('RELEASE SAVEPOINT reject_paid_pickup')
            assert state==code,(state,code,str(exc))
        else:
            run('ROLLBACK TO SAVEPOINT reject_paid_pickup')
            run('RELEASE SAVEPOINT reject_paid_pickup')
            raise AssertionError('unexpected success: '+sql)
    pack="SELECT marketplace.pack_city_commercial_pickup(%s,%s,%s,%s)"
    deliver="SELECT marketplace.handover_city_commercial_pickup(%s,%s,%s,%s)"
    queue="SELECT marketplace.list_my_city_commercial_pickup_work(%s,30)"
    run('SAVEPOINT paid_pickup_fixture')
    assert one("SELECT marketplace.commercial_payment_ready_for_fulfilment(%s)",order) is True
    assert one("SELECT order_status FROM marketplace.orders WHERE id=%s",order)=='PAYMENT_PENDING'
    assert one("SELECT marketplace.city_commercial_order_fulfilment_eligible(%s)",order) is True
    baseline_payments=one("SELECT count(*) FROM marketplace.payments WHERE order_id=%s",order)
    stock=one("SELECT stock.id FROM marketplace.stock_reservations stock JOIN marketplace.order_lines line ON line.id=stock.order_line_id WHERE line.order_id=%s",order)
    baseline_movements=one("SELECT count(*) FROM marketplace.inventory_movements WHERE inventory_lot_id=(SELECT inventory_lot_id FROM marketplace.stock_reservations WHERE id=%s)",stock)
    assert one("SELECT count(*) FROM marketplace.assisted_pickup_handovers WHERE stock_reservation_id=%s",stock)==0
    actor(seller)
    assert not any(x['order_id']==str(order) for x in one(queue,'PACK'))
    reject('42501',pack,order,request,evidence,True)
    run('RESET ROLE')
    for member,operation in [(seller_member,'PACK'),(counter_member,'HANDOVER')]:
        run("INSERT INTO marketplace.city_commercial_pickup_staff_authorizations(pickup_approval_id,organisation_member_id,operation,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')",approval,member,operation,evidence)
    actor(outsider)
    assert not any(x['order_id']==str(order) for x in one(queue,'PACK'))
    reject('42501',pack,order,request,evidence,True)
    actor(counter)
    reject('42501',pack,order,request,evidence,True)
    actor(seller)
    assert any(x['order_id']==str(order) for x in one(queue,'PACK'))
    reject('22023',pack,order,request,evidence,False)
    assert one(pack,order,request,evidence,True)==one(pack,order,request,evidence,True)
    reject('22023',pack,order,request,'e'*64,True)
    actor(counter)
    assert any(x['order_id']==str(order) for x in one(queue,'HANDOVER'))
    reject('42501',deliver,order,handover,sha256(secret.encode()).hexdigest(),True)  # hash is not bearer
    if fixture.get('old_pickup_raw_proof'): reject('42501',deliver,order,handover,fixture['old_pickup_raw_proof'],True)
    reject('22023',deliver,order,handover,secret,False)
    actor(outsider)
    reject('42501',deliver,order,handover,secret,True)
    actor(counter)
    assert one(deliver,order,handover,secret,True)==one(deliver,order,handover,secret,True)
    reject('22023',deliver,order,str(uuid4()),secret,True)
    assert not any(x['order_id']==str(order) for x in one(queue,'HANDOVER'))
    run('RESET ROLE')
    assert one("SELECT order_status FROM marketplace.orders WHERE id=%s",order)=='DELIVERED'
    assert one("SELECT count(*) FROM marketplace.order_events WHERE order_id=%s AND event_note='COMMERCIAL_PICKUP_PACKED'",order)==1
    assert one("SELECT count(*) FROM marketplace.order_events WHERE order_id=%s AND event_note='COMMERCIAL_PICKUP_DELIVERED'",order)==1
    assert one("SELECT count(*) FROM marketplace.assisted_pickup_handovers WHERE stock_reservation_id=%s",stock)==1
    assert one("SELECT consumed_at IS NOT NULL AND released_at IS NULL FROM marketplace.stock_reservations WHERE id=%s",stock)
    assert one("SELECT count(*) FROM marketplace.inventory_movements WHERE inventory_lot_id=(SELECT inventory_lot_id FROM marketplace.stock_reservations WHERE id=%s)",stock)==baseline_movements+2
    assert one("SELECT count(*) FROM marketplace.payments WHERE order_id=%s",order)==baseline_payments
    run('ROLLBACK TO SAVEPOINT paid_pickup_fixture')
    run('RELEASE SAVEPOINT paid_pickup_fixture')
    print('PASS commercial paid pickup integrated: actual trust predicates, independent authorized pack/handover, raw proof not hash bearer, exact retry, canonical movement, zero payment mutation')
