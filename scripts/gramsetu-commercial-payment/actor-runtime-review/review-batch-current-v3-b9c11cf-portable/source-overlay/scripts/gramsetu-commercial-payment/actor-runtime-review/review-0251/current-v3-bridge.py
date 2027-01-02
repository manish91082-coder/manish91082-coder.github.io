"""Private disposable harness adapter for exact V3 capability/read/result envelopes.
No HTTP listener, raw DB or generic query capability. Browser request only selects
already staged typed role/operation; all financial/status facts come from native
authorized read and exact canonical rows in the same disposable transaction.
"""
from uuid import UUID
from hashlib import sha256
import json
OPS={'RETURN_REQUEST':'/workspace/customer/returns','RETURN_STATUS':'/workspace/customer/returns','RETURN_REVIEW':'/workspace/seller/returns','RETURN_RECEIVE':'/workspace/franchise/returns','REFUND_FINANCE':'/workspace/finance/refund-status','SUPPORT_OPEN':'/workspace/customer/support','SUPPORT_CLOSE':'/workspace/customer/support','SUPPORT_STATUS':'/workspace/customer/support','SUPPORT_ASSIGN':'/workspace/ops/support-assignment','SUPPORT_START':'/workspace/support/tickets','SUPPORT_RESOLVE':'/workspace/support/tickets'}
READ_ONLY={'RETURN_STATUS','SUPPORT_STATUS'}
db=None;binding=None;request_id=None
def q(sql,*a):return db.execute(sql,a).fetchone()
def one(sql,*a):return q(sql,*a)[0]
def reset():
    global binding,request_id
    binding=None;request_id=None
def facts(p):
    row=one("""SELECT jsonb_build_object('order',a.order_id,'declinedOrder',z.order_id,'declinedMinor',z.total_minor,'declinedStatus',o.order_status,'declinedPaymentMinor',coalesce((SELECT sum(amount*100) FROM marketplace.payments WHERE order_id=z.order_id),0),'declinedPaymentCount',(SELECT count(*) FROM marketplace.payments WHERE order_id=z.order_id),'receiptId',r.id,'currency',r.currency,'captureMinor',j.amount_minor,'quantity',r.quantity,'pickupFeeMinor',r.fulfilment_minor,'goodsRefundMinor',r.subtotal_minor+r.tax_minor,'captureMethod',CASE WHEN r.capture_event_id IS NOT NULL THEN 'ONLINE' END,'captureEvent',j.payment_event_id,'payment',r.payment_id,'refundPolicy',pol.pickup_fee_refund_rule,'buyerReverseFeeMinor',pol.return_collection_fee_minor,'policyBeforePurchase',pol.recorded_at<=co.created_at)
 FROM marketplace.city_commercial_pickup_batches ba JOIN marketplace.city_commercial_pickup_batch_orders a ON a.batch_id=ba.id JOIN marketplace.city_commercial_pickup_batch_orders z ON z.batch_id=ba.id AND z.order_id<>a.order_id JOIN marketplace.orders o ON o.id=z.order_id JOIN marketplace.city_commercial_customer_receipts r ON r.order_id=a.order_id AND r.customer_profile_id=ba.customer_profile_id AND r.offer_scope_id=a.offer_scope_id AND r.mode='test' AND r.journey='PICKUP' JOIN marketplace.commercial_capture_journal j ON j.payment_event_id=r.capture_event_id AND j.payment_id=r.payment_id JOIN marketplace.city_commercial_checkout_orders co ON co.order_id=a.order_id JOIN marketplace.city_commercial_return_policies pol ON pol.offer_scope_id=a.offer_scope_id WHERE ba.request_id=%s AND ba.mode='test' AND ba.order_count=2 AND a.order_id=%s AND a.offer_scope_id=%s AND a.pickup_slot_id=%s AND z.offer_scope_id=%s AND z.pickup_slot_id=%s""",p['batchRequest'],p['order'],p['scopeA'],p['slotA'],p['scopeB'],p['slotB'])
    assert row['declinedStatus']=='SELLER_REJECTED' and row['declinedPaymentCount']==row['declinedPaymentMinor']==0 and row['declinedMinor']==row['captureMinor']==3000 and row['pickupFeeMinor']==500 and row['goodsRefundMinor']==2500 and row['captureMethod']=='ONLINE' and row['quantity']==1 and row['buyerReverseFeeMinor']==0 and row['refundPolicy']=='ON_FULL_ORDER_RETURN' and row['policyBeforePurchase']
    # Full policy facts from immutable original checkout/receipt, not browser.
    row['originalPickupFeeRefundMinor']=row['pickupFeeMinor'];row['fullRefundMinor']=row['goodsRefundMinor']+row['originalPickupFeeRefundMinor']
    return row
def remedy(p,f):
    x=one("""SELECT jsonb_build_object('refundId',i.refund_id,'status',r.return_status,'refundStatus',rf.refund_status,'refundMinor',coalesce(j.amount_minor,0),'refundJournalCount',(SELECT count(*) FROM marketplace.commercial_refund_journal jj JOIN marketplace.refunds ff ON ff.id=jj.refund_id WHERE ff.order_id=r.order_id),'quarantine',l.lot_status,'qualityDisposition',d.decision,'quantityAvailable',l.quantity_available,'captureEvent',i.capture_event_id,'originalPayment',rf.payment_id,'pickupRefundMinor',i.pickup_fee_minor,'approvedAmountMinor',i.amount_minor,'journalCapture',j.capture_event_id)
      FROM marketplace.returns r LEFT JOIN marketplace.return_receipts rr ON rr.return_id=r.id LEFT JOIN marketplace.inventory_lots l ON l.id=rr.quarantine_lot_id LEFT JOIN marketplace.return_dispositions d ON d.return_id=r.id LEFT JOIN marketplace.city_commercial_refund_intents i ON i.return_id=r.id LEFT JOIN marketplace.refunds rf ON rf.id=i.refund_id LEFT JOIN marketplace.commercial_refund_journal j ON j.refund_id=i.refund_id WHERE r.id=%s AND r.order_id=%s""",p['returnId'],p['order']) if one('SELECT EXISTS(SELECT 1 FROM marketplace.returns WHERE id=%s AND order_id=%s)',p['returnId'],p['order']) else None
    if x is None:return dict(refundId=None,refundState='SEPARATE_FINANCE_REVIEW_REQUIRED',refundMinor=0,refundMethod=None,quarantine=None,qualityDisposition=None,refundJournalCount=0)
    settled=x['refundStatus']=='REFUNDED'
    if x['refundId'] is not None:assert x['originalPayment']==f['payment'] and x['captureEvent']==f['captureEvent'] and x['pickupRefundMinor']==f['originalPickupFeeRefundMinor'] and x['approvedAmountMinor']==f['fullRefundMinor']
    if settled:assert x['status']=='CLOSED' and x['refundMinor']==f['fullRefundMinor'] and x['journalCapture']==f['captureEvent'] and x['refundJournalCount']==1 and x['quarantine']=='QUARANTINE' and x['qualityDisposition']=='HOLD' and x['quantityAvailable']==0
    else:assert x['refundMinor']==x['refundJournalCount']==0
    return dict(refundId=x['refundId'],refundState='REFUNDED_VERIFIED' if settled else 'FINANCE_CONFIRMATION_PENDING' if x['refundId'] else 'SEPARATE_FINANCE_REVIEW_REQUIRED',refundMinor=x['refundMinor'],refundMethod='ORIGINAL_ONLINE_TEST' if settled else None,quarantine=x['quarantine'],qualityDisposition=x['qualityDisposition'],refundJournalCount=x['refundJournalCount'])
def prepare(database,p,stage,native_read):
    global db,binding,request_id
    reset();db=database
    op=p['operation']
    if op not in OPS:return stage
    f=facts(p);r=remedy(p,f)
    assert native_read['order']==f['order'] and native_read['returnId']==p['returnId']
    # Shopper/seller/staff exact read previously admitted by native scoped lane.
    refund_id=r['refundId'] if op in ('RETURN_STATUS','SUPPORT_RESOLVE','SUPPORT_CLOSE','SUPPORT_STATUS') else None
    assert native_read.get('ticketId')==p['ticketId']
    binding=dict(sourceSha=p['source'],routeManifestSha256=p['manifest'],origin=p['origin'],profile=p['id'],actor=p['actor'],session=p['session'],role=p['role'],path=OPS[op],operation=op,batchRequest=p['batchRequest'],scopeA=p['scopeA'],slotA=p['slotA'],scopeB=p['scopeB'],slotB=p['slotB'],order=f['order'],declinedOrder=f['declinedOrder'],returnId=p['returnId'],ticketId=p['ticketId'],supportRequest=p['supportRequest'],assignee=p['assignee'],receiptId=f['receiptId'],refundId=refund_id)
    binding.update({k:f[k] for k in ('refundPolicy','buyerReverseFeeMinor','goodsRefundMinor','originalPickupFeeRefundMinor','fullRefundMinor')})
    stage['v3Binding']=binding;request_id=None
    return stage
def take(p,op,args):
    global request_id
    if p['operation'] not in OPS:return args
    if op=='READ':assert args=={};return args
    assert op==p['operation'] and op not in READ_ONLY and request_id is None and args['confirmed'] is True
    rid=str(UUID(args['request']));assert rid==args['request']
    if op=='SUPPORT_OPEN':assert rid==p['supportRequest']
    # Separate synthetic gateway fence survives fresh profile/session attempt;
    # not a new canonical mutation route. Private only and rolls back.
    digest=sha256(json.dumps(args,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    db.execute('INSERT INTO gramsetu_batch_test_private.v3_dispatch(order_id,return_id,operation,actor,profile_id,request_id,args_sha256) VALUES(%s,%s,%s,%s,%s,%s,%s)',(p['order'],p['returnId'],op,p['actor'],p['id'],rid,digest))
    request_id=rid
    if op=='RETURN_REQUEST':
        assert set(args)=={'request','confirmed','returnId','quantity','reason'}
        return {k:v for k,v in args.items() if k!='request'}
    return args
def output(p,v):
    if p['operation'] not in OPS:return v
    op=p['operation'];assert binding and binding['profile']==p['id']
    f=facts(p);r=remedy(p,f)
    if request_id is None:
        assert v['order']==f['order'] and v['returnId']==p['returnId'] and v.get('ticketId')==p['ticketId']
        if op=='RETURN_STATUS':assert v['refundState']==r['refundState']
        record={k:binding[k] for k in ('order','declinedOrder','returnId','ticketId','assignee','receiptId','refundId','refundPolicy','buyerReverseFeeMinor','goodsRefundMinor','originalPickupFeeRefundMinor','fullRefundMinor')}
        record.update({k:f[k] for k in ('quantity','currency','captureMinor','pickupFeeMinor','declinedMinor','declinedPaymentMinor','declinedStatus','captureMethod')})
        record.update({k:r[k] for k in ('refundMinor','refundState','refundMethod','quarantine','qualityDisposition','refundJournalCount')})
        record.update(status=v['status'],revision=v.get('revision'),retainedMinor=f['captureMinor']-r['refundMinor'],approvedQuoteMinor=v['amountMinor'] if op=='REFUND_FINANCE' else None,approvedQuotePickupFeeMinor=v['pickupFeeMinor'] if op=='REFUND_FINANCE' else None)
        return {'binding':binding,'record':record}
    # Acknowledge only verified canonical action readback + persisted gateway request,
    # never manufacture an application mutation result by reflecting browser args.
    dispatched=one('SELECT request_id FROM gramsetu_batch_test_private.v3_dispatch WHERE order_id=%s AND return_id=%s AND operation=%s AND actor=%s AND profile_id=%s',p['order'],p['returnId'],op,p['actor'],p['id'])
    assert str(dispatched)==request_id
    ticket=None;rev=None;amount=None
    if op.startswith('SUPPORT_'):
        ticket=v['ticketId'];assert p['ticketId'] is None if op=='SUPPORT_OPEN' else ticket==p['ticketId']
        ev=q("""SELECT e.next_status,e.revision,c.order_id,e.request_id,e.actor_user_id FROM marketplace.city_commercial_support_events e JOIN marketplace.city_commercial_support_cases c ON c.ticket_id=e.ticket_id WHERE e.ticket_id=%s AND e.request_id=%s""",ticket,dispatched)
        status,rev,order,request,actor=ev;assert str(order)==p['order'] and request==dispatched and str(actor)==p['actor'] and status==v['status'] and (rev==0 if op=='SUPPORT_OPEN' else rev==v['revision'])
    elif op=='REFUND_FINANCE':
        row=q('SELECT request_id,approved_by,amount_minor FROM marketplace.city_commercial_refund_intents WHERE return_id=%s',p['returnId']);assert row==(dispatched,UUID(p['actor']),3000) and r['refundState']=='FINANCE_CONFIRMATION_PENDING';amount=row[2];status='APPROVED_TEST_ONLY';assert v['status']==status
    else:
        status=one('SELECT return_status FROM marketplace.returns WHERE id=%s AND order_id=%s',p['returnId'],p['order']);assert status==v['status']
        if op=='RETURN_REQUEST':assert one('SELECT actor_user_id FROM marketplace.city_commercial_return_requests WHERE return_id=%s',p['returnId'])==UUID(p['actor'])
        else:
            table,acol=('city_commercial_return_reviews','reviewer_user_id') if op=='RETURN_REVIEW' else ('city_commercial_return_receipt_attestations','receiver_user_id')
            assert q('SELECT request_id,'+acol+' FROM marketplace.'+table+' WHERE return_id=%s',p['returnId'])==(dispatched,UUID(p['actor']))
    return {'binding':binding,'record':dict(order=f['order'],declinedOrder=f['declinedOrder'],returnId=p['returnId'],ticketId=ticket,request=str(dispatched),status=status,revision=rev,amountMinor=amount)}
