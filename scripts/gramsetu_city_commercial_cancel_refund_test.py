"""Actual pre-pack paid cancellation with separate full refund approvals.
No real provider calls. Run in actual disposable checkout fixture before original order."""
from hashlib import sha256
from uuid import uuid4
from psycopg.types.json import Jsonb
import psycopg
import secrets
from gramsetu_city_commercial_pickup_aftercare_recovery_test import exercise_pickup_aftercare_recovery

def exercise_city_commercial_cancel_refund(db,f):
    buyer,other,seller,ops,scope,slot,lot,account,merchant=(f[k] for k in ('buyer','other','seller','ops','scope','slot','lot','account','merchant'))
    def one(q,*a):return db.execute(q,a).fetchone()[0]
    def run(q,*a):return db.execute(q,a)
    def actor(uid):
        run('RESET ROLE');run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(uid));run('SET LOCAL ROLE authenticated')
    def trusted():run('RESET ROLE')
    def worker():trusted();run('SET LOCAL ROLE gramsetu_commercial_refund_worker')
    def deny(q,*a):
        with db.transaction(force_rollback=True):
            try:one(q,*a)
            except psycopg.Error:return
            raise AssertionError('unexpected prepack refund approval: '+q)
    def digest(label):return sha256((label+str(uuid4())).encode()).hexdigest()
    def create_paid(cancel_first=False):
        actor(buyer);q=one('SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)',scope,slot)
        o=one('SELECT marketplace.submit_my_city_commercial_pickup(%s,%s,%s,1,%s,%s,true)',uuid4(),scope,slot,Jsonb(q),sha256(secrets.token_hex(32).encode()).hexdigest())
        actor(seller);one('SELECT marketplace.accept_city_commercial_pickup_order(%s,%s,true)',o,uuid4());trusted()
        b=one('SELECT marketplace.commercial_gateway_claim_intent(%s,%s,%s,%s)',buyer,o,account,'test')
        pid,cl=b['paymentId'],b['claimId'];pr='order_QA'+uuid4().hex[:12];pay='pay_QA'+uuid4().hex[:12]
        one('SELECT marketplace.commercial_gateway_complete_intent(%s,%s,%s,%s,%s,%s,%s)',pid,cl,account,'test',pr,'created','gs_'+sha256(str(pid).encode()).hexdigest()[:36])
        if cancel_first:
            actor(buyer);assert one('SELECT marketplace.request_my_city_commercial_cancel(%s,%s,%s,true)',o,uuid4(),'OTHER')=='CANCEL_REQUESTED';trusted()
        e={'providerPaymentId':pay,'providerOrderId':pr,'amountMinor':3000,'currency':'INR','providerState':'captured','captured':True,'amountRefundedMinor':0,'captureCandidate':False}
        r=one('SELECT marketplace.commercial_gateway_record_evidence(%s,%s,%s,%s,%s,%s,%s,%s)',account,'test','PAYMENT_FETCH','evt_'+uuid4().hex,digest('capture'),pid,o,Jsonb(e))
        assert r['result']==('REVIEW' if cancel_first else 'COMMITTED')
        if not cancel_first:
            actor(buyer);assert one('SELECT marketplace.request_my_city_commercial_cancel(%s,%s,%s,true)',o,uuid4(),'OTHER')=='CANCEL_REQUESTED';trusted()
        return o,pid,pr,pay,e
    def hold(o,released=False):
        assert one('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot)==int(released)
        assert one('SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s',slot)==int(released)
        assert one("SELECT h.released_at IS NOT NULL FROM marketplace.stock_reservations h JOIN marketplace.city_commercial_checkout_orders c ON c.stock_reservation_id=h.id WHERE c.order_id=%s",o)==released
        assert one('SELECT count(*) FROM marketplace.returns WHERE order_id=%s',o)==0
    def finance_policy():
        fin=uuid4();run('INSERT INTO neon_auth."user"(id) VALUES(%s)',fin)
        run("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'FINANCE')",fin)
        return fin
    def enable(fin):
        run("INSERT INTO marketplace.city_commercial_refund_release_policies(merchant_account_id,evidence_sha256,finance_reviewer_id,ops_approver_id,approved_at,valid_until,enabled) VALUES(%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 day',true)",merchant,digest('policy'),fin,ops)
    quote='SELECT marketplace.quote_my_city_commercial_cancel_refund(%s,%s)'
    approve='SELECT marketplace.approve_my_city_commercial_cancel_refund(%s,%s,%s,%s,%s,%s)'
    read='SELECT marketplace.read_my_city_commercial_cancel_refund(%s)'
    with db.transaction(force_rollback=True):
        o,pid,pr,pay,e=create_paid();hold(o);fin=finance_policy()
        actor(fin);deny(quote,o,'FINANCE');trusted() # no refund policy
        enable(fin);run('UPDATE marketplace.commercial_merchant_accounts SET sales_enabled=false WHERE id=%s',merchant)
        # A role alone cannot approve own/related party cancellation.
        run("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'FINANCE'),(%s,'FINANCE')",buyer,seller)
        actor(buyer);deny(quote,o,'FINANCE');assert one(read,o) is None
        actor(seller);deny(quote,o,'FINANCE')
        actor(other);deny(read,o);deny(quote,o,'FINANCE')
        actor(fin);q=one(quote,o,'FINANCE');assert q['amountMinor']==3000 and q['pickupFeeMinor']==500
        req=uuid4();h=digest('finance')
        deny(approve,o,req,'FINANCE',2500,h,True);deny(approve,o,req,'FINANCE',3000,h,False)
        assert one(approve,o,req,'FINANCE',3000,h,True)['status']=='AWAITING_SECOND_REVIEW'
        assert one(approve,o,req,'FINANCE',3000,h,True)['status']=='AWAITING_SECOND_REVIEW'
        trusted();assert one('SELECT count(*) FROM marketplace.refunds WHERE order_id=%s',o)==0
        run("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'OPERATIONS_ADMIN')",fin)
        actor(fin);deny(approve,o,uuid4(),'OPERATIONS_ADMIN',3000,digest('self-review'),True)
        actor(ops);r2=uuid4();h2=digest('ops')
        result=one(approve,o,r2,'OPERATIONS_ADMIN',3000,h2,True);assert result['status']=='APPROVED';rid=result['refundId']
        assert one(approve,o,r2,'OPERATIONS_ADMIN',3000,h2,True)['refundId']==rid
        deny(approve,o,uuid4(),'OPERATIONS_ADMIN',3000,h2,True)
        trusted();hold(o)
        assert one('SELECT count(*) FROM marketplace.refunds WHERE order_id=%s',o)==1
        assert one('SELECT jsonb_build_array(return_id,approved_quantity,cancellation_order_id,amount_minor,pickup_fee_minor) FROM marketplace.city_commercial_refund_intents WHERE refund_id=%s',rid)==[None,None,str(o),3000,500]
        # Current policy and both reviewers rechecked before outbound claim.
        run("UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s AND platform_role='OPERATIONS_ADMIN'",ops)
        worker();deny('SELECT gramsetu_refund_runtime.claim(%s,%s,%s)',rid,account,'test')
        trusted();run("UPDATE marketplace.platform_roles SET revoked_at=NULL WHERE user_id=%s AND platform_role='OPERATIONS_ADMIN'",ops)
        worker();claim=one('SELECT gramsetu_refund_runtime.claim(%s,%s,%s)',rid,account,'test')
        assert claim['state']=='CLAIMED' and claim['amountMinor']==3000 and claim['priorRefundedMinor']==0
        assert one('SELECT gramsetu_refund_runtime.claim(%s,%s,%s)',rid,account,'test')['state']=='WORKING'
        ref='rfnd_QA'+uuid4().hex[:12];receipt='gr_'+sha256(str(rid).encode()).hexdigest()[:36]
        run('SELECT gramsetu_refund_runtime.mark_review(%s,%s,%s,%s,%s)',rid,claim['claimId'],account,'test',ref)
        assert one('SELECT gramsetu_refund_runtime.claim(%s,%s,%s)',rid,account,'test')['state']=='REVIEW'
        exercise_pickup_aftercare_recovery(db,rid,account,claim,ref,receipt,merchant,o,pr,pay,pid)
        bind='SELECT gramsetu_refund_runtime.bind(%s,%s,%s,%s,%s,%s,%s)';deny(bind,rid,claim['claimId'],account,'test',ref,2500,receipt)
        assert one(bind,rid,claim['claimId'],account,'test',ref,3000,receipt)['state']=='BOUND'
        e.update(providerState='refunded',amountRefundedMinor=3000,providerRefundId=ref,refundId=str(rid),refundMinor=3000,refundCurrency='INR',refundState='processed',refundCandidate=True)
        evidence='SELECT gramsetu_refund_runtime.record_evidence(%s,%s,%s,%s,%s,%s)'
        ev='refund_'+uuid4().hex;de=digest('refund')
        deny(evidence,rid,account,'test',ev,de,Jsonb(dict(e,amountRefundedMinor=2500)))
        assert one(evidence,rid,account,'test',ev,de,Jsonb(e))['result']=='COMMITTED'
        assert one(evidence,rid,account,'test',ev,de,Jsonb(e))['result']=='DUPLICATE'
        assert one('SELECT gramsetu_refund_runtime.finalize(%s,%s,%s)',rid,account,'test') is False
        trusted();hold(o)
        assert one('SELECT payment_status FROM marketplace.payments WHERE id=%s',pid)=='REFUNDED'
        assert one('SELECT sum(amount_minor) FROM marketplace.commercial_refund_journal WHERE refund_id=%s',rid)==3000
        assert one('SELECT order_status FROM marketplace.orders WHERE id=%s',o)=='CANCEL_REQUESTED'
        actor(buyer);assert one(read,o)=={'orderId':str(o),'amountMinor':3000,'currency':'INR','status':'REFUNDED'}
        trusted()
        # Actual 0160 separate terminal provider proof + two separate approval
        # events; verified refund alone never releases stock/slot.
        snapshot={'providerOrderId':pr,'orderStatus':'paid','currency':'INR','amountMinor':3000,'amountPaidMinor':3000,'amountDueMinor':0,'attempts':1,'payments':[{'providerPaymentId':pay,'providerOrderId':pr,'amountMinor':3000,'amountRefundedMinor':3000,'captured':True,'status':'refunded'}]}
        run('SET LOCAL ROLE gramsetu_commercial_payment_runtime')
        obs=one('SELECT gramsetu_payment_runtime.record_cancel_observation(%s,%s,%s,%s,%s)',o,account,'test',Jsonb(snapshot),digest('terminal provider read'));trusted()
        release='SELECT marketplace.review_city_commercial_cancel(%s,%s,%s,%s,true)'
        actor(fin);assert one(release,o,obs,'FINANCE',digest('release finance'))=='CANCEL_REQUESTED';trusted();hold(o)
        actor(ops);assert one(release,o,obs,'OPERATIONS_ADMIN',digest('release ops'))=='CANCELLED';trusted();hold(o,True)
    with db.transaction(force_rollback=True):
        o,pid,pr,pay,e=create_paid(cancel_first=True);fin=finance_policy();enable(fin)
        actor(fin);deny(quote,o,'FINANCE');trusted();hold(o)
    with db.transaction(force_rollback=True):
        o,pid,pr,pay,e=create_paid();fin=finance_policy();enable(fin)
        run("INSERT INTO marketplace.refunds(payment_id,order_id,amount,refund_status,idempotency_key) VALUES(%s,%s,1,'REQUESTED',%s)",pid,o,'unrelated_refund:'+str(o))
        actor(fin);deny(quote,o,'FINANCE');trusted();hold(o)
    print('PASS pre-pack paid cancellation: actual separate Finance/Ops authorization, full fee inclusion, no fabricated return, one canonical claim/evidence/journal, partial/ambiguous denial, 0160 independent terminal observation and dual release; no live provider')
