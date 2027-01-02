"""Actual 0174 home mock gateway. Never creates live provider order or payout."""
from hashlib import sha256
from uuid import uuid4
from review_local_errors import Jsonb
from review_local_errors import DBError

def exercise_city_commercial_home_payment(db,f):
    def run(s,*a):return db.execute(s,a)
    def one(s,*a):return run(s,*a).fetchone()[0]
    def trusted():run('RESET ROLE')
    def actor(uid):trusted();run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(uid));run('SET LOCAL ROLE authenticated')
    def deny(s,*a):
        with db.transaction(force_rollback=True):
            try:run(s,*a)
            except DBError:return
            raise AssertionError('unexpected canonical home payment allowed '+s)
    def digest(s):return sha256((s+str(uuid4())).encode()).hexdigest()
    buyer,other,order,contract,lot,slot=(f[k] for k in ('buyer','other','order','contract','lot','slot'))
    trusted()
    p=one("""SELECT jsonb_build_object('account',a.provider_account_id,'merchant',a.id,'amount',h.amount_minor,'line',h.order_line_id,'hold',h.stock_reservation_id)
      FROM marketplace.city_commercial_home_checkout_orders h JOIN marketplace.commercial_merchant_seller_scopes s ON s.id=h.merchant_scope_id JOIN marketplace.commercial_merchant_accounts a ON a.id=s.merchant_account_id WHERE h.order_id=%s""",order)
    account,merchant,amount=p['account'],p['merchant'],p['amount'];assert amount==3200
    hold_before=one("SELECT jsonb_build_array(released_at,consumed_at) FROM marketplace.stock_reservations WHERE id=%s",p['hold'])
    capacity_before=one("SELECT remaining_quantity FROM marketplace.fulfilment_slot_capacity WHERE id=%s",slot)
    stock_before=one("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",lot)
    claim='SELECT marketplace.commercial_gateway_claim_intent(%s,%s,%s,%s)'
    complete='SELECT marketplace.commercial_gateway_complete_intent(%s,%s,%s,%s,%s,%s,%s)'
    record='SELECT marketplace.commercial_gateway_record_evidence(%s,%s,%s,%s,%s,%s,%s,%s)'
    # Test-mode real-capable canonical home order, never pickup placeholder.
    assert one('SELECT count(*) FROM marketplace.commercial_gateway_order_context(%s)',order)==1
    assert one('SELECT marketplace.commercial_order_is_current(%s,true)',order) is True
    deny(claim,other,order,account,'test');deny(claim,buyer,order,account,'live');deny(claim,buyer,order,'acc_WRONG','test')
    actor(buyer);deny(claim,buyer,order,account,'test');trusted()
    test_only=one("SELECT (SELECT id FROM marketplace.orders WHERE id IN(SELECT order_id FROM marketplace.city_commercial_home_test_orders) LIMIT 1)")
    if test_only:deny(claim,buyer,test_only,account,'test')
    with db.transaction(force_rollback=True):
        run('UPDATE marketplace.city_commercial_home_contracts SET checkout_enabled=false WHERE id=%s',contract)
        assert one('SELECT marketplace.commercial_order_is_current(%s,true)',order) is False
        deny(claim,buyer,order,account,'test')
    b=one(claim,buyer,order,account,'test');pid,claim_id=b['paymentId'],b['claimId'];assert b['state']=='CLAIMED' and b['amountMinor']==amount
    assert one(claim,buyer,order,account,'test')['state']=='WORKING'
    assert one('SELECT count(*) FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s',order)==0
    assert one('SELECT count(*) FROM marketplace.city_commercial_home_test_orders WHERE order_id=%s',order)==0
    assert one('SELECT count(*) FROM marketplace.payments WHERE order_id=%s',order)==1
    pr='order_QA'+uuid4().hex;pay='pay_QA'+uuid4().hex;receipt='gs_'+sha256(str(pid).encode()).hexdigest()[:36]
    assert one(complete,pid,claim_id,account,'test',pr,'created',receipt)['state']=='OPEN'
    assert one(complete,pid,claim_id,account,'test',pr,'created',receipt)['state']=='OPEN'
    deny(complete,pid,claim_id,account,'live',pr,'created',receipt)
    deny(complete,pid,claim_id,account,'test','order_CHANGED','created',receipt)
    assert one(claim,buyer,order,account,'test')['state']=='OPEN'
    e={'providerPaymentId':pay,'providerOrderId':pr,'amountMinor':amount,'currency':'INR','providerState':'captured','captured':True,'amountRefundedMinor':0,'captureCandidate':False}
    ev='evt_'+uuid4().hex;d=digest('payment verified mock');args=(account,'test','PAYMENT_FETCH',ev,d,pid,order,Jsonb(e))
    deny(record,account,'live','PAYMENT_FETCH',ev,d,pid,order,Jsonb(e))
    deny(record,account,'test','PAYMENT_FETCH',ev,d,pid,uuid4(),Jsonb(e))
    # Late capture after invalidation goes durable review suspense; never fulfil.
    with db.transaction(force_rollback=True):
        run('UPDATE marketplace.city_commercial_home_contracts SET checkout_enabled=false WHERE id=%s',contract)
        assert one(record,*args)['result']=='REVIEW'
        assert one("SELECT credit_account FROM marketplace.commercial_capture_journal WHERE payment_id=%s",pid)=='PAYMENT_REVIEW_SUSPENSE'
        assert one('SELECT marketplace.commercial_payment_ready_for_fulfilment(%s)',order) is False
    assert one(record,*args)['result']=='COMMITTED';assert one(record,*args)['result']=='DUPLICATE'
    assert one("SELECT payment_status FROM marketplace.payments WHERE id=%s",pid)=='CAPTURED'
    assert one("SELECT credit_account FROM marketplace.commercial_capture_journal WHERE payment_id=%s",pid)=='ORDER_FUNDS_PENDING_ALLOCATION'
    assert one("SELECT amount_minor FROM marketplace.commercial_capture_journal WHERE payment_id=%s",pid)==amount
    assert one("SELECT count(*) FROM marketplace.commercial_capture_journal WHERE payment_id=%s",pid)==1
    assert one('SELECT marketplace.commercial_payment_ready_for_fulfilment(%s)',order) is True
    assert one("SELECT count(*) FROM marketplace.payments WHERE order_id=%s",order)==1
    # No home fulfilment or refund authorization in this migration. Test-only
    # verified capture cannot release stock, slot, assign driver or handover.
    assert one("SELECT order_status FROM marketplace.orders WHERE id=%s",order)=='PAYMENT_PENDING'
    deny("UPDATE marketplace.orders SET order_status='PACKED' WHERE id=%s",order)
    deny("UPDATE marketplace.orders SET order_status='DELIVERED' WHERE id=%s",order)
    deny("SELECT marketplace.release_order_line_fulfilment(%s)",p['line'])
    deny("UPDATE marketplace.stock_reservations SET released_at=clock_timestamp() WHERE id=%s",p['hold'])
    deny("UPDATE marketplace.fulfilment_slot_holds SET released_at=clock_timestamp() WHERE stock_reservation_id=%s",p['hold'])
    deny("INSERT INTO marketplace.partner_assignments(partner_profile_id,order_id,assignment_type) SELECT delivery_partner_id,order_id,'DELIVERY' FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=%s",order)
    actor(buyer);deny("SELECT marketplace.cancel_my_city_commercial_home_unpaid(%s,%s,true)",order,uuid4());trusted()
    assert one("SELECT jsonb_build_array(released_at,consumed_at) FROM marketplace.stock_reservations WHERE id=%s",p['hold'])==hold_before
    assert one("SELECT remaining_quantity FROM marketplace.fulfilment_slot_capacity WHERE id=%s",slot)==capacity_before
    assert one("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",lot)==stock_before
    assert one("SELECT count(*) FROM marketplace.partner_assignments WHERE order_id=%s",order)==0
    assert one("SELECT count(*) FROM marketplace.refunds WHERE order_id=%s",order)==0
    assert one("SELECT count(*) FROM marketplace.city_commercial_settlement_allocations WHERE order_id=%s",order)==0
    print('PASS canonical 0174 home mock capture: separate test-mode provenance, exact current paid predicate, idempotent capture, revoked suspense, preserved stock/slot, no pickup promotion, dispatch, refund, settlement or live call')
    return dict(order=order,buyer=buyer,other=other,lot=lot,slot=slot,contract=contract,payment=pid,provider_order=pr,provider_payment=pay,account=account,merchant=merchant,amount_minor=amount)

def exercise_city_commercial_home_test_payment_denied(db,order,buyer,scope):
    """0171 held/cancelled test reservation cannot enter the canonical provider gateway."""
    def one(s,*a):return db.execute(s,a).fetchone()[0]
    account=one("""SELECT a.provider_account_id FROM marketplace.city_commercial_home_quote_scopes h JOIN marketplace.city_commercial_offer_scopes o ON o.id=h.source_offer_scope_id JOIN marketplace.commercial_merchant_seller_scopes m ON m.id=o.merchant_scope_id JOIN marketplace.commercial_merchant_accounts a ON a.id=m.merchant_account_id WHERE h.id=%s""",scope)
    assert one('SELECT count(*) FROM marketplace.commercial_gateway_order_context(%s)',order)==0
    assert one('SELECT marketplace.commercial_order_is_current(%s,true)',order) is False
    for mode in ('test','live'):
        with db.transaction(force_rollback=True):
            try:one('SELECT marketplace.commercial_gateway_claim_intent(%s,%s,%s,%s)',buyer,order,account,mode)
            except DBError:pass
            else:raise AssertionError('0171 order promoted to canonical payment')
    assert one('SELECT count(*) FROM marketplace.payments WHERE order_id=%s',order)==0
    print('PASS 0171 held/cancelled test reservation remains forever payment-ineligible under 0174')
