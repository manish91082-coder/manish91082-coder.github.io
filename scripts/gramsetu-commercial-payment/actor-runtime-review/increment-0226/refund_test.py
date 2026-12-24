"""Disposable actual 0143–0153 return/refund integration. No external provider."""
from uuid import uuid4
from hashlib import sha256
from review_local_errors import DBError
from gramsetu_city_commercial_pickup_aftercare_recovery_test import exercise_pickup_return_aftercare_recovery
from review_local_errors import Jsonb

def exercise_city_commercial_refund(db, fixture, read_status=None):
    ret,order,buyer,ops,account,merchant,payment,provider_order,provider_payment=(fixture[k] for k in ('ret','order','buyer','ops','account','merchant','payment','provider_order','provider_payment'))
    def run(sql,*args):return db.execute(sql,args)
    def one(sql,*args):return run(sql,*args).fetchone()[0]
    def actor(uid):
        run('RESET ROLE');run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(uid));run('SET LOCAL ROLE authenticated')
    def worker():
        run('RESET ROLE');run('SET LOCAL ROLE gramsetu_commercial_refund_worker')
    def deny(sql,*args):
        with db.transaction(force_rollback=True):
            try:one(sql,*args)
            except DBError:return
            raise AssertionError('expected rejection: '+sql)
    quote='SELECT marketplace.quote_my_city_commercial_refund(%s)'
    approve='SELECT marketplace.approve_my_city_commercial_refund(%s,%s,%s,%s)'
    finance=fixture['finance'];run('RESET ROLE')
    actor(buyer);deny(quote,ret)
    actor(finance);deny(quote,ret) # absent merchant refund-specific policy
    run('RESET ROLE')
    run("INSERT INTO marketplace.city_commercial_refund_release_policies(merchant_account_id,evidence_sha256,finance_reviewer_id,ops_approver_id,approved_at,valid_until,enabled) VALUES(%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 day',true)",merchant,'e'*64,finance,ops)
    # Stop new merchant sales too; aftercare remains possible.
    run('UPDATE marketplace.commercial_merchant_accounts SET sales_enabled=false WHERE id=%s',merchant)
    actor(finance);q=one(quote,ret)
    assert q['amountMinor']==2500 and q['pickupFeeMinor']==0 and q['quantity']==1 and q['priorRefundedMinor']==0
    req=uuid4();deny(approve,ret,req,1,'a'*64)
    refund=one(approve,ret,req,2500,'a'*64)
    assert one(approve,ret,req,2500,'a'*64)==refund
    deny(approve,ret,uuid4(),2500,'a'*64)
    deny('SELECT gramsetu_refund_runtime.claim(%s,%s,%s)',refund,account,'test')
    run('RESET ROLE')
    if read_status:read_status(finance,refund,'APPROVED')
    from bridge import run_commission
    result=run_commission(db,mode='refund',buyer=buyer,other=fixture['other'],finance=finance,order=order,refund=refund,account=account,merchant=merchant,scope=fixture['scope'],providerOrder=provider_order,pins=fixture['pins'])
    assert result['status']=='REFUNDED' and result['refundPosts']==1
    print('PASS exact JS refund worker + 0197 recovery and 0217 native refund-status adapter: accepted ambiguous refund POST once, independently identified candidate GET, pending binding, verify-only then reviewed evidence commit, replay one journal, owner/Finance scope and outsider denial')
    run('RESET ROLE')
    assert one('SELECT count(*) FROM marketplace.refunds WHERE order_id=%s',order)==1
    assert one('SELECT amount_minor FROM marketplace.commercial_refund_journal WHERE refund_id=%s',refund)==2500
    assert one('SELECT refund_status FROM marketplace.refunds WHERE id=%s',refund)=='REFUNDED'
    assert one('SELECT payment_status FROM marketplace.payments WHERE id=%s',payment)=='PARTIALLY_REFUNDED'
    assert one('SELECT return_status FROM marketplace.returns WHERE id=%s',ret)=='CLOSED'
    assert one("SELECT lot.quantity_available FROM marketplace.return_receipts r JOIN marketplace.inventory_lots lot ON lot.id=r.quarantine_lot_id WHERE r.return_id=%s",ret)==0
    if read_status:read_status(finance,refund,'REFUNDED')
    assert one('SELECT order_status FROM marketplace.orders WHERE id=%s',order)=='RETURN_REQUESTED'
    print('PASS commercial refund: actual return/quarantine, merchant sales disabled, independent Finance approval, exact original fee policy, one durable claim, review and exact provider bind, one canonical journal, partial refund and case closure; no provider call')
