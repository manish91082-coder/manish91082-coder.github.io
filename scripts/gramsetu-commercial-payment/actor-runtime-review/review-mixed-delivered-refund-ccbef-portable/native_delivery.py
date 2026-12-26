"""Exact mixed accepted/captured orders through actual canonical fulfillment and one-line return."""
from hashlib import sha256
from uuid import uuid4
from review_local_errors import DBError,Jsonb
def exercise_mixed_delivery(db,f,po,ho):
 def run(s,*a):return db.execute(s,a)
 def one(s,*a):return run(s,*a).fetchone()[0]
 def trusted():run('SET SESSION AUTHORIZATION postgres');run('RESET ROLE')
 def actor(u):trusted();run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(u));run('SET LOCAL ROLE authenticated')
 def digest(s):return sha256((s+str(uuid4())).encode()).hexdigest()
 def deny(s,*a):
  try:
   with db.transaction(force_rollback=True):one(s,*a)
  except DBError:return
  raise AssertionError('unexpected allowed '+s)
 buyer,other,verifier,ops=(f[k] for k in ('buyer','other','verifier','ops'))
 trusted()
 p=one("""SELECT jsonb_build_object('member',r.seller_operator_member_id,'seller',sm.user_id,'counter_member',s.counter_member_id,'counter',cm.user_id,'approval',x.pickup_approval_id,'stock',x.stock_reservation_id,'slot',x.pickup_slot_id,'lot',h.inventory_lot_id) FROM marketplace.city_commercial_checkout_orders x JOIN marketplace.city_commercial_offer_scopes s ON s.id=x.offer_scope_id JOIN marketplace.city_commercial_retail_offer_bindings r ON r.offer_scope_id=x.offer_scope_id JOIN marketplace.organisation_members sm ON sm.id=r.seller_operator_member_id JOIN marketplace.organisation_members cm ON cm.id=s.counter_member_id JOIN marketplace.stock_reservations h ON h.id=x.stock_reservation_id WHERE x.order_id=%s""",po)
 assert p['seller']!=p['counter']
 for member,op in ((p['member'],'PACK'),(p['counter_member'],'HANDOVER')):
  run("INSERT INTO marketplace.city_commercial_pickup_staff_authorizations(pickup_approval_id,organisation_member_id,operation,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')",p['approval'],member,op,digest(op))
 pack='SELECT marketplace.pack_city_commercial_pickup(%s,%s,%s,true)';hand='SELECT marketplace.handover_city_commercial_pickup(%s,%s,%s,true)'
 actor(buyer);deny(pack,po,uuid4(),digest('foreign'));actor(p['counter']);deny(pack,po,uuid4(),digest('counter'))
 actor(p['seller']);q=uuid4();e=digest('pack');v=one(pack,po,q,e);assert one(pack,po,q,e)==v;deny(pack,po,q,digest('changed'));deny(hand,po,uuid4(),f['pickup_raw'])
 actor(p['counter']);deny(hand,po,uuid4(),f['home_raw']);deny(hand,po,uuid4(),sha256(f['pickup_raw'].encode()).hexdigest());q=uuid4();v=one(hand,po,q,f['pickup_raw']);assert one(hand,po,q,f['pickup_raw'])==v;deny(hand,po,uuid4(),f['pickup_raw']);trusted()
 assert one('SELECT order_status FROM marketplace.orders WHERE id=%s',po)=='DELIVERED'
 assert one('SELECT consumed_at IS NOT NULL AND released_at IS NULL FROM marketplace.stock_reservations WHERE id=%s',p['stock'])
 h=one("SELECT jsonb_build_object('seller',m.user_id,'lot',o.lot_id,'slot',o.slot_id) FROM marketplace.city_commercial_home_checkout_orders o JOIN marketplace.organisation_members m ON m.organisation_id=o.seller_org_id AND m.membership_status='ACTIVE' AND m.member_role IN('OWNER','ADMIN','SELLER_OPERATOR') WHERE o.order_id=%s ORDER BY m.user_id LIMIT 1",ho)
 def paid(o):
  return one("""SELECT jsonb_build_object('payment',i.payment_id,'provider_order',i.provider_order_id,'provider_payment',j.provider_payment_id,'merchant',a.id,'account',a.provider_account_id,'amount_minor',j.amount_minor) FROM marketplace.commercial_payment_intents i JOIN marketplace.commercial_capture_journal j ON j.payment_id=i.payment_id AND j.credit_account='ORDER_FUNDS_PENDING_ALLOCATION' JOIN marketplace.commercial_merchant_accounts a ON a.id=i.merchant_account_id WHERE i.order_id=%s""",o)
 pp,hp=paid(po),paid(ho);assert pp['merchant']!=hp['merchant']
 from gramsetu_city_commercial_home_fulfilment_test import exercise_city_commercial_home_fulfilment
 ff=dict(f,order=ho,other=other,seller_actor=h['seller'],raw_proof=f['home_raw'],lot=h['lot'],slot=h['slot'],**hp)
 exercise_city_commercial_home_fulfilment(db,ff);trusted()
 assert one("SELECT count(*) FROM marketplace.orders WHERE id IN(%s,%s) AND order_status='DELIVERED'",po,ho)==2
 from gramsetu_city_commercial_customer_receipt_test import exercise_city_commercial_customer_receipt
 exercise_city_commercial_customer_receipt(db,po,buyer,other,'PICKUP',3000)
 exercise_city_commercial_customer_receipt(db,ho,buyer,other,'HOME',3200)
 actor(buyer);pickup_receipt=one('SELECT marketplace.read_my_city_commercial_customer_receipt(%s)',po);home_receipt=one('SELECT marketplace.read_my_city_commercial_customer_receipt(%s)',ho);trusted()
 assert pickup_receipt['captureMinor']==3000 and home_receipt['captureMinor']==3200
 assert one('SELECT count(*) FROM marketplace.city_commercial_customer_receipts WHERE order_id IN(%s,%s)',po,ho)==2
 def snapshot_pickup():
  return one("""SELECT jsonb_build_object('order',(SELECT to_jsonb(o) FROM marketplace.orders o WHERE id=%s),'lines',(SELECT jsonb_agg(to_jsonb(o) ORDER BY id) FROM marketplace.order_lines o WHERE order_id=%s),'events',(SELECT jsonb_agg(to_jsonb(o) ORDER BY id) FROM marketplace.order_events o WHERE order_id=%s),'payment',(SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM marketplace.payments p WHERE order_id=%s),'intent',(SELECT to_jsonb(i) FROM marketplace.commercial_payment_intents i WHERE order_id=%s),'capture',(SELECT jsonb_agg(to_jsonb(j) ORDER BY j.payment_event_id) FROM marketplace.commercial_capture_journal j WHERE payment_id=%s),'hold',(SELECT to_jsonb(x) FROM marketplace.stock_reservations x WHERE id=%s),'lot',(SELECT to_jsonb(x) FROM marketplace.inventory_lots x WHERE id=%s),'slot',(SELECT to_jsonb(x) FROM marketplace.assisted_pickup_slots x WHERE id=%s),'receipt',(SELECT to_jsonb(x) FROM marketplace.city_commercial_customer_receipts x WHERE order_id=%s),'refunds',(SELECT count(*) FROM marketplace.refunds WHERE order_id=%s))""",po,po,po,po,po,pp['payment'],p['stock'],p['lot'],p['slot'],po,po)
 old=snapshot_pickup();assert old['receipt'] is not None
 # The real canonical existing HOME return flow includes scoped seller/counter
 # evidence packets, exact Finance/Ops independent approval, mock refund worker,
 # wrong amount and replay tests, and residual delivery allocation.
 from gramsetu_city_commercial_home_return_refund_test import exercise_city_commercial_home_return_refund
 exercise_city_commercial_home_return_refund(db,ff);trusted()
 assert snapshot_pickup()==old
 assert one("SELECT count(*) FROM marketplace.refunds WHERE order_id=%s AND refund_status='REFUNDED'",ho)==1
 assert one("SELECT count(*) FROM marketplace.commercial_refund_journal r JOIN marketplace.commercial_capture_journal j ON j.payment_event_id=r.capture_event_id WHERE j.payment_id=%s AND j.merchant_account_id=%s AND r.amount_minor=2500",hp['payment'],hp['merchant'])==1
 assert one("SELECT count(*) FROM marketplace.commercial_refund_journal r JOIN marketplace.commercial_capture_journal j ON j.payment_event_id=r.capture_event_id WHERE j.payment_id=%s",pp['payment'])==0
 # A cross-merchant refund evidence attempt cannot be posted to sibling merchant.
 ref=one("SELECT id FROM marketplace.refunds WHERE order_id=%s",ho)
 deny('SELECT marketplace.commercial_refund_worker_claim(%s,%s,%s)',ref,pp['account'],'test')
 assert snapshot_pickup()==old
 actor(buyer);assert one('SELECT marketplace.read_my_city_commercial_customer_receipt(%s)',ho)==home_receipt;assert one('SELECT marketplace.read_my_city_commercial_customer_receipt(%s)',po)==pickup_receipt;trusted()
 print('PASS same mixed group both independent paid deliveries and immutable owner receipts; HOME wrong-item return/quarantine mock refund2500 + residual700 reconciliation; pickup order/stock/slot/payment/capture/receipt unchanged, cross-merchant refund denied')
 # Independently reconcile sibling untouched pickup after the HOME refund.
 contract=one("""SELECT jsonb_build_object('merchant',c.merchant_account_id,'bank',c.bank_account_binding_sha256,'pickup',c.counter_fee_minor+c.merchant_pickup_fee_minor,'finance',c.finance_reviewer_id,'ops',c.ops_approver_id,'seller',c.seller_org_id,'counter',c.counter_org_id,'service',c.merchant_service_org_id,'model',c.sale_model,'unit',s.unit_price_minor) FROM marketplace.city_commercial_settlement_contracts c JOIN marketplace.city_commercial_offer_scopes s ON s.id=c.offer_scope_id JOIN marketplace.city_commercial_checkout_orders o ON o.offer_scope_id=s.id WHERE o.order_id=%s""",po)
 from gramsetu_city_commercial_settlement_test import exercise_city_commercial_settlement
 exercise_city_commercial_settlement(db,po,pp['provider_payment'],buyer,contract);trusted()
 assert one('SELECT marketplace.city_commercial_settlement_allocation_current(%s)',po) is True
 assert one('SELECT marketplace.city_commercial_settlement_allocation_current(%s)',ho) is True
 assert snapshot_pickup()==old
 actor(buyer);assert one('SELECT marketplace.read_my_city_commercial_customer_receipt(%s)',po)==pickup_receipt;assert one('SELECT marketplace.read_my_city_commercial_customer_receipt(%s)',ho)==home_receipt;actor(other);assert one('SELECT marketplace.read_my_city_commercial_customer_receipt(%s)',po) is None and one('SELECT marketplace.read_my_city_commercial_customer_receipt(%s)',ho) is None;trusted()
 print('PASS independently reviewed separate pickup and HOME residual settlement allocations, no payout; sibling canonical payment unchanged')
