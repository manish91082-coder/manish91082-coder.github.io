from uuid import uuid4
from hashlib import sha256
from secrets import token_bytes
from hmac import new as hmac_new
import time
from review_local_errors import DBError,Jsonb
S='ccbef46f28315c0eec73a9c640e77781ff9c5298';A='52e4f31ff26a4d84c00378307ee0266de28376d8b2216eabccbee9535fc47ae1'
def digest(x):return sha256(x.encode()).hexdigest()
def exercise_home_decline(db,f,po,ho):
 def run(s,*a):return db.execute(s,a)
 def one(s,*a):return run(s,*a).fetchone()[0]
 def trusted():run('SET SESSION AUTHORIZATION postgres');run('RESET ROLE')
 def actor(u):trusted();run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(u));run('SET LOCAL ROLE authenticated')
 def denied(code,sql,*a):
  try:
   with db.transaction(force_rollback=True):one(sql,*a)
  except DBError as e:assert e.sqlstate==code,(e.sqlstate,code,str(e))
  else:raise AssertionError('unexpected direct decline write')
 buyer,other,rv,ops=(f[k] for k in ('buyer','other','verifier','ops'))
 trusted()
 h=one("""SELECT jsonb_build_object('seller',seller_org_id,'lot',lot_id,'slot',slot_id,'hold',stock_reservation_id,'quantity',quantity,'line',order_line_id) FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=%s""",ho)
 member,seller=run("SELECT id,user_id FROM marketplace.organisation_members WHERE organisation_id=%s AND member_role IN('OWNER','ADMIN','SELLER_OPERATOR') AND membership_status='ACTIVE' ORDER BY user_id LIMIT 1",h['seller']).fetchone()
 pickup_seller=one("SELECT m.user_id FROM marketplace.orders o JOIN marketplace.organisation_members m ON m.organisation_id=o.seller_organisation_id WHERE o.id=%s AND m.member_role IN('OWNER','ADMIN','SELLER_OPERATOR') AND m.membership_status='ACTIVE' ORDER BY m.user_id LIMIT 1",po)
 assert seller!=pickup_seller and seller!=buyer
 assert one('SELECT count(*) FROM gs_home_decline_private.profile')==0
 assert not one("SELECT has_schema_privilege('authenticated','gs_home_decline_runtime','USAGE')")
 assert not one("SELECT has_table_privilege('gs_test_home_seller_decline','gs_home_decline_private.decisions','INSERT,UPDATE,DELETE,SELECT')")
 assert not one("SELECT has_function_privilege('gs_test_home_seller_decline','marketplace.release_order_line_fulfilment(uuid)','EXECUTE')")
 db_name=one('SELECT current_database()')
 keys=['id','actor','session','op','order','seller','member','hold','slot','lot','source','archive','db','reviewer','approver','expiry']
 def issue(u=seller,op='DECLINE',m=member,bad_review=False):
  trusted();p=dict(id=uuid4(),actor=u,session=digest(str(uuid4())),op=op,order=ho,seller=h['seller'],member=m,hold=h['hold'],slot=h['slot'],lot=h['lot'],source=S,archive=A,db=db_name,reviewer=rv,approver=ops,expiry=int(time.time())+240,key=token_bytes(32),rk=token_bytes(32),ak=token_bytes(32))
  vals=[p[k] if p[k] is not None else '-' for k in keys];msg='|'.join(map(str,['GS-HOME-DECLINE-PROFILE-v1',*vals,sha256(p['key']).hexdigest()])).encode();mac=[hmac_new(p[k],msg,'sha256').hexdigest() for k in ('rk','ak')]
  if bad_review:mac[0]='a'*64
  run('INSERT INTO gs_home_decline_private.profile VALUES('+','.join(['%s']*len(keys))+',decode(%s,%s),decode(%s,%s),decode(%s,%s),%s,%s)',*[p[k] for k in keys],p['key'].hex(),'hex',p['rk'].hex(),'hex',p['ak'].hex(),'hex',*mac)
  return p
 def call(p,a,*,deny=None,wrong_actor=False,wrong_session=False,expired=False,wrong_mac=False,nonce=None,op=None):
  trusted();d=digest(one('SELECT gramsetu_actor_private.canonical_arg(%s::jsonb)',Jsonb(a)));n=nonce or uuid4();exp=int(time.time())+( -1 if expired else 15);o=op or p['op']
  try:
   with db.transaction(force_rollback=deny is not None):
    run('SET SESSION AUTHORIZATION gs_test_home_seller_decline');c=one('SELECT gs_home_decline_runtime.challenge(%s)',p['id'])
    assert c['order']==str(ho) and c['source']==S and c['session']==p['session']
    sig=hmac_new(p['key'],'|'.join(map(str,['GS-HOME-DECLINE-CALL-v1',p['id'],p['actor'],p['session'],S,A,db_name,c['xid'],c['pid'],o,d,n,exp])).encode(),'sha256').hexdigest()
    v=one('SELECT gs_home_decline_runtime.execute(%s,%s,%s,%s,%s::jsonb,%s,%s,%s)',p['id'],uuid4() if wrong_actor else p['actor'],'a'*64 if wrong_session else p['session'],o,Jsonb(a),n,exp,'a'*64 if wrong_mac else sig)
    if deny:raise AssertionError('unexpected HOME decline result')
    return v
  except DBError as e:
   if not deny:raise
   assert e.sqlstate==deny,(e.sqlstate,deny,str(e));return
  finally:trusted()
 args={'orderId':str(ho),'requestId':str(uuid4()),'reasonCode':'STOCK_UNAVAILABLE','confirmed':True}
 p=issue();read={'orderId':str(ho)};rp=issue(buyer,'READ',None)
 assert call(rp,read)=={'orderId':str(ho),'status':'NO_MATCH','retryAllowed':False}
 # Direct canonical update is forbidden without exact private refusal decision.
 denied('55000',"UPDATE marketplace.orders SET order_status='SELLER_REJECTED' WHERE id=%s RETURNING id",ho)
 denied('55000',"UPDATE marketplace.stock_reservations SET released_at=clock_timestamp(),release_reason='ORDER_TERMINATED' WHERE id=%s RETURNING id",h['hold'])
 denied('55000',"UPDATE marketplace.fulfilment_slot_holds SET released_at=clock_timestamp() WHERE stock_reservation_id=%s RETURNING stock_reservation_id",h['hold'])
 call(p,args,wrong_actor=True,deny='42501');call(p,args,wrong_session=True,deny='42501');call(p,args,expired=True,deny='42501');call(p,args,wrong_mac=True,deny='42501')
 call(issue(buyer),args,deny='42501');call(issue(pickup_seller),args,deny='42501');call(issue(bad_review=True),args,deny='42501')
 call(issue(other,'READ',None),read,deny='42501');call(rp,args,op='DECLINE',deny='42501')
 call(p,{**args,'orderId':str(po)},deny='42501');call(p,{**args,'confirmed':False},deny='42501');call(p,{**args,'reasonCode':'BUYER_CANCELLED'},deny='42501')
 with db.transaction(force_rollback=True):
  run("UPDATE marketplace.organisation_members SET membership_status='SUSPENDED' WHERE id=%s",member)
  call(p,args,deny='42501')
 with db.transaction(force_rollback=True):
  run('INSERT INTO gs_home_decline_private.revocations VALUES(%s)',p['id'])
  call(p,args,deny='42501')
 # Actual distinct accepted HOME and canonical intent claim; seller refusal
 # must never release it or mutate its money/hold. No provider call.
 with db.transaction(force_rollback=True):
  actor(seller);assert one('SELECT marketplace.accept_city_commercial_home_order(%s,%s,true)',ho,uuid4())==ho;trusted()
  call(p,args,deny='55000')
  acc=one("SELECT a.provider_account_id FROM marketplace.city_commercial_home_checkout_orders h JOIN marketplace.commercial_merchant_seller_scopes s ON s.id=h.merchant_scope_id JOIN marketplace.commercial_merchant_accounts a ON a.id=s.merchant_account_id WHERE h.order_id=%s",ho)
  c=one('SELECT marketplace.commercial_gateway_claim_intent(%s,%s,%s,%s)',buyer,ho,acc,'test');assert c['state']=='CLAIMED'
  before=one("SELECT jsonb_build_object('order',(SELECT to_jsonb(o) FROM marketplace.orders o WHERE id=%s),'payments',(SELECT jsonb_agg(to_jsonb(p)) FROM marketplace.payments p WHERE order_id=%s),'hold',(SELECT to_jsonb(r) FROM marketplace.stock_reservations r WHERE id=%s))",ho,ho,h['hold'])
  call(p,args,deny='55000')
  assert one("SELECT jsonb_build_object('order',(SELECT to_jsonb(o) FROM marketplace.orders o WHERE id=%s),'payments',(SELECT jsonb_agg(to_jsonb(p)) FROM marketplace.payments p WHERE order_id=%s),'hold',(SELECT to_jsonb(r) FROM marketplace.stock_reservations r WHERE id=%s))",ho,ho,h['hold'])==before
 # Seller refusal cannot be an owner cancellation or follow it.
 with db.transaction(force_rollback=True):
  actor(buyer);assert one('SELECT marketplace.cancel_my_city_commercial_home_unpaid(%s,%s,true)',ho,uuid4())==ho;trusted();call(p,args,deny='55000')
 assert one("SELECT count(*) FROM marketplace.city_commercial_home_unpaid_cancellations WHERE order_id=%s",ho)==0
 # Pickup sibling accepted first and remains entirely unchanged when HOME declines.
 actor(pickup_seller);assert one('SELECT marketplace.accept_city_commercial_pickup_order(%s,%s,true)',po,uuid4())==po;trusted()
 snap="""SELECT jsonb_build_object('order',to_jsonb(o),'checkout',to_jsonb(c),'hold',to_jsonb(r),'slot',to_jsonb(sl),'lot',to_jsonb(lot),'acceptance',to_jsonb(a),'payments',(SELECT coalesce(jsonb_agg(to_jsonb(p)),'[]'::jsonb) FROM marketplace.payments p WHERE p.order_id=o.id)) FROM marketplace.orders o JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=o.id JOIN marketplace.stock_reservations r ON r.id=c.stock_reservation_id JOIN marketplace.inventory_lots lot ON lot.id=r.inventory_lot_id JOIN marketplace.assisted_pickup_slots sl ON sl.id=c.pickup_slot_id JOIN marketplace.city_commercial_seller_acceptances a ON a.order_id=o.id WHERE o.id=%s"""
 sibling=one(snap,po);assert sibling['order']['order_status']=='SELLER_ACCEPTED'
 qty_before=one('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',h['lot']);cap_before=one('SELECT remaining_quantity FROM marketplace.fulfilment_slot_capacity WHERE id=%s',h['slot'])
 nonce=uuid4();v=call(p,args,nonce=nonce);assert v['orderId']==str(ho) and v['status']=='SELLER_REJECTED' and v['reasonCode']=='STOCK_UNAVAILABLE' and v['releasedQuantity']==h['quantity'] and v['paymentInitiated'] is False
 assert one('SELECT order_status FROM marketplace.orders WHERE id=%s',ho)=='SELLER_REJECTED'
 assert one('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',h['lot'])==qty_before+h['quantity']
 assert one('SELECT remaining_quantity FROM marketplace.fulfilment_slot_capacity WHERE id=%s',h['slot'])==cap_before+h['quantity']
 assert one('SELECT r.released_at IS NOT NULL AND r.consumed_at IS NULL AND sh.released_at=r.released_at FROM marketplace.stock_reservations r JOIN marketplace.fulfilment_slot_holds sh ON sh.stock_reservation_id=r.id WHERE r.id=%s',h['hold']) is True
 assert one("SELECT count(*) FROM marketplace.inventory_movements WHERE reference_id=%s AND movement_type='RELEASE'",h['hold'])==1
 assert one("SELECT count(*) FROM marketplace.city_commercial_home_unpaid_cancellations WHERE order_id=%s",ho)==0
 assert one("SELECT count(*) FROM marketplace.payments WHERE order_id=%s",ho)==0
 assert one('SELECT marketplace.city_commercial_home_order_payment_eligible(%s)',ho) is False
 assert one(snap,po)==sibling
 call(p,args,nonce=nonce,deny='42501');assert call(p,args)==v;assert call(rp,read)==v
 call(p,{**args,'reasonCode':'UNABLE_TO_FULFILL'},deny='22023');call(p,{**args,'requestId':str(uuid4())},deny='22023')
 denied('55000',"DELETE FROM gs_home_decline_private.decisions WHERE order_id=%s RETURNING order_id",ho)
 run('INSERT INTO gs_home_decline_private.revocations VALUES(%s)',p['id']);call(p,args,deny='42501');assert call(rp,read)==v
 assert one('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',h['lot'])==qty_before+h['quantity']
 assert one('SELECT remaining_quantity FROM marketplace.fulfilment_slot_capacity WHERE id=%s',h['slot'])==cap_before+h['quantity']
 assert one(snap,po)==sibling
 print('PASS exact HOME assigned seller signed refusal SELLER_REJECTED, immutable reason/readback, one stock/slot release, no buyer cancellation/payment, accepted pickup sibling exact unchanged; wrong actor/member/replay/revoke and actual active claim denied')
 trusted()
