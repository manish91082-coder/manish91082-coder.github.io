"""0195 actual canonical paid receipt; no invoice or provider identifiers."""
from uuid import uuid4
from review_local_errors import DBError
def exercise_city_commercial_customer_receipt(db,order,buyer,other,journey,expected=None):
    def run(q,*a):return db.execute(q,a)
    def one(q,*a):return run(q,*a).fetchone()[0]
    def actor(u):run('RESET ROLE');run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(u));run('SET LOCAL ROLE authenticated')
    read='SELECT marketplace.read_my_city_commercial_customer_receipt(%s)'
    listing='SELECT marketplace.list_my_city_commercial_customer_receipt_orders(20)'
    run('RESET ROLE')
    with db.transaction(force_rollback=True):
        actor(other);assert one(read,order) is None;assert all(r['orderId']!=str(order) for r in one(listing))
        actor(buyer);assert one(read,uuid4()) is None
        assert any(r['orderId']==str(order) for r in one(listing))
        receipt=one(read,order)
        assert receipt is not None,(order,journey)
        assert receipt['orderId']==str(order) and receipt['journey']==journey and receipt['taxInvoice'] is False and receipt['testOnly'] is True and receipt['mode']=='test'
        assert receipt['captureMinor']==receipt['subtotalMinor']+receipt['taxMinor']+receipt['fulfilmentMinor'] and receipt['subtotalMinor']==receipt['unitMinor']*receipt['quantity']
        assert receipt['documentNumber'].startswith('QA-RECEIPT-')
        assert all(k not in receipt for k in ('providerPaymentId','paymentId','address','customerProfileId','issuerOrgId','signature','gstin'))
        if expected is not None:assert receipt['captureMinor']==expected
        assert one(read,order)==receipt
        actor(other);assert one(read,order) is None
        with db.transaction(force_rollback=True):
            try:run('SELECT * FROM marketplace.city_commercial_customer_receipts')
            except DBError as e:assert e.sqlstate=='42501'
            else:raise AssertionError('private receipt table readable')
        run('RESET ROLE');assert one('SELECT count(*) FROM marketplace.city_commercial_customer_receipts WHERE order_id=%s',order)==1
        with db.transaction(force_rollback=True):
            try:run("UPDATE marketplace.city_commercial_customer_receipts SET seller_name='tampered' WHERE order_id=%s",order)
            except DBError as e:assert e.sqlstate=='55000'
            else:raise AssertionError('immutable receipt changed')
        actor(buyer);assert one(read,order)==receipt;run('RESET ROLE')
    print('PASS 0195 exact owner-only '+journey+' receipt capture, original money/tax lines, idempotency, no private data or fiscal claim')
