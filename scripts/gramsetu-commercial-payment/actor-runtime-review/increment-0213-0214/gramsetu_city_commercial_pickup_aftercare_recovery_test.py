"""0197 actual disposable pickup cancellation recovery from existing reviewed refund.
Call immediately after original 0164 worker durably marks REVIEW with known ref.
No external provider, no login provision; exact wrapper writes rollback before original test.
"""
from hashlib import sha256
from uuid import uuid4
from review_local_errors import DBError
from review_local_errors import Jsonb

def exercise_pickup_aftercare_recovery(db, rid, account, claim, ref, receipt, merchant, order, provider_order, provider_payment, payment_id):
    def one(q,*a):return db.execute(q,a).fetchone()[0]
    def run(q,*a):return db.execute(q,a)
    def role(r):
        run('RESET ROLE')
        if r:run('SET LOCAL ROLE '+r)
    def deny(q,*a):
        with db.transaction(force_rollback=True):
            try:one(q,*a)
            except DBError:return
            raise AssertionError('unexpected recovery scope permitted: '+q)
    def digest(s):return sha256((s+str(uuid4())).encode()).hexdigest()
    with db.transaction(force_rollback=True):
        role(None)
        packet=one('SELECT marketplace.city_pickup_aftercare_recovery_packet(%s,%s,%s)',rid,account,'test')
        assert packet['state']=='REVIEW' and packet['kind']=='CANCELLATION' and packet['providerRefundId']==ref
        key=packet['packetSha256'];args=(rid,account,'test',key)
        # Historical review retained after current refund policy revoked; money
        # already initiated, no new POST or reopened sale can occur.
        run('UPDATE marketplace.city_commercial_refund_release_policies SET enabled=false WHERE merchant_account_id=%s',merchant)
        assert one('SELECT sales_enabled FROM marketplace.commercial_merchant_accounts WHERE id=%s',merchant) is False
        view='SELECT gramsetu_aftercare_runtime.view(%s,%s,%s,%s)'
        for outsider in ('anonymous','authenticated','gramsetu_commercial_payment_runtime','gramsetu_commercial_refund_worker'):
            role(outsider);deny(view,*args)
        role('gramsetu_commercial_aftercare_recovery')
        deny(view,rid,account,'test','0'*64)
        deny(view,rid,account,'live',key)
        deny('SELECT gramsetu_refund_runtime.claim(%s,%s,%s)',rid,account,'test')
        deny('SELECT gramsetu_payment_runtime.claim_intent(%s,%s,%s,%s)',uuid4(),order,account,'test')
        deny('SELECT count(*) FROM marketplace.refunds')
        w=one(view,*args);assert w['packetSha256']==key
        bind='SELECT gramsetu_aftercare_runtime.bind(%s,%s,%s,%s,%s,%s,%s,%s)'
        deny(bind,*args,claim['claimId'],ref,2999,receipt)
        deny(bind,*args,claim['claimId'],'rfnd_Other',3000,receipt)
        assert one(bind,*args,claim['claimId'],ref,3000,receipt)['state']=='BOUND'
        evidence={'providerPaymentId':provider_payment,'providerOrderId':provider_order,'amountMinor':3000,'currency':'INR','providerState':'refunded','captured':True,'amountRefundedMinor':3000,'captureCandidate':False,'providerRefundId':ref,'refundId':str(rid),'refundMinor':3000,'refundCurrency':'INR','refundState':'processed','refundCandidate':True}
        write='SELECT gramsetu_aftercare_runtime.record_evidence(%s,%s,%s,%s,%s,%s,%s)'
        ev='refund_'+uuid4().hex;de=digest('refund')
        deny(write,*args,ev,de,Jsonb(dict(evidence,captureCandidate=True)))
        deny(write,*args,ev,de,Jsonb(dict(evidence,refundMinor=2999)))
        assert one(write,*args,ev,de,Jsonb(evidence))['result']=='COMMITTED'
        assert one(write,*args,ev,de,Jsonb(evidence))['result']=='DUPLICATE'
        assert one(view,*args)['state']=='REFUNDED'
        assert one('SELECT gramsetu_aftercare_runtime.finalize(%s,%s,%s,%s)',*args) is False
        obs={'providerOrderId':provider_order,'orderStatus':'paid','currency':'INR','amountMinor':3000,'amountPaidMinor':3000,'amountDueMinor':0,'attempts':1,'payments':[{'providerPaymentId':provider_payment,'providerOrderId':provider_order,'amountMinor':3000,'amountRefundedMinor':3000,'captured':True,'status':'refunded'}]}
        observe='SELECT gramsetu_aftercare_runtime.observe(%s,%s,%s,%s,%s,%s,%s)'
        deny(observe,*args,uuid4(),Jsonb(obs),digest('wrong order'))
        d=digest('exact terminal');o=one(observe,*args,order,Jsonb(obs),d)
        assert o==one(observe,*args,order,Jsonb(obs),d)
        role(None)
        assert one('SELECT count(*) FROM marketplace.commercial_refund_journal WHERE refund_id=%s',rid)==1
        assert one("SELECT order_status FROM marketplace.orders WHERE id=%s",order)=='CANCEL_REQUESTED'
        assert one("SELECT count(*) FROM marketplace.city_commercial_cancellation_reviews WHERE observation_id=%s",o)==0
        assert one("SELECT count(*) FROM marketplace.city_commercial_cancellation_completions WHERE order_id=%s",order)==0
        assert one('SELECT sales_enabled FROM marketplace.commercial_merchant_accounts WHERE id=%s',merchant) is False
    # Rollback restores original 0164 test's worker scope.
    role('gramsetu_commercial_refund_worker')
    print('PASS 0197 actual recovery role: exact reviewed packet, revoked refund release, known reference and cumulative exact evidence, one journal and one observation, no sale/stock release/extra money')

def exercise_pickup_return_aftercare_recovery(db, refund, account, claim, ref, receipt, merchant, order, provider_order, provider_payment, payment_id, ret):
    def one(q,*a):return db.execute(q,a).fetchone()[0]
    def run(q,*a):return db.execute(q,a)
    with db.transaction(force_rollback=True):
        run('RESET ROLE')
        packet=one('SELECT marketplace.city_pickup_aftercare_recovery_packet(%s,%s,%s)',refund,account,'test')
        assert packet['state']=='REVIEW' and packet['kind']=='RETURN'
        args=(refund,account,'test',packet['packetSha256'])
        run('UPDATE marketplace.city_commercial_refund_release_policies SET enabled=false WHERE merchant_account_id=%s',merchant)
        run('SET LOCAL ROLE gramsetu_commercial_aftercare_recovery')
        b='SELECT gramsetu_aftercare_runtime.bind(%s,%s,%s,%s,%s,%s,%s,%s)'
        assert one(b,*args,claim['claimId'],ref,2500,receipt)['state']=='BOUND'
        e={'providerPaymentId':provider_payment,'providerOrderId':provider_order,'amountMinor':3000,'currency':'INR','providerState':'captured','captured':True,'amountRefundedMinor':2500,'captureCandidate':False,'providerRefundId':ref,'refundId':str(refund),'refundMinor':2500,'refundCurrency':'INR','refundState':'processed','refundCandidate':True}
        s='SELECT gramsetu_aftercare_runtime.record_evidence(%s,%s,%s,%s,%s,%s,%s)';event='refund_'+uuid4().hex;digest=sha256(event.encode()).hexdigest()
        assert one(s,*args,event,digest,Jsonb(e))['result']=='COMMITTED'
        assert one(s,*args,event,digest,Jsonb(e))['result']=='DUPLICATE'
        assert one('SELECT gramsetu_aftercare_runtime.finalize(%s,%s,%s,%s)',*args) is True
        with db.transaction(force_rollback=True):
            try:one('SELECT gramsetu_aftercare_runtime.observe(%s,%s,%s,%s,%s,%s,%s)',*args,order,Jsonb({}),'a'*64)
            except DBError:pass
            else:raise AssertionError('delivered return cannot create cancellation observation')
        run('RESET ROLE')
        assert one('SELECT payment_status FROM marketplace.payments WHERE id=%s',payment_id)=='PARTIALLY_REFUNDED'
        assert one('SELECT return_status FROM marketplace.returns WHERE id=%s',ret)=='CLOSED'
        assert one('SELECT count(*) FROM marketplace.commercial_refund_journal WHERE refund_id=%s',refund)==1
        assert one("SELECT lot.quantity_available FROM marketplace.return_receipts r JOIN marketplace.inventory_lots lot ON lot.id=r.quarantine_lot_id WHERE r.return_id=%s",ret)==0
        assert one('SELECT sales_enabled FROM marketplace.commercial_merchant_accounts WHERE id=%s',merchant) is False
    run('RESET ROLE');run('SET LOCAL ROLE gramsetu_commercial_refund_worker')
    print('PASS 0197 actual delivered return recovery: verified partial evidence closes return only, quarantine and closed sales retained')
