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
    finance=uuid4();run('RESET ROLE')
    run('INSERT INTO neon_auth."user"(id) VALUES(%s)',finance)
    run("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'FINANCE')",finance)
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
    worker()
    deny('SELECT amount FROM marketplace.refunds WHERE id=%s',refund)
    claim=one('SELECT gramsetu_refund_runtime.claim(%s,%s,%s)',refund,account,'test')
    assert claim['state']=='CLAIMED' and claim['amountMinor']==2500
    assert one('SELECT gramsetu_refund_runtime.claim(%s,%s,%s)',refund,account,'test')['state']=='WORKING'
    provider_ref='rfnd_QA'+uuid4().hex[:12]
    run('SELECT gramsetu_refund_runtime.mark_review(%s,%s,%s,%s,%s)',refund,claim['claimId'],account,'test',provider_ref)
    assert one('SELECT gramsetu_refund_runtime.claim(%s,%s,%s)',refund,account,'test')['state']=='REVIEW'
    receipt='gr_'+sha256(str(refund).encode()).hexdigest()[:36]
    exercise_pickup_return_aftercare_recovery(db,refund,account,claim,provider_ref,receipt,merchant,order,provider_order,provider_payment,payment,ret)
    bind='SELECT gramsetu_refund_runtime.bind(%s,%s,%s,%s,%s,%s,%s)'
    deny(bind,refund,claim['claimId'],account,'test',provider_ref,1,receipt)
    deny(bind,refund,claim['claimId'],account,'test',provider_ref,2500,'bad')
    args=(refund,claim['claimId'],account,'test',provider_ref,2500,receipt)
    assert one(bind,*args)['state']=='BOUND' and one(bind,*args)['state']=='BOUND'
    assert one('SELECT gramsetu_refund_runtime.finalize(%s,%s,%s)',refund,account,'test') is False
    evidence={'providerPaymentId':provider_payment,'providerOrderId':provider_order,'amountMinor':3000,'currency':'INR','providerState':'captured','captured':True,'amountRefundedMinor':2500,'captureCandidate':False,'providerRefundId':provider_ref,'refundId':str(refund),'refundMinor':2500,'refundCurrency':'INR','refundState':'processed','refundCandidate':True}
    record='SELECT gramsetu_refund_runtime.record_evidence(%s,%s,%s,%s,%s,%s)'
    deny(record,refund,account,'test','wrong_'+uuid4().hex,'d'*64,Jsonb(dict(evidence,refundMinor=1)))
    event='refund_'+uuid4().hex
    assert one(record,refund,account,'test',event,'c'*64,Jsonb(evidence))['result']=='COMMITTED'
    assert one(record,refund,account,'test',event,'c'*64,Jsonb(evidence))['result']=='DUPLICATE'
    assert one('SELECT gramsetu_refund_runtime.view(%s,%s,%s)',refund,account,'test')['state']=='REFUNDED'
    assert one('SELECT gramsetu_refund_runtime.finalize(%s,%s,%s)',refund,account,'test') is True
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
