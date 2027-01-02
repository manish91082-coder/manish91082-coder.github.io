"""Independent Q90 nested native review in future combined local fixture only."""
from uuid import UUID,uuid4
import hashlib,hmac,json,time,sys
def canon(v):return json.dumps(v,sort_keys=True,separators=(',',':'),ensure_ascii=False,default=str)
def digest(v):return hashlib.sha256(v.encode()).hexdigest()
class SlotStage:
 def __init__(self,db,meta,profile,profile_sha,review_context,idle_guard,admin):
  self.db=db;self.m=meta;self.profile=profile;self.ps=profile_sha;self.ctx=review_context;self.idle_guard=idle_guard;self.admin=admin;self.q=None
 def val(self,q,*a):return self.db.execute(q,a).fetchone()[0]
 def stage(self,actor,route,args):
  assert set(args)=={'orderId'} and str(UUID(args['orderId']))==args['orderId'];order=UUID(args['orderId'])
  with self.idle_guard():
   if route=='q90_setup':
    assert actor==self.m['enrollmentVerifier'] and self.q is None
    # Current exact independent accepted unpaid owner single pickup, not a
    # browser-generated packet, no provider admission or arbitrary requester.
    row=self.db.execute("SELECT c.stock_reservation_id,c.pickup_location_id,c.pickup_slot_id,c.eligible_until,c.reviewed_quote FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.orders o ON o.id=c.order_id JOIN marketplace.customer_profiles b ON b.id=c.customer_profile_id WHERE c.order_id=%s AND c.mode='test' AND c.offer_scope_id=%s AND b.user_id=%s AND o.order_status='SELLER_ACCEPTED' AND c.quantity=1 AND NOT EXISTS(SELECT 1 FROM marketplace.payments WHERE order_id=o.id) AND NOT EXISTS(SELECT 1 FROM marketplace.commercial_payment_intents WHERE order_id=o.id)",order,self.ctx['scope'],UUID(self.m['buyer'])).fetchone()
    assert row is not None;hold,loc,old,_,quote=row;assert str(old)==self.m['slot'];terms='काल्पनिक लिखित भाव; वास्तविक भुगतान नहीं।';assert digest(terms)==quote['terms_sha256']
    self.q={'order':order,'hold':hold,'old':old,'snapshot':self.snapshot(order,hold,old)}
    self.db.execute('SAVEPOINT q90_combined_browser_branch')
    new=self.val("INSERT INTO marketplace.assisted_pickup_slots(pickup_location_id,opens_at,closes_at,capacity,remaining_capacity) VALUES(%s,clock_timestamp()+interval '1 minute',clock_timestamp()+interval '10 minutes',1,1) RETURNING id",loc)
    quote=self.val("SELECT c.reviewed_quote||jsonb_build_object('pickup_slot_id',s.id,'opens_at',s.opens_at AT TIME ZONE 'UTC','closes_at',s.closes_at AT TIME ZONE 'UTC') FROM marketplace.city_commercial_checkout_orders c CROSS JOIN marketplace.assisted_pickup_slots s WHERE c.order_id=%s AND s.id=%s",order,new)
    packet,request=uuid4(),uuid4();buyer=UUID(self.m['buyer']);pid=self.ctx['profile_id'];sid=digest('current-'+str(buyer));expiry=int(time.time())+230
    self.db.execute("INSERT INTO gramsetu_city_slot_review_private.packets(packet_id,profile_id,order_id,actor_id,request_id,old_slot_id,new_slot_id,quote,terms_sha256,review_sha256,valid_until) VALUES(%s,%s,%s,%s,%s,%s,%s,%s::jsonb,%s,%s,clock_timestamp()+interval '4 minutes')",packet,pid,order,buyer,request,old,new,json.dumps(quote,ensure_ascii=False,separators=(',',':')),digest(terms),digest('independently reviewed exact Q90 local buyer slot'))
    msg='|'.join(['GS-TEST-SLOT-REPLACE-ADMISSION-v1',self.ps,str(buyer),sid,str(order),str(packet),str(request),str(old),str(new),digest(canon(quote)),digest(terms),str(expiry)])
    sig=[hmac.new(k,msg.encode(),hashlib.sha256).hexdigest() for k in self.ctx['auth_keys']]
    self.db.execute('INSERT INTO gramsetu_city_slot_review_private.signed_packets VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s)',packet,pid,buyer,sid,order,terms,expiry,*sig)
    self.q.update(new=new,packet=packet,request=request)
    return {'approved':True,'slotId':str(new)}
   assert route=='q90_rollback' and actor==self.m['enrollmentOps'] and self.q and self.q['order']==order
   q=self.q;hold,old,new=q['hold'],q['old'],q['new'];before=q['snapshot'];after=self.snapshot(order,hold,old)
   assert after[0]==new and after[1]==new and after[2:5]==before[2:5] and after[5]==before[5]+1 and after[6:]==before[6:],'Q90 exact after snapshot'
   assert self.val('SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s',new)==0,'Q90 new slot consumed'
   assert self.val('SELECT count(*) FROM gramsetu_city_slot_review_private.changes WHERE order_id=%s AND packet_id=%s',order,q['packet'])==1,'Q90 one exact change'
   assert self.val('SELECT marketplace.city_commercial_checkout_is_current(%s)',order) is True,'Q90 current replacement'
   self.db.execute('ROLLBACK TO SAVEPOINT q90_combined_browser_branch');self.db.execute('RELEASE SAVEPOINT q90_combined_browser_branch');self.admin()
   assert self.snapshot(order,hold,old)==before and self.val('SELECT count(*) FROM marketplace.assisted_pickup_slots WHERE id=%s',new)==0 and self.val('SELECT count(*) FROM gramsetu_city_slot_review_private.changes WHERE order_id=%s',order)==0,'Q90 exact rollback snapshot'
   self.q=None;print('PASS actual combined Q90 separate signed buyer/slot proof and full original booking rollback before payment',file=sys.stderr,flush=True);return {'approved':True}
 def snapshot(self,order,hold,old):
  return (self.val('SELECT pickup_slot_id FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s',order),self.val('SELECT slot_id FROM marketplace.assisted_pickup_slot_holds WHERE stock_reservation_id=%s',hold),self.val('SELECT to_jsonb(h) FROM marketplace.stock_reservations h WHERE id=%s',hold),self.val('SELECT to_jsonb(p) FROM marketplace.assisted_pickup_plans p WHERE stock_reservation_id=%s',hold),self.val('SELECT l.quantity_available FROM marketplace.stock_reservations h JOIN marketplace.inventory_lots l ON l.id=h.inventory_lot_id WHERE h.id=%s',hold),self.val('SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s',old),self.val('SELECT to_jsonb(o) FROM marketplace.orders o WHERE id=%s',order),tuple(self.val('SELECT count(*) FROM marketplace.'+t) for t in ('payments','commercial_payment_intents','commercial_capture_journal','inventory_movements','city_commercial_seller_acceptances')))
