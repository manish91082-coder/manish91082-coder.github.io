"""Detached exact 0231 canonical fixture with one rollback-only Q90 branch."""
import pathlib,hashlib,sys
P=pathlib.Path(__file__).resolve().parent
S=P.parent/'increment-0231/native_service.py';b=S.read_bytes()
assert hashlib.sha256(b).hexdigest()=='dcb4200a9196ce1684522415f9ab508e4b0973d326ae70584d915f43e4cc24d4'
s=b.decode()
branch=r'''
  # Independent actual one accepted order; private owner-only review packet
  # consumes no payment/provider scope. Entire branch rolled back, followed
  # by original exact 100-stage signed fixture.
  admin();reset();reset_proof();db.execute('SAVEPOINT slot_review_branch')
  try:
   loc=val('SELECT pickup_location_id FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s',order)
   hold=val('SELECT stock_reservation_id FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s',order)
   foreign_loc=val('SELECT id FROM marketplace.inventory_locations WHERE id<>%s LIMIT 1',loc)
   def slot_fixture(location,remain,opening,closing):
    return val("INSERT INTO marketplace.assisted_pickup_slots(pickup_location_id,opens_at,closes_at,capacity,remaining_capacity) VALUES(%s,clock_timestamp()+make_interval(mins=>%s),clock_timestamp()+make_interval(mins=>%s),1,%s) RETURNING id",location,opening,closing,remain)
   alternative=slot_fixture(loc,1,1,10);full=slot_fixture(loc,0,2,11);foreign=slot_fixture(foreign_loc,1,3,12);expired=slot_fixture(loc,1,-10,-5);too_late=slot_fixture(loc,1,4,90)
   def quote_for(new):
    return val("SELECT c.reviewed_quote||jsonb_build_object('pickup_slot_id',s.id,'opens_at',s.opens_at AT TIME ZONE 'UTC','closes_at',s.closes_at AT TIME ZONE 'UTC') FROM marketplace.city_commercial_checkout_orders c CROSS JOIN marketplace.assisted_pickup_slots s WHERE c.order_id=%s AND s.id=%s",order,new)
   def packet(new,reviewed=None,who=customer,expiry=5):
    request,packet_id=uuid4(),uuid4();q=quote_for(new) if reviewed is None else reviewed
    db.execute("INSERT INTO gramsetu_city_slot_review_private.packets(packet_id,profile_id,order_id,actor_id,request_id,old_slot_id,new_slot_id,quote,terms_sha256,review_sha256,valid_until) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp()+make_interval(mins=>%s))",packet_id,profile_id,order,who,request,slot,new,Jsonb(q),quote['terms_sha256'],digest('independent exact local buyer slot review'),expiry)
    return packet_id,who,request,q
   def apply(p,confirmed=True):
    return val('SELECT gramsetu_city_slot_review_private.replace_reviewed(%s,%s,%s,%s,%s)',p[0],p[1],p[2],Jsonb(p[3]),confirmed)
   def state():
    return (val('SELECT to_jsonb(c) FROM marketplace.city_commercial_checkout_orders c WHERE order_id=%s',order),val('SELECT to_jsonb(h) FROM marketplace.stock_reservations h WHERE id=%s',hold),val('SELECT to_jsonb(p) FROM marketplace.assisted_pickup_plans p WHERE stock_reservation_id=%s',hold),val('SELECT slot_id FROM marketplace.assisted_pickup_slot_holds WHERE stock_reservation_id=%s',hold),val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot),tuple(db.execute('SELECT id,remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=ANY(%s::uuid[]) ORDER BY id','{'+','.join(str(x) for x in (slot,alternative,full,foreign,expired,too_late))+'}').rows),tuple(val('SELECT count(*) FROM marketplace.'+t) for t in ('payments','commercial_payment_intents','commercial_capture_journal','inventory_movements','city_commercial_seller_acceptances')),val('SELECT count(*) FROM gramsetu_city_slot_review_private.changes'),val('SELECT to_jsonb(o) FROM marketplace.orders o WHERE id=%s',order),val('SELECT count(*) FROM marketplace.city_commercial_pickup_pack_evidence WHERE order_id=%s',order))
   initial=state();assert initial[4]==0 # canonical last unit is already held
   def denial(p,code,confirmed=True):
    before=state();db.execute('SAVEPOINT replacement_denial')
    try:
     try:apply(p,confirmed);raise AssertionError('expected slot denial')
     except DBError as e:assert e.sqlstate==code,(e.sqlstate,str(e))
    finally:db.execute('ROLLBACK TO SAVEPOINT replacement_denial');db.execute('RELEASE SAVEPOINT replacement_denial');admin()
    assert state()==before
   denial(packet(full),'55000');denial(packet(foreign),'55000');denial(packet(expired),'55000');denial(packet(too_late),'55000')
   bad=quote_for(alternative);bad['tax_minor']=int(bad['tax_minor'])+1;denial(packet(alternative,bad),'55000')
   wrong_price=quote_for(alternative);wrong_price['unit_price_minor']=int(wrong_price['unit_price_minor'])+1;denial(packet(alternative,wrong_price),'55000')
   wrong_terms=quote_for(alternative);wrong_terms['terms_sha256']=digest('different terms');denial(packet(alternative,wrong_terms),'55000')
   def direct_deny(sql,*args):
    before=state();db.execute('SAVEPOINT direct_immutable_test')
    try:
     try:db.execute(sql,*args);raise AssertionError('expected direct immutable denial')
     except DBError as e:assert e.sqlstate=='55000',(e.sqlstate,str(e))
    finally:db.execute('ROLLBACK TO SAVEPOINT direct_immutable_test');db.execute('RELEASE SAVEPOINT direct_immutable_test');admin()
    assert state()==before
   direct_deny('UPDATE marketplace.city_commercial_checkout_orders SET pickup_slot_id=%s WHERE order_id=%s',alternative,order)
   direct_deny('UPDATE marketplace.assisted_pickup_slot_holds SET slot_id=%s WHERE stock_reservation_id=%s',alternative,hold)
   direct_deny('DELETE FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s',order)
   direct_deny('DELETE FROM marketplace.assisted_pickup_slot_holds WHERE stock_reservation_id=%s',hold)
   exp=packet(alternative);db.execute('SAVEPOINT expired_hold_fixture')
   try:
    db.execute("UPDATE marketplace.stock_reservations SET held_until=clock_timestamp()-interval '1 second' WHERE id=%s",hold)
    denial(exp,'55000')
   finally:db.execute('ROLLBACK TO SAVEPOINT expired_hold_fixture');db.execute('RELEASE SAVEPOINT expired_hold_fixture');admin()
   assert state()==initial
   stale=quote_for(alternative);stale['opens_at']='2020-01-01T00:00:00';denial(packet(alternative,stale),'55000')
   denial(packet(alternative,who=other),'42501');denial(packet(alternative,expiry=-1),'42501');denial(packet(alternative),'42501',False)
   print('PASS 0258 full/foreign/expired/outside-original-hold/tax/stale/foreign-actor/unconfirmed denial; original hold and capacities unchanged',file=sys.stderr,flush=True)
   reviewed=packet(alternative)
   assert apply(reviewed)==alternative
   after=state();assert after[0]['pickup_slot_id']==str(alternative) and after[0]['reviewed_quote']==reviewed[3] and after[1:3]==initial[1:3] and after[3]==alternative and after[4]==0 and after[6]==initial[6] and after[7]==initial[7]+1 and after[8:]==initial[8:]
   caps=dict(after[5]);assert caps[slot]==dict(initial[5])[slot]+1 and caps[alternative]==dict(initial[5])[alternative]-1
   assert val('SELECT marketplace.city_commercial_checkout_is_current(%s)',order) is True
   assert apply(reviewed)==alternative and state()==after
   denial((reviewed[0],reviewed[1],uuid4(),reviewed[3]),'42501')
   direct_deny('UPDATE gramsetu_city_slot_review_private.changes SET revision=2 WHERE order_id=%s',order)
   direct_deny('DELETE FROM gramsetu_city_slot_review_private.changes WHERE order_id=%s',order)
   print('PASS 0258 actual expired stock hold and economic/terms change denial; direct checkout/hold/journal writes and deletes denied',file=sys.stderr,flush=True)
   # Original checkout idempotency key and proof still recover original order.
   assert actor_rpc(customer,c,'submit_my_city_commercial_pickup',arg)==order
   assert actor_rpc(customer,c,'list_my_city_commercial_orders',{'p_limit':20})[0]['opens_at']==reviewed[3]['opens_at']
   assert actor_rpc(other,c,'list_my_city_commercial_orders',{'p_limit':20})==[]
   admin();reset();reset_proof()
   assert state()==after
   # Old profile may read its owner history but must not authorize payment
   # or aftercare for the newly scoped booking. No replacement profile issued.
   assert payment_proof(customer,UUID(str(order)),'START',digest('old profile session'),expect_denied=True)=={'denied':True}
   admin();assert state()==after
   # Canonical cancellation uses the new actual hold/slot, releases once;
   # isolated nested rollback avoids changing accepted outer fixture.
   db.execute('SAVEPOINT changed_slot_cancel')
   try:
    req=dict(p_order=order,p_request=uuid4(),p_reason='CHANGED_MIND',p_confirmed=True)
    assert actor_rpc(customer,c,'request_my_city_commercial_cancel',req)=='CANCELLED'
    assert actor_rpc(customer,c,'request_my_city_commercial_cancel',req)=='CANCELLED'
    admin();assert val('SELECT released_at IS NOT NULL FROM marketplace.stock_reservations WHERE id=%s',hold) is True
    assert val('SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s',alternative)==caps[alternative]+1
    assert val('SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s',slot)==caps[slot]
    assert val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot)==1
   finally:db.execute('ROLLBACK TO SAVEPOINT changed_slot_cancel');db.execute('RELEASE SAVEPOINT changed_slot_cancel');admin();reset();reset_proof()
   assert state()==after
   print('PASS 0258 canonical last-unit same-order replacement, exact original checkout/replacement replay and owner read, no money/stock rewrite, old-profile payment denied, canonical cancellation releases NEW slot once',file=sys.stderr,flush=True)
  finally:db.execute('ROLLBACK TO SAVEPOINT slot_review_branch');db.execute('RELEASE SAVEPOINT slot_review_branch');admin();reset();reset_proof()
  assert val('SELECT pickup_slot_id FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s',order)==slot and val('SELECT count(*) FROM gramsetu_city_slot_review_private.changes')==0
  print('PASS 0258 branch rollback and original100 remains intact',file=sys.stderr,flush=True)
'''
needle='  order=UUID(str(order))\n  mock_pay.update('
assert s.count(needle)==1
s=s.replace(needle,branch+'\n'+needle)
packed=r'''
  admin();reset();reset_proof();db.execute('SAVEPOINT packed_slot_denial')
  try:
   assert val('SELECT count(*) FROM marketplace.city_commercial_pickup_pack_evidence WHERE order_id=%s',order)==1
   after_pack_slot=slot_fixture(loc,1,5,10)
   after_pack_packet=packet(after_pack_slot)
   denial(after_pack_packet,'55000')
   print('PASS 0258 actual signed packed/captured canonical order refuses replacement without changing stock/order/payment',file=sys.stderr,flush=True)
  finally:db.execute('ROLLBACK TO SAVEPOINT packed_slot_denial');db.execute('RELEASE SAVEPOINT packed_slot_denial');admin();reset();reset_proof()
'''
needle2="  yield ac(seller,'pack_city_commercial_pickup',pack)";assert s.count(needle2)==1;s=s.replace(needle2,needle2+'\n'+packed)
ns={'__file__':str(S),'__name__':'__main__'}
exec(compile(s,'0258-exact-0231-native-slot-replacement', 'exec'),ns)
