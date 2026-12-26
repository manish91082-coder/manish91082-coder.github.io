"""Actual disposable commercial-delivered order aftercare; no provider calls."""
from uuid import uuid4
import psycopg

def exercise_city_commercial_return(db,fixture):
    order=fixture['order']; buyer=fixture['buyer']; seller=fixture['seller']; counter=fixture['counter']; outsider=fixture['outsider']
    approval=fixture['approval']; policy=fixture['policy']; scope=fixture['scope']
    ret=str(uuid4()); review=str(uuid4()); receive=str(uuid4()); evidence='d'*64
    def run(sql,*args):return db.execute(sql,args)
    def one(sql,*args):return run(sql,*args).fetchone()[0]
    def actor(uid):
        run('RESET ROLE');run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(uid));run('SET LOCAL ROLE authenticated')
    def reject(code,sql,*args):
        with db.transaction(force_rollback=True):
            try:one(sql,*args)
            except psycopg.Error as exc:assert exc.sqlstate==code,(exc.sqlstate,code,str(exc))
            else:raise AssertionError('unexpected commercial return success')
    request="SELECT marketplace.request_my_city_commercial_return(%s,%s,%s,%s,%s,%s)"
    approve="SELECT marketplace.approve_city_commercial_return(%s,%s,%s,%s,%s,%s)"
    receipt="SELECT marketplace.receive_city_commercial_return(%s,%s,%s,%s,%s,%s,%s)"
    read="SELECT marketplace.read_my_city_commercial_return(%s)"
    verified="SELECT marketplace.city_commercial_return_received_is_current(%s)"
    run('RESET ROLE')
    assert one('SELECT order_status FROM marketplace.orders WHERE id=%s',order)=='DELIVERED'
    payment_count=one('SELECT count(*) FROM marketplace.payments WHERE order_id=%s',order)
    refund_count=one('SELECT count(*) FROM marketplace.refunds WHERE order_id=%s',order)
    original_stock=one('SELECT stock_reservation_id FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s',order)
    original_available=one('SELECT lot.quantity_available FROM marketplace.inventory_lots lot JOIN marketplace.stock_reservations stock ON stock.inventory_lot_id=lot.id WHERE stock.id=%s',original_stock)
    # Closing new sales must not erase the customer's already delivered rights.
    run('UPDATE marketplace.city_commercial_offer_scopes SET sales_enabled=false,fulfilment_enabled=false WHERE id=%s',scope)
    actor(outsider);reject('42501',request,order,ret,1,'WRONG_ITEM',None,True)
    actor(buyer)
    reject('22023',request,order,ret,1,'WRONG_ITEM',None,False)
    reject('55000',request,order,ret,2,'WRONG_ITEM',None,True)
    assert one(request,order,ret,1,'WRONG_ITEM',None,True)==one(request,order,ret,1,'WRONG_ITEM',None,True)
    assert one(read,ret)['status']=='REQUESTED'
    reject('22023',request,order,ret,1,'DAMAGED',None,True)
    reject('55000',request,order,str(uuid4()),1,'WRONG_ITEM',None,True)
    actor(outsider);reject('42501',read,ret)
    actor(seller);reject('42501',approve,order,ret,review,1,evidence,True)
    actor(counter);reject('42501',receipt,order,ret,receive,1,'WRONG_ITEM',evidence,True)
    run('RESET ROLE')
    assert one(verified,ret) is False
    for member,operation in [(fixture['seller_member'],'REVIEW'),(fixture['counter_member'],'RECEIVE')]:
        run("INSERT INTO marketplace.city_commercial_return_staff_authorizations(pickup_approval_id,organisation_member_id,operation,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')",approval,member,operation,evidence)
    actor(counter);reject('42501',approve,order,ret,review,1,evidence,True)
    actor(seller);reject('22023',approve,order,ret,review,1,evidence,False)
    reject('55000',approve,order,ret,review,2,evidence,True)
    assert one(approve,order,ret,review,1,evidence,True)==one(approve,order,ret,review,1,evidence,True)
    reject('22023',approve,order,ret,review,1,'a'*64,True)
    reject('42501',receipt,order,ret,receive,1,'WRONG_ITEM',evidence,True)
    if "approved_queue" in fixture:
        actor(buyer)
        fixture["approved_queue"].update(one("SELECT marketplace.list_my_city_commercial_return_work('BUYER',20)"))
    if "before_receipt" in fixture:
        run("RESET ROLE")
        fixture["before_receipt"](ret)
    actor(counter);reject('55000',receipt,order,ret,receive,2,'WRONG_ITEM',evidence,True)
    reject('22023',receipt,order,ret,receive,1,'WRONG_ITEM',evidence,False)
    assert one(receipt,order,ret,receive,1,'WRONG_ITEM',evidence,True)==one(receipt,order,ret,receive,1,'WRONG_ITEM',evidence,True)
    reject('22023',receipt,order,ret,receive,1,'INTACT',evidence,True)
    actor(buyer)
    result=one(read,ret);assert result['status']=='RECEIVED' and result['received_quantity']==1
    reject('55000',request,order,str(uuid4()),1,'WRONG_ITEM',None,True)
    run('RESET ROLE')
    assert one(verified,ret) is True
    assert one('SELECT count(*) FROM marketplace.return_receipts WHERE return_id=%s',ret)==1
    assert one('SELECT count(*) FROM marketplace.inventory_movements WHERE reference_type=\'RETURN\' AND reference_id=%s',ret)==1
    qlot=one('SELECT quarantine_lot_id FROM marketplace.return_receipts WHERE return_id=%s',ret)
    assert one('SELECT jsonb_build_array(lot_status,quantity_available,quantity_received) FROM marketplace.inventory_lots WHERE id=%s',qlot)==['QUARANTINE',0,1]
    reject('55000',"UPDATE marketplace.inventory_lots SET quantity_available=1,lot_status='AVAILABLE' WHERE id=%s RETURNING id",qlot)
    assert one('SELECT lot.quantity_available FROM marketplace.inventory_lots lot JOIN marketplace.stock_reservations stock ON stock.inventory_lot_id=lot.id WHERE stock.id=%s',original_stock)==original_available
    assert one('SELECT count(*) FROM marketplace.payments WHERE order_id=%s',order)==payment_count
    assert one('SELECT count(*) FROM marketplace.refunds WHERE order_id=%s',order)==refund_count
    # Historical receipt remains verified even if original return operator is later revoked.
    run('UPDATE marketplace.city_commercial_return_staff_authorizations SET revoked_at=clock_timestamp() WHERE pickup_approval_id=%s',approval)
    assert one(verified,ret) is True
    actor(counter);reject('42501',receipt,order,ret,receive,1,'WRONG_ITEM',evidence,True)
    run('RESET ROLE')
    print('PASS commercial return: sales-disabled rights, buyer scope, no-photo wrong-item request, independent review/receipt, exact replay, quantity denial, zero-available original-owner quarantine, restock blocked, no refund/payment')
    return ret
