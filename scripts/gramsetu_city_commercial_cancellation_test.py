"""Rollback-only actual checkout cancellation gates; no provider calls."""
from hashlib import sha256
from uuid import uuid4
import secrets
import psycopg
from psycopg.types.json import Jsonb

def exercise_city_commercial_cancellation(db,f):
    buyer,other,seller,counter,ops,scope,slot,lot,account,merchant,approval,seller_member=(f[k] for k in ('buyer','other','seller','counter','ops','scope','slot','lot','account','merchant','approval','seller_member'))
    def one(q,*a):return db.execute(q,a).fetchone()[0]
    def run(q,*a):return db.execute(q,a)
    def actor(uid):
        run('RESET ROLE');run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(uid));run('SET LOCAL ROLE authenticated')
    def trusted():run('RESET ROLE')
    def deny(q,*a):
        with db.transaction(force_rollback=True):
            try:one(q,*a)
            except psycopg.Error:return
            raise AssertionError('cancellation unexpected success: '+q)
    def digest(s):return sha256((s+str(uuid4())).encode()).hexdigest()
    cancel='SELECT marketplace.request_my_city_commercial_cancel(%s,%s,%s,%s)'
    read='SELECT marketplace.read_my_city_commercial_cancel(%s)'
    def order_create(accept=True):
        actor(buyer);q=one('SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)',scope,slot)
        raw=secrets.token_hex(32)
        o=one('SELECT marketplace.submit_my_city_commercial_pickup(%s,%s,%s,1,%s,%s,true)',uuid4(),scope,slot,Jsonb(q),sha256(raw.encode()).hexdigest())
        if accept:
            actor(seller);one('SELECT marketplace.accept_city_commercial_pickup_order(%s,%s,true)',o,uuid4())
        trusted();return o,raw
    def check_hold(o,released=False):
        assert one("SELECT h.released_at IS NOT NULL FROM marketplace.stock_reservations h JOIN marketplace.city_commercial_checkout_orders co ON co.stock_reservation_id=h.id WHERE co.order_id=%s",o)==released
        assert one('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot)==int(released)
        assert one('SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s',slot)==int(released)
    def claim(o,mode='open'):
        c=one('SELECT marketplace.commercial_gateway_claim_intent(%s,%s,%s,%s)',buyer,o,account,'test')
        pid,cl=c['paymentId'],c['claimId'];pr='order_QA'+uuid4().hex[:12]
        if mode=='open':
            receipt='gs_'+sha256(str(pid).encode()).hexdigest()[:36]
            one('SELECT marketplace.commercial_gateway_complete_intent(%s,%s,%s,%s,%s,%s,%s)',pid,cl,account,'test',pr,'created',receipt)
        elif mode=='ambiguous':
            run('SELECT marketplace.commercial_gateway_mark_ambiguous(%s,%s,%s,%s,%s)',pid,cl,account,'test',pr)
        return pid,pr
    def capture(o,pid,pr):
        pay='pay_QA'+uuid4().hex[:12];e={'providerPaymentId':pay,'providerOrderId':pr,'amountMinor':3000,'currency':'INR','providerState':'captured','captured':True,'amountRefundedMinor':0,'captureCandidate':False}
        r=one('SELECT marketplace.commercial_gateway_record_evidence(%s,%s,%s,%s,%s,%s,%s,%s)',account,'test','PAYMENT_FETCH','evt_'+uuid4().hex,digest('capture'),pid,o,Jsonb(e))
        assert r['result']=='COMMITTED';return pay,e
    for accepted in [False,True]:
        with db.transaction(force_rollback=True):
            o,_=order_create(accepted);request=uuid4()
            actor(other);deny(cancel,o,request,'CHANGED_MIND',True);deny(read,o)
            actor(buyer);deny(cancel,o,request,'CHANGED_MIND',False)
            assert one(cancel,o,request,'CHANGED_MIND',True)=='CANCELLED'
            assert one(cancel,o,request,'CHANGED_MIND',True)=='CANCELLED'
            deny(cancel,o,uuid4(),'CHANGED_MIND',True)
            assert one(read,o)['paymentDisposition']=='NO_PROVIDER_INTENT'
            trusted();check_hold(o,True)
            assert one('SELECT count(*) FROM marketplace.payments WHERE order_id=%s',o)==0
            assert one("SELECT count(*) FROM marketplace.inventory_movements m JOIN marketplace.city_commercial_checkout_orders c ON c.stock_reservation_id=m.reference_id WHERE c.order_id=%s AND m.movement_type='RELEASE'",o)==1
    for mode in ['claimed','ambiguous','open']:
        with db.transaction(force_rollback=True):
            o,_=order_create();pid,pr=claim(o,mode)
            if mode=='open':
                # Look for bypass through legacy expiry path before cancellation.
                hold=one('SELECT stock_reservation_id FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s',o)
                run("UPDATE marketplace.stock_reservations SET held_until=clock_timestamp()-interval '1 minute' WHERE id=%s",hold)
                line=one('SELECT order_line_id FROM marketplace.stock_reservations WHERE id=%s',hold)
                deny('SELECT marketplace.release_order_line_stock(%s)',line)
            actor(buyer);request=uuid4();assert one(cancel,o,request,'CHANGED_MIND',True)=='CANCEL_REQUESTED'
            assert one(cancel,o,request,'CHANGED_MIND',True)=='CANCEL_REQUESTED'
            assert one(read,o)['paymentDisposition']=='REVIEW_REQUIRED'
            trusted();check_hold(o)
            deny("SELECT marketplace.restore_unconsumed_stock_hold((SELECT stock_reservation_id FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s),'ORDER_TERMINATED',NULL)",o)
            assert one('SELECT marketplace.commercial_payment_ready_for_fulfilment(%s)',o) is False
            if mode=='open':
                deny('SELECT marketplace.commercial_gateway_claim_intent(%s,%s,%s,%s)',buyer,o,account,'test')
                # Late capture after cancel is recorded in suspense, not fulfilled.
                e={'providerPaymentId':'pay_QA'+uuid4().hex[:12],'providerOrderId':pr,'amountMinor':3000,'currency':'INR','providerState':'captured','captured':True,'amountRefundedMinor':0,'captureCandidate':False}
                assert one('SELECT marketplace.commercial_gateway_record_evidence(%s,%s,%s,%s,%s,%s,%s,%s)',account,'test','PAYMENT_FETCH','evt_'+uuid4().hex,digest('late'),pid,o,Jsonb(e))['result']=='REVIEW'
                assert one("SELECT credit_account FROM marketplace.commercial_capture_journal WHERE payment_id=%s",pid)=='PAYMENT_REVIEW_SUSPENSE'
                check_hold(o)
    with db.transaction(force_rollback=True):
        o,_=order_create();pid,pr=claim(o);pay,e=capture(o,pid,pr)
        run("INSERT INTO marketplace.city_commercial_pickup_staff_authorizations(pickup_approval_id,organisation_member_id,operation,approval_evidence_sha256,valid_until) VALUES(%s,%s,'PACK',%s,clock_timestamp()+interval '1 day')",approval,seller_member,digest('pack'))
        actor(seller);one('SELECT marketplace.pack_city_commercial_pickup(%s,%s,%s,true)',o,uuid4(),digest('pack'))
        actor(buyer);deny(cancel,o,uuid4(),'OTHER',True)
        trusted();check_hold(o)
    # Verify full-refund gate with explicit trusted synthetic fixture. 0153's
    # actual delivered-return workflow doesn't authorize a pre-pack refund.
    # Deliberately seed the canonical pre-approved binding as future worker fixture.
    with db.transaction(force_rollback=True):
        o,_=order_create();pid,pr=claim(o);pay,e=capture(o,pid,pr)
        actor(buyer);assert one(cancel,o,uuid4(),'OTHER',True)=='CANCEL_REQUESTED';trusted();check_hold(o)
        fin=uuid4();run('INSERT INTO neon_auth."user"(id) VALUES(%s)',fin);run("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'FINANCE')",fin)
        provider_ref='rfnd_QA'+uuid4().hex[:12]
        rid=one("INSERT INTO marketplace.refunds(payment_id,order_id,amount,refund_status,provider_refund_reference,idempotency_key) VALUES(%s,%s,30,'PROCESSING',%s,%s) RETURNING id",pid,o,provider_ref,'fixture-cancel:'+str(o))
        capture_id=one('SELECT payment_event_id FROM marketplace.commercial_capture_journal WHERE payment_id=%s',pid)
        run("INSERT INTO marketplace.commercial_refund_bindings(refund_id,capture_event_id,merchant_account_id,provider_refund_id,approved_by,approved_at,approval_sha256) VALUES(%s,%s,%s,%s,%s,clock_timestamp(),%s)",rid,capture_id,merchant,provider_ref,fin,digest('refund approval'))
        e.update(providerState='refunded',amountRefundedMinor=3000,providerRefundId=provider_ref,refundId=str(rid),refundMinor=3000,refundCurrency='INR',refundState='processed',refundCandidate=True)
        assert one('SELECT marketplace.commercial_gateway_record_evidence(%s,%s,%s,%s,%s,%s,%s,%s)',account,'test','REFUND_QUERY','evt_'+uuid4().hex,digest('refund evidence'),pid,o,Jsonb(e))['result']=='COMMITTED'
        assert one('SELECT payment_status FROM marketplace.payments WHERE id=%s',pid)=='REFUNDED'
        check_hold(o)
        v={'providerOrderId':pr,'orderStatus':'paid','currency':'INR','amountMinor':3000,'amountPaidMinor':3000,'amountDueMinor':0,'attempts':1,'payments':[{'providerPaymentId':pay,'providerOrderId':pr,'amountMinor':3000,'amountRefundedMinor':3000,'captured':True,'status':'refunded'}]}
        record='SELECT gramsetu_payment_runtime.record_cancel_observation(%s,%s,%s,%s,%s)'
        run('SET LOCAL ROLE gramsetu_commercial_payment_runtime')
        deny(record,o,account,'test',Jsonb(dict(v,orderStatus='attempted')),digest('invalid terminal'))
        deny(record,o,account,'test',Jsonb(dict(v,attempts=2)),digest('incomplete attempts'))
        obs=one(record,o,account,'test',Jsonb(v),digest('terminal mock'))
        trusted();review='SELECT marketplace.review_city_commercial_cancel(%s,%s,%s,%s,true)'
        actor(buyer);deny(review,o,obs,'FINANCE',digest('invalid'))
        actor(fin);rh=digest('finance');assert one(review,o,obs,'FINANCE',rh)=='CANCEL_REQUESTED'
        trusted();check_hold(o)
        actor(ops);oh=digest('ops');assert one(review,o,obs,'OPERATIONS_ADMIN',oh)=='CANCELLED'
        assert one(review,o,obs,'OPERATIONS_ADMIN',oh)=='CANCELLED'
        trusted();check_hold(o,True)
        assert one('SELECT count(*) FROM marketplace.commercial_refund_journal WHERE refund_id=%s',rid)==1
        actor(buyer);assert one(read,o)['paymentDisposition']=='FULL_REFUND_VERIFIED';trusted()
    print('PASS commercial cancellation: no-intent restore once, owner/replay, CLAIMED/REVIEW/OPEN expiry freeze, late capture suspense, packed denial, exact terminal full-refund and dual review release; synthetic refund binding only')
